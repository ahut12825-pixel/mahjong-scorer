// utils/cloud.js - 云函数调用封装

const db = wx.cloud.database()

/**
 * 调用云函数并返回结果
 */
function callCloud(name, data = {}) {
  return wx.cloud.callFunction({
    name,
    data
  }).then(res => {
    if (res.result && res.result.code !== 0 && res.result.code !== undefined) {
      return Promise.reject(res.result)
    }
    return res.result
  })
}

/**
 * 用户登录/注册
 */
function login() {
  return callCloud('login')
}

/**
 * 加入房间
 */
function joinRoom(roomCode) {
  return callCloud('joinRoom', { roomCode })
}

/**
 * 记录分数
 * @param {string} roomId - 房间ID
 * @param {string} toUserId - 被记分人ID
 * @param {string} toNickname - 被记分人昵称
 * @param {number} score - 分数
 */
function recordScore(roomId, toUserId, toNickname, score) {
  return callCloud('recordScore', { roomId, toUserId, toNickname, score })
}

/**
 * 结算房间（归零分数）
 */
function settleRoom(roomId) {
  return callCloud('settleRoom', { roomId })
}

/**
 * 结束房间（归档）
 */
function closeRoom(roomId) {
  return callCloud('closeRoom', { roomId })
}

/**
 * 获取用户统计数据
 */
function getUserStats() {
  return callCloud('getUserStats')
}

/**
 * 更新昵称（全局生效，自动同步所有活跃房间）
 * @param {string} nickname - 新昵称
 */
function updateNickname(nickname) {
  return callCloud('updateNickname', { nickname })
}

/**
 * 更新用户资料（昵称和/或头像）
 * 实际调用 updateNickname 云函数，该云函数同时支持 nickname 和 avatarUrl 参数
 * @param {object} data - { nickname?: string, avatarUrl?: string }
 */
function updateProfile(data) {
  return callCloud('updateNickname', data)
}

/**
 * 获取数据库实例
 */
function getDb() {
  return db
}

/**
 * 搜索附近棋牌室
 * @param {number} latitude - 纬度
 * @param {number} longitude - 经度
 * @param {string} keyword - 搜索关键词（默认"棋牌室"）
 * @param {number} page - 页码
 */
function searchNearby(latitude, longitude, keyword, page) {
  return callCloud('searchNearby', { latitude, longitude, keyword, page })
}

/**
 * 解锁成就徽章
 * @param {string[]} achievementIds - 要解锁的成就ID列表
 */
function unlockAchievement(achievementIds) {
  return callCloud('unlockAchievement', { achievementIds })
}

/**
 * 获取地方玩法模板列表
 */
function getRuleTemplates() {
  return callCloud('getRuleTemplates')
}

/**
 * 保存/更新用户自定义玩法模板
 * @param {object} data - { templateId?, name, quickScores, teaFund?, description? }
 */
function saveRuleTemplate(data) {
  return callCloud('saveRuleTemplate', data)
}

/**
 * 创建房间（可选规则模板）
 * @param {string} ruleTemplateId - 规则模板ID（可选）
 */
function createRoom(ruleTemplateId) {
  return callCloud('createRoom', ruleTemplateId ? { ruleTemplateId } : {})
}

module.exports = {
  callCloud,
  login,
  createRoom,
  joinRoom,
  recordScore,
  settleRoom,
  closeRoom,
  getUserStats,
  updateNickname,
  updateProfile,
  searchNearby,
  unlockAchievement,
  getRuleTemplates,
  saveRuleTemplate,
  getDb
}
