// 云函数：initRuleTemplates - 一次性初始化系统预设规则模板
// 部署后在云开发控制台手动触发一次即可
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const SYSTEM_TEMPLATES = [
  {
    userId: 'system',
    presetId: 'sc_mahjong',
    name: '四川麻将',
    quickScores: [10, 20, 50, 100],
    teaFund: { percentage: 0, upperLimit: 0 },
    description: '血战到底，一家胡了继续打',
    isDefault: true,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  },
  {
    userId: 'system',
    presetId: 'gj_mahjong',
    name: '国标麻将',
    quickScores: [1, 2, 4, 8],
    teaFund: { percentage: 0, upperLimit: 0 },
    description: '81番种，按番计分',
    isDefault: false,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  },
  {
    userId: 'system',
    presetId: 'gd_mahjong',
    name: '广东麻将',
    quickScores: [5, 10, 20, 50],
    teaFund: { percentage: 0, upperLimit: 0 },
    description: '推倒胡，鸡平胡',
    isDefault: false,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  },
  {
    userId: 'system',
    presetId: 'hn_mahjong',
    name: '湖南麻将',
    quickScores: [10, 20, 50, 100],
    teaFund: { percentage: 0, upperLimit: 0 },
    description: '转转麻将，可抓鸟',
    isDefault: false,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  },
  {
    userId: 'system',
    presetId: 'fj_mahjong',
    name: '福建麻将',
    quickScores: [5, 10, 20, 50],
    teaFund: { percentage: 0, upperLimit: 0 },
    description: '游金、金龙',
    isDefault: false,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  },
  {
    userId: 'system',
    presetId: 'custom',
    name: '自由玩法',
    quickScores: [10, 20, 50, 100],
    teaFund: { percentage: 0, upperLimit: 0 },
    description: '自定义规则',
    isDefault: false,
    createdAt: db.serverDate(),
    updatedAt: db.serverDate()
  }
]

exports.main = async () => {
  const results = []

  for (const tpl of SYSTEM_TEMPLATES) {
    // 检查是否已存在同 presetId 的系统模板，避免重复插入
    try {
      const existing = await db.collection('ruleTemplates')
        .where({ userId: 'system', presetId: tpl.presetId })
        .count()

      if (existing.total > 0) {
        results.push({ presetId: tpl.presetId, status: 'skipped', reason: 'already exists' })
        continue
      }
    } catch (err) {
      // 集合不存在，继续插入
    }

    try {
      const res = await db.collection('ruleTemplates').add({ data: tpl })
      results.push({ presetId: tpl.presetId, status: 'created', id: res._id })
    } catch (err) {
      results.push({ presetId: tpl.presetId, status: 'error', message: err.message })
    }
  }

  return {
    code: 0,
    data: {
      total: SYSTEM_TEMPLATES.length,
      results
    }
  }
}
