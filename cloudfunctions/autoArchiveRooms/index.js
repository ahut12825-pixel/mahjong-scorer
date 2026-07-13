// 云函数：autoArchiveRooms - 定时自动归档超时房间
// 触发方式：config.json 中的定时触发器（每小时执行一次）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 自动归档超时时间：2 小时
const AUTO_ARCHIVE_MS = 2 * 60 * 60 * 1000

// 单次批量处理上限，防止云函数超时
const BATCH_LIMIT = 100

// 最大循环次数，防止无限循环
const MAX_RETRY_LIMIT = 100

exports.main = async (event, context) => {
  // 定时触发器不携带 OPENID，此函数仅由定时器调用
  const now = Date.now()
  const threshold = new Date(now - AUTO_ARCHIVE_MS)

  let totalArchived = 0
  let hasMore = true
  let retryCount = 0

  try {
    while (hasMore && retryCount < MAX_RETRY_LIMIT) {
      retryCount++
      // 查询超时且仍为 active 的房间
      const res = await db.collection('rooms')
        .where({
          status: 'active',
          updatedAt: _.lt(threshold)
        })
        .limit(BATCH_LIMIT)
        .get()

      const rooms = res.data
      if (rooms.length === 0) {
        hasMore = false
        break
      }

      // 逐条归档 + 写审计日志
      const tasks = rooms.map(async (room) => {
        // 二次校验：防止定时器和 getUserStats 懒归档并发冲突
        // 用事务级别的 doc().get() 取最新状态
        let latest
        try {
          latest = await db.collection('rooms').doc(room._id).get()
        } catch (e) {
          // 房间被删除或其他异常，跳过
          return
        }

        if (latest.data.status !== 'active') {
          // 已被 getUserStats 懒归档或手动结束，跳过
          return
        }

        // 归档
        await db.collection('rooms').doc(room._id).update({
          data: {
            status: 'archived',
            archivedAt: db.serverDate(),
            archivedReason: 'auto_timeout',
            updatedAt: db.serverDate()
          }
        })

        // 更新每个成员的胜负统计
        const members = room.members || []
        const statsUpdates = members.map(m => {
          const score = m.score || 0
          const update = { games: _.inc(1) }
          if (score > 0) {
            update.wins = _.inc(1)
          } else if (score < 0) {
            update.losses = _.inc(1)
          }
          return db.collection('users').where({ _id: m.userId }).update({ data: update })
        })
        await Promise.all(statsUpdates)

        // 写归档审计日志（服务端为 UTC，需手动偏移至东八区）
        const time = new Date(Date.now() + 8 * 3600 * 1000)
        const timeStr = `${time.getUTCFullYear()}/${String(time.getUTCMonth() + 1).padStart(2, '0')}/${String(time.getUTCDate()).padStart(2, '0')} ${String(time.getUTCHours()).padStart(2, '0')}:${String(time.getUTCMinutes()).padStart(2, '0')}`

        await db.collection('scoreLogs').add({
          data: {
            roomId: room._id,
            type: 'close',
            fromUser: {
              userId: 'system',
              nickname: '系统'
            },
            toUser: { userId: '', nickname: '' },
            score: 0,
            timeStr: `[自动结束] ${timeStr}`,
            createdAt: db.serverDate()
          }
        })

        totalArchived++
      })

      await Promise.all(tasks)

      // 本批不足 BATCH_LIMIT 条，说明已无更多
      if (rooms.length < BATCH_LIMIT) {
        hasMore = false
      }
    }

    return {
      code: 0,
      data: {
        archived: totalArchived,
        threshold: threshold.toISOString(),
        executedAt: new Date(now).toISOString()
      }
    }
  } catch (err) {
    return {
      code: 500,
      message: `归档执行异常: ${err.message}`,
      data: { archived: totalArchived }
    }
  }
}
