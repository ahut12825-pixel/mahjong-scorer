// utils/adUtil.js - 统一广告管理模块
// 管理开屏广告（插屏实现）、Banner 广告、计分插屏广告

// ============ 广告位 ID（需在流量主后台创建后替换） ============
const AD_UNITS = {
  SPLASH: 'adunit-splash-placeholder',     // TODO: 替换为开屏插屏广告位 ID
  BANNER: 'adunit-banner-placeholder',     // TODO: 替换为房间页 Banner 广告位 ID
  INTERSTITIAL: 'adunit-interstitial-placeholder' // TODO: 替换为计分插屏广告位 ID
}

// ============ 插屏广告频率控制 ============
const SCORE_KEY = '_ad_score_count'
const MIN_INTERVAL = 5   // 最少 5 次计分后可能触发
const MAX_INTERVAL = 10  // 最多 10 次计分后必定触发

// ============ 内部状态 ============
let _splashAd = null
let _bannerAd = null
let _interstitialAd = null
let _bannerReady = false
let _interstitialReady = false
let _splashReady = false

// ============ 开屏广告（用插屏实现，首页加载时展示） ============

/**
 * 初始化并展示开屏广告
 * 在 index 页 onLoad 中调用，用户首次打开小程序时展示一次
 */
function showSplashAd() {
  if (!wx.createInterstitialAd) {
    console.warn('[Ad] 当前基础库不支持插屏广告')
    return
  }

  // 每次冷启动只展示一次（用内存标志控制）
  if (_splashReady) return

  if (!_splashAd) {
    _splashAd = wx.createInterstitialAd({ adUnitId: AD_UNITS.SPLASH })
    _splashAd.onError((err) => {
      console.warn('[SplashAd] 加载失败:', err.errMsg || err)
    })
  }

  _splashAd.show().catch(() => {
    // 首次 show 可能未加载完，先 load 再 show
    _splashAd.load().then(() => {
      _splashAd.show().catch(err => {
        console.warn('[SplashAd] 展示失败:', err.errMsg || err)
      })
    }).catch(err => {
      console.warn('[SplashAd] load 失败:', err.errMsg || err)
    })
  })

  _splashReady = true
}

// ============ Banner 广告（房间页底部） ============

/**
 * 初始化 Banner 广告
 * @param {object} page - 页面实例（this）
 * @param {object} options - 可选配置
 * @param {number} options.bottom - 距底部距离，默认 80px
 */
function initBannerAd(page, options = {}) {
  if (!wx.createBannerAd) {
    console.warn('[Ad] 当前基础库不支持 Banner 广告')
    return
  }

  // 先销毁旧实例，防止事件监听泄漏
  destroyBannerAd()

  const sysInfo = wx.getSystemInfoSync()
  const screenWidth = sysInfo.screenWidth || 375
  const bottom = options.bottom || 80

  _bannerAd = wx.createBannerAd({
    adUnitId: AD_UNITS.BANNER,
    style: {
      left: 0,
      top: 0,
      width: screenWidth
    }
  })

  _bannerAd.onResize((size) => {
    // Banner 尺寸调整后重新定位到页面底部
    _bannerAd.style.top = sysInfo.windowHeight - size.height - bottom
    _bannerAd.style.left = (screenWidth - size.width) / 2
  })

  _bannerAd.onError((err) => {
    console.warn('[BannerAd] 加载失败:', err.errMsg || err)
    page.setData({ showBanner: false })
  })

  _bannerAd.onClose(() => {
    console.log('[BannerAd] 用户关闭')
    page.setData({ showBanner: false })
  })

  // 定位到屏幕底部
  _bannerAd.style.top = sysInfo.windowHeight - 100 - bottom

  _bannerAd.show().catch(() => {
    _bannerAd.load().then(() => {
      _bannerAd.show().catch(err => {
        console.warn('[BannerAd] 展示失败:', err.errMsg || err)
        page.setData({ showBanner: false })
      })
    }).catch(err => {
      console.warn('[BannerAd] load 失败:', err.errMsg || err)
      page.setData({ showBanner: false })
    })
  })
}

/**
 * 销毁 Banner 广告（页面卸载时调用）
 */
function destroyBannerAd() {
  if (_bannerAd) {
    _bannerAd.destroy()
    _bannerAd = null
  }
}

// ============ 计分插屏广告 ============

/**
 * 获取下一次触发插屏广告所需的计分数（5~10 随机）
 */
function _getNextThreshold() {
  return MIN_INTERVAL + Math.floor(Math.random() * (MAX_INTERVAL - MIN_INTERVAL + 1))
}

/**
 * 获取当前计分数
 */
function _getScoreCount() {
  try {
    return wx.getStorageSync(SCORE_KEY) || 0
  } catch (e) {
    return 0
  }
}

/**
 * 设置计分数
 */
function _setScoreCount(count) {
  try {
    wx.setStorageSync(SCORE_KEY, count)
  } catch (e) {
    console.warn('[Ad] 存储计分失败:', e)
  }
}

/**
 * 初始化插屏广告实例（预加载）
 */
function _ensureInterstitial() {
  if (!wx.createInterstitialAd) return null

  if (!_interstitialAd) {
    _interstitialAd = wx.createInterstitialAd({ adUnitId: AD_UNITS.INTERSTITIAL })
    _interstitialAd.onError((err) => {
      console.warn('[Interstitial] 加载失败:', err.errMsg || err)
    })
    // 预加载
    _interstitialAd.load().catch(() => {})
  }
  return _interstitialAd
}

/**
 * 追踪一次计分并判断是否展示插屏广告
 * 在 onScoreDone 回调中调用
 */
function trackAndShowInterstitial() {
  let count = _getScoreCount() + 1

  // 读取阈值（首次使用时生成）
  let threshold = 0
  try {
    threshold = wx.getStorageSync('_ad_threshold') || 0
  } catch (e) {}

  if (threshold <= 0) {
    threshold = _getNextThreshold()
  }

  if (count >= threshold) {
    // 达到阈值，展示插屏广告
    count = 0
    threshold = _getNextThreshold()

    const ad = _ensureInterstitial()
    if (ad) {
      ad.show().catch(() => {
        // show 失败时先 load 再 show
        ad.load().then(() => {
          ad.show().catch(err => {
            console.warn('[Interstitial] 展示失败:', err.errMsg || err)
          })
        }).catch(() => {})
      })
    }
  }

  _setScoreCount(count)
  try {
    wx.setStorageSync('_ad_threshold', threshold)
  } catch (e) {}
}

/**
 * 重置计分计数器（房间结算时调用）
 */
function resetScoreCount() {
  _setScoreCount(0)
  try {
    wx.setStorageSync('_ad_threshold', _getNextThreshold())
  } catch (e) {}
}

// ============ 导出 ============
module.exports = {
  AD_UNITS,
  showSplashAd,
  initBannerAd,
  destroyBannerAd,
  trackAndShowInterstitial,
  resetScoreCount
}
