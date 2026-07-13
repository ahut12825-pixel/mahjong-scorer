// 云函数：keepAlive - 定时预热，保持云函数容器活跃
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event, context) => {
  // 调用其他云函数保持容器活跃（不处理返回结果）
  const targets = ['appInit', 'roomService', 'userService', 'recordScore']

  await Promise.allSettled(
    targets.map(name =>
      cloud.callFunction({ name, data: { action: 'ping' } }).catch(() => {})
    )
  )

  return { ok: true, warmed: targets.length }
}
