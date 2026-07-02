// pages/index/index.js
const cloud = require('../../utils/cloud')
const adUtil = require('../../utils/adUtil')
const db = wx.cloud.database()

Page({
  data: {
    nickname: '',
    avatarUrl: '',
    friendRank: '-',
    globalRank: '-',
    totalScore: 0,
    wins: 0,
    losses: 0,
    winRate: '0.00',
    activeRooms: [],
    historyList: [],
    historyLoaded: false,
    loading: false,
    showProfile: false,
    showRoomPicker: false,
    pickerRooms: [],
    // 归档通知 & 结算报告
    archiveNotify: false,
    archiveRooms: [],
    showSettlement: false,
    settlementRoom: null,
    showSettlementList: false,
    // 新增：时间和问候
    currentTime: '--:--',
    currentSeconds: '--',
    currentDate: '',
    greeting: '',
    statusBarHeight: 20
  },

  _timer: null,
  _lastMinute: -1,

  onLoad() {
    // 获取状态栏高度（自定义导航栏需要）
    const sysInfo = wx.getSystemInfoSync()
    this.setData({ statusBarHeight: sysInfo.statusBarHeight || 20 })
    this.updateTime()
    this.initUser()
    // 冷启动展示开屏广告（插屏实现，仅首次展示一次）
    adUtil.showSplashAd()
  },

  async onShow() {
    // 每次显示时刷新统计数据和时间
    this.updateTime()
    this.startClock()
    await this.loadStats()
    // loadStats 已包含活跃房间数据，无需再调 loadActiveRooms
  },

  onHide() {
    this.stopClock()
  },

  onUnload() {
    this.stopClock()
  },

  // 启动时钟：每秒只更新秒数，分钟变化时才更新时分/日期/问候
  startClock() {
    this.stopClock()
    this._lastMinute = -1
    this._timer = setInterval(() => {
      const now = new Date()
      const seconds = String(now.getSeconds()).padStart(2, '0')
      this.setData({ currentSeconds: seconds })
      // 分钟变化时才更新时分/日期/问候
      const minute = now.getMinutes()
      if (minute !== this._lastMinute) {
        this._lastMinute = minute
        this._updateTimeAndGreeting(now)
      }
    }, 1000)
  },

  // 停止时钟更新
  stopClock() {
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
  },

  // 首次进入时完整更新时间和问候
  updateTime() {
    const now = new Date()
    this.setData({ currentSeconds: String(now.getSeconds()).padStart(2, '0') })
    this._lastMinute = now.getMinutes()
    this._updateTimeAndGreeting(now)
  },

  // 更新时分 + 日期 + 问候语（分钟级变化时调用）
  _updateTimeAndGreeting(now) {
    const hours = String(now.getHours()).padStart(2, '0')
    const minutes = String(now.getMinutes()).padStart(2, '0')

    const year = now.getFullYear()
    const month = now.getMonth() + 1
    const day = now.getDate()
    const weekDays = ['日', '一', '二', '三', '四', '五', '六']
    const weekDay = weekDays[now.getDay()]
    const dateStr = `${year}年${month}月${day}日 星期${weekDay}`

    const hour = now.getHours()
    let greeting = '晚上好'
    if (hour >= 5 && hour < 9) greeting = '早上好'
    else if (hour >= 9 && hour < 12) greeting = '上午好'
    else if (hour >= 12 && hour < 14) greeting = '中午好'
    else if (hour >= 14 && hour < 18) greeting = '下午好'

    this.setData({
      currentTime: `${hours}:${minutes}`,
      currentDate: dateStr,
      greeting: greeting
    })
  },

  // 初始化用户
  async initUser() {
    this.setData({ loading: true })
    try {
      const res = await cloud.login()
      if (res.code === 0) {
        const user = res.data
        const app = getApp()
        // 将 openid 和 userInfo 写入 globalData
        app.globalData.openid = user._id
        app.globalData.userInfo = {
          nickname: user.nickname || '微信用户',
          avatarUrl: user.avatarUrl || '',
          openid: user._id
        }

        this.setData({
          nickname: user.nickname || '微信用户',
          avatarUrl: user.avatarUrl || '',
          totalScore: user.totalScore || 0,
          wins: user.wins || 0,
          losses: user.losses || 0
        })
      }
    } catch (err) {
      console.error('登录失败:', err)
    }
    this.setData({ loading: false })
  },

  // 加载统计数据
  async loadStats() {
    try {
      const res = await cloud.getUserStats()
      if (res.code === 0) {
        const data = res.data
        this.setData({
          nickname: data.nickname,
          avatarUrl: data.avatarUrl,
          totalScore: data.totalScore,
          wins: data.wins,
          losses: data.losses,
          winRate: data.winRate,
          friendRank: data.friendRank,
          globalRank: data.globalRank
        })

        // 处理活跃房间
        if (data.activeRooms && data.activeRooms.length > 0) {
          const activeRooms = data.activeRooms.map(room => ({
            ...room,
            relativeTime: this.formatRelativeTime(room.updatedAt),
            extraCount: Math.max(0, room.memberCount - 5)
          }))
          this.setData({ activeRooms })
        } else {
          this.setData({ activeRooms: [] })
        }

        // 处理战绩历史
        this.processHistory(data.rooms)

        // 检查归档通知
        this.checkArchiveNotifications(data.recentlyArchived || [])
      }
    } catch (err) {
      console.error('获取统计失败:', err)
    }
  },

  // 直接查询活跃房间（客户端查询，确保数据可靠）
  async loadActiveRooms() {
    try {
      const _ = db.command
      const myOpenId = getApp().globalData.openid
      if (!myOpenId) return

      const res = await db.collection('rooms')
        .where({
          status: 'active',
          'members.userId': myOpenId
        })
        .orderBy('updatedAt', 'desc')
        .limit(10)
        .get()

      if (res.data && res.data.length > 0) {
        const activeRooms = res.data.map(room => ({
          roomId: room._id,
          roomCode: room.roomCode,
          memberCount: room.members ? room.members.length : 0,
          updatedAt: room.updatedAt,
          relativeTime: this.formatRelativeTime(room.updatedAt)
        }))
        this.setData({ activeRooms })
      } else {
        this.setData({ activeRooms: [] })
      }
    } catch (err) {
      console.error('查询活跃房间失败:', err)
    }
  },

  // 格式化相对时间
  formatRelativeTime(dateVal) {
    if (!dateVal) return ''
    const now = new Date()
    const date = new Date(dateVal)
    const diffMs = now - date
    const diffMin = Math.floor(diffMs / 60000)
    const diffHour = Math.floor(diffMs / 3600000)
    const diffDay = Math.floor(diffMs / 86400000)

    if (diffMin < 1) return '刚刚'
    if (diffMin < 60) return `${diffMin}分钟前`
    if (diffHour < 24) return `${diffHour}小时前`
    if (diffDay < 7) return `${diffDay}天前`
    return `${date.getMonth() + 1}月${date.getDate()}日`
  },

  // 处理战绩历史
  processHistory(rooms) {
    if (!rooms || rooms.length === 0) return

    const grouped = {}
    rooms.forEach(room => {
      if (!room.members || !Array.isArray(room.members)) return
      const date = new Date(room.createdAt)
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      const hours = String(date.getHours()).padStart(2, '0')
      const minutes = String(date.getMinutes()).padStart(2, '0')
      const timeStr = `${month}-${day} ${hours}:${minutes}`

      // 找到当前用户的分数
      const myMember = room.members.find(m => m.userId === getApp().globalData.openid)
      const myScore = myMember ? myMember.score : 0

      // 提取其他玩家信息
      const players = room.members
        .filter(m => m.userId !== getApp().globalData.openid)
        .map(m => ({
          name: m.nickname,
          score: m.score
        }))

      if (!grouped[year]) {
        grouped[year] = { year, games: [] }
      }

      grouped[year].games.push({
        id: room._id,
        timeStr,
        roomCode: room.roomCode,
        totalScore: myScore,
        players
      })
    })

    const historyList = Object.values(grouped).sort((a, b) => b.year - a.year)
    this.setData({ historyList, historyLoaded: true })
  },

  // 主按钮点击（智能判断：回老房间 or 开新房）
  onCreateRoom() {
    const rooms = this.data.activeRooms
    if (rooms.length === 0) {
      this.doCreateRoom()
    } else if (rooms.length === 1) {
      const room = rooms[0]
      wx.showActionSheet({
        itemList: ['回到牌桌', '新开一局'],
        success: (res) => {
          if (res.tapIndex === 0) {
            this.onResumeRoom(room.roomId, room.roomCode)
          } else {
            this.onNewSession()
          }
        }
      })
    } else {
      this.setData({ showRoomPicker: true, pickerRooms: rooms })
    }
  },

  // 回到已有房间
  onResumeRoom(roomId, roomCode) {
    wx.navigateTo({
      url: `/pages/room/room?roomId=${roomId}&roomCode=${roomCode}`
    })
  },

  // 单个活跃房间：直接点击进入
  onResumeSingleRoom() {
    const room = this.data.activeRooms[0]
    if (room) {
      this.onResumeRoom(room.roomId, room.roomCode)
    }
  },

  // 多个活跃房间：从继续卡片打开选择器
  onShowRoomPickerFromResume() {
    this.setData({ showRoomPicker: true, pickerRooms: this.data.activeRooms })
  },

  // 新开一局：归档所有活跃房间，再创建新房
  async onNewSession() {
    this.setData({ loading: true })
    try {
      const rooms = this.data.activeRooms
      const closePromises = rooms.map(r => cloud.closeRoom(r.roomId).catch(() => {}))
      await Promise.all(closePromises)

      const ruleTemplateId = wx.getStorageSync('selectedRuleId') || ''
      const res = await cloud.createRoom(ruleTemplateId)
      if (res.code === 0) {
        const { roomId, roomCode } = res.data
        this.setData({ activeRooms: [] })
        wx.navigateTo({
          url: `/pages/invite/invite?roomId=${roomId}&roomCode=${roomCode}`
        })
      } else {
        wx.showToast({ title: res.message || '创建失败', icon: 'none' })
      }
    } catch (err) {
      wx.showToast({ title: '创建房间失败', icon: 'none' })
    }
    this.setData({ loading: false, showRoomPicker: false })
  },

  // 房间选择器：选择某个房间进入
  onPickerRoomTap(e) {
    const { roomId, roomCode } = e.currentTarget.dataset
    this.setData({ showRoomPicker: false })
    this.onResumeRoom(roomId, roomCode)
  },

  // 房间选择器：新开一局
  onPickerNewSession() {
    this.setData({ showRoomPicker: false })
    this.onNewSession()
  },

  // 关闭房间选择器
  onCloseRoomPicker() {
    this.setData({ showRoomPicker: false })
  },

  // 执行创建房间
  async doCreateRoom() {
    this.setData({ loading: true })
    try {
      const ruleTemplateId = wx.getStorageSync('selectedRuleId') || ''
      const res = await cloud.createRoom(ruleTemplateId)
      if (res.code === 0) {
        const { roomId, roomCode } = res.data
        wx.navigateTo({
          url: `/pages/invite/invite?roomId=${roomId}&roomCode=${roomCode}`
        })
      } else {
        wx.showToast({ title: res.message, icon: 'none' })
      }
    } catch (err) {
      wx.showToast({ title: '创建房间失败', icon: 'none' })
    }
    this.setData({ loading: false })
  },

  // 点击活跃房间卡片
  onRoomCardTap(e) {
    const { roomId, roomCode } = e.currentTarget.dataset
    wx.navigateTo({
      url: `/pages/room/room?roomId=${roomId}&roomCode=${roomCode}`
    })
  },

  // 扫码进房（增加输入房间号选项）
  onScanCode() {
    wx.showActionSheet({
      itemList: ['输入房间号', '扫一扫'],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.onJoinByCode()
        } else {
          this.doScanCode()
        }
      }
    })
  },

  // 输入房间号加入
  onJoinByCode() {
    wx.showModal({
      title: '加入房间',
      placeholderText: '请输入房间号',
      editable: true,
      confirmText: '加入',
      success: (res) => {
        if (res.confirm && res.content) {
          const code = res.content.trim()
          if (code) {
            this.joinRoomByCode(code)
          }
        }
      }
    })
  },

  // 实际扫码
  doScanCode() {
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ['qrCode', 'barCode'],
      success: (res) => {
        let roomCode = res.result
        if (res.path) {
          const match = res.path.match(/roomCode=(\w+)/)
          if (match) roomCode = match[1]
        }
        this.joinRoomByCode(roomCode)
      },
      fail: () => {
        wx.showToast({ title: '扫码取消', icon: 'none' })
      }
    })
  },

  // 通过房间编号加入
  async joinRoomByCode(roomCode) {
    if (!roomCode) {
      wx.showToast({ title: '无效的房间编号', icon: 'none' })
      return
    }

    this.setData({ loading: true })
    try {
      const res = await cloud.joinRoom(roomCode)
      if (res.code === 0) {
        const { roomId } = res.data
        wx.navigateTo({
          url: `/pages/room/room?roomId=${roomId}&roomCode=${roomCode}`
        })
      } else {
        wx.showToast({ title: res.message, icon: 'none' })
      }
    } catch (err) {
      wx.showToast({ title: '加入房间失败', icon: 'none' })
    }
    this.setData({ loading: false })
  },

  goHistory() {
    wx.pageScrollTo({ scrollTop: 800, duration: 300 })
  },

  // ===== 归档通知 & 结算报告 =====

  // 检查是否有未读归档通知（按房间ID去重，只显示从未通知过的新归档房间）
  checkArchiveNotifications(recentlyArchived) {
    if (!recentlyArchived || recentlyArchived.length === 0) {
      this.setData({ archiveNotify: false, archiveRooms: [] })
      return
    }

    // 用本地存储记录已通知过的房间ID集合
    const seenIds = wx.getStorageSync('seenArchiveRoomIds') || []
    const unseenRooms = recentlyArchived.filter(r => !seenIds.includes(r.roomId))

    if (unseenRooms.length > 0) {
      // 按归档时间倒序
      unseenRooms.sort((a, b) => new Date(b.archivedAt) - new Date(a.archivedAt))
      this.setData({ archiveNotify: true, archiveRooms: unseenRooms })
    } else {
      this.setData({ archiveNotify: false, archiveRooms: [] })
    }
  },

  // 查看结算报告
  onViewSettlement() {
    // 点开报告即标记已读，防止用户不关闭直接返回导致重复通知
    this._markArchiveSeen()
    this.setData({ archiveNotify: false })
    const rooms = this.data.archiveRooms
    if (rooms.length === 1) {
      this.setData({ showSettlement: true, settlementRoom: this._prepareRoom(rooms[0]) })
    } else {
      // 多个归档房间，显示列表让用户选
      this.setData({ showSettlementList: true })
    }
  },

  // 预处理房间数据（排序成员、格式化时间）
  _prepareRoom(room) {
    const sortedMembers = [...(room.members || [])].sort((a, b) => (b.score || 0) - (a.score || 0))
    return {
      ...room,
      _sortedMembers: sortedMembers,
      _createdAtStr: this._formatArchiveTime(room.createdAt),
      _archivedAtStr: this._formatArchiveTime(room.archivedAt)
    }
  },

  // 选择某个归档房间查看报告
  onSelectSettlementRoom(e) {
    const { index } = e.currentTarget.dataset
    const room = this.data.archiveRooms[index]
    this.setData({
      showSettlementList: false,
      showSettlement: true,
      settlementRoom: this._prepareRoom(room)
    })
  },

  // 关闭结算报告（同时标记已读）
  onCloseSettlement() {
    // 将当前通知的房间ID记为已读
    this._markArchiveSeen()
    this.setData({ showSettlement: false, settlementRoom: null, archiveNotify: false })
  },

  // 关闭结算列表
  onCloseSettlementList() {
    this.setData({ showSettlementList: false })
  },

  // 忽略归档通知（标记已读）
  onDismissArchiveNotify() {
    this._markArchiveSeen()
    this.setData({ archiveNotify: false, archiveRooms: [] })
  },

  // 将当前通知的房间ID加入已读集合
  _markArchiveSeen() {
    const rooms = this.data.archiveRooms
    if (rooms.length === 0) return
    const seenIds = wx.getStorageSync('seenArchiveRoomIds') || []
    const newIds = rooms.map(r => r.roomId).filter(id => !seenIds.includes(id))
    if (newIds.length > 0) {
      // 合并并保留最近 100 条，防止无限增长
      const merged = [...seenIds, ...newIds]
      const trimmed = merged.slice(-100)
      wx.setStorageSync('seenArchiveRoomIds', trimmed)
    }
  },

  // 获取房间内的最高分（用于判定赢家）
  _getTopPlayer(members) {
    if (!members || members.length === 0) return null
    const sorted = [...members].sort((a, b) => (b.score || 0) - (a.score || 0))
    return sorted[0]
  },

  // 格式化归档时间
  _formatArchiveTime(dateVal) {
    if (!dateVal) return ''
    const date = new Date(dateVal)
    const month = date.getMonth() + 1
    const day = date.getDate()
    const hours = String(date.getHours()).padStart(2, '0')
    const minutes = String(date.getMinutes()).padStart(2, '0')
    return `${month}月${day}日 ${hours}:${minutes}`
  },

  // 微信原生分享
  onShareAppMessage() {
    return {
      title: '胡了没 - 亲朋好友面对面打牌的计分工具',
      path: '/pages/index/index',
      imageUrl: '/images/app-icon.png'
    }
  }
})
