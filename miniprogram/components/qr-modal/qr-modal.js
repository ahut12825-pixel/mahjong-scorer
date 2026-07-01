// components/qr-modal/qr-modal.js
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
    qrUrl: ''
  },

  lifetimes: {
    attached() {
      this.generateQrData()
    }
  },

  methods: {
    generateQrData() {
      // 生成包含房间编号的分享信息
      const roomCode = this.properties.roomCode
      this.setData({
        qrUrl: `mahjong-scorer://room/${roomCode}`
      })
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

    // 转发给好友
    onShare() {
      // 触发页面的 onShareAppMessage
      this.triggerEvent('share')
    },

    // 关闭
    onClose() {
      this.triggerEvent('close')
    },

    preventBubble() {}
  }
})
