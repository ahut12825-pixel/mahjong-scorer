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
        winStreak: 0,
        roomsCreated: 0,
        activeDays: 1,
        lastActiveDate: today,
        achievements: [],
        createdAt: db.serverDate()
      }
      await db.collection('users').add({ data: user })
    }

    // ===== 2. 并行查询：历史记录 + 房间列表 =====
    const [historyRes, roomsRes] = await Promise.all([
      db.collection('scoreLogs')
        .where({ 'fromUser.userId': openid })
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get(),
      db.collection('rooms')
        .where({ members: _.elemMatch({ userId: openid }) })
        .orderBy('createdAt', 'desc')
        .limit(20)
        .get()
    ])

    const now = Date.now()

    // ===== 懒归档兜底：检查该用户名下超过 2 小时无操作的活跃房间 =====
    const LAZY_ARCHIVE_MS = 2 * 60 * 60 * 1000
    const lazyArchivedIds = new Set()
    // 追踪本次懒归档对当前用户产生的增量
    let aaGames = 0, aaWins = 0, aaLosses = 0

    const staleRooms = roomsRes.data.filter(r => {
      if (r.status !== 'active') return false
      const updated = r.updatedAt ? new Date(r.updatedAt).getTime() : 0
      return (now - updated) > LAZY_ARCHIVE_MS
    })

    if (staleRooms.length > 0) {
      await Promise.all(staleRooms.map(async (room) => {
        try {
          // 二次校验最新状态，防止与定时器并发冲突
          const latest = await db.collection('rooms').doc(room._id).get()
          if (latest.data.status !== 'active') return

          await db.collection('rooms').doc(room._id).update({
            data: {
              status: 'archived',
              archivedAt: db.serverDate(),
              archivedReason: 'auto_timeout',
              updatedAt: db.serverDate()
            }
          })

          // 更新成员胜负统计
          const members = room.members || []
          await Promise.all(members.map(m => {
            const score = m.score || 0
            const update = { games: _.inc(1) }
            if (score > 0) update.wins = _.inc(1)
            else if (score < 0) update.losses = _.inc(1)
            return db.collection('users').where({ _id: m.userId }).update({ data: update })
          }))

          // 累计当前用户的增量
          const me = members.find(m => m.userId === openid)
          if (me) {
            aaGames++
            const s = me.score || 0
            if (s > 0) aaWins++
            else if (s < 0) aaLosses++
          }

          // 审计日志
          const time = new Date(Date.now() + 8 * 3600 * 1000)
          const timeStr = `${time.getUTCFullYear()}/${String(time.getUTCMonth() + 1).padStart(2, '0')}/${String(time.getUTCDate()).padStart(2, '0')} ${String(time.getUTCHours()).padStart(2, '0')}:${String(time.getUTCMinutes()).padStart(2, '0')}`
          await db.collection('scoreLogs').add({
            data: {
              roomId: room._id,
              type: 'close',
              fromUser: { userId: 'system', nickname: '系统' },
              toUser: { userId: '', nickname: '' },
              score: 0,
              timeStr: `[自动结束] ${timeStr}`,
              createdAt: db.serverDate()
            }
          })

          lazyArchivedIds.add(room._id)
        } catch (e) {
          // 单条归档失败不影响其他房间
        }
      }))
    }

    // ===== 3. 获取统计数据（含懒归档增量） =====
    const finalWins = (user.wins || 0) + aaWins
    const finalLosses = (user.losses || 0) + aaLosses
    const finalGames = (user.games || 0) + aaGames || finalWins + finalLosses
    const winRate = finalGames > 0 ? ((finalWins / finalGames) * 100).toFixed(2) : '0.00'

    // 提取活跃房间（排除刚被懒归档的）
    const activeRooms = roomsRes.data
      .filter(r => r.status === 'active' && !lazyArchivedIds.has(r._id))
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
        wins: finalWins,
        losses: finalLosses,
        games: finalGames,
        winRate,
        winStreak: user.winStreak || 0,
        roomsCreated: user.roomsCreated || 0,
        activeDays: user.activeDays || 0,
        achievements: user.achievements || [],
        // 业务数据
        activeRooms,
        recentlyArchived,
        history: historyRes.data,
        // 历史房间（归档房间，用于战绩展示）
        rooms: roomsRes.data
          .filter(r => r.status === 'archived')
          .map(r => ({
            _id: r._id,
            roomCode: r.roomCode,
            members: r.members || [],
            createdAt: r.createdAt,
            archivedAt: r.archivedAt,
            ruleTemplateId: r.ruleTemplateId || ''
          }))
      }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
