// 云函数：roomService - 合并房间相关操作（create/join/settle/close）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 内置玩法预设
const BUILTIN_PRESETS = {
  sc_mahjong: { name: '四川麻将', quickScores: [10, 20, 50, 100] },
  gj_mahjong: { name: '国标麻将', quickScores: [1, 2, 4, 8] },
  gd_mahjong: { name: '广东麻将', quickScores: [5, 10, 20, 50] },
  hn_mahjong: { name: '湖南麻将', quickScores: [10, 20, 50, 100] },
  fj_mahjong: { name: '福建麻将', quickScores: [5, 10, 20, 50] },
  custom:     { name: '自由玩法', quickScores: [10, 20, 50, 100] }
}

function generateRoomCode() {
  return String(Math.floor(Math.random() * 9000) + 1000)
}

// 东八区时间字符串
function getCSTTimeStr() {
  const now = new Date(Date.now() + 8 * 3600 * 1000)
  return `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${String(now.getUTCDate()).padStart(2, '0')} ${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`
}

// ===== 创建房间 =====
async function handleCreate(event, openid) {
  const { ruleTemplateId } = event

  const userRes = await db.collection('users').where({ _id: openid }).get()
  const user = userRes.data[0]
  if (!user) return { code: 404, message: '用户不存在' }

  let templateConfig = null
  if (ruleTemplateId) {
    try {
      const tplRes = await db.collection('ruleTemplates').doc(ruleTemplateId).get()
      templateConfig = tplRes.data
    } catch (e) {
      if (BUILTIN_PRESETS[ruleTemplateId]) {
        templateConfig = BUILTIN_PRESETS[ruleTemplateId]
      }
    }
  }

  let roomCode = generateRoomCode()
  let exists = true
  let attempts = 0
  while (exists) {
    const check = await db.collection('rooms').where({ roomCode, status: 'active' }).get()
    exists = check.data.length > 0
    if (exists) {
      roomCode = generateRoomCode()
      attempts++
      if (attempts >= 100) {
        return { code: 500, message: '房间号已用完，请稍后再试' }
      }
    }
  }

  const room = {
    roomCode,
    ownerId: openid,
    status: 'active',
    members: [{
      userId: openid,
      nickname: user.nickname || '微信用户',
      avatarUrl: user.avatarUrl || '',
      score: 0
    }],
    teaFund: templateConfig && templateConfig.teaFund
      ? { ...templateConfig.teaFund, currentTotal: 0 }
      : { percentage: 0, upperLimit: 0, currentTotal: 0 },
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  }

  if (templateConfig) {
    room.ruleTemplateId = ruleTemplateId
    room.quickScores = templateConfig.quickScores || [10, 50, 100]
    room.ruleName = templateConfig.name || ''
  }

  const addRes = await db.collection('rooms').add({ data: room })

  await db.collection('users').where({ _id: openid }).update({
    data: { roomsCreated: _.inc(1), updatedAt: db.serverDate() }
  })

  return { code: 0, data: { roomId: addRes._id, roomCode, room } }
}

// ===== 加入房间 =====
async function handleJoin(event, openid) {
  const { roomCode } = event
  if (!roomCode) return { code: 400, message: '缺少房间编号' }

  const roomRes = await db.collection('rooms').where({ roomCode, status: 'active' }).get()
  if (roomRes.data.length === 0) return { code: 404, message: '房间不存在或已关闭' }

  const roomId = roomRes.data[0]._id
  const transaction = await db.startTransaction()
  const roomDoc = await transaction.collection('rooms').doc(roomId).get()
  const room = roomDoc.data

  if (room.status !== 'active') {
    await transaction.rollback()
    return { code: 409, message: '房间已关闭' }
  }

  if (room.members.some(m => m.userId === openid)) {
    await transaction.rollback()
    return { code: 0, data: { roomId, roomCode, room } }
  }

  if (room.members.length >= 7) {
    await transaction.rollback()
    return { code: 409, message: '房间已满（最多7人）' }
  }

  const userRes = await db.collection('users').where({ _id: openid }).get()
  const user = userRes.data[0] || { nickname: '微信用户', avatarUrl: '' }

  await transaction.collection('rooms').doc(roomId).update({
    data: {
      members: _.push({
        userId: openid,
        nickname: user.nickname || '微信用户',
        avatarUrl: user.avatarUrl || '',
        score: 0
      }),
      updatedAt: db.serverDate()
    }
  })

  await transaction.commit()
  const updatedRoom = await db.collection('rooms').doc(roomId).get()
  return { code: 0, data: { roomId, roomCode, room: updatedRoom.data } }
}

// ===== 结算归零 =====
async function handleSettle(event, openid) {
  const { roomId } = event
  if (!roomId) return { code: 400, message: '缺少房间ID' }

  const transaction = await db.startTransaction()
  const roomRes = await transaction.collection('rooms').doc(roomId).get()
  const room = roomRes.data

  if (room.status !== 'active') {
    await transaction.rollback()
    return { code: 409, message: '房间已结束或已结算' }
  }

  if (room.ownerId !== openid) {
    await transaction.rollback()
    return { code: 401, message: '只有房主可以发起结算' }
  }

  const resetMembers = room.members.map(m => ({ ...m, score: 0 }))

  await transaction.collection('rooms').doc(roomId).update({
    data: {
      members: resetMembers,
      'teaFund.currentTotal': 0,
      updatedAt: db.serverDate()
    }
  })

  const timeStr = getCSTTimeStr()
  const operator = room.members.find(m => m.userId === openid)

  await transaction.collection('scoreLogs').add({
    data: {
      roomId,
      type: 'settle',
      fromUser: { userId: openid, nickname: operator ? operator.nickname : '玩家' },
      toUser: { userId: '', nickname: '所有人' },
      score: 0,
      timeStr: `[结算] ${timeStr}`,
      createdAt: db.serverDate()
    }
  })

  await transaction.commit()
  return { code: 0, data: { success: true } }
}

