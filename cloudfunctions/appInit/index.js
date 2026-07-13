// 云函数：appInit - 合并 login + getUserStats，一次调用完成首页所有初始化
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event, context) => {
  if (event.action === 'ping') return { code: 0, data: 'pong' }

  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  try {
    // ===== 1. 登录/注册 =====
    let user
    let isNew = false
    let userDoc = null
    try {
      userDoc = await db.collection('users').doc(openid).get()
    } catch (e) {
      // doc() throws if not found — treat as new user
    }

    if (userDoc && userDoc.data) {
      user = userDoc.data
      // 检查每日活跃（东八区日期）
      const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
      if (user.lastActiveDate !== today) {
        await db.collection('users').where({ _id: openid }).update({
          data: {
            activeDays: _.inc(1),
            lastActiveDate: today,
            updatedAt: db.serverDate()
          }
        })
        user.activeDays = (user.activeDays || 0) + 1
        user.lastActiveDate = today
      }
    } else {
      // 新用户
      isNew = true
      const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
      user = {
        _id: openid,
        nickname: '微信用户',
        avatarUrl: '',
        totalScore: 0,
        wins: 0,
        losses: 0,
        games: 0,
        globalRank: 0,
        winStreak: 0,
        roomsCreated: 0,
        activeDays: 1,
        lastActiveDate: today,
        achievements: [],
        createdAt: db.serverDate()
      }
      await db.collection('users').add({ data: user })
    }

    // ===== 2. 获取统计数据 =====
    const totalGames = user.games || (user.wins + user.losses) || 0
    const winRate = totalGames > 0 ? ((user.wins / totalGames) * 100).toFixed(2) : '0.00'

    // 并行查询：历史记录 + 房间列表 + 排名
    const [historyRes, roomsRes, globalCountRes] = await Promise.all([
      db.collection('scoreLogs')
        .where({ 'fromUser.userId': openid })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get(),
      db.collection('rooms')
        .where({ members: _.elemMatch({ userId: openid }) })
        .orderBy('createdAt', 'desc')
        .limit(20)
        .get(),
      db.collection('users')
        .where({ totalScore: _.gt(user.totalScore) })
        .count()
    ])

    const globalRank = globalCountRes.total + 1
    const now = Date.now()

    // 提取活跃房间
    const activeRooms = roomsRes.data
      .filter(r => r.status === 'active')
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

    // 最近 48 小时内自动归档的房间（用于通知）
    const ARCHIVE_NOTIFY_MS = 48 * 60 * 60 * 1000
    const recentlyArchived = roomsRes.data
      .filter(r => {
        if (r.status === 'archived' && r.archivedReason === 'auto_timeout' && r.archivedAt) {
          const archivedTime = new Date(r.archivedAt).getTime()
          return (now - archivedTime) < ARCHIVE_NOTIFY_MS
        }
        return false
      })
      .map(r => ({
        roomId: r._id,
        roomCode: r.roomCode,
        members: r.members ? r.members.map(m => ({
          userId: m.userId,
          nickname: m.nickname,
          score: m.score || 0
        })) : [],
        createdAt: r.createdAt,
        archivedAt: r.archivedAt || new Date(now),
        ruleTemplateId: r.ruleTemplateId || ''
      }))

    return {
      code: 0,
      isNew,
      data: {
        // 用户基本信息
        _id: user._id,
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        totalScore: user.totalScore,
        wins: user.wins || 0,
        losses: user.losses || 0,
        games: totalGames,
        winRate,
        globalRank,
        winStreak: user.winStreak || 0,
        roomsCreated: user.roomsCreated || 0,
        activeDays: user.activeDays || 0,
        achievements: user.achievements || [],
        // 业务数据
        activeRooms,
        recentlyArchived,
        history: historyRes.data
      }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
