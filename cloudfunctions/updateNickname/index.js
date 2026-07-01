// 云函数：updateNickname - 更新用户资料（昵称/头像，全局 + 所有活跃房间同步）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { nickname, avatarUrl } = event

  // 至少需要一个字段
  const hasNickname = nickname !== undefined && nickname !== null
  const hasAvatar = avatarUrl !== undefined && avatarUrl !== null

  if (!hasNickname && !hasAvatar) {
    return { code: 400, message: '参数不完整' }
  }

  // 验证昵称
  let trimmedNickname
  if (hasNickname) {
    if (typeof nickname !== 'string' || nickname.trim().length === 0) {
      return { code: 400, message: '昵称不能为空' }
    }
    trimmedNickname = nickname.trim().substring(0, 12)
  }

  // 验证头像（必须是云存储 fileID）
  if (hasAvatar) {
    if (typeof avatarUrl !== 'string' || !avatarUrl.startsWith('cloud://')) {
      return { code: 422, message: '头像格式无效' }
    }
  }

  try {
    // 1. 构建 users 表更新数据
    const userUpdate = { updatedAt: db.serverDate() }
    if (hasNickname) userUpdate.nickname = trimmedNickname
    if (hasAvatar) userUpdate.avatarUrl = avatarUrl

    await db.collection('users').where({ _id: openid }).update({
      data: userUpdate
    })

    // 2. 查找用户所在的所有活跃房间，批量同步
    const roomsRes = await db.collection('rooms')
      .where({
        'members.userId': openid,
        status: _.eq('active')
      })
      .limit(50)
      .get()

    const rooms = roomsRes.data || []
    const updatedRoomIds = []

    const updatePromises = rooms.map(async (room) => {
      const updatedMembers = room.members.map(m => {
        if (m.userId === openid) {
          const updated = { ...m }
          if (hasNickname) updated.nickname = trimmedNickname
          if (hasAvatar) updated.avatarUrl = avatarUrl
          return updated
        }
        return m
      })
      await db.collection('rooms').doc(room._id).update({
        data: { members: updatedMembers, updatedAt: db.serverDate() }
      })
      updatedRoomIds.push(room._id)
    })

    await Promise.all(updatePromises)

    const result = { updatedRooms: updatedRoomIds.length }
    if (hasNickname) result.nickname = trimmedNickname
    if (hasAvatar) result.avatarUrl = avatarUrl

    return { code: 0, data: result }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
