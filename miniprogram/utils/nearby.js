// utils/nearby.js - 附近棋牌室搜索逻辑（高德地图 API）

// ====== 高德地图 Web 服务 Key ======
// 请替换为你自己的 Key：https://console.amap.com → 应用管理 → 创建应用 → 添加 Key（服务平台选 Web服务）
const AMAP_KEY = 'aa2db61be81626e317d926c3d48948f7'
// ====================================

const SEARCH_KEYWORDS = ['棋牌室', '麻将馆', '棋牌']
const RADIUS = 3000 // 搜索半径 3 公里
const PAGE_SIZE = 25

// 排除关键词（过滤咖啡店、酒吧等非棋牌场所）
const EXCLUDE_KEYWORDS = [
  '咖啡', 'coffee', '酒吧', '网吧', '网咖',
  '健身', '美容', '美发', 'spa', '足浴',
  '餐饮', '餐厅', '饭店', '酒店', '旅馆', '宾馆',
  '药店', '医院', '超市', '商场',
  '台球', '桌球', 'ps5', 'ps4', '桌游', '剧本杀', '密室',
  '私影', '影院', '电影', 'ktv', '卡拉ok',
  '茶业', '茶叶', '茗茶', '奶茶'
]

// 必须包含的正向关键词
const INCLUDE_KEYWORDS = ['棋牌', '麻将', '牌室', '棋社', '牌馆']

/**
 * 判断地点是否相关：必须包含正向关键词，且不命中排除词
 */
function isRelevant(poi) {
  const text = ((poi.name || '') + (poi.type || '')).toLowerCase()
  const included = INCLUDE_KEYWORDS.some(kw => text.includes(kw))
  const excluded = EXCLUDE_KEYWORDS.some(kw => text.includes(kw.toLowerCase()))
  return included && !excluded
}

/**
 * 单次高德 POI 搜索
 */
function amapSearch(keyword, lat, lng, page) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: 'https://restapi.amap.com/v3/place/around',
      data: {
        key: AMAP_KEY,
        location: `${lng},${lat}`,
        keywords: keyword,
        radius: RADIUS,
        offset: PAGE_SIZE,
        page: page || 1,
        sortrule: 'distance',
        extensions: 'all'
      },
      success: (res) => {
        if (res.data && res.data.status === '1') {
          resolve(res.data.pois || [])
        } else {
          resolve([])
        }
      },
      fail: () => resolve([])
    })
  })
}

/**
 * 多关键词并行搜索 + 去重 + 过滤
 */
function searchNearby(lat, lng) {
  return new Promise((resolve, reject) => {
    wx.getLocation({
      type: 'gcj02',
      altitude: false,
      highAccuracyExpireTime: 3000,
      success: (locRes) => {
        const useLat = lat || locRes.latitude
        const useLng = lng || locRes.longitude
        console.log('[Nearby] 定位坐标:', useLat, useLng)

        Promise.all(SEARCH_KEYWORDS.map(kw => amapSearch(kw, useLat, useLng, 1)))
          .then(results => {
            // 合并去重
            const seenIds = new Set()
            const allPois = []
            for (const pois of results) {
              for (const poi of pois) {
                if (seenIds.has(poi.id)) continue
                seenIds.add(poi.id)
                allPois.push(poi)
              }
            }

            // 过滤 + 格式化
            const places = allPois
              .filter(isRelevant)
              .map(poi => {
                const dist = poi.distance ? parseInt(poi.distance) : 0
                return {
                id: poi.id,
                name: poi.name,
                address: poi.address || '',
                phone: poi.tel || '',
                distance: dist,
                distanceText: dist >= 1000 ? (dist / 1000).toFixed(1) + 'km' : dist + 'm',
                latitude: poi.location ? parseFloat(poi.location.split(',')[1]) : 0,
                longitude: poi.location ? parseFloat(poi.location.split(',')[0]) : 0,
                rating: poi.biz_ext && poi.biz_ext.rating ? parseFloat(poi.biz_ext.rating) : 0,
                category: poi.type || ''
              }
              })
              .sort((a, b) => a.distance - b.distance)

            resolve(places)
          })
          .catch(err => {
            reject(new Error('搜索失败，请重试'))
          })
      },
      fail: (err) => {
        if (err.errMsg && err.errMsg.indexOf('auth deny') >= 0) {
          const authErr = new Error('需要定位权限')
          authErr.isAuthError = true
          reject(authErr)
        } else {
          reject(new Error('无法获取位置'))
        }
      }
    })
  })
}

/**
 * 拨打地点电话
 */
function callPlace(phone) {
  if (phone) {
    wx.makePhoneCall({ phoneNumber: phone.replace(/[^0-9]/g, '') })
  }
}

/**
 * 导航到地点
 */
function navToPlace(place) {
  wx.openLocation({
    latitude: place.lat,
    longitude: place.lng,
    name: place.name,
    address: place.addr,
    scale: 18
  })
}

module.exports = {
  searchNearby,
  callPlace,
  navToPlace
}
