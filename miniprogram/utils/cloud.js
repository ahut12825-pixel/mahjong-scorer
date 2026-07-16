// utils/cloud.js - 云函数调用封装（合并后版本）
// 4 个云函数容器：appInit / roomService / userService / recordScore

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

// ===== appInit（合并 login + getUserStats） =====

/**
 * 初始化应用：登录/注册 + 获取全部统计数据
 * 返回 { code, isNew, data: { 用户信息 + 统计 + 活跃房间 + 历史 } }
 */
function appInit() {
  return callCloud('appInit')
}

// ===== roomService（合并 create/join/settle/close） =====

/**
 * 创建房间
 * @param {string} ruleTemplateId - 规则模板ID（可选）
 */
function createRoom(ruleTemplateId) {
  return callCloud('roomService', { action: 'create', ruleTemplateId })
}

/**
 * 加入房间
 * @param {string} roomCode - 房间编号
 */
function joinRoom(roomCode) {
  return callCloud('roomService', { action: 'join', roomCode })
}

/**
 * 结算房间（归零分数）
 * @param {string} roomId - 房间ID
 */
function settleRoom(roomId) {
  return callCloud('roomService', { action: 'settle', roomId })
}

/**
 * 结束房间（归档）
 * @param {string} roomId - 房间ID
 */
function closeRoom(roomId) {
  return callCloud('roomService', { action: 'close', roomId })
}

// ===== recordScore（独立，高频+事务） =====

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

// ===== userService（合并 updateProfile/unlockAchievement/saveTemplate/getTemplates） =====

/**
 * 更新用户资料（昵称和/或头像，全局 + 所有活跃房间同步）
 * @param {object} data - { nickname?: string, avatarUrl?: string }
 */
function updateProfile(data) {
  return callCloud('userService', { action: 'updateProfile', ...data })
}

/**
 * 更新昵称（兼容旧调用）
 * @param {string} nickname - 新昵称
 */
function updateNickname(nickname) {
  return updateProfile({ nickname })
}

/**
 * 解锁成就徽章
 * @param {string[]} achievementIds - 要解锁的成就ID列表
 */
function unlockAchievement(achievementIds) {
  return callCloud('userService', { action: 'unlockAchievement', achievementIds })
}

/**
 * 获取地方玩法模板列表
 */
function getRuleTemplates() {
  return callCloud('userService', { action: 'getTemplates' })
}

/**
 * 保存/更新用户自定义玩法模板
 * @param {object} data - { templateId?, name, quickScores, teaFund?, description? }
 */
function saveRuleTemplate(data) {
  return callCloud('userService', { action: 'saveTemplate', ...data })
}

/**
 * 获取成员头像临时下载链接（绕过云存储安全规则限制）
 * @param {string[]} userIds - 用户ID列表
 * @param {object} avatarUrls - { [userId]: 'cloud://...' } 从 room.members 提取的 fileID
 * @returns {Promise<object>} { code, data: { [userId]: tempUrl } }
 */
function getAvatarTempUrls(userIds, avatarUrls) {
  return callCloud('userService', { action: 'getAvatarTempUrls', userIds, avatarUrls })
}

/**
 * 更新房间规则配置（仅房主）
 * @param {string} roomId - 房间ID
 * @param {object} data - { teaFund?: { percentage, upperLimit }, quickScores?: number[] }
 */
function updateRoomRule(roomId, data) {
  return callCloud('roomService', { action: 'updateRule', roomId, ...data })
}

/**
 * 获取数据库实例
 */
function getDb() {
  return db
}

/**
 * 生成房间邀请小程序码
 * @param {string} roomCode - 房间编号
 * @returns {Promise<{code: number, fileID?: string, tempFileURL?: string, message?: string}>}
 */
function getInviteQR(roomCode) {
  return callCloud('getInviteQR', { roomCode })
}

module.exports = {
  callCloud,
  appInit,
  createRoom,
  joinRoom,
  recordScore,
  settleRoom,
  closeRoom,
  updateRoomRule,
  updateNickname,
  updateProfile,
  unlockAchievement,
  getRuleTemplates,
  saveRuleTemplate,
  getAvatarTempUrls,
  getInviteQR,
  getDb
}
