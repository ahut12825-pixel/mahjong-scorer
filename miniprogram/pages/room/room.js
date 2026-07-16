// pages/room/room.js
const cloud = require('../../utils/cloud')
const adUtil = require('../../utils/adUtil')
const { createWatcher } = require('../../utils/watcher')
const { BUILTIN_TEMPLATES, BUILTIN_CATEGORIES, getRulesByPresetId } = require('../../utils/rulePresets')
const db = cloud.getDb()

// 随机 emoji 头像池（无头像成员自动分配）
const EMOJI_POOL = [
  { emoji: '🀄', bg: '#fce4ec' },
  { emoji: '🎴', bg: '#e8f5e9' },
  { emoji: '🎯', bg: '#e3f2fd' },
  { emoji: '🎲', bg: '#fff3e0' },
  { emoji: '🃏', bg: '#f3e5f5' },
  { emoji: '🐉', bg: '#e0f7fa' },
  { emoji: '🐯', bg: '#fff8e1' },
  { emoji: '🐼', bg: '#f1f8e9' },
  { emoji: '🦊', bg: '#fbe9e7' },
  { emoji: '🐱', bg: '#e8eaf6' },
  { emoji: '😎', bg: '#e0f2f1' },
  { emoji: '🤑', bg: '#fff9c4' }
]

// 番数计算器 - 底番选项（单选）
const FAN_BASE_OPTIONS = [
  { key: 'pinghu', name: '平胡', fan: 0, multiplier: 1 },
  { key: 'pengpenghu', name: '碰碰胡', fan: 1, multiplier: 2 },
  { key: 'qidui', name: '七对', fan: 2, multiplier: 4 },
  { key: 'qingyise', name: '清一色', fan: 2, multiplier: 4 },
  { key: 'longqidui', name: '龙七对', fan: 3, multiplier: 8 },
  { key: 'jingoudiao', name: '金钩钓', fan: 3, multiplier: 8 },
  { key: 'qingqidui', name: '清七对', fan: 4, multiplier: 16 },
  { key: 'shuanglongqd', name: '双龙七对', fan: 4, multiplier: 16 },
  { key: 'qingjingou', name: '清金钩钓', fan: 4, multiplier: 16 },
  { key: 'sanlongqd', name: '三龙七对', fan: 5, multiplier: 32 },
  { key: 'shibaluohan', name: '十八罗汉', fan: 5, multiplier: 32 },
  { key: 'qingsblh', name: '清十八罗汉', fan: 6, multiplier: 64 }
]

// 番数计算器 - 叠加番选项（多选，每种 +1 番）
const FAN_OVERLAY_OPTIONS = [
  { key: 'zimo', name: '自摸' },
  { key: 'ganghua', name: '杠上花' },
  { key: 'gangpao', name: '杠上炮' },
  { key: 'qianggang', name: '抢杠胡' },
  { key: 'haidi', name: '海底捞月' }
]

