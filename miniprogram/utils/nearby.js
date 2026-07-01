// utils/nearby.js - 附近棋牌室搜索逻辑（含缓存）

const cloud = require('./cloud')

const CACHE_KEY = 'nearby_cache'
const CACHE_TTL = 30 * 60 * 1000 // 30 分钟缓存有效期

/**
 * 读取缓存的搜索结果
 * @returns {object|null} { timestamp, places } 或 null
 */
function getCache() {
  try {
    const cached = wx.getStorageSync(CACHE_KEY)
    if (cached && cached.timestamp && (Date.now() - cached.timestamp < CACHE_TTL)) {
      return cached
    }
  } catch (e) { /* 缓存读取失败 */ }
  return null
}

/**
 * 写入搜索结果缓存
 * @param {Array} places - 地点列表
 */
function setCache(places) {
  try {
    wx.setStorageSync(CACHE_KEY, {
      timestamp: Date.now(),
      places: places
    })
  } catch (e) { /* 缓存写入失败不影响使用 */ }
}

/**
 * 清除搜索结果缓存
 */
function clearCache() {
  try {
    wx.removeStorageSync(CACHE_KEY)
  } catch (e) {}
}

/**
 * 请求定位并搜索附近棋牌室
 * @returns {Promise<Array>} 地点列表
 */
function searchNearby() {
  return new Promise((resolve, reject) => {
    wx.getLocation({
      type: 'wgs84',
      success: (locRes) => {
        cloud.searchNearby(locRes.latitude, locRes.longitude)
          .then(res => {
            if (res.code === 0) {
              const places = res.data.places || []
              setCache(places)
              resolve(places)
            } else {
              reject(new Error(res.message || '地图搜索失败'))
            }
          })
          .catch(err => {
            const msg = (err.errMsg || err.message || '')
            if (msg.includes('not exist') || msg.includes('not found')) {
              reject(new Error('搜索功能未部署'))
            } else {
              reject(new Error('搜索失败，请重试'))
            }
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
 * @param {string} phone - 电话号码
 */
function callPlace(phone) {
  if (phone) {
    wx.makePhoneCall({ phoneNumber: phone.replace(/[^0-9]/g, '') })
  }
}

/**
 * 导航到地点
 * @param {object} place - { lat, lng, name, addr }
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
  getCache,
  setCache,
  clearCache,
  searchNearby,
  callPlace,
  navToPlace
}
