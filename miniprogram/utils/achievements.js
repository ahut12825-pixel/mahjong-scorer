// utils/achievements.js - 成就徽章定义与检测逻辑

const cloud = require('./cloud')

/**
 * 徽章定义列表
 */
const BADGE_DEFS = [
  { id: 'first_win', name: '首胜', icon: '🏆', desc: '赢得第一局' },
  { id: 'ten_games', name: '十局老将', icon: '🎯', desc: '累计打牌10局' },
  { id: 'hundred_games', name: '百局宗师', icon: '💯', desc: '累计打牌100局' },
  { id: 'win_streak', name: '连胜王', icon: '🔥', desc: '连胜5局' },
  { id: 'score_master', name: '积分达人', icon: '💎', desc: '总积分达到500' },
  { id: 'room_host', name: '开房达人', icon: '🏠', desc: '累计创建10个房间' },
  { id: 'popular', name: '人气王', icon: '👑', desc: '累计50人次参与你的房间' },
  { id: 'attendance', name: '全勤奖', icon: '⭐', desc: '连续活跃7天' }
]

/**
 * 检查成就解锁条件
 * @param {object} stats - 用户统计数据
 * @returns {{ badges: Array, newlyUnlocked: string[] }}
 */
function checkAchievements(stats) {
  const unlocked = stats.achievements || []

  const checks = [
    { id: 'first_win', ok: (stats.wins || 0) >= 1 },
    { id: 'ten_games', ok: (stats.games || 0) >= 10 },
    { id: 'hundred_games', ok: (stats.games || 0) >= 100 },
    { id: 'win_streak', ok: (stats.winStreak || 0) >= 5 },
    { id: 'score_master', ok: (stats.totalScore || 0) >= 500 },
    { id: 'room_host', ok: (stats.roomsCreated || 0) >= 10 },
    { id: 'attendance', ok: (stats.activeDays || 0) >= 7 }
  ]

  // 构建徽章列表（已解锁 + 未解锁）
  const badges = BADGE_DEFS.map(def => ({
    ...def,
    unlocked: unlocked.includes(def.id) || (checks.find(c => c.id === def.id) || {}).ok
  }))

  // 找出新解锁但尚未持久化的成就
  const newlyUnlocked = checks
    .filter(c => c.ok && !unlocked.includes(c.id))
    .map(c => c.id)

  // 持久化新解锁的成就
  if (newlyUnlocked.length > 0) {
    cloud.unlockAchievement(newlyUnlocked).catch(err => {
      console.error('保存成就失败:', err)
    })
  }

  return { badges, newlyUnlocked }
}

module.exports = {
  BADGE_DEFS,
  checkAchievements
}
