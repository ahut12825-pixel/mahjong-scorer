// components/qr-modal/qr-modal.js
const cloud = require('../../utils/cloud')

Component({
  properties: {
    visible: {
      type: Boolean,
      value: false
    },
    roomCode: {
      type: String,
      value: ''
    },
    roomId: {
      type: String,
      value: ''
    }
  },

  data: {
    qrUrl: '',
    qrLoading: true,
    qrError: ''
  },

  lifetimes: {
    attached() {
      this._loadQr()
    }
  },

  methods: {
    async _loadQr() {
      const roomCode = this.properties.roomCode
      if (!roomCode) {
        this.setData({ qrLoading: false, qrError: '缺少房间号' })
        return
      }
      // 缓存读取
      const cacheKey = `inviteQr_${roomCode}`
      const cached = wx.getStorageSync(cacheKey)
      if (cached) {
        this.setData({ qrUrl: cached, qrLoading: false, qrError: '' })
        return
      }
      this.setData({ qrLoading: true })
      try {
        const res = await cloud.getInviteQR(roomCode)
        if (res.code === 0 && res.tempFileURL) {
          wx.setStorageSync(cacheKey, res.tempFileURL)
          this.setData({ qrUrl: res.tempFileURL, qrLoading: false, qrError: '' })
        } else {
          this.setData({ qrLoading: false, qrError: res.message || '生成失败' })
        }
      } catch (err) {
        console.error('获取小程序码异常:', err)
        this.setData({ qrLoading: false, qrError: '网络异常' })
      }
    },

    // 复制房间号
    onCopyCode() {
      wx.setClipboardData({
        data: this.properties.roomCode,
        success: () => {
          wx.showToast({ title: '房间号已复制', icon: 'success' })
        }
      })
    },

    // 关闭
    onClose() {
      this.triggerEvent('close')
    },

    preventBubble() {}
  }
})
