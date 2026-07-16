// app.js
App({
  onLaunch() {
    // 隐私授权：当调用 chooseAvatar / chooseImage / getLocation 等隐私 API 时
    // 弹出全局隐私协议弹窗，用户同意后才放行
    wx.onNeedPrivacyAuthorization((resolve, eventInfo) => {
      console.log('[privacy] 需要隐私授权:', eventInfo)
      // 优先从当前页面的 WXML 中查找（room/profile 页面内直接放置的组件）
      const pages = getCurrentPages()
      const curPage = pages[pages.length - 1]
      let popup = curPage ? curPage.selectComponent('#privacyPopup') : null
      // 兜底：从 app.wxml 全局组件查找
      if (!popup) popup = this._privacyPopup
      if (popup && popup.openPrivacy) {
        popup.openPrivacy(resolve)
      } else {
        console.warn('[privacy] 弹窗组件未就绪，自动同意')
        resolve({ buttonId: '', event: 'agree' })
      }
    })

    // 初始化云开发环境
    if (!wx.cloud) {
      console.error('请使用 2.2.3 以上的基础库以使用云能力')
    } else {
      wx.cloud.init({
        // env 参数说明：
        // env 参数决定接下来小程序发起的云开发调用（wx.cloud.xxx）会默认请求到哪个云环境的资源
        // 此处请填入环境 ID, 环境 ID 可打开云控制台查看
        // 如不填则使用默认环境（第一个创建的环境）
        env: 'cloud1-d2ggvoxqwe32399e9', // 替换为你的云开发环境 ID
        traceUser: true
      })
    }

  },

  /**
   * 注册 openid 就绪回调（已就绪时立即执行）
   * 用于扫码/分享卡片直接进入房间等页面，在 openid 未就绪时延迟执行身份识别
   */
  onOpenidReady(cb) {
    if (this.globalData.openidReady) {
      cb(this.globalData.openid)
    } else {
      this.globalData._openidCallbacks.push(cb)
    }
  },

  /**
   * 标记 openid 已就绪并触发所有等待中的回调（由 index.js initUser 调用）
   */
  resolveOpenid(openid) {
    this.globalData.openid = openid
    this.globalData.openidReady = true
    const cbs = this.globalData._openidCallbacks
    this.globalData._openidCallbacks = []
    cbs.forEach(fn => {
      try { fn(openid) } catch (e) { console.error('openid callback error:', e) }
    })
  },

  globalData: {
    userInfo: null,
    openid: null,
    openidReady: false,
    _openidCallbacks: []
  }
})
