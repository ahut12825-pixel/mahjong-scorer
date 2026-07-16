// 云函数：userService - 合并用户相关操作（updateProfile/unlockAchievement/saveTemplate/getTemplates）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// ===== 更新资料（昵称/头像） =====
async function handleUpdateProfile(event, openid) {
  const { nickname, avatarUrl } = event

  const hasNickname = nickname !== undefined && nickname !== null
  const hasAvatar = avatarUrl !== undefined && avatarUrl !== null

  if (!hasNickname && !hasAvatar) {
    return { code: 400, message: '参数不完整' }
  }

  let trimmedNickname
  if (hasNickname) {
    if (typeof nickname !== 'string' || nickname.trim().length === 0) {
      return { code: 400, message: '昵称不能为空' }
    }
    trimmedNickname = nickname.trim().substring(0, 12)
  }

  if (hasAvatar) {
    if (typeof avatarUrl !== 'string' || !avatarUrl.startsWith('cloud://')) {
      return { code: 422, message: '头像格式无效' }
    }
  }

  const userUpdate = { updatedAt: db.serverDate() }
  if (hasNickname) userUpdate.nickname = trimmedNickname
  if (hasAvatar) userUpdate.avatarUrl = avatarUrl

  await db.collection('users').where({ _id: openid }).update({ data: userUpdate })

  // 同步所有活跃房间
  // NOTE: 逐个房间更新，若房间数量较多可考虑改用批量 update 或聚合操作优化
  const roomsRes = await db.collection('rooms')
    .where({ 'members.userId': openid, status: 'active' })
    .limit(50)
    .get()

  const rooms = roomsRes.data || []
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
  })
  await Promise.all(updatePromises)

  const result = { updatedRooms: rooms.length }
  if (hasNickname) result.nickname = trimmedNickname
  if (hasAvatar) result.avatarUrl = avatarUrl
  return { code: 0, data: result }
}

// ===== 解锁成就 =====
async function handleUnlockAchievement(event, openid) {
  const { achievementIds } = event

  if (!achievementIds || !Array.isArray(achievementIds) || achievementIds.length === 0) {
    return { code: 400, message: '参数不完整' }
  }

  const VALID_IDS = [
    'first_win', 'ten_games', 'hundred_games', 'win_streak',
    'score_master', 'room_host', 'popular', 'attendance'
  ]

  const validIds = achievementIds.filter(id => VALID_IDS.includes(id))
  if (validIds.length === 0) return { code: 422, message: '无效的成就ID' }

  await db.collection('users').where({ _id: openid }).update({
    data: { achievements: _.addToSet(validIds), updatedAt: db.serverDate() }
  })

  return { code: 0, data: { unlocked: validIds } }
}

// ===== 保存玩法模板 =====
async function handleSaveTemplate(event, openid) {
  const { templateId, name, quickScores, teaFund, description } = event

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return { code: 400, message: '模板名称不能为空' }
  }
  if (!quickScores || !Array.isArray(quickScores) || quickScores.length === 0) {
    return { code: 400, message: '快捷分数不能为空' }
  }

  const templateData = {
    userId: openid,
    name: name.trim().substring(0, 20),
    quickScores: quickScores.map(s => Math.max(1, Math.min(10000, Math.round(s)))),
    teaFund: teaFund || { percentage: 0, upperLimit: 0 },
    description: (description || '').substring(0, 100),
    isDefault: false,
    updatedAt: db.serverDate()
  }

  if (templateId) {
    const existing = await db.collection('ruleTemplates').doc(templateId).get()
    if (existing.data.userId !== openid) return { code: 422, message: '无权修改此模板' }
    await db.collection('ruleTemplates').doc(templateId).update({ data: templateData })
    return { code: 0, data: { templateId } }
  } else {
    templateData.createdAt = db.serverDate()
    const addRes = await db.collection('ruleTemplates').add({ data: templateData })
    return { code: 0, data: { templateId: addRes._id } }
  }
}

// ===== 获取玩法模板 =====
async function handleGetTemplates(event, openid) {
  try {
    const res = await db.collection('ruleTemplates')
      .where(_.or([{ userId: 'system' }, { userId: openid }]))
      .orderBy('userId', 'asc')
      .orderBy('createdAt', 'asc')
      .limit(50)
      .get()
    return { code: 0, data: { templates: res.data } }
  } catch (err) {
    if (err.errCode === -502005 || (err.message && err.message.includes('not exist'))) {
      return { code: 0, data: { templates: [] } }
    }
    return { code: 500, message: err.message }
  }
}

// ===== 获取头像（绕过安全规则 + 域名白名单限制） =====
// 云函数用管理员权限下载头像文件，返回 base64 data URI
// <image> 组件渲染 data URI 无需网络请求和域名白名单
async function handleGetAvatarTempUrls(event, openid) {
  const { userIds, avatarUrls } = event

  // avatarUrls: { [userId]: 'cloud://...' } — 来自客户端 room.members
  const fileMap = {}   // fileID → userId
  const fileList = []

  if (avatarUrls && typeof avatarUrls === 'object') {
    Object.keys(avatarUrls).forEach(uid => {
      const url = avatarUrls[uid]
      if (url && typeof url === 'string' && url.startsWith('cloud://')) {
        fileMap[url] = uid
        fileList.push(url)
      }
    })
  }

  // 回退：若客户端未传 avatarUrls，从 users 集合查询（管理员权限）
  if (fileList.length === 0 && userIds && Array.isArray(userIds) && userIds.length > 0) {
    try {
      const usersRes = await db.collection('users')
        .where({ _id: _.in(userIds.slice(0, 20)) })
        .field({ _id: true, avatarUrl: true })
        .get()
      usersRes.data.forEach(u => {
        if (u.avatarUrl && u.avatarUrl.startsWith('cloud://')) {
          fileMap[u.avatarUrl] = u._id
          fileList.push(u.avatarUrl)
        }
      })
    } catch (e) {
      console.warn('[getAvatar] users collection fallback failed:', e.message)
    }
  }

  console.log('[getAvatar] fileList count:', fileList.length)
  if (fileList.length === 0) {
    return { code: 0, data: {} }
  }

  const result = {}
  for (const fileID of fileList) {
    const uid = fileMap[fileID]
    if (!uid) continue
    try {
      const dlRes = await cloud.downloadFile({ fileID })
      if (dlRes.fileContent) {
        const base64 = dlRes.fileContent.toString('base64')
        result[uid] = 'data:image/jpeg;base64,' + base64
        console.log('[getAvatar] OK', uid, 'size:', base64.length)
      }
    } catch (err) {
      console.error('[getAvatar] downloadFile failed:', fileID, err.message)
    }
  }

  console.log('[getAvatar] final count:', Object.keys(result).length)
  return { code: 0, data: result }
}

// ===== 入口分发 =====
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { action } = event

  if (event.action === 'ping') return { code: 0, data: 'pong' }

  try {
    switch (action) {
      case 'updateProfile':     return await handleUpdateProfile(event, openid)
      case 'unlockAchievement': return await handleUnlockAchievement(event, openid)
      case 'saveTemplate':      return await handleSaveTemplate(event, openid)
      case 'getTemplates':      return await handleGetTemplates(event, openid)
      case 'getAvatarTempUrls': return await handleGetAvatarTempUrls(event, openid)
      default:                  return { code: 400, message: `未知操作: ${action}` }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
