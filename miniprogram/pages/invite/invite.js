// pages/invite/invite.js
const cloud = require('../../utils/cloud')

Page({
  data: {
    roomId: '',
    roomCode: '',
    qrUrl: '',
    qrLoading: true,
    qrError: '',
    statusBarHeight: 20
  },

  onLoad(options) {
    const sysInfo = wx.getSystemInfoSync()
    this.setData({
      roomId: options.roomId || '',
      roomCode: options.roomCode || '',
      statusBarHeight: sysInfo.statusBarHeight || 20
    })
    // 生成真实小程序码
    this._loadQrCode()
  },

  async _loadQrCode() {
    const { roomCode } = this.data
    if (!roomCode) {
      this.setData({ qrLoading: false, qrError: '缺少房间号' })
      return
    }
    try {
      const res = await cloud.getInviteQR(roomCode)
      if (res.code === 0 && res.tempFileURL) {
        this.setData({ qrUrl: res.tempFileURL, qrLoading: false, qrError: '' })
      } else {
        console.warn('获取小程序码失败:', res.message)
        this.setData({ qrLoading: false, qrError: res.message || '生成失败' })
      }
    } catch (err) {
      console.error('获取小程序码异常:', err)
      this.setData({ qrLoading: false, qrError: err.message || '网络异常' })
    }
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
      imageUrl: '/images/app-icon.jpg'
    }
  }
})
