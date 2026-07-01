// utils/watcher.js - 数据库实时监听通用模块（指数退避重连）

const MAX_RETRIES = 5
const BASE_DELAY = 3000
const MAX_DELAY = 30000

/**
 * 创建一个带自动重连的数据库 watcher
 *
 * @param {object} options
 * @param {string} options.collection - 集合名称
 * @param {object} options.where - 查询条件
 * @param {string} [options.orderByField] - 排序字段（可选）
 * @param {string} [options.orderByDir] - 排序方向，默认 'desc'
 * @param {number} [options.limit] - 返回条数限制（可选）
 * @param {Function} options.onChange - 数据变更回调 (snapshot) => void
 * @param {Function} [options.onError] - 错误回调 (err) => void
 * @param {string} [options.label] - 日志前缀标签
 * @returns {object} watcher 控制器 { close }
 */
function createWatcher(options) {
  const {
    collection,
    where,
    orderByField,
    orderByDir = 'desc',
    limit,
    onChange,
    onError,
    label = 'Watcher'
  } = options

  const db = wx.cloud.database()
  let watcher = null
  let closed = false
  let retryCount = 0
  let reconnectTimer = null

  function start() {
    closeWatcher()
    closed = false
    console.log(`[${label}] 开始监听 ${collection}`)

    let query = db.collection(collection).where(where)
    if (orderByField) {
      query = query.orderBy(orderByField, orderByDir)
    }
    if (limit) {
      query = query.limit(limit)
    }

    watcher = query.watch({
      onChange: (snapshot) => {
        // 连接成功后重置重试计数
        retryCount = 0
        console.log(`[${label}] 收到变更, type:`, snapshot.type, 'docs:', snapshot.docs.length)
        if (onChange) onChange(snapshot)
      },
      onError: (err) => {
        console.error(`[${label}] 监听错误:`, err)
        // 先关闭旧 watcher 释放底层连接
        closeWatcher()

        // 仅在非主动关闭时重连
        if (!closed && retryCount < MAX_RETRIES) {
          const delay = Math.min(BASE_DELAY * Math.pow(2, retryCount), MAX_DELAY)
          retryCount++
          console.log(`[${label}] ${delay}ms 后第 ${retryCount} 次重连...`)
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null
            if (!closed) start()
          }, delay)
        } else if (retryCount >= MAX_RETRIES) {
          console.warn(`[${label}] 已达最大重试次数，停止重连`)
        }

        if (onError) onError(err)
      }
    })
  }

  function closeWatcher() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    if (watcher) {
      try { watcher.close() } catch (e) {}
      watcher = null
    }
  }

  function close() {
    closed = true
    closeWatcher()
    retryCount = 0
  }

  // 启动监听
  start()

  return { close }
}

module.exports = {
  createWatcher
}
