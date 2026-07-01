// 云函数：saveRuleTemplate - 保存/更新用户自定义玩法模板
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  const { templateId, name, quickScores, teaFund, description } = event

  // 参数校验
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return { code: 400, message: '模板名称不能为空' }
  }
  if (!quickScores || !Array.isArray(quickScores) || quickScores.length === 0) {
    return { code: 400, message: '快捷分数不能为空' }
  }

  const trimmedName = name.trim().substring(0, 20)
  const templateData = {
    userId: openid,
    name: trimmedName,
    quickScores: quickScores.map(s => Math.max(1, Math.min(10000, Math.round(s)))),
    teaFund: teaFund || { percentage: 0, upperLimit: 0 },
    description: (description || '').substring(0, 100),
    isDefault: false,
    updatedAt: db.serverDate()
  }

  try {
    if (templateId) {
      // 更新已有模板（只能更新自己的）
      const existing = await db.collection('ruleTemplates').doc(templateId).get()
      if (existing.data.userId !== openid) {
        return { code: 422, message: '无权修改此模板' }
      }
      await db.collection('ruleTemplates').doc(templateId).update({
        data: templateData
      })
      return { code: 0, data: { templateId } }
    } else {
      // 新建模板
      templateData.createdAt = db.serverDate()
      const addRes = await db.collection('ruleTemplates').add({
        data: templateData
      })
      return { code: 0, data: { templateId: addRes._id } }
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
