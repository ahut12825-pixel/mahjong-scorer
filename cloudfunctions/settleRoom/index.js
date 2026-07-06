// 云函数：settleRoom - 结算房间（归零分数）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { roomId } = event

  if (!roomId) {
    return { code: 400, message: '缺少房间ID' }
  }

  try {
    const transaction = await db.startTransaction()
    const roomRes = await transaction.collection('rooms').doc(roomId).get()
    const room = roomRes.data

    // 必须是活跃房间
    if (room.status !== 'active') {
      await transaction.rollback()
      return { code: 409, message: '房间已结束或已结算' }
    }

    // 只有房主可以结算
    if (room.ownerId !== openid) {
      await transaction.rollback()
      return { code: 401, message: '只有房主可以发起结算' }
    }

    // 归零所有成员分数
    const resetMembers = room.members.map(m => ({
      ...m,
      score: 0
    }))

    await transaction.collection('rooms').doc(roomId).update({
      data: {
        members: resetMembers,
        'teaFund.currentTotal': 0,
        updatedAt: db.serverDate()
      }
    })

    // 记录结算日志
    const now = new Date()
    const timeStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const operator = room.members.find(m => m.userId === openid)

    await transaction.collection('scoreLogs').add({
      data: {
        roomId,
        type: 'settle',
        fromUser: {
          userId: openid,
          nickname: operator ? operator.nickname : '玩家'
        },
        toUser: { userId: '', nickname: '所有人' },
        score: 0,
        timeStr: `[结算] ${timeStr}`,
        createdAt: db.serverDate()
      }
    })

    await transaction.commit()

    return {
      code: 0,
      data: { success: true }
    }
  } catch (err) {
    return { code: 500, message: err.message || '操作冲突，请重试' }
  }
}