// ===== 结束房间（归档） =====
async function handleClose(event, openid) {
  const { roomId } = event
  if (!roomId) return { code: 400, message: '缺少房间ID' }

  const transaction = await db.startTransaction()
  try {
    const roomDoc = await transaction.collection('rooms').doc(roomId).get()
    const room = roomDoc.data

    if (room.status === 'archived') {
      await transaction.rollback()
      return { code: 0, message: '房间已结束' }
    }
    if (room.ownerId !== openid) {
      await transaction.rollback()
      return { code: 401, message: '只有房主可以结束房间' }
    }

    await transaction.collection('rooms').doc(roomId).update({
      data: {
        status: 'archived',
        archivedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    })

    const members = room.members || []
    const statsUpdates = members.map(m => {
      const score = m.score || 0
      const update = { games: _.inc(1) }
      if (score > 0) update.wins = _.inc(1)
      else if (score < 0) update.losses = _.inc(1)
      return transaction.collection('users').where({ _id: m.userId }).update({ data: update })
    })
    await Promise.all(statsUpdates)

    const timeStr = getCSTTimeStr()
    const operator = room.members.find(m => m.userId === openid)

    await transaction.collection('scoreLogs').add({
      data: {
        roomId,
        type: 'close',
        fromUser: { userId: openid, nickname: operator ? operator.nickname : '玩家' },
        toUser: { userId: '', nickname: '' },
        score: 0,
        timeStr: `[结束房间] ${timeStr}`,
        createdAt: db.serverDate()
      }
    })

    await transaction.commit()
  } catch (e) {
    await transaction.rollback().catch(() => {})
    throw e
  }

  return { code: 0, data: { success: true } }
}

// ===== 更新房间规则配置（仅房主） =====
async function handleUpdateRule(event, openid) {
  const { roomId, teaFund, quickScores, ruleTemplateId, ruleName } = event
  if (!roomId) return { code: 400, message: '缺少房间ID' }

  const roomDoc = await db.collection('rooms').doc(roomId).get()
  const room = roomDoc.data

  if (room.status !== 'active') return { code: 409, message: '房间已结束' }
  if (room.ownerId !== openid) return { code: 401, message: '只有房主可以修改规则设置' }

  const updateData = { updatedAt: db.serverDate() }

  // 切换玩法
  if (ruleTemplateId) {
    updateData.ruleTemplateId = ruleTemplateId
    // 自动解析规则名和快捷计分
    let resolvedName = ruleName || ''
    let resolvedScores = null
    if (BUILTIN_PRESETS[ruleTemplateId]) {
      const preset = BUILTIN_PRESETS[ruleTemplateId]
      if (!resolvedName) resolvedName = preset.name
      resolvedScores = preset.quickScores
    }
    // 尝试从 ruleTemplates 集合获取
    try {
      const tplRes = await db.collection('ruleTemplates').doc(ruleTemplateId).get()
      if (tplRes.data) {
        if (!resolvedName) resolvedName = tplRes.data.name
        if (!resolvedScores) resolvedScores = tplRes.data.quickScores
      }
    } catch (e) {}
    if (resolvedName) updateData.ruleName = resolvedName
    if (resolvedScores) updateData.quickScores = resolvedScores
  }

  // 茶金配置
  if (teaFund) {
    const pct = Math.max(0, Math.min(100, Math.round(Number(teaFund.percentage) || 0)))
    const limit = Math.max(0, Math.round(Number(teaFund.upperLimit) || 0))
    updateData['teaFund.percentage'] = pct
    updateData['teaFund.upperLimit'] = limit
  }

  // 快捷计分（显式传入时覆盖）
  if (Array.isArray(quickScores) && quickScores.length > 0) {
    const cleaned = quickScores
      .map(v => Math.max(1, Math.min(10000, Math.round(Number(v) || 0))))
      .filter(v => v > 0)
      .slice(0, 8)
    if (cleaned.length === 0) return { code: 400, message: '快捷计分至少保留一个值' }
    updateData.quickScores = cleaned
  }

  await db.collection('rooms').doc(roomId).update({ data: updateData })
  return { code: 0, data: { success: true } }
}

// ===== 获取房间数据 + 最近计分日志（绕过客户端安全规则） =====
async function handleGetRoomData(event, openid) {
  const { roomId } = event
  if (!roomId) return { code: 400, message: '缺少房间ID' }

  const [roomRes, logsRes] = await Promise.all([
    db.collection('rooms').doc(roomId).get(),
    db.collection('scoreLogs')
      .where({ roomId })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get()
  ])

  return {
    code: 0,
    data: {
      room: roomRes.data,
      scoreLogs: logsRes.data || []
    }
  }
}

// ===== 入口分发 =====
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { action } = event

  if (event.action === 'ping') return { code: 0, data: 'pong' }

  try {
    switch (action) {
      case 'create': return await handleCreate(event, openid)
      case 'join':   return await handleJoin(event, openid)
      case 'settle': return await handleSettle(event, openid)
      case 'close':      return await handleClose(event, openid)
      case 'updateRule': return await handleUpdateRule(event, openid)
      case 'getRoomData': return await handleGetRoomData(event, openid)
      default:           return { code: 400, message: `未知操作: ${action}` }
    }
  } catch (err) {
    return { code: 500, message: err.message || '操作冲突，请重试' }
  }
}
