// pages/index/index.js
const cloud = require('../../utils/cloud')
const adUtil = require('../../utils/adUtil')

Page({
  data: {
    nickname: '',
    avatarUrl: '',
    totalScore: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    winRate: '0.00',
    activeRooms: [],
    historyList: [],
    historyTotalCount: 0,
    historyLoaded: false,
    loading: false,
    isRefreshing: false,
    showProfile: false,
    showRoomPicker: false,
    pickerRooms: [],
    // 归档通知 & 结算报告
    archiveNotify: false,
    archiveRooms: [],
    showSettlement: false,
    settlementRoom: null,
    showSettlementList: false,
    // 新用户设置弹窗
    showSetupModal: false,
    _pendingAction: '',
    setupNickname: '',
    setupAvatarTemp: '',
    setupAvatarPreview: '/images/default-avatar.jpg',
    setupSaving: false,
    // 时间和问候
    currentTime: '--:--',
    currentDate: '',
    greeting: '',
    statusBarHeight: 20,
    version: '',
    // 天气信息
    weatherTemp: '',
    weatherDesc: '',
    weatherEmoji: '',
    weatherCity: '',
    // 今日黄历
    almanac: null
  },

  _timer: null,
  _initPromise: null,

  onLoad() {
    // 获取状态栏高度（自定义导航栏需要）
    const sysInfo = wx.getSystemInfoSync()
    let version = ''
    try {
      const accountInfo = wx.getAccountInfoSync()
      version = accountInfo.miniProgram.version || ''
    } catch (e) {}
    this.setData({ statusBarHeight: sysInfo.statusBarHeight || 20, version })
    this.updateTime()
    this.initUser()
    this.loadWeather()
    // 冷启动展示开屏广告（插屏实现，仅首次展示一次）
    adUtil.showSplashAd()
  },

  async onShow() {
    // 每次显示时刷新统计数据和时间
    this.updateTime()
    this.startClock()
    await this.loadStats()
    this.loadWeather()
    // loadStats 已包含活跃房间数据，无需再调 loadActiveRooms
  },

  onHide() {
    this.stopClock()
  },

  onUnload() {
    this.stopClock()
  },

  // 启动时钟：每 30 秒检查一次分钟变化，更新时分/日期/问候
  startClock() {
    this.stopClock()
    this._updateTimeAndGreeting(new Date())
    this._timer = setInterval(() => {
      this._updateTimeAndGreeting(new Date())
    }, 30000)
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
    this._updateTimeAndGreeting(new Date())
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
      greeting: greeting,
      almanac: this._generateDailyAlmanac(now)
    })
  },

  // 根据日期生成每日黄历（天干地支 + 方位 + 运势 + 宜忌 + 幸运数字/颜色）
  _generateDailyAlmanac(date) {
    const y = date.getFullYear()
    const m = date.getMonth() + 1
    const d = date.getDate()
    // 用日期做种子，同一天结果固定
    const seed = y * 10000 + m * 100 + d
    let s = seed
    const rand = () => {
      s = (s * 9301 + 49297) % 233280
      return s / 233280
    }
    const pick = (arr) => arr[Math.floor(rand() * arr.length)]
    const pickN = (arr, n) => {
      const copy = [...arr]
      const result = []
      for (let i = 0; i < n && copy.length; i++) {
        const idx = Math.floor(rand() * copy.length)
        result.push(copy.splice(idx, 1)[0])
      }
      return result
    }

    // 天干地支
    const tianGan = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸']
    const diZhi = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥']
    const ganIdx = (y - 4) % 10
    const zhiIdx = (y - 4) % 12
    const ganZhi = tianGan[ganIdx] + diZhi[zhiIdx] + '日'

    // 方位
    const directions = ['东','南','西','北']
    const dirEmojis = { '东': '🀀', '南': '🀅', '西': '🀆', '北': '🀄' }
    const direction = pick(directions)

    // 运势等级（偏正面，适合娱乐场景）
    const fortunes = ['大吉','吉','小吉','中吉','吉','小吉','吉','平']
    const fortuneEmojis = { '大吉': '🔥', '中吉': '✨', '吉': '☘️', '小吉': '🌱', '平': '😌' }
    const fortune = pick(fortunes)

    // 宜
    const yiPool = [
      '打牌','自摸','清一色','杠上花','海底捞月','抢杠胡',
      '大三元','十三幺','对对胡','七小对','碰碰胡','门清自摸',
      '聚友','开局','连胜','翻盘','手气旺','旺财','纳福','会友'
    ]
    const yi = pickN(yiPool, 3)

    // 忌
    const jiPool = [
      '冲动','急躁','贪多','分心','迟到','犹豫','孤注一掷','心浮气躁','大意轻敌'
    ]
    const ji = pickN(jiPool, 2)

    // 幸运数字
    const luckyNumber = Math.floor(rand() * 9) + 1

    // 幸运颜色
    const colors = ['红','金','绿','蓝','紫','橙','黄']
    const luckyColor = pick(colors)

    return {
      ganZhi,
      direction,
      dirEmoji: dirEmojis[direction],
      fortune,
      fortuneEmoji: fortuneEmojis[fortune],
      yi,
      ji,
      luckyNumber,
      luckyColor
    }
  },

  // 初始化用户（合并登录+统计，一次调用完成）
  async initUser() {
    wx.showLoading({ title: '加载中...', mask: true })
    try {
      this._initPromise = cloud.appInit()
      const res = await this._initPromise
      this._initPromise = null
      wx.hideLoading()
      if (res.code === 0) {
        const data = res.data
        const app = getApp()
        app.globalData.userInfo = {
          nickname: data.nickname || '微信用户',
          avatarUrl: data.avatarUrl || '',
          openid: data._id
        }
        // 统一触发 openid 就绪回调（通知扫码直接进入的页面等）
        app.resolveOpenid(data._id)

        // 写入缓存，loadStats 30 秒内不再重复请求
        wx.setStorageSync('indexStatsCache', { ts: Date.now() })

        // 一次性更新所有页面数据
        this.setData({
          nickname: data.nickname || '微信用户',
          avatarUrl: data.avatarUrl || '',
          totalScore: data.totalScore || 0,
          wins: data.wins || 0,
          losses: data.losses || 0,
          ties: Math.max(0, (data.games || 0) - (data.wins || 0) - (data.losses || 0)),
          winRate: data.winRate || '0.00'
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
      } else {
        // 云函数返回错误码
        console.error('初始化返回错误:', res)
        this._showInitRetry(res.message || '初始化失败')
      }
    } catch (err) {
      this._initPromise = null
      wx.hideLoading()
      console.error('初始化失败:', err)
      this._showInitRetry('网络连接失败，请重试')
    }
    this.setData({ loading: false })
  },

  // 初始化失败时显示重试提示
  _showInitRetry(message) {
    wx.showModal({
      title: '加载失败',
      content: message,
      confirmText: '重试',
      showCancel: false,
      success: (res) => {
        if (res.confirm) {
          this.initUser()
        }
      }
    })
  },

  // 加载统计数据（带 30 秒缓存防抖，复用 appInit）
  async loadStats() {
    const cached = wx.getStorageSync('indexStatsCache')
    if (cached && cached.ts && Date.now() - cached.ts < 30000) {
      return // 30 秒内不重复请求
    }

    // 如果 initUser 正在进行中，等待它完成即可，不重复请求
    if (this._initPromise) {
      try { await this._initPromise } catch (e) {}
      return
    }

    // 无缓存时显示加载提示（从房间返回首页等场景）
    const needLoading = !cached || !cached.ts
    if (needLoading) wx.showLoading({ title: '加载中...', mask: true })

    try {
      this._initPromise = cloud.appInit()
      const res = await this._initPromise
      this._initPromise = null
      if (needLoading) wx.hideLoading()
      if (res.code === 0) {
        const data = res.data
        wx.setStorageSync('indexStatsCache', { ts: Date.now() })

        // 同步 globalData
        const app = getApp()
        if (app.globalData.userInfo) {
          app.globalData.userInfo.nickname = data.nickname || '微信用户'
          app.globalData.userInfo.avatarUrl = data.avatarUrl || ''
        }

        this.setData({
          nickname: data.nickname || '微信用户',
          avatarUrl: data.avatarUrl || '',
          totalScore: data.totalScore || 0,
          wins: data.wins || 0,
          losses: data.losses || 0,
          ties: Math.max(0, (data.games || 0) - (data.wins || 0) - (data.losses || 0)),
          winRate: data.winRate || '0.00'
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
      this._initPromise = null
      if (needLoading) wx.hideLoading()
      console.error('获取统计失败:', err)
    }
  },

  // 下拉刷新
  async onPullDownRefresh() {
    this.setData({ isRefreshing: true })
    wx.removeStorageSync('indexStatsCache')
    try {
      await this.loadStats()
      wx.showToast({ title: '已刷新', icon: 'success', duration: 800 })
    } catch (e) {
      wx.showToast({ title: '刷新失败', icon: 'none' })
    }
    this.setData({ isRefreshing: false })
  },

  // 格式化相对时间
  formatRelativeTime(dateVal) {
    if (!dateVal) return ''
    const now = new Date()
    const date = new Date(dateVal)
    const diffMs = Math.max(0, now - date)
    const diffMin = Math.floor(diffMs / 60000)
    const diffHour = Math.floor(diffMs / 3600000)
    const diffDay = Math.floor(diffMs / 86400000)

    if (diffMin < 1) return '刚刚'
    if (diffMin < 60) return `${diffMin}分钟前`
    if (diffHour < 24) return `${diffHour}小时前`
    if (diffDay < 7) return `${diffDay}天前`
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  },

  // 处理战绩历史（扁平列表，按时间倒序）
  processHistory(rooms) {
    if (!rooms || rooms.length === 0) {
      this.setData({ historyList: [], historyTotalCount: 0, historyLoaded: true })
      return
    }

    const list = []
    rooms.forEach(room => {
      if (!room.members || !Array.isArray(room.members)) return
      const date = new Date(room.createdAt)
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      const hours = String(date.getHours()).padStart(2, '0')
      const minutes = String(date.getMinutes()).padStart(2, '0')
      const timeStr = `${year}/${month}/${day} ${hours}:${minutes}`

      // 找到当前用户的分数
      const myMember = room.members.find(m => m.userId === getApp().globalData.openid)
      const myScore = myMember ? myMember.score : 0

      list.push({
        id: room._id,
        timeStr,
        roomCode: room.roomCode,
        totalScore: myScore,
        createdAt: date.getTime()
      })
    })

    // 按时间倒序排列
    list.sort((a, b) => b.createdAt - a.createdAt)

    this.setData({
      historyList: list,
      historyTotalCount: list.length,
      historyLoaded: true
    })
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

  // 点击历史记录项，跳转记录详情
  onTapHistoryItem(e) {
    const roomId = e.currentTarget.dataset.roomId
    if (roomId) {
      wx.navigateTo({
        url: `/pages/record-detail/record-detail?roomId=${roomId}`
      })
    }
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

  // 新开一局：有活跃房间时先确认，再归档创建
  onNewSession() {
    if (this._needSetupNickname()) {
      this.setData({ showSetupModal: true, _pendingAction: 'create' })
      return
    }
    const rooms = this.data.activeRooms
    if (rooms.length > 0) {
      wx.showModal({
        title: '新开一局',
        content: `当前有 ${rooms.length} 个进行中的房间，新开一局将自动归档现有房间，确定继续吗？`,
        confirmText: '确定',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) {
            this._doNewSession()
          }
        }
      })
    } else {
      this._doNewSession()
    }
  },

  // 执行新开一局：归档所有活跃房间，再创建新房
  async _doNewSession() {
    wx.showLoading({ title: '创建中...', mask: true })
    try {
      const rooms = this.data.activeRooms
      const closePromises = rooms.map(r => cloud.closeRoom(r.roomId).catch(() => {}))
      await Promise.all(closePromises)

      const ruleTemplateId = wx.getStorageSync('selectedRuleId') || ''
      const res = await cloud.createRoom(ruleTemplateId)
      wx.hideLoading()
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
      wx.hideLoading()
      wx.showToast({ title: '创建房间失败', icon: 'none' })
    }
    this.setData({ showRoomPicker: false })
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
    // 未设置昵称时先引导设置
    if (this._needSetupNickname()) {
      this.setData({ showSetupModal: true, _pendingAction: 'create' })
      return
    }
    wx.showLoading({ title: '创建中...', mask: true })
    try {
      const ruleTemplateId = wx.getStorageSync('selectedRuleId') || ''
      const res = await cloud.createRoom(ruleTemplateId)
      wx.hideLoading()
      if (res.code === 0) {
        const { roomId, roomCode } = res.data
        wx.navigateTo({
          url: `/pages/invite/invite?roomId=${roomId}&roomCode=${roomCode}`
        })
      } else {
        wx.showToast({ title: res.message || '创建失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '创建房间失败', icon: 'none' })
    }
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

    // 未设置昵称时先引导设置
    if (this._needSetupNickname()) {
      this._pendingRoomCode = roomCode
      this.setData({ showSetupModal: true, _pendingAction: 'join' })
      return
    }

    wx.showLoading({ title: '加入中...', mask: true })
    try {
      const res = await cloud.joinRoom(roomCode)
      wx.hideLoading()
      if (res.code === 0) {
        const { roomId } = res.data
        wx.navigateTo({
          url: `/pages/room/room?roomId=${roomId}&roomCode=${roomCode}`
        })
      } else {
        wx.showToast({ title: res.message || '加入失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '加入房间失败', icon: 'none' })
    }
  },

  goHistory() {
    wx.createSelectorQuery().select('.history-section').boundingClientRect(rect => {
      if (rect) {
        wx.pageScrollTo({ scrollTop: Math.max(0, rect.top - 10), duration: 300 })
      }
    }).exec()
  },

  goProfile() {
    wx.switchTab({ url: '/pages/profile/profile' })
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
    const year = date.getFullYear()
    const month = date.getMonth() + 1
    const day = date.getDate()
    const hours = String(date.getHours()).padStart(2, '0')
    const minutes = String(date.getMinutes()).padStart(2, '0')
    return `${year}年${month}月${day}日 ${hours}:${minutes}`
  },

  // ===== 新用户设置弹窗 =====

  // 检查是否需要先设置昵称（创建/加入房间前调用）
  _needSetupNickname() {
    const nickname = (this.data.nickname || '').trim()
    return !nickname || nickname === '微信用户'
  },

  // 选择头像
  onSetupChooseAvatar(e) {
    const tempUrl = e.detail.avatarUrl
    if (tempUrl) {
      this.setData({
        setupAvatarTemp: tempUrl,
        setupAvatarPreview: tempUrl
      })
    }
  },

  // 输入昵称
  onSetupNicknameInput(e) {
    this.setData({ setupNickname: e.detail.value })
  },

  // 完成设置
  async onCompleteSetup() {
    const nickname = (this.data.setupNickname || '').trim()
    if (!nickname) {
      wx.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }
    if (nickname === '微信用户') {
      wx.showToast({ title: '请修改一个不同的昵称', icon: 'none' })
      return
    }

    this.setData({ setupSaving: true })
    try {
      const profileData = { nickname }

      // 上传头像（如果有选择）
      if (this.data.setupAvatarTemp) {
        const ext = this.data.setupAvatarTemp.split('.').pop() || 'png'
        const openid = getApp().globalData.openid
        const cloudPath = `avatars/${openid}_${Date.now()}.${ext}`
        const uploadRes = await wx.cloud.uploadFile({
          cloudPath,
          filePath: this.data.setupAvatarTemp
        })
        profileData.avatarUrl = uploadRes.fileID
      }

      await cloud.updateProfile(profileData)

      // 更新本地状态
      const app = getApp()
      app.globalData.userInfo.nickname = nickname
      if (profileData.avatarUrl) {
        app.globalData.userInfo.avatarUrl = profileData.avatarUrl
      }

      const pendingAction = this.data._pendingAction
      const pendingRoomCode = this._pendingRoomCode

      this.setData({
        showSetupModal: false,
        setupSaving: false,
        _pendingAction: '',
        nickname,
        avatarUrl: profileData.avatarUrl || this.data.avatarUrl
      })

      wx.showToast({ title: '设置完成', icon: 'success' })

      // 设置完成后执行之前挂起的操作
      if (pendingAction === 'create') {
        setTimeout(() => this.doCreateRoom(), 500)
      } else if (pendingAction === 'join' && pendingRoomCode) {
        setTimeout(() => this.joinRoomByCode(pendingRoomCode), 500)
      }
    } catch (err) {
      console.error('保存设置失败:', err)
      this.setData({ setupSaving: false })
      wx.showToast({ title: '保存失败，请稍后重试', icon: 'none' })
    }
  },

  // 跳过设置
  onSkipSetup() {
    const hadPending = this.data._pendingAction
    this.setData({ showSetupModal: false, _pendingAction: '' })
    this._pendingRoomCode = ''
    if (hadPending) {
      wx.showToast({ title: '需要先设置昵称才能开始游戏', icon: 'none', duration: 2500 })
    }
  },

  // ===== 天气信息（Open-Meteo 免费 API） =====

  // 加载天气数据（30分钟缓存）
  async loadWeather() {
    const cache = wx.getStorageSync('weatherCache')
    if (cache && cache.ts && Date.now() - cache.ts < 30 * 60 * 1000) {
      console.log('[weather] 命中缓存:', cache)
      this.setData({
        weatherTemp: cache.temp,
        weatherDesc: cache.desc,
        weatherEmoji: cache.emoji,
        weatherCity: cache.city || ''
      })
      return
    }

    console.log('[weather] 开始获取定位...')
    wx.getLocation({
      type: 'gcj02',
      success: (locRes) => {
        const { latitude, longitude } = locRes
        console.log('[weather] 定位成功:', latitude, longitude)

        // 并行请求：天气 + 逆地理编码（BigDataCloud 免费无需Key）
        const weatherPromise = new Promise((resolve) => {
          wx.request({
            url: 'https://api.open-meteo.com/v1/forecast',
            data: {
              latitude, longitude,
              current: 'temperature_2m,weather_code,apparent_temperature',
              timezone: 'Asia/Shanghai'
            },
            success: (res) => {
              console.log('[weather] 天气响应:', res.statusCode, res.data && res.data.current)
              if (res.statusCode === 200 && res.data && res.data.current) {
                resolve(res.data.current)
              } else {
                resolve(null)
              }
            },
            fail: (err) => {
              console.warn('[weather] 天气请求失败:', err)
              resolve(null)
            }
          })
        })

        const geoPromise = new Promise((resolve) => {
          wx.request({
            url: 'https://api.bigdatacloud.net/data/reverse-geocode-client',
            data: { latitude, longitude, localityLanguage: 'zh' },
            success: (res) => {
              console.log('[weather] 地理编码响应:', res.statusCode, res.data && res.data.city)
              if (res.statusCode === 200 && res.data && res.data.city) {
                resolve(res.data.city.replace(/[市县区]$/, '') || '')
              } else {
                resolve('')
              }
            },
            fail: (err) => {
              console.warn('[weather] 地理编码失败:', err)
              resolve('')
            }
          })
        })

        Promise.all([weatherPromise, geoPromise]).then(([cur, city]) => {
          if (cur) {
            const mapped = this._mapWeatherCode(cur.weather_code)
            const weatherData = {
              temp: Math.round(cur.temperature_2m),
              desc: mapped.desc,
              emoji: mapped.emoji,
              city: city || '',
              ts: Date.now()
            }
            console.log('[weather] 最终数据:', weatherData)
            wx.setStorageSync('weatherCache', weatherData)
            this.setData({
              weatherTemp: weatherData.temp,
              weatherDesc: weatherData.desc,
              weatherEmoji: weatherData.emoji,
              weatherCity: weatherData.city
            })
          } else {
            console.warn('[weather] 天气数据为空')
            this.setData({ weatherDesc: '获取失败' })
          }
        })
      },
      fail: (err) => {
        console.warn('[weather] 定位失败:', err.errMsg)
        // 用户拒绝定位，不弹窗
      }
    })
  },

  // WMO 天气代码 → emoji + 中文描述
  _mapWeatherCode(code) {
    const map = {
      0: { emoji: '☀️', desc: '晴' },
      1: { emoji: '🌤', desc: '晴' },
      2: { emoji: '⛅', desc: '多云' },
      3: { emoji: '☁️', desc: '阴' },
      45: { emoji: '🌫', desc: '雾' },
      48: { emoji: '🌫', desc: '冻雾' },
      51: { emoji: '🌦', desc: '小毛毛雨' },
      53: { emoji: '🌦', desc: '毛毛雨' },
      55: { emoji: '🌦', desc: '毛毛雨' },
      61: { emoji: '🌧', desc: '小雨' },
      63: { emoji: '🌧', desc: '中雨' },
      65: { emoji: '🌧', desc: '大雨' },
      71: { emoji: '🌨', desc: '小雪' },
      73: { emoji: '🌨', desc: '中雪' },
      75: { emoji: '🌨', desc: '大雪' },
      77: { emoji: '🌨', desc: '雪粒' },
      80: { emoji: '🌦', desc: '阵雨' },
      81: { emoji: '🌧', desc: '阵雨' },
      82: { emoji: '⛈', desc: '暴雨' },
      85: { emoji: '🌨', desc: '小阵雪' },
      86: { emoji: '🌨', desc: '大阵雪' },
      95: { emoji: '⛈', desc: '雷阵雨' },
      96: { emoji: '⛈', desc: '雷阵雨伴冰雹' },
      99: { emoji: '⛈', desc: '雷暴伴冰雹' }
    }
    return map[code] || { emoji: '🌡', desc: '未知' }
  },

  // 微信原生分享
  onShareAppMessage() {
    return {
      title: '胡了没 - 亲朋好友面对面打牌的计分工具',
      path: '/pages/index/index',
      imageUrl: '/images/app-icon.jpg'
    }
  }
})
