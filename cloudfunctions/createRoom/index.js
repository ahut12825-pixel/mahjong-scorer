// 云函数：createRoom - 创建房间
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

// 内置玩法预设（客户端内置模板的 fallback，云函数未部署时也能生效）
const BUILTIN_PRESETS = {
  sc_mahjong: { name: '四川麻将', quickScores: [10, 20, 50, 100] },
  gj_mahjong: { name: '国标麻将', quickScores: [1, 2, 4, 8] },
  gd_mahjong: { name: '广东麻将', quickScores: [5, 10, 20, 50] },
  hn_mahjong: { name: '湖南麻将', quickScores: [10, 20, 50, 100] },
  fj_mahjong: { name: '福建麻将', quickScores: [5, 10, 20, 50] },
  custom:     { name: '自由玩法', quickScores: [10, 20, 50, 100] }
}

// 生成4位随机房间编号
function generateRoomCode() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
  let code = ''
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return code
}

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { ruleTemplateId } = event

  try {
    // 获取用户信息
    const userRes = await db.collection('users').where({ _id: openid }).get()
    const user = userRes.data[0]

    if (!user) {
      return { code: 404, message: '用户不存在' }
    }

    // 如果指定了规则模板，先从数据库查，查不到则用内置预设
    let templateConfig = null
    if (ruleTemplateId) {
      try {
        const tplRes = await db.collection('ruleTemplates').doc(ruleTemplateId).get()
        templateConfig = tplRes.data
      } catch (e) {
        // 数据库中没找到，尝试内置预设
        if (BUILTIN_PRESETS[ruleTemplateId]) {
          templateConfig = BUILTIN_PRESETS[ruleTemplateId]
        }
      }
    }

    // 生成唯一房间编号
    let roomCode = generateRoomCode()
    let exists = true
    while (exists) {
      const check = await db.collection('rooms').where({ roomCode, status: 'active' }).get()
      exists = check.data.length > 0
      if (exists) roomCode = generateRoomCode()
    }

    // 创建房间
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

    // 如果有模板，附加快捷分数、模板ID和玩法名称
    if (templateConfig) {
      room.ruleTemplateId = ruleTemplateId
      room.quickScores = templateConfig.quickScores || [10, 50, 100]
      room.ruleName = templateConfig.name || ''
    }

    const addRes = await db.collection('rooms').add({ data: room })

    // 更新用户创建房间数
    const _ = db.command
    await db.collection('users').where({ _id: openid }).update({
      data: {
        roomsCreated: _.inc(1),
        updatedAt: db.serverDate()
      }
    })

    return {
      code: 0,
      data: {
        roomId: addRes._id,
        roomCode,
        room
      }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
