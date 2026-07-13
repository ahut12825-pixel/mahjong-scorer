// 云函数：searchNearby - 搜索附近棋牌室/茶室（高德地图 Web 服务 API）
const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// ====== 高德地图 Key ======
// https://console.amap.com → 应用管理 → 创建应用 → 添加 Key（Web服务）
const AMAP_KEY = 'aa2db61be81626e317d926c3d48948f7'
// =========================

// ====== 搜索过滤关键词 ======
// 标题或分类中必须包含「包含词」之一，且不包含「排除词」
const INCLUDE_KEYWORDS = [
  '棋牌', '麻将', '牌室', '棋社', '牌桌',
  '茶楼', '茶室', '茶馆', '茶坊', '茶庄',
  '活动室', '俱乐部'
]
const EXCLUDE_KEYWORDS = [
  '咖啡', 'coffee', 'bar', '酒吧', '网吧', '网咖',
  '健身', 'gyms', '美容', '美发', 'spa', '足浴',
  '餐饮', '餐厅', '饭店', '酒店', '旅馆', '宾馆',
  '药店', '医院', '超市', '商场', '购物',
  'ktv', 'KTV', '夜总会', '洗浴', '桑拿', '按摩',
  '足疗', '推拿', '养生馆', '瑜伽', '舞蹈',
  '台球', '桌球', '桌游', '剧本杀', '密室', '私影', '影院'
]
// ================================

/**
 * 发起 HTTPS GET 请求并返回 JSON
 */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, res => {
      if (res.statusCode !== 200) {
        res.resume() // consume response to free memory
        reject(new Error(`HTTP ${res.statusCode}`))
        return
      }
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => {
        try {
          resolve(JSON.parse(data))
        } catch (e) {
          reject(new Error('JSON parse error: ' + data.substring(0, 200)))
        }
      })
    })
    req.on('error', reject)
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('请求超时')) })
  })
}

/**
 * 判断地点是否与棋牌/茶室相关
 */
function isRelevant(place) {
  const text = ((place.name || '') + (place.category || '')).toLowerCase()
  const included = INCLUDE_KEYWORDS.some(kw => text.includes(kw))
  const excluded = EXCLUDE_KEYWORDS.some(kw => text.includes(kw.toLowerCase()))
  return included && !excluded
}

exports.main = async (event) => {
  const { latitude, longitude, keyword, page } = event

  if (!latitude || !longitude) {
    return { code: 400, message: '缺少定位信息' }
  }
  if (!AMAP_KEY) {
    return { code: 500, message: 'AMAP_KEY 未配置' }
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return { code: 400, message: '坐标范围无效' }
  }

  // 多关键词并行搜索，覆盖棋牌室和茶室
  const searchKeywords = keyword ? [keyword] : ['棋牌室', '麻将馆', '茶室', '茶馆']
  const pageIndex = page || 1
  const radius = 3000 // 3 公里范围
  const pageSize = 25

  /**
   * 单次高德 POI 周边搜索
   */
  async function doSearch(queryWord) {
    const params = new URLSearchParams({
      key: AMAP_KEY,
      location: `${longitude},${latitude}`,
      keywords: queryWord,
      radius: String(radius),
      offset: String(pageSize),
      page: String(pageIndex),
      sortrule: 'distance',
      extensions: 'all'
    })
    const url = `https://restapi.amap.com/v3/place/around?${params.toString()}`
    return httpGet(url)
  }

  try {
    // 并行发起所有搜索请求
    const results = await Promise.all(searchKeywords.map(kw => doSearch(kw)))

    // 合并所有结果，按 id 去重
    const seenIds = new Set()
    const allPlaces = []
    for (const result of results) {
      if (result.status !== '1') continue
      for (const poi of (result.pois || [])) {
        if (seenIds.has(poi.id)) continue
        seenIds.add(poi.id)

        const dist = poi.distance ? parseInt(poi.distance) : 0
        const lat = poi.location ? parseFloat(poi.location.split(',')[1]) : 0
        const lng = poi.location ? parseFloat(poi.location.split(',')[0]) : 0
        const rating = poi.biz_ext && poi.biz_ext.rating ? parseFloat(poi.biz_ext.rating) : 0

        allPlaces.push({
          id: poi.id,
          name: poi.name,
          address: poi.address || '',
          phone: poi.tel || '',
          distance: dist,
          distanceText: dist >= 1000 ? (dist / 1000).toFixed(1) + 'km' : dist + 'm',
          latitude: lat,
          longitude: lng,
          rating: rating,
          category: poi.type || ''
        })
      }
    }

    // 过滤：只保留棋牌/茶室相关地点
    let places = allPlaces.filter(isRelevant)

    // 如果过滤后没有结果，放宽条件返回全部（排除明显无关场所）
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
