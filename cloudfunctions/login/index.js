// 云函数：login - 用户登录/注册
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID

  try {
    // 查询用户是否已存在
    const userRes = await db.collection('users').where({ _id: openid }).get()

    if (userRes.data.length > 0) {
      // 用户已存在，检查每日活跃
      const user = userRes.data[0]
      const today = new Date().toISOString().slice(0, 10) // "YYYY-MM-DD"
      const _ = db.command
      if (user.lastActiveDate !== today) {
        await db.collection('users').where({ _id: openid }).update({
          data: {
            activeDays: _.inc(1),
            lastActiveDate: today,
            updatedAt: db.serverDate()
          }
        })
        user.activeDays = (user.activeDays || 0) + 1
        user.lastActiveDate = today
      }
      return {
        code: 0,
        data: user
      }
    }

    // 新用户，创建用户记录
    const today = new Date().toISOString().slice(0, 10)
    const newUser = {
      _id: openid,
      nickname: '微信用户',
      avatarUrl: '',
      totalScore: 0,
      wins: 0,
      losses: 0,
      games: 0,
      globalRank: 0,
      winStreak: 0,
      roomsCreated: 0,
      activeDays: 1,
      lastActiveDate: today,
      achievements: [],
      createdAt: db.serverDate()
    }

    await db.collection('users').add({ data: newUser })

    return {
      code: 0,
      data: newUser
    }
  } catch (err) {
    return { code: 500, message: err.message }
  }
}
