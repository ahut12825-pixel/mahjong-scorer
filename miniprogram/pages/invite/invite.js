// pages/invite/invite.js
Page({
  data: {
    roomId: '',
    roomCode: '',
    qrUrl: '/images/poster-qr.jpg',
    statusBarHeight: 20
  },

  onLoad(options) {
    const sysInfo = wx.getSystemInfoSync()
    this.setData({
      roomId: options.roomId || '',
      roomCode: options.roomCode || '',
      statusBarHeight: sysInfo.statusBarHeight || 20
    })
  },

  // 复制房间号
  onCopyCode() {
    wx.setClipboardData({
      data: this.data.roomCode,
      success: () => {
        wx.showToast({ title: '房间号已复制', icon: 'success' })
      }
    })
  },

  // 进入房间
  onEnterRoom() {
    const { roomId, roomCode } = this.data
    wx.redirectTo({
      url: `/pages/room/room?roomId=${roomId}&roomCode=${roomCode}`
    })
  },

  // 返回首页
  onGoBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({ url: '/pages/index/index' })
      }
    })
  },

  // 分享
  onShareAppMessage() {
    return {
      title: `来打牌！房间号 ${this.data.roomCode}`,
      path: `/pages/room/room?roomCode=${this.data.roomCode}`,
      imageUrl: '/images/app-icon.png'
    }
  }
})
