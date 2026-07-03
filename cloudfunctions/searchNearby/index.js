// 云函数：searchNearby - 搜索附近棋牌室（腾讯地图 WebService API）
const cloud = require('wx-server-sdk')
const crypto = require('crypto')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// ====== 腾讯地图 Key 和 SK ======
const MAP_KEY = 'N5VBZ-QFCKQ-C3I5R-BNT5Y-67UZZ-YRFVS'
const MAP_SK = 'WnzS9yjCLwuks6XGDORaPpj2OBHIa9kj'
// ================================

// ====== 搜索过滤关键词 ======
// 标题或分类中必须包含「包含词」之一，且不包含「排除词」
const INCLUDE_KEYWORDS = [
  '棋牌', '麻将', '牌室', '棋社', '活动室',
  '俱乐部', '会所', '休闲', '娱乐', '牌', '棋',
  '茶楼', '茶室', '茶馆', '室', '馆', '厅'
]
// 包含上述关键词但同时命中排除词的地点将被过滤掉（咖啡店、酒吧、健身房等）
const EXCLUDE_KEYWORDS = [
  '咖啡', 'coffee', 'bar', '酒吧', '网吧', '网咖',
  '健身', 'gyms', '美容', '美发', 'spa', '足浴',
  '餐饮', '餐厅', '饭店', '酒店', '旅馆', '宾馆',
  '药店', '医院', '超市', '商场', '购物'
]
// ================================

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
 * 判断地点是否与棋牌/茶室相关（包含关键词且不命中排除词）
 */
function isRelevant(place) {
  const text = ((place.title || '') + (place.category || '')).toLowerCase()
  const included = INCLUDE_KEYWORDS.some(kw => text.includes(kw))
  const excluded = EXCLUDE_KEYWORDS.some(kw => text.includes(kw.toLowerCase()))
  return included && !excluded
}

exports.main = async (event) => {
  const { latitude, longitude, keyword, page } = event

  if (!latitude || !longitude) {
    return { code: 400, message: '缺少定位信息' }
  }

  // 支持多关键词并行搜索，提高覆盖率
  const searchKeywords = keyword ? [keyword] : ['棋牌室', '麻将馆']
  const pageIndex = page || 1
  const radius = 3000 // 3 公里范围
  const apiPath = '/ws/place/v1/search'

  /**
   * 单次搜索请求
   */
  async function doSearch(queryWord) {
    const params = {
      boundary: `nearby(${latitude},${longitude},${radius})`,
      key: MAP_KEY,
      orderby: '_distance',
      page_index: String(pageIndex),
      page_size: '20',
      query: queryWord
    }
    const sig = calcSig(apiPath, params, MAP_SK)
    const queryStr = Object.keys(params)
      .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
      .join('&') + `&sig=${sig}`
    const url = `https://apis.map.qq.com/ws/place/v1/search?${queryStr}`
    return httpGet(url)
  }

  try {
    // 并行发起所有搜索请求
    const results = await Promise.all(searchKeywords.map(kw => doSearch(kw)))

    // 合并所有结果，按 id 去重
    const seenIds = new Set()
    const allPlaces = []
    for (const result of results) {
      if (result.status !== 0) continue
      for (const item of (result.data || [])) {
        if (seenIds.has(item.id)) continue
        seenIds.add(item.id)
        allPlaces.push({
          id: item.id,
          name: item.title,
          address: item.address,
          phone: item.tel || '',
          distance: item._distance || 0,
          distanceText: (item._distance || 0) >= 1000
            ? ((item._distance || 0) / 1000).toFixed(1) + 'km'
            : (item._distance || 0) + 'm',
          latitude: item.location ? item.location.lat : 0,
          longitude: item.location ? item.location.lng : 0,
          rating: item.rating || 0,
          category: item.category || ''
        })
      }
    }

    // 过滤：只保留棋牌/麻将相关地点，排除咖啡店、酒吧等
    let places = allPlaces.filter(isRelevant)

    // 如果过滤后没有结果，放宽条件返回全部（至少排除明显的非棋牌场所）
    if (places.length === 0 && allPlaces.length > 0) {
      places = allPlaces.filter(p => {
        const text = ((p.name || '') + (p.category || '')).toLowerCase()
        const excluded = EXCLUDE_KEYWORDS.some(kw => text.includes(kw.toLowerCase()))
        return !excluded
      })
    }

    // 按距离升序排列
    places.sort((a, b) => a.distance - b.distance)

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
