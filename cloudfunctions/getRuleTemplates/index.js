// 云函数：getRuleTemplates - 获取地方玩法模板列表
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  try {
    // 查询系统预设 + 用户自建模板
    const res = await db.collection('ruleTemplates')
      .where(_.or([
        { userId: 'system' },
        { userId: openid }
      ]))
      .orderBy('userId', 'asc')
      .orderBy('createdAt', 'asc')
      .limit(50)
      .get()

    return { code: 0, data: { templates: res.data } }
  } catch (err) {
    // 集合不存在时返回空列表（首次使用）
    if (err.errCode === -502005 || err.message?.includes('not exist')) {
      return { code: 0, data: { templates: [] } }
    }
    return { code: 500, message: err.message }
  }
}
