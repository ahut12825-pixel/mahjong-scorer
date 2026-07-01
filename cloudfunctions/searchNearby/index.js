// 云函数：searchNearby - 搜索附近棋牌室（腾讯地图 WebService API）
const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// ====== 腾讯地图 Key 和 SK ======
const MAP_KEY = 'N5VBZ-QFCKQ-C3I5R-BNT5Y-67UZZ-YRFVS'
const MAP_SK = 'WnzS9yjCLwuks6XGDORaPpj2OBHIa9kj'
// ================================

// ====== 搜索过滤关键词（可按需调整，也可迁移到数据库动态配置） ======
// 只有标题或分类中包含以下任一关键词的结果才会返回给客户端
const RELEVANT_KEYWORDS = [
  '棋牌', '麻将', '茶', '休闲', '娱乐', '俱乐部', '会所', '活动室', '棋', '牌'
]
// ================================================================

/**
 * 计算腾讯地图 API 签名
 * 签名算法：请求路径 + "?" + 参数按 key 字典序排列拼接为 key=value&key=value + SK，取 MD5
 */
function calcSig(path, params, sk) {
  const sortedKeys = Object.keys(params).sort()
  const parts = sortedKeys.map(k => `${k}=${params[k]}`)
  const raw = path + '?' + parts.join('&') + sk
  return crypto.createHash('md5').update(raw).digest('hex')
}

/**
 * 发起 HTTPS GET 请求并返回 JSON
 */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => {
        try {
          resolve(JSON.parse(data))
        } catch (e) {
          reject(new Error('JSON parse error: ' + data.substring(0, 200)))
        }
      })
    }).on('error', reject)
  })
}

/**
 * 判断地点是否与棋牌/茶室相关
 */
function isRelevant(place) {
  const text = (place.title || '') + (place.category || '')
  return RELEVANT_KEYWORDS.some(kw => text.includes(kw))
}

exports.main = async (event) => {
  const { latitude, longitude, keyword, page } = event

  if (!latitude || !longitude) {
    return { code: 400, message: '缺少定位信息' }
  }

  const searchKeyword = keyword || '棋牌'
  const pageIndex = page || 1
  const radius = 3000 // 3 公里范围

  // 构建请求参数
  const params = {
    boundary: `nearby(${latitude},${longitude},${radius})`,
    key: MAP_KEY,
    orderby: '_distance',
    page_index: String(pageIndex),
    page_size: '20',
    query: searchKeyword
  }

  // 签名使用原始值（腾讯服务端收到请求后 decode 再验签）
  const apiPath = '/ws/place/v1/search'
  const sig = calcSig(apiPath, params, MAP_SK)

  // URL 编码参数值，sig 是纯 hex 无需编码
  const queryStr = Object.keys(params)
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&') + `&sig=${sig}`
  const url = `https://apis.map.qq.com/ws/place/v1/search?${queryStr}`

  try {
    const result = await httpGet(url)

    if (result.status !== 0) {
      return { code: 500, message: result.message || '搜索失败', raw: result }
    }

    // 格式化并过滤结果（只保留棋牌/茶室相关地点）
    const allPlaces = (result.data || []).map(item => ({
      id: item.id,
      name: item.title,
      address: item.address,
      phone: item.tel || '',
      distance: item._distance || 0,
      latitude: item.location ? item.location.lat : 0,
      longitude: item.location ? item.location.lng : 0,
      rating: item.rating || 0,
      category: item.category || ''
    }))

    const places = allPlaces.filter(isRelevant)

    return {
      code: 0,
      data: {
        count: places.length,
        places
      }
    }
  } catch (err) {
    return { code: 500, message: err.message || '网络错误' }
  }
}
