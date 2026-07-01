// 云函数：unlockAchievement - 解锁成就徽章
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { achievementIds } = event

  if (!achievementIds || !Array.isArray(achievementIds) || achievementIds.length === 0) {
    return { code: 400, message: '参数不完整' }
  }

  // 合法成就 ID 白名单
  const VALID_IDS = [
    'first_win', 'ten_games', 'hundred_games', 'win_streak',
    'score_master', 'room_host', 'popular', 'attendance'
  ]

  const validIds = achievementIds.filter(id => VALID_IDS.includes(id))
  if (validIds.length === 0) {
    return { code: 422, message: '无效的成就ID' }
  }

  try {
    // 使用 addToSet 确保不重复添加
    await db.collection('users').where({ _id: openid }).update({
      data: {
        achievements: _.addToSet(validIds),
        updatedAt: db.serverDate()
      }
    })

    return { code: 0, data: { unlocked: validIds } }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
