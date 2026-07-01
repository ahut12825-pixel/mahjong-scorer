// 云函数：closeRoom - 归档房间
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
    const roomRes = await db.collection('rooms').doc(roomId).get()
    const room = roomRes.data

    // 必须是活跃房间才能归档
    if (room.status !== 'active') {
      return { code: 409, message: '房间已结束' }
    }

    // 只有房主可以归档
    if (room.ownerId !== openid) {
      return { code: 401, message: '只有房主可以结束房间' }
    }

    // 归档房间
    await db.collection('rooms').doc(roomId).update({
      data: {
        status: 'archived',
        archivedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })

    // 记录归档日志
    const now = new Date()
    const timeStr = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const operator = room.members.find(m => m.userId === openid)

    await db.collection('scoreLogs').add({
      data: {
        roomId,
        type: 'close',
        fromUser: {
          userId: openid,
          nickname: operator ? operator.nickname : '玩家'
        },
        toUser: { userId: '', nickname: '' },
        score: 0,
        timeStr: `[结束房间] ${timeStr}`,
        createdAt: db.serverDate()
      }
    })

    return {
      code: 0,
      data: { success: true }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
