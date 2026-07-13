// 云函数：recordScore - 记录分数（事务安全）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  if (event.action === 'ping') return { code: 0, data: 'pong' }

  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { roomId, toUserId, score } = event

  if (!roomId || !toUserId || score === undefined) {
    return { code: 400, message: '参数不完整' }
  }

  // 校验：必须为正整数，上限 10000
  if (!Number.isInteger(score) || score <= 0 || score > 10000) {
    return { code: 422, message: '分数必须为 1~10000 的正整数' }
  }

  try {
    const transaction = await db.startTransaction()

    // 事务内读取房间
    const roomRes = await transaction.collection('rooms').doc(roomId).get()
    const room = roomRes.data

    if (room.status !== 'active') {
      await transaction.rollback()
      return { code: 409, message: '房间已关闭' }
    }

    if (!room.members || room.members.length < 2) {
      await transaction.rollback()
      return { code: 422, message: '房间内只有1人，无法向其他人支出' }
    }

    if (toUserId === openid) {
      await transaction.rollback()
      return { code: 422, message: '不能给自己记分' }
    }

    const fromMember = room.members.find(m => m.userId === openid)
    if (!fromMember) {
      await transaction.rollback()
      return { code: 401, message: '你不在这个房间中' }
    }

    const toMember = room.members.find(m => m.userId === toUserId)
    if (!toMember) {
      await transaction.rollback()
      return { code: 401, message: '被记分人不在房间中' }
    }

    // 茶/饭基金扣除
    let teaDeduction = 0
    if (room.teaFund && room.teaFund.percentage > 0) {
      teaDeduction = Math.round(score * room.teaFund.percentage / 100)
      if (room.teaFund.upperLimit > 0 &&
          room.teaFund.currentTotal + teaDeduction > room.teaFund.upperLimit) {
        teaDeduction = Math.max(0, room.teaFund.upperLimit - room.teaFund.currentTotal)
      }
    }

    // 更新房间成员分数（基于事务内读取的数据）
    const updatedMembers = room.members.map(m => {
      if (m.userId === openid) {
        return { ...m, score: m.score - score }  // 操作人扣分
      }
      if (m.userId === toUserId) {
        return { ...m, score: m.score + score }  // 被记分人加分
      }
      return m
    })

    const updateData = {
      members: updatedMembers,
      updatedAt: db.serverDate()
    }
    if (room.teaFund) {
      updateData['teaFund.currentTotal'] = (room.teaFund.currentTotal || 0) + teaDeduction
    }

    await transaction.collection('rooms').doc(roomId).update({
      data: updateData
    })

    // 记录分数日志（服务端为 UTC，需手动偏移至东八区）
    const now = new Date(Date.now() + 8 * 3600 * 1000)
    const timeStr = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${String(now.getUTCDate()).padStart(2, '0')} ${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`

    await transaction.collection('scoreLogs').add({
      data: {
        roomId,
        fromUser: {
          userId: openid,
          nickname: fromMember.nickname
        },
        toUser: {
          userId: toUserId,
          nickname: toMember.nickname
        },
        score,
        teaDeduction,
        timeStr,
        createdAt: db.serverDate()
      }
    })

    // 更新操作人（付款方）全局积分：扣分
    await transaction.collection('users').where({ _id: openid }).update({
      data: {
        totalScore: db.command.inc(-score),
        updatedAt: db.serverDate()
      }
    })

    // 更新被记分人（收款方）全局积分：加分
    await transaction.collection('users').where({ _id: toUserId }).update({
      data: {
        totalScore: db.command.inc(score),
        updatedAt: db.serverDate()
      }
    })

    await transaction.commit()

    return {
      code: 0,
      data: { success: true }
    }
  } catch (err) {
    // 事务冲突（并发写入）自动回滚，返回错误让客户端重试
    return { code: 500, message: err.message || '操作冲突，请重试' }
  }
}
