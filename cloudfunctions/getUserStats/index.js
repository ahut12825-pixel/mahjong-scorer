// 云函数：getUserStats - 获取用户统计数据
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  try {
    // 获取用户信息
    const userRes = await db.collection('users').where({ _id: openid }).get()
    if (userRes.data.length === 0) {
      return { code: 404, message: '用户不存在' }
    }
    const user = userRes.data[0]

    // 计算胜率
    const totalGames = user.games || (user.wins + user.losses) || 0
    const winRate = totalGames > 0 ? ((user.wins / totalGames) * 100).toFixed(2) : '0.00'

    // 获取战绩历史（最近的房间记录）
    const historyRes = await db.collection('scoreLogs')
      .where({
        'fromUser.userId': openid
      })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()

    // 获取用户参与的所有房间
    const roomsRes = await db.collection('rooms')
      .where({
        members: db.command.elemMatch({
          userId: openid
        })
      })
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get()

    // 计算排名：用 count 查询代替拉取 100 条完整用户文档
    const globalCountRes = await db.collection('users')
      .where({
        totalScore: db.command.gt(user.totalScore)
      })
      .count()
    const globalRank = globalCountRes.total + 1
    // friendRank 在无好友系统时等同于 globalRank
    const friendRank = globalRank

    // 自动归档：超过 8 小时无操作的活跃房间自动归档
    const AUTO_ARCHIVE_MS = 8 * 60 * 60 * 1000
    const now = Date.now()
    const staleActiveRooms = roomsRes.data.filter(r => {
      if (r.status !== 'active') return false
      const lastActive = new Date(r.updatedAt).getTime()
      return (now - lastActive) > AUTO_ARCHIVE_MS
    })

    // 批量归档过期房间
    if (staleActiveRooms.length > 0) {
      const archivePromises = staleActiveRooms.map(r =>
        db.collection('rooms').doc(r._id).update({
          data: {
            status: 'archived',
            archivedAt: db.serverDate(),
            archivedReason: 'auto_timeout',
            updatedAt: db.serverDate()
          }
        })
      )
      await Promise.all(archivePromises)
    }

    // 提取活跃房间（排除已自动归档的）
    const staleIds = new Set(staleActiveRooms.map(r => r._id))
    const activeRooms = roomsRes.data
      .filter(r => r.status === 'active' && !staleIds.has(r._id))
      .map(r => ({
        roomId: r._id,
        roomCode: r.roomCode,
        memberCount: r.members ? r.members.length : 0,
        members: r.members ? r.members.slice(0, 5).map(m => ({
          nickname: m.nickname,
          avatarUrl: m.avatarUrl
        })) : [],
        updatedAt: r.updatedAt
      }))

    return {
      code: 0,
      data: {
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        totalScore: user.totalScore,
        wins: user.wins || 0,
        losses: user.losses || 0,
        games: totalGames,
        winRate,
        friendRank: friendRank || '-',
        globalRank,
        // 成就相关字段
        winStreak: user.winStreak || 0,
        roomsCreated: user.roomsCreated || 0,
        activeDays: user.activeDays || 0,
        achievements: user.achievements || [],
        activeRooms,
        history: historyRes.data,
        rooms: roomsRes.data
      }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
