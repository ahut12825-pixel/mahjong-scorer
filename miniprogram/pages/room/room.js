// pages/room/room.js
const cloud = require('../../utils/cloud')
const adUtil = require('../../utils/adUtil')
const { createWatcher } = require('../../utils/watcher')
const db = cloud.getDb()

Page({
  data: {
    roomId: '',
    roomCode: '',
    roomData: null,
    members: [],
    scoreLogs: [],
    myOpenId: '',
    myInfo: null,
    showBanner: true,
    showScoreModal: false,
    showQrModal: false,
    showSettings: false,
    targetMember: null,
    loading: true,
    editingNickname: false,
    newNickname: '',
    nicknameFocus: false,
    soundEnabled: true,
    statusBarHeight: 20
  },

  _roomWatcher: null,
  _logWatcher: null,

  onLoad(options) {
    let { roomId, roomCode } = options
    // 支持 wxacode.getUnlimited 扫码：scene 参数携带 roomCode
    if (!roomCode && options.scene) {
      try {
        const sceneStr = decodeURIComponent(options.scene)
        const match = sceneStr.match(/roomCode=(\w+)/)
        if (match) roomCode = match[1]
      } catch (e) {
        console.error('scene 解析失败:', e)
      }
    }
    const myOpenId = getApp().globalData.openid || ''
    const sysInfo = wx.getSystemInfoSync()
    this.setData({ roomId, roomCode, myOpenId, statusBarHeight: sysInfo.statusBarHeight || 20 })

    if (roomId) {
      this.initRoom(roomId)
    } else if (roomCode) {
      this.joinByCode(roomCode)
    } else {
      wx.showToast({ title: '参数错误', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1500)
    }
  },

  onUnload() {
    this.closeWatchers()
    adUtil.destroyBannerAd()
  },

  // 初始化房间（房主创建后进入）
  initRoom(roomId) {
    this.setData({ loading: true })
    // 先拉一次房间数据
    db.collection('rooms').doc(roomId).get().then(res => {
      const room = res.data
      this.setData({
        roomData: room,
        roomCode: room.roomCode,
        members: room.members || [],
        loading: false
      })
      this.setMyInfo(room.members)
      this.startRoomWatch(roomId)
      this.startLogWatch(roomId)
      // 初始化底部 Banner 广告
      adUtil.initBannerAd(this, { bottom: 20 })
    }).catch(err => {
      console.error('获取房间失败', err)
      wx.showToast({ title: '房间不存在', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1500)
    })
  },

  // 通过 roomCode 加入房间
  joinByCode(roomCode) {
    this.setData({ loading: true })
    cloud.joinRoom(roomCode).then(res => {
      if (res.code === 0) {
        const roomId = res.data.roomId
        this.setData({ roomId })
        this.initRoom(roomId)
      } else {
        wx.showToast({ title: res.message || '加入失败', icon: 'none' })
        setTimeout(() => wx.navigateBack(), 1500)
      }
    }).catch(err => {
      console.error('加入房间失败', err)
      wx.showToast({ title: err.message || '加入失败', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1500)
    })
  },

  // 设置自己的信息
  setMyInfo(members) {
    const myOpenId = this.data.myOpenId
    const me = members.find(m => m.userId === myOpenId)
    if (me) {
      this.setData({ myInfo: me })
    }
  },

  // 实时监听房间数据（使用 watcher 通用模块）
  startRoomWatch(roomId) {
    if (this._roomWatcher) {
      this._roomWatcher.close()
      this._roomWatcher = null
    }
    this._roomWatcher = createWatcher({
      collection: 'rooms',
      where: { _id: roomId },
      label: 'RoomWatch',
      onChange: (snapshot) => {
        if (snapshot.docs.length > 0) {
          const room = snapshot.docs[0]
          if (room) {
            this.setData({
              roomData: room,
              members: room.members || [],
              loading: false
            })
            this.setMyInfo(room.members)
            this._refreshLogNicknames()
          }
        }
      }
    })
  },

  // 实时监听计分日志（使用 watcher 通用模块）
  startLogWatch(roomId) {
    if (this._logWatcher) {
      this._logWatcher.close()
      this._logWatcher = null
    }
    this._logWatcher = createWatcher({
      collection: 'scoreLogs',
      where: { roomId },
      orderByField: 'createdAt',
      orderByDir: 'desc',
      limit: 50,
      label: 'LogWatch',
      onChange: (snapshot) => {
        this.setData({ scoreLogs: snapshot.docs || [] })
        this._refreshLogNicknames()
      }
    })
  },

  closeWatchers() {
    if (this._roomWatcher) {
      this._roomWatcher.close()
      this._roomWatcher = null
    }
    if (this._logWatcher) {
      this._logWatcher.close()
      this._logWatcher = null
    }
  },

  // 点击其他成员头像 → 计分
  onMemberTap(e) {
    const member = e.currentTarget.dataset.member
    if (member.userId === this.data.myOpenId) {
      // 点击自己 → 显示设置菜单
      this.setData({ showSettings: true })
      return
    }
    this.setData({
      targetMember: member,
      showScoreModal: true
    })
  },

  // 关闭计分弹窗
  onCloseScoreModal() {
    this.setData({ showScoreModal: false, targetMember: null })
  },

  // 计分完成回调
  onScoreDone() {
    this.setData({ showScoreModal: false, targetMember: null })
    // 实时监听会自动更新数据，无需手动刷新
    // 追踪计分数，达到 5~10 次时展示插屏广告
    adUtil.trackAndShowInterstitial()
  },

  // 显示二维码分享
  onShowQr() {
    this.setData({ showQrModal: true })
  },

  onCloseQrModal() {
    this.setData({ showQrModal: false })
  },

  // 关闭合规横幅
  onCloseBanner() {
    this.setData({ showBanner: false })
  },

  // 设置菜单操作
  onCloseSettings() {
    this.setData({ showSettings: false })
  },

  onToggleSound() {
    this.setData({ soundEnabled: !this.data.soundEnabled })
    wx.showToast({
      title: this.data.soundEnabled ? '音效已开启' : '音效已关闭',
      icon: 'none'
    })
  },

  // 显示设置面板
  onShowSettings() {
    this.setData({ showSettings: true })
  },

  // 复制房间号
  onCopyRoomCode() {
    wx.setClipboardData({
      data: this.data.roomCode,
      success: () => {
        wx.showToast({ title: '房间号已复制', icon: 'success' })
      }
    })
  },

  // 切换播报状态
  onToggleBroadcast() {
    this.setData({ soundEnabled: !this.data.soundEnabled })
    wx.showToast({
      title: this.data.soundEnabled ? '播报已开启' : '播报已关闭',
      icon: 'none'
    })
  },

  onEditNickname() {
    const myInfo = this.data.myInfo
    // 先确保 focus 为 false，渲染 input 元素后，延迟再触发 focus
    this.setData({
      editingNickname: true,
      newNickname: myInfo ? myInfo.nickname : '',
      nicknameFocus: false
    })
    // 等 DOM 渲染完成后再聚焦，300ms 确保各机型都能弹出键盘
    setTimeout(() => {
      this.setData({ nicknameFocus: true })
    }, 300)
  },

  onNicknameInput(e) {
    this.setData({ newNickname: e.detail.value })
  },

  async onNicknameConfirm() {
    const nickname = this.data.newNickname.trim()
    if (!nickname) {
      wx.showToast({ title: '昵称不能为空', icon: 'none' })
      return
    }

    // 先更新本地数据，页面立即响应
    const members = this.data.members.map(m => {
      if (m.userId === this.data.myOpenId) {
        return { ...m, nickname }
      }
      return m
    })
    const myInfo = { ...this.data.myInfo, nickname }

    this.setData({ members, myInfo, editingNickname: false, showSettings: false, nicknameFocus: false })
    wx.showToast({ title: '昵称已修改', icon: 'success' })

    // 立即刷新流水记录中的昵称（本地先更新，不等云函数返回）
    this._refreshLogNicknames()

    // 通过云函数持久化昵称（更新 users 表 + 自动同步所有活跃房间）
    try {
      await cloud.updateNickname(nickname)
      // 同步更新 globalData
      const app = getApp()
      if (app.globalData.userInfo) {
        app.globalData.userInfo.nickname = nickname
      }
    } catch (err) {
      console.error('昵称更新失败:', err)
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
    }
  },

  // 用当前成员列表的最新昵称刷新流水记录显示
  _refreshLogNicknames() {
    const logs = this.data.scoreLogs
    if (!logs || logs.length === 0) return
    const members = this.data.members || []
    const nicknameMap = {}
    members.forEach(m => {
      nicknameMap[m.userId] = m.nickname
    })
    const updated = logs.map(log => {
      const fromNick = nicknameMap[log.fromUser.userId]
      const toNick = nicknameMap[log.toUser.userId]
      if (fromNick !== undefined || toNick !== undefined) {
        return {
          ...log,
          fromUser: { ...log.fromUser, nickname: fromNick || log.fromUser.nickname },
          toUser: { ...log.toUser, nickname: toNick || log.toUser.nickname }
        }
      }
      return log
    })
    this.setData({ scoreLogs: updated })
  },

  onExitRoom() {
    const myInfo = this.data.myInfo
    if (myInfo && myInfo.score !== 0) {
      wx.showModal({
        title: '无法退出',
        content: '请先结算归零后再退出房间',
        showCancel: false
      })
      return
    }
    wx.showModal({
      title: '退出房间',
      content: '确定要退出当前房间吗？',
      success: (res) => {
        if (res.confirm) {
          this.closeWatchers()
          wx.navigateBack()
        }
      }
    })
  },

  // 结束房间（归档）
  onCloseRoom() {
    wx.showModal({
      title: '结束房间',
      content: '结束后房间将归档，数据保留在战绩历史中。确定结束吗？',
      confirmText: '确定结束',
      confirmColor: '#e65100',
      success: (res) => {
        if (res.confirm) {
          cloud.closeRoom(this.data.roomId).then(() => {
            wx.showToast({ title: '房间已结束', icon: 'success' })
            this.closeWatchers()
            setTimeout(() => wx.navigateBack(), 1500)
          }).catch(err => {
            wx.showToast({ title: err.message || '操作失败', icon: 'none' })
          })
        }
      }
    })
  },

  // 结算归零
  onSettle() {
    wx.showModal({
      title: '结算归零',
      content: '确定要将所有人分数归零吗？',
      success: (res) => {
        if (res.confirm) {
          cloud.settleRoom(this.data.roomId).then(() => {
            wx.showToast({ title: '已结算', icon: 'success' })
            adUtil.resetScoreCount()
          }).catch(err => {
            wx.showToast({ title: err.message || '结算失败', icon: 'none' })
          })
        }
      }
    })
  },

  // 分享
  onShareAppMessage() {
    return {
      title: `来打牌！房间号 ${this.data.roomCode}`,
      path: `/pages/room/room?roomCode=${this.data.roomCode}`
    }
  },

  // 底部 Tab 操作
  onExpense() {
    wx.showToast({ title: '支出功能开发中', icon: 'none' })
  },

  onCustomerService() {
    wx.showToast({ title: '客服功能开发中', icon: 'none' })
  },

  onMyProfile() {
    wx.navigateTo({ url: '/pages/profile/profile' })
  }
})