Page({
  data: {
    roomId: '',
    roomCode: '',
    roomData: null,
    members: [],
    scoreLogs: [],
    myOpenId: '',
    myInfo: null,
    showScoreModal: false,
    showQrModal: false,
    showSettings: false,
    targetMember: null,
    loading: true,
    editingNickname: false,
    newNickname: '',
    nicknameFocus: false,
    statusBarHeight: 20,
    isOwner: false,
    showInviteCard: true,
    refreshing: false,
    showRuleDetail: false,
    ruleDetail: null,
    // 番数计算器
    isSichuan: false,
    showFanCalc: false,
    fanBaseOptions: FAN_BASE_OPTIONS,
    fanOverlayOptions: FAN_OVERLAY_OPTIONS,
    fanSpecial: '',
    fanBase: 'pinghu',
    fanOverlay: {},
    fanRootCount: 0,
    fanResult: { totalFan: 0, multiplier: 1, formula: '平胡(0番) = 0番' },
    // 规则设置
    showRuleSettings: false,
    _editTeaPercentage: 0,
    _editTeaUpperLimit: 0,
    // 规则选择器
    showRulePicker: false,
    ruleCategories: BUILTIN_CATEGORIES,
    expandedCategory: '',
    // 首次进入引导
    showProfileGuide: false,
    guideNickname: '',
    guideAvatarTemp: '',
    guideAvatarPreview: '/images/default-avatar.jpg',
    guideSaving: false
  },

  _roomWatcher: null,
  _logWatcher: null,
  _navTimers: [],
  _pollTimer: null,
  _avatarRefreshTimer: null,
  _profileGuideShown: false,
  _avatarCache: null,     // { [userId]: resolvedUrl } 持久化头像缓存（base64/https）
  _avatarCloudUrls: null, // { [userId]: cloudUrl } 记录生成缓存时的 cloud:// URL

  // 根据 userId 哈希稳定分配 emoji（同一用户每次都是同一个）
  enrichMemberEmojis(members) {
    if (!members || members.length === 0) return members
    return members.map(m => {
      if (m.avatarUrl) return m
      let hash = 0
      const id = m.userId || ''
      for (let i = 0; i < id.length; i++) {
        hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0
      }
      const pick = EMOJI_POOL[Math.abs(hash) % EMOJI_POOL.length]
      return { ...m, _emoji: pick.emoji, _emojiBg: pick.bg }
    })
  },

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

    // 扫码/分享卡片直接进入时 openid 可能尚未就绪，主动获取
    if (!myOpenId) {
      const app = getApp()
      // 先注册回调，以防其他页面（如首页）后续触发 resolveOpenid
      app.onOpenidReady(openid => {
        if (this._unloaded) return
        this.setData({ myOpenId: openid })
        const roomData = this.data.roomData
        if (roomData) {
          this.setData({ isOwner: roomData.ownerId === openid })
          this.setMyInfo(roomData.members || [])
        }
      })
      // 同时主动调用 appInit 获取 openid，不依赖首页
      cloud.appInit().then(res => {
        if (this._unloaded) return
        if (res.code === 0 && res.data && res.data._id) {
          const openid = res.data._id
          app.resolveOpenid(openid)
          this.setData({ myOpenId: openid })
          const roomData = this.data.roomData
          if (roomData) {
            this.setData({ isOwner: roomData.ownerId === openid })
            this.setMyInfo(roomData.members || [])
          }
        }
      }).catch(err => {
        console.error('主动获取 openid 失败:', err)
      })
    }

    if (roomId) {
      this.initRoom(roomId)
    } else if (roomCode) {
      this.joinByCode(roomCode)
    } else {
      wx.showToast({ title: '参数错误', icon: 'none' })
      const t = setTimeout(() => wx.navigateBack(), 1500)
      this._navTimers.push(t)
    }
  },

  onUnload() {
    this._unloaded = true
    if (this._navTimers) this._navTimers.forEach(t => clearTimeout(t))
    this._navTimers = []
    this.closeWatchers()
    adUtil.destroyBannerAd()
  },

  // 每次页面显示时同步「我的」页面的规则选择（从个人页返回时自动联动）
  onShow() {
    this._syncRuleFromProfile()
  },

  _syncRuleFromProfile() {
    const roomData = this.data.roomData
    if (!roomData || !this.data.isOwner) return

    const selectedId = wx.getStorageSync('selectedRuleId') || ''
    const selectedName = wx.getStorageSync('selectedRuleName') || ''
    if (!selectedId) return

    // 与当前房间规则一致则跳过
    if (selectedId === roomData.ruleTemplateId) return

    // 立即更新本地显示（规则标签 + 番数按钮联动）
    this.setData({
      'roomData.ruleTemplateId': selectedId,
      'roomData.ruleName': selectedName || roomData.ruleName
    })
    this._checkIsSichuan()

    // 后台同步到云端（watcher 刷新后数据保持一致）
    cloud.updateRoomRule(this.data.roomId, {
      ruleTemplateId: selectedId,
      ruleName: selectedName
    }).catch(err => {
      console.warn('同步规则到云端失败:', err)
    })
  },

  // 返回首页（清除导航栈，确保回到主页面后刷新状态）
  onGoHome() {
    this.closeWatchers()
    adUtil.destroyBannerAd()
    try { wx.removeStorageSync('indexStatsCache') } catch (e) {}
    wx.reLaunch({ url: '/pages/index/index' })
  },

  // 初始化房间（房主创建后进入 / 加入房间后进入 / 从首页重进）
  // initialRoomData: 可选，joinByCode 已拿到房间数据时直接使用，省去重复读取
  initRoom(roomId, initialRoomData) {
    this._avatarCache = {}
    this._avatarCloudUrls = {}
    this._loadLocalAvatarCache()
    wx.showLoading({ title: '加载中...', mask: true })
    // 检查邀请卡片是否已关闭过（按房间记忆）
    const inviteClosed = wx.getStorageSync(`inviteCardClosed_${roomId}`)
    if (inviteClosed) {
      this.setData({ showInviteCard: false })
    }

    if (initialRoomData) {
      // 加入房间场景：joinRoom 云函数已返回完整房间数据，直接使用
      wx.hideLoading()
      this._applyRoomData(roomId, initialRoomData)
    } else {
      // 创建房间 / 从首页重进：客户端读取
      db.collection('rooms').doc(roomId).get().then(res => {
        wx.hideLoading()
        const room = res.data
        if (!room) {
          wx.showToast({ title: '房间不存在', icon: 'none' })
          const t = setTimeout(() => wx.navigateBack(), 1500)
          this._navTimers.push(t)
          return
        }
        this._applyRoomData(roomId, room)
      }).catch(err => {
        wx.hideLoading()
        console.error('获取房间失败', err)
        wx.showToast({ title: '房间不存在', icon: 'none' })
        const t = setTimeout(() => wx.navigateBack(), 1500)
        this._navTimers.push(t)
      })
    }
  },

  // 应用房间数据并启动监听（initRoom 的公共逻辑）
  _applyRoomData(roomId, room) {
    this._roomClosedHandled = false
    const members = room.members || []
    // 预存 room.members 中的 cloud:// URL，确保 refreshAvatars 能找到 fileID
    for (let i = 0; i < members.length; i++) {
      const m = members[i]
      if (m.avatarUrl && m.avatarUrl.startsWith('cloud://') && !this._avatarCloudUrls[m.userId]) {
        this._avatarCloudUrls[m.userId] = m.avatarUrl
      }
    }
    const mergeFn = this._mergeResolvedAvatars
    const resolvedMembers = mergeFn ? mergeFn.call(this, members) : members
    this.setData({
      roomData: room,
      roomCode: room.roomCode,
      members: resolvedMembers,
      loading: false,
      isOwner: room.ownerId === this.data.myOpenId
    })
    this._checkIsSichuan()
    this.setMyInfo(members)
    this.startRoomWatch(roomId)
    this.startLogWatch(roomId)
    this.startPolling(roomId)
    this.refreshAvatars()
    this.startAvatarRefresh()
    adUtil.initBannerAd(this, { bottom: 20 })
  },

  // 通过 roomCode 加入房间
  joinByCode(roomCode) {
    wx.showLoading({ title: '加入中...', mask: true })
    cloud.joinRoom(roomCode).then(res => {
      if (res.code === 0) {
        const roomId = res.data.roomId
        this.setData({ roomId })
        // joinRoom 已返回完整房间数据，直接传给 initRoom 省去重复读取
        const roomData = res.data.room || {}
        if (!roomData._id) roomData._id = roomId
        this.initRoom(roomId, roomData)
      } else {
        wx.hideLoading()
        wx.showToast({ title: res.message || '加入失败', icon: 'none' })
        const t = setTimeout(() => wx.navigateBack(), 1500)
        this._navTimers.push(t)
      }
    }).catch(err => {
      wx.hideLoading()
      console.error('加入房间失败', err)
      wx.showToast({ title: err.message || '加入失败', icon: 'none' })
      const t = setTimeout(() => wx.navigateBack(), 1500)
      this._navTimers.push(t)
    })
  },

  // 设置自己的信息
  setMyInfo(members) {
    const myOpenId = this.data.myOpenId
    const me = members.find(m => m.userId === myOpenId)
    if (me) {
      this.setData({ myInfo: me })
      this._checkNeedProfileGuide()
    }
  },

  // 从 localStorage 加载头像缓存（进入房间时调用，避免首次渲染闪烁）
  _loadLocalAvatarCache() {
    try {
      const info = wx.getStorageSync('avatar_cache_index') || []
      info.forEach(entry => {
        try {
          const data = wx.getStorageSync('avatar_' + entry.userId)
          if (data && data.cloudUrl && data.base64) {
            this._avatarCache[entry.userId] = data.base64
            this._avatarCloudUrls[entry.userId] = data.cloudUrl
          }
        } catch (e) {}
      })
      const count = Object.keys(this._avatarCache).length
      if (count > 0) console.log('[avatar] 本地缓存命中:', count, '个头像')
    } catch (e) {
      console.warn('[avatar] 读取本地缓存失败:', e)
    }
  },

  // 写入单个头像缓存到 localStorage
  _saveLocalAvatarCache(userId, cloudUrl, base64) {
    try {
      wx.setStorageSync('avatar_' + userId, { cloudUrl, base64 })
      // 更新索引
      const index = wx.getStorageSync('avatar_cache_index') || []
      if (!index.find(e => e.userId === userId)) {
        index.push({ userId, ts: Date.now() })
        // 超过 30 个时淘汰最旧的
        if (index.length > 30) {
          const removed = index.shift()
          try { wx.removeStorageSync('avatar_' + removed.userId) } catch (e) {}
        }
        wx.setStorageSync('avatar_cache_index', index)
      }
    } catch (e) {
      console.warn('[avatar] 写入本地缓存失败:', e)
    }
  },

  // 合并成员列表：用持久化缓存保留已解析的头像 URL，避免 watcher/轮询用 cloud:// 覆盖
  // 无缓存的 cloud:// URL 清空（防止 <image> 加载失败闪烁），由 emoji 占位
  // 若 cloud:// URL 发生变化（用户更换了头像），失效旧缓存并标记需要重新拉取
  _mergeResolvedAvatars(newMembers) {
    const cache = this._avatarCache
    const cloudUrls = this._avatarCloudUrls
    let mapped
    if (!cache) {
      mapped = newMembers
    } else {
      mapped = newMembers.map(m => {
        if (!m.avatarUrl || !m.avatarUrl.startsWith('cloud://')) return m
        if (cloudUrls[m.userId] && cloudUrls[m.userId] !== m.avatarUrl) {
          delete cache[m.userId]
          this._avatarInvalidated = true
        }
        cloudUrls[m.userId] = m.avatarUrl
        if (cache[m.userId]) {
          return { ...m, avatarUrl: cache[m.userId] }
        }
        return { ...m, avatarUrl: '' }
      })
    }
    // 内联 emoji 分配（避免跨方法调用被编译器优化）
    for (let i = 0; i < mapped.length; i++) {
      const m = mapped[i]
      if (m.avatarUrl) continue
      let hash = 0
      const id = m.userId || ''
      for (let j = 0; j < id.length; j++) {
        hash = ((hash << 5) - hash + id.charCodeAt(j)) | 0
      }
      const pick = EMOJI_POOL[Math.abs(hash) % EMOJI_POOL.length]
      mapped[i] = { ...m, _emoji: pick.emoji, _emojiBg: pick.bg }
    }
    return mapped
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
            // 检测房间是否被归档（房主结束房间），通知所有成员
            if (room.status === 'archived') {
              if (this._roomClosedHandled) return
              this._roomClosedHandled = true
              this.closeWatchers()
              wx.removeStorageSync('indexStatsCache')
              wx.showModal({
                title: '房间已结束',
                content: '房主已结束当前房间，数据已保存至战绩历史',
                showCancel: false,
                confirmText: '返回首页',
                success: () => {
                  wx.navigateBack()
                }
              })
              return
            }
            const newMembers = room.members || []
            const oldCount = this.data.members.length
            this._avatarInvalidated = false
            const mergeFn1 = this._mergeResolvedAvatars
            this.setData({
              roomData: room,
              members: mergeFn1 ? mergeFn1.call(this, newMembers) : newMembers,
              loading: false
            })
            this._checkIsSichuan()
            this.setMyInfo(room.members)
            this._refreshLogNicknames()
            // 成员数量变化（新成员加入）或有成员更换了头像 → 刷新头像
            if (newMembers.length !== oldCount || this._avatarInvalidated) {
              this.refreshAvatars()
            }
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
        const logs = (snapshot.docs || []).slice().sort((a, b) => {
          const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0
          const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0
          return tb - ta
        })
        this.setData({ scoreLogs: logs })
        this._refreshLogNicknames()
      }
    })
  },

  closeWatchers() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer)
      this._pollTimer = null
    }
    if (this._avatarRefreshTimer) {
      clearInterval(this._avatarRefreshTimer)
      this._avatarRefreshTimer = null
    }
    if (this._roomWatcher) {
      try { this._roomWatcher.close() } catch (e) {}
      this._roomWatcher = null
    }
    if (this._logWatcher) {
      try { this._logWatcher.close() } catch (e) {}
      this._logWatcher = null
    }
  },

  // 从 users 集合同步成员最新头像和昵称 + 生成临时下载链接（绕过安全规则）
  async refreshAvatars() {
    const members = this.data.members
    if (!members || members.length === 0) return

    const userIds = members.map(m => m.userId)

    // 从 _avatarCloudUrls 获取 cloud:// fileID（_mergeResolvedAvatars 可能已清空 members 中的 cloud:// URL）
    const memberAvatarUrls = {}
    const cloudUrls = this._avatarCloudUrls || {}
    userIds.forEach(id => {
      if (cloudUrls[id]) {
        memberAvatarUrls[id] = cloudUrls[id]
      }
    })
    // 补充：members 中仍有的 cloud:// URL
    members.forEach(m => {
      if (m.avatarUrl && m.avatarUrl.startsWith('cloud://')) {
        memberAvatarUrls[m.userId] = m.avatarUrl
      }
    })

    try {
      // 并行：查用户资料 + 获取头像临时链接
      const [userRes, tempRes] = await Promise.all([
        db.collection('users')
          .where({ _id: db.command.in(userIds) })
          .field({ _id: true, avatarUrl: true, nickname: true })
          .get()
          .catch(err => {
            console.warn('[refreshAvatars] users 集合查询失败（可能受安全规则限制）:', err)
            return { data: [] }
          }),
        cloud.getAvatarTempUrls(userIds, memberAvatarUrls).catch(err => {
          console.warn('[refreshAvatars] getAvatarTempUrls 失败:', err)
          return { code: -1, data: {}, error: err }
        })
      ])

      console.log('[refreshAvatars] userRes.data:', userRes.data.map(u => ({ id: u._id, hasAvatar: !!u.avatarUrl })))
      // 日志中截断 base64，只显示 URL 类型和长度
      const tempLog = {}
      if (tempRes && tempRes.data) {
        Object.keys(tempRes.data).forEach(uid => {
          const v = tempRes.data[uid]
          tempLog[uid] = v ? (v.startsWith('data:') ? `base64(${v.length}chars)` : v.substring(0, 60)) : 'empty'
        })
      }
      console.log('[refreshAvatars] tempRes summary:', JSON.stringify(tempLog))
      console.log('[refreshAvatars] memberAvatarUrls passed:', JSON.stringify(memberAvatarUrls))

      const userMap = {}
      userRes.data.forEach(u => { userMap[u._id] = u })
      const tempUrlMap = (tempRes && tempRes.code === 0 && tempRes.data) ? tempRes.data : {}
      console.log('[refreshAvatars] tempUrlMap keys:', Object.keys(tempUrlMap))

      let changed = false
      const cache = this._avatarCache || {}
      const cloudUrls = this._avatarCloudUrls || {}
      const updatedMembers = members.map(m => {
        const latest = userMap[m.userId]
        const newNickname = latest ? (latest.nickname || m.nickname) : m.nickname
        // users 集合有数据则用最新的，否则保留 room.members 中已有的 fileID
        const fileID = latest ? (latest.avatarUrl || '') : (m.avatarUrl || '')
        // 优先使用临时下载链接（绕过安全规则），回退到 fileID
        const displayUrl = tempUrlMap[m.userId] || fileID
        console.log(`[refreshAvatars] ${m.nickname}: tempUrl=${!!tempUrlMap[m.userId]}, fileID=${!!fileID}, displayUrl=${displayUrl ? displayUrl.substring(0, 30) + '...' : 'empty'}`)
        // 写入持久化缓存（非 cloud:// 的 URL 才缓存）
        if (tempUrlMap[m.userId] && !tempUrlMap[m.userId].startsWith('cloud://')) {
          cache[m.userId] = tempUrlMap[m.userId]
          cloudUrls[m.userId] = memberAvatarUrls[m.userId] || fileID
          this._saveLocalAvatarCache(m.userId, cloudUrls[m.userId], cache[m.userId])
        }
        if (displayUrl !== m.avatarUrl || newNickname !== m.nickname) {
          changed = true
          return { ...m, avatarUrl: displayUrl, nickname: newNickname }
        }
        return m
      })
      this._avatarCache = cache
      this._avatarCloudUrls = cloudUrls

      if (changed) {
        const enrichFn = this.enrichMemberEmojis
        this.setData({ members: enrichFn ? enrichFn.call(this, updatedMembers) : updatedMembers })
        this.setMyInfo(updatedMembers)
        this._refreshLogNicknames()
      }
    } catch (err) {
      console.error('刷新头像失败:', err)
    }
  },

  // 定时轮询兜底（10秒一次，防止 watcher 断连后数据不更新）
  startPolling(roomId) {
    if (this._pollTimer) {
      clearInterval(this._pollTimer)
    }
    this._pollTimer = setInterval(() => {
      this.pollRoomData(roomId)
    }, 10000)
  },

  // 定时刷新头像临时链接（90分钟一次，防止2小时过期后头像无法显示）
  startAvatarRefresh() {
    if (this._avatarRefreshTimer) {
      clearInterval(this._avatarRefreshTimer)
    }
    this._avatarRefreshTimer = setInterval(() => {
      this.refreshAvatars()
    }, 90 * 60 * 1000)
  },

  // 轮询拉取最新房间数据和计分日志
  async pollRoomData(roomId) {
    if (!roomId || this._unloaded) return
    try {
      const [roomRes, logsRes] = await Promise.all([
        db.collection('rooms').doc(roomId).get(),
        db.collection('scoreLogs')
          .where({ roomId })
          .orderBy('createdAt', 'desc')
          .limit(50)
          .get()
      ])

      if (this._unloaded) return

      const room = roomRes.data
      if (room) {
        const newMembers = room.members || []
        const oldCount = this.data.members.length
        this._avatarInvalidated = false
        const mergeFn2 = this._mergeResolvedAvatars
        this.setData({
          roomData: room,
          members: mergeFn2 ? mergeFn2.call(this, newMembers) : newMembers
        })
        this._checkIsSichuan()
        this.setMyInfo(room.members)
        // 成员数量变化或有成员更换头像 → 刷新头像
        if (newMembers.length !== oldCount || this._avatarInvalidated) {
          this.refreshAvatars()
        }
      }

      const logs = (logsRes.data || []).sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0
        return tb - ta
      })
      this.setData({ scoreLogs: logs })
      this._refreshLogNicknames()
    } catch (err) {
      // 网络瞬时错误降级为 warn，下一轮轮询自动恢复
      const msg = (err && err.message) || ''
      if (msg.includes('Failed to fetch') || msg.includes('timeout') || msg.includes('network')) {
        console.warn('轮询网络波动，将自动重试:', msg)
      } else {
        console.error('轮询刷新失败:', err)
      }
    }
  },

  // 下拉刷新（scroll-view refresher）
  async onPullDownRefresh() {
    if (this.data.refreshing) return
    this.setData({ refreshing: true })
    const roomId = this.data.roomId
    try {
      await this.pollRoomData(roomId)
      await this.refreshAvatars()
      wx.showToast({ title: '已刷新', icon: 'success' })
    } catch (err) {
      console.error('下拉刷新失败:', err)
      wx.showToast({ title: '刷新失败', icon: 'none' })
    } finally {
      this.setData({ refreshing: false })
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

  // 查看规则详情（加载内置规则分区 + 图片）
  // 从选择器调用时传入 rule 对象，标记 fromPicker
  async onShowRuleDetail(e) {
    const roomData = this.data.roomData
    if (!roomData && !e) return

    // 从选择器传入的规则对象
    const rule = e && e.currentTarget ? e.currentTarget.dataset.rule : (e || null)
    const fromPicker = !!rule

    const ruleName = rule ? rule.name : (roomData.ruleName || '未设置规则')
    let presetId = rule ? (rule.presetId || rule._id) : (roomData.ruleTemplateId || '')
    let description = rule ? (rule.description || '') : ''
    const ruleId = rule ? rule._id : ''

    // 从内置预设中匹配 presetId
    if (!presetId || !getRulesByPresetId(presetId).length) {
      const match = BUILTIN_TEMPLATES.find(t => t.name === ruleName)
      if (match) presetId = match.presetId
    }

    // 加载规则分区详情
    let rules = getRulesByPresetId(presetId)

    // 尝试从数据库加载完整模板（如果有 ruleTemplateId）
    const ruleTemplateId = rule ? rule._id : roomData.ruleTemplateId
    if (ruleTemplateId) {
      try {
        const res = await db.collection('ruleTemplates').doc(ruleTemplateId).get()
        if (res.data) {
          description = res.data.description || description
          if (res.data.rules && res.data.rules.length > 0) rules = res.data.rules
        }
      } catch (e) {
        // 模板不存在（内置预设），使用已有数据
      }
    }

    // 回退描述
    if (!description) {
      const tpl = BUILTIN_TEMPLATES.find(t => t.presetId === presetId)
      description = tpl ? tpl.description : ''
    }

    this.setData({
      showRuleDetail: true,
      ruleDetail: { name: ruleName, description, rules, _id: ruleId, fromPicker }
    })
  },

  onCloseRuleDetail() {
    this.setData({ showRuleDetail: false })
  },

  // 确认选择此玩法（从规则选择器打开的详情弹窗）
  onConfirmRulePick() {
    const detail = this.data.ruleDetail
    if (!detail || !detail._id) return

    const id = detail._id
    const name = detail.name

    // 更新本地显示
    this.setData({
      'roomData.ruleTemplateId': id,
      'roomData.ruleName': name,
      showRuleDetail: false,
      showRulePicker: false
    })
    this._checkIsSichuan()

    // 写入 localStorage（与个人页联动）
    wx.setStorageSync('selectedRuleId', id)
    wx.setStorageSync('selectedRuleName', name)

    // 同步到云端
    cloud.updateRoomRule(this.data.roomId, {
      ruleTemplateId: id,
      ruleName: name
    }).catch(err => {
      console.warn('同步规则到云端失败:', err)
    })

    wx.showToast({ title: `已选${name}`, icon: 'success' })
  },

  // ===== 规则选择器 =====
  onShowRulePicker() {
    if (!this.data.isOwner) {
      wx.showToast({ title: '只有房主可以设置', icon: 'none' })
      return
    }
    this.setData({ showRulePicker: true, expandedCategory: '' })
  },

  onCloseRulePicker() {
    this.setData({ showRulePicker: false })
  },

  onTogglePickerCategory(e) {
    const catId = e.currentTarget.dataset.catId
    console.log('[picker] toggle category:', catId, 'current:', this.data.expandedCategory)
    this.setData({
      expandedCategory: this.data.expandedCategory === catId ? '' : catId
    })
  },

  preventBubble() {},

  // 设置菜单操作
  onCloseSettings() {
    this.setData({ showSettings: false })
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

  onCloseInviteCard() {
    this.setData({ showInviteCard: false })
    const roomId = this.data.roomId
    if (roomId) {
      wx.setStorageSync(`inviteCardClosed_${roomId}`, true)
    }
  },

  // 点击修改头像
  onTapChooseAvatar() {
    // 先关闭设置面板，避免与系统相册 UI 冲突
    this.setData({ showSettings: false })
    setTimeout(() => {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          const tempPath = res.tempFilePaths[0]
          if (tempPath) {
            this._uploadAvatar(tempPath)
          }
        },
        fail: (err) => {
          console.warn('选择图片取消或失败:', err)
        }
      })
    }, 300)
  },

  // 上传头像通用方法
  async _uploadAvatar(tempPath) {
    if (this._avatarUploading) return
    this._avatarUploading = true
    try {
      wx.showLoading({ title: '上传头像...', mask: true })
      const app = getApp()
      const openid = app.globalData.openid || 'user'
      const ext = tempPath.split('.').pop() || 'png'
      const cloudPath = `avatars/${openid}_${Date.now()}.${ext}`
      const uploadRes = await wx.cloud.uploadFile({ cloudPath, filePath: tempPath })
      const fileID = uploadRes.fileID
      const res = await cloud.updateProfile({ avatarUrl: fileID })
      wx.hideLoading()
      if (res.code === 0) {
        const newAvatar = (res.data && res.data.avatarUrl) || fileID
        const members = this.data.members.map(m => {
          if (m.userId === this.data.myOpenId) return { ...m, avatarUrl: newAvatar }
          return m
        })
        const myInfo = { ...this.data.myInfo, avatarUrl: newAvatar }
        const enrichFn = this.enrichMemberEmojis
        this.setData({ members: enrichFn ? enrichFn.call(this, members) : members, myInfo })
        app.globalData.userInfo.avatarUrl = newAvatar
        wx.showToast({ title: '头像已更新', icon: 'success' })
      } else {
        wx.showToast({ title: '保存失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      console.error('保存头像失败:', err)
      wx.showToast({ title: '上传失败，请重试', icon: 'none' })
    } finally {
      this._avatarUploading = false
    }
  },

  async onChooseAvatar(e) {
    const tempPath = e.detail.avatarUrl
    if (tempPath) this._uploadAvatar(tempPath)
  },

  onEditNickname() {
    const myInfo = this.data.myInfo
    this.setData({
      editingNickname: true,
      showSettings: false,
      newNickname: myInfo ? myInfo.nickname : '',
      nicknameFocus: false
    })
    setTimeout(() => {
      this.setData({ nicknameFocus: true })
    }, 300)
  },

  onCancelNickname() {
    this.setData({ editingNickname: false, nicknameFocus: false, showSettings: true })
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

    // Save old nickname for rollback on failure
    const oldNickname = this.data.myInfo ? this.data.myInfo.nickname : ''

    // 先更新本地数据，页面立即响应
    const members = this.data.members.map(m => {
      if (m.userId === this.data.myOpenId) {
        return { ...m, nickname }
      }
      return m
    })
    const myInfo = { ...this.data.myInfo, nickname }

    const enrichFn1 = this.enrichMemberEmojis
    this.setData({ members: enrichFn1 ? enrichFn1.call(this, members) : members, myInfo, editingNickname: false, showSettings: true, nicknameFocus: false })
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
      // Rollback on failure
      const members = this.data.members.map(m => {
        if (m.userId === this.data.myOpenId) return { ...m, nickname: oldNickname }
        return m
      })
      const myInfo = { ...this.data.myInfo, nickname: oldNickname }
      const enrichFn2 = this.enrichMemberEmojis
      this.setData({ members: enrichFn2 ? enrichFn2.call(this, members) : members, myInfo })
    }
  },

  // 用当前成员列表刷新流水昵称 + 按时间间隔划分轮次，合并为一次 setData
  _refreshLogNicknames() {
    const logs = this.data.scoreLogs
    if (!logs || logs.length === 0) return

    const members = this.data.members || []
    const nicknameMap = {}
    members.forEach(m => {
      nicknameMap[m.userId] = m.nickname
    })

    // 1. 刷新昵称
    let nicknameChanged = false
    const nickUpdated = logs.map(log => {
      const fromNick = nicknameMap[log.fromUser.userId]
      const toNick = nicknameMap[log.toUser.userId]
      if (fromNick !== undefined && fromNick !== log.fromUser.nickname) nicknameChanged = true
      if (toNick !== undefined && toNick !== log.toUser.nickname) nicknameChanged = true
      if (fromNick !== undefined || toNick !== undefined) {
        return {
          ...log,
          fromUser: { ...log.fromUser, nickname: fromNick || log.fromUser.nickname },
          toUser: { ...log.toUser, nickname: toNick || log.toUser.nickname }
        }
      }
      return log
    })

    // 2. 划分轮次（两趟：先算总轮数，再反向编号，保证越新轮次越高）
    const GAP = 10 * 60 * 1000
    let rawRound = 1
    const rawGrouped = nickUpdated.map((log, i) => {
      let isNewRound = false
      if (i > 0) {
        const cur = log.createdAt ? new Date(log.createdAt).getTime() : 0
        const prev = nickUpdated[i - 1].createdAt ? new Date(nickUpdated[i - 1].createdAt).getTime() : 0
        if (prev - cur >= GAP) {
          rawRound++
          isNewRound = true
        }
      }
      return { ...log, _rawRound: rawRound, _newRound: isNewRound }
    })
    const totalRounds = rawRound
    const grouped = rawGrouped.map(log => ({
      ...log,
      _round: totalRounds - log._rawRound + 1,
      _newRound: log._newRound
    }))

    // 仅在昵称有变化或轮次标记需要更新时 setData
    if (nicknameChanged || this._roundVersion !== totalRounds) {
      this._roundVersion = totalRounds
      this.setData({ scoreLogs: grouped })
    }
  },

  onExitRoom() {
    const myInfo = this.data.myInfo
    if (myInfo && (myInfo.score || 0) !== 0) {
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
          wx.showLoading({ title: '处理中...', mask: true })
          cloud.closeRoom(this.data.roomId).then(() => {
            this._roomClosedHandled = true
            wx.hideLoading()
            wx.showToast({ title: '房间已结束', icon: 'success' })
            this.closeWatchers()
            wx.removeStorageSync('indexStatsCache')
            const t = setTimeout(() => wx.navigateBack(), 1500)
            this._navTimers.push(t)
          }).catch(err => {
            wx.hideLoading()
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
          wx.showLoading({ title: '结算中...', mask: true })
          cloud.settleRoom(this.data.roomId).then(() => {
            wx.hideLoading()
            wx.showToast({ title: '已结算', icon: 'success' })
            adUtil.resetScoreCount()
          }).catch(err => {
            wx.hideLoading()
            wx.showToast({ title: err.message || '结算失败', icon: 'none' })
          })
        }
      }
    })
  },

  // ===== 规则设置（仅房主） =====
  onShowRuleSettings() {
    const roomData = this.data.roomData
    if (!roomData) return
    this.setData({
      showSettings: false,
      showRuleSettings: true,
      _editTeaPercentage: (roomData.teaFund && roomData.teaFund.percentage) || 0,
      _editTeaUpperLimit: (roomData.teaFund && roomData.teaFund.upperLimit) || 0
    })
  },

  onCloseRuleSettings() {
    this.setData({ showRuleSettings: false })
  },

  onTeaPercentInc() {
    const v = this.data._editTeaPercentage
    if (v >= 50) return
    this.setData({ _editTeaPercentage: v + 1 })
  },

  onTeaPercentDec() {
    const v = this.data._editTeaPercentage
    if (v <= 0) return
    this.setData({ _editTeaPercentage: v - 1 })
  },

  onTeaLimitInc() {
    const v = this.data._editTeaUpperLimit
    this.setData({ _editTeaUpperLimit: v + (v >= 100 ? 50 : 10) })
  },

  onTeaLimitDec() {
    const v = this.data._editTeaUpperLimit
    if (v <= 0) return
    const step = v > 100 ? 50 : 10
    this.setData({ _editTeaUpperLimit: Math.max(0, v - step) })
  },

  async onSaveRuleSettings() {
    const { _editTeaPercentage, _editTeaUpperLimit, roomId } = this.data
    wx.showLoading({ title: '保存中...', mask: true })
    try {
      await cloud.updateRoomRule(roomId, {
        teaFund: { percentage: _editTeaPercentage, upperLimit: _editTeaUpperLimit }
      })
      wx.hideLoading()
      wx.showToast({ title: '已保存', icon: 'success' })
      this.setData({ showRuleSettings: false })
      // watcher 会自动刷新数据
    } catch (err) {
      wx.hideLoading()
      console.error('保存规则设置失败:', err)
      wx.showToast({ title: err.message || '保存失败', icon: 'none' })
    }
  },

  // ===== 番数计算器 =====
  _checkIsSichuan() {
    const roomData = this.data.roomData
    if (!roomData) {
      if (this.data.isSichuan) this.setData({ isSichuan: false })
      return
    }
    const name = roomData.ruleName || ''
    const isSc = name.includes('四川') || roomData.ruleTemplateId === 'sc_mahjong'
    if (isSc !== this.data.isSichuan) this.setData({ isSichuan: isSc })
  },

  onOpenFanCalc() {
    this.setData({ showFanCalc: true })
    this._computeFanResult()
  },

  onCloseFanCalc() {
    this.setData({ showFanCalc: false })
  },

  onFanSpecialTap(e) {
    this.setData({ fanSpecial: e.currentTarget.dataset.value })
    this._computeFanResult()
  },

  onFanBaseTap(e) {
    this.setData({ fanBase: e.currentTarget.dataset.value })
    this._computeFanResult()
  },

  onFanOverlayTap(e) {
    const key = e.currentTarget.dataset.key
    const overlay = { ...this.data.fanOverlay }
    overlay[key] = !overlay[key]
    this.setData({ fanOverlay: overlay })
    this._computeFanResult()
  },

  onFanRootInc() {
    if (this.data.fanRootCount >= 4) return
    this.setData({ fanRootCount: this.data.fanRootCount + 1 })
    this._computeFanResult()
  },

  onFanRootDec() {
    if (this.data.fanRootCount <= 0) return
    this.setData({ fanRootCount: this.data.fanRootCount - 1 })
    this._computeFanResult()
  },

  onFanReset() {
    this.setData({
      fanSpecial: '',
      fanBase: 'pinghu',
      fanOverlay: {},
      fanRootCount: 0
    })
    this._computeFanResult()
  },

  _computeFanResult() {
    const { fanBase, fanSpecial, fanOverlay, fanRootCount } = this.data

    if (fanSpecial === 'tianhu' || fanSpecial === 'dihu') {
      const name = fanSpecial === 'tianhu' ? '天胡' : '地胡'
      this.setData({
        fanResult: { totalFan: '封顶', multiplier: '封顶', formula: `${name} → 直接封顶，不叠加其他番型` }
      })
      return
    }

    const baseOpt = FAN_BASE_OPTIONS.find(o => o.key === fanBase) || FAN_BASE_OPTIONS[0]
    let totalFan = baseOpt.fan
    const parts = [`${baseOpt.name}(${baseOpt.fan}番)`]

    for (const opt of FAN_OVERLAY_OPTIONS) {
      if (fanOverlay[opt.key]) {
        totalFan += 1
        parts.push(`${opt.name}(+1番)`)
      }
    }

    if (fanRootCount > 0) {
      totalFan += fanRootCount
      parts.push(`根×${fanRootCount}(+${fanRootCount}番)`)
    }

    const multiplier = Math.pow(2, totalFan)
    const formula = parts.join(' + ') + ` = ${totalFan}番`

    this.setData({ fanResult: { totalFan, multiplier, formula } })
  },

  // ===== 首次进入房间引导 =====
  _checkNeedProfileGuide() {
    if (this._profileGuideShown) return
    const myInfo = this.data.myInfo
    if (!myInfo) return
    const nickname = (myInfo.nickname || '').trim()
    if (nickname && nickname !== '微信用户') return
    this._profileGuideShown = true
    this.setData({
      showProfileGuide: true,
      guideNickname: nickname === '微信用户' ? '' : nickname,
      guideAvatarPreview: myInfo.avatarUrl || '/images/default-avatar.jpg'
    })
  },

  onGuideChooseAvatar(e) {
    const tempPath = e.detail.avatarUrl
    if (!tempPath) return
    this.setData({
      guideAvatarTemp: tempPath,
      guideAvatarPreview: tempPath
    })
  },

  onGuideNicknameInput(e) {
    this.setData({ guideNickname: e.detail.value })
  },

  async onCompleteGuide() {
    const nickname = (this.data.guideNickname || '').trim()
    if (!nickname) {
      wx.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }
    if (nickname === '微信用户') {
      wx.showToast({ title: '请换一个昵称', icon: 'none' })
      return
    }

    this.setData({ guideSaving: true })
    try {
      // 上传头像（如果有选择）
      let avatarUrl = ''
      if (this.data.guideAvatarTemp) {
        const app = getApp()
        const openid = app.globalData.openid || 'user'
        const ext = this.data.guideAvatarTemp.split('.').pop() || 'png'
        const cloudPath = `avatars/${openid}_${Date.now()}.${ext}`
        const uploadRes = await wx.cloud.uploadFile({ cloudPath, filePath: this.data.guideAvatarTemp })
        avatarUrl = uploadRes.fileID
      }

      // 更新个人资料
      const updateData = { nickname }
      if (avatarUrl) updateData.avatarUrl = avatarUrl
      await cloud.updateProfile(updateData)

      // 更新本地数据
      const members = this.data.members.map(m => {
        if (m.userId === this.data.myOpenId) {
          return { ...m, nickname, avatarUrl: avatarUrl || m.avatarUrl }
        }
        return m
      })
      const myInfo = { ...this.data.myInfo, nickname, avatarUrl: avatarUrl || this.data.myInfo.avatarUrl }

      const enrichFn3 = this.enrichMemberEmojis
      this.setData({
        members: enrichFn3 ? enrichFn3.call(this, members) : members,
        myInfo,
        showProfileGuide: false,
        guideSaving: false
      })
      this._refreshLogNicknames()

      // 同步 globalData
      const app = getApp()
      if (app.globalData.userInfo) {
        app.globalData.userInfo.nickname = nickname
        if (avatarUrl) app.globalData.userInfo.avatarUrl = avatarUrl
      }

      wx.showToast({ title: '设置成功', icon: 'success' })
    } catch (err) {
      console.error('保存个人资料失败:', err)
      this.setData({ guideSaving: false })
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
    }
  },

  onSkipGuide() {
    this.setData({ showProfileGuide: false })
  },

  // 分享
  onShareAppMessage() {
    return {
      title: `来打牌！房间号 ${this.data.roomCode}`,
      path: `/pages/room/room?roomCode=${this.data.roomCode}`
    }
  }
})
