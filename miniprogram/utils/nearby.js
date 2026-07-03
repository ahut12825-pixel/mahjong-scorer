// utils/nearby.js - 附近棋牌室搜索逻辑（通过云函数代理，API Key 不暴露在客户端）

/**
 * 搜索附近棋牌室
 * 通过 searchNearby 云函数调用腾讯地图 API，避免客户端暴露 API Key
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

        wx.cloud.callFunction({
          name: 'searchNearby',
          data: { latitude: useLat, longitude: useLng }
        }).then(res => {
          const result = res.result
          if (result && result.code === 0) {
            resolve(result.data.places || [])
          } else {
            reject(new Error((result && result.message) || '搜索失败'))
          }
        }).catch(err => {
          console.error('[Nearby] 云函数调用失败:', err)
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
