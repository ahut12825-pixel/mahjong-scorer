// 云函数：joinRoom - 加入房间（事务安全，防止并发超员）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { roomCode } = event

  if (!roomCode) {
    return { code: 400, message: '缺少房间编号' }
  }

  try {
    // 先查找房间（非事务查询，仅用于定位）
    const roomRes = await db.collection('rooms').where({ roomCode, status: 'active' }).get()

    if (roomRes.data.length === 0) {
      return { code: 404, message: '房间不存在或已关闭' }
    }

    const roomId = roomRes.data[0]._id

    // 事务内完成：检查人数 + 检查重复 + 加入房间
    const transaction = await db.startTransaction()
    const roomDoc = await transaction.collection('rooms').doc(roomId).get()
    const room = roomDoc.data

    if (room.status !== 'active') {
      await transaction.rollback()
      return { code: 409, message: '房间已关闭' }
    }

    // 检查用户是否已在房间中
    if (room.members.some(m => m.userId === openid)) {
      await transaction.commit()
      return {
        code: 0,
        data: { roomId, roomCode, room }
      }
    }

    // 检查人数上限（最多7人）
    if (room.members.length >= 7) {
      await transaction.rollback()
      return { code: 409, message: '房间已满（最多7人）' }
    }

    // 获取用户信息
    const userRes = await db.collection('users').where({ _id: openid }).get()
    const user = userRes.data[0] || { nickname: '微信用户', avatarUrl: '' }

    // 加入房间
    await transaction.collection('rooms').doc(roomId).update({
      data: {
        members: _.push({
          userId: openid,
          nickname: user.nickname || '微信用户',
          avatarUrl: user.avatarUrl || '',
          score: 0
        }),
        updatedAt: db.serverDate()
      }
    })

    await transaction.commit()

    // 获取更新后的房间信息
    const updatedRoom = await db.collection('rooms').doc(roomId).get()

    return {
      code: 0,
      data: {
        roomId,
        roomCode,
        room: updatedRoom.data
      }
    }
  } catch (err) {
    return { code: 500, message: err.message || '操作冲突，请重试' }
  }
}
