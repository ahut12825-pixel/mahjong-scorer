// components/privacy-popup/privacy-popup.js
Component({
  data: {
    show: false
  },

  lifetimes: {
    attached() {
      // 注册到全局，供 app.js 的 onNeedPrivacyAuthorization 回调调用
      const app = getApp()
      if (app) app._privacyPopup = this
    },
    detached() {
      const app = getApp()
      if (app && app._privacyPopup === this) app._privacyPopup = null
    }
  },

  methods: {
    // 由 app.js 的 onNeedPrivacyAuthorization 回调触发
    openPrivacy(resolve) {
      this._resolve = resolve
      this.setData({ show: true })
    },

    onAgree() {
      this.setData({ show: false })
      if (this._resolve) {
        this._resolve({ buttonId: 'privacy-agree-btn', event: 'agree' })
        this._resolve = null
      }
    },

    onDisagree() {
      this.setData({ show: false })
      if (this._resolve) {
        this._resolve({ buttonId: 'privacy-disagree-btn', event: 'disagree' })
        this._resolve = null
      }
    },

    onViewPrivacy() {
      // 打开隐私协议页面（在 mp.weixin.qq.com 配置的隐私政策）
      wx.openPrivacyContract({
        fail: () => {
          wx.showToast({ title: '无法打开隐私协议', icon: 'none' })
        }
      })
    },

    preventBubble() {}
  }
})
