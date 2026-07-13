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

/**
 * 根据 userId 哈希稳定分配 emoji（同一用户每次都是同一个）
 */
function enrichMemberEmojis(members) {
  if (!members || members.length === 0) return members
  return members.map(m => {
    if (m.avatarUrl) return m
    // 用 userId 简单哈希取模
    let hash = 0
    const id = m.userId || ''
    for (let i = 0; i < id.length; i++) {
      hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0
    }
    const pick = EMOJI_POOL[Math.abs(hash) % EMOJI_POOL.length]
    return { ...m, _emoji: pick.emoji, _emojiBg: pick.bg }
  })
}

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
    expandedCategory: ''
  },

  _roomWatcher: null,
  _logWatcher: null,
  _navTimers: [],
  _pollTimer: null,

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

  // 初始化房间（房主创建后进入）
  initRoom(roomId) {
    wx.showLoading({ title: '加载中...', mask: true })
    // 检查邀请卡片是否已关闭过（按房间记忆）
    const inviteClosed = wx.getStorageSync(`inviteCardClosed_${roomId}`)
    if (inviteClosed) {
      this.setData({ showInviteCard: false })
    }
    // 先拉一次房间数据
    db.collection('rooms').doc(roomId).get().then(res => {
      wx.hideLoading()
      const room = res.data
      this.setData({
        roomData: room,
        roomCode: room.roomCode,
        members: enrichMemberEmojis(room.members || []),
        loading: false,
        isOwner: room.ownerId === this.data.myOpenId
      })
      this._checkIsSichuan()
      this.setMyInfo(room.members)
      this.startRoomWatch(roomId)
      this.startLogWatch(roomId)
      this.startPolling(roomId)
      this.refreshAvatars()
      // 初始化底部 Banner 广告
      adUtil.initBannerAd(this, { bottom: 20 })
    }).catch(err => {
      wx.hideLoading()
      console.error('获取房间失败', err)
      wx.showToast({ title: '房间不存在', icon: 'none' })
      const t = setTimeout(() => wx.navigateBack(), 1500)
      this._navTimers.push(t)
    })
  },

  // 通过 roomCode 加入房间
  joinByCode(roomCode) {
    wx.showLoading({ title: '加入中...', mask: true })
    cloud.joinRoom(roomCode).then(res => {
      if (res.code === 0) {
        const roomId = res.data.roomId
        this.setData({ roomId })
        this.initRoom(roomId) // initRoom will show its own loading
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
              members: enrichMemberEmojis(room.members || []),
              loading: false
            })
            this._checkIsSichuan()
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
    if (this._roomWatcher) {
      try { this._roomWatcher.close() } catch (e) {}
      this._roomWatcher = null
    }
    if (this._logWatcher) {
      try { this._logWatcher.close() } catch (e) {}
      this._logWatcher = null
    }
  },

  // 从 users 集合同步成员最新头像和昵称（修复通过分享卡片进入时头像未刷新）
  async refreshAvatars() {
    const members = this.data.members
    if (!members || members.length === 0) return

    const userIds = members.map(m => m.userId)
    try {
      const res = await db.collection('users')
        .where({ _id: db.command.in(userIds) })
        .field({ _id: true, avatarUrl: true, nickname: true })
        .get()

      const userMap = {}
      res.data.forEach(u => { userMap[u._id] = u })

      let changed = false
      const updatedMembers = members.map(m => {
        const latest = userMap[m.userId]
        if (!latest) return m
        const newAvatar = latest.avatarUrl || ''
        const newNickname = latest.nickname || m.nickname
        if (newAvatar !== m.avatarUrl || newNickname !== m.nickname) {
          changed = true
          return { ...m, avatarUrl: newAvatar, nickname: newNickname }
        }
        return m
      })

      if (changed) {
        this.setData({ members: enrichMemberEmojis(updatedMembers) })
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
        this.setData({
          roomData: room,
          members: enrichMemberEmojis(newMembers)
        })
        this._checkIsSichuan()
        this.setMyInfo(room.members)
        // 仅在成员数量变化时兜底刷新头像（避免每 10 秒查一次 users 集合）
        if (newMembers.length !== oldCount) {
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

  async onChooseAvatar(e) {
    if (this._avatarUploading) return
    this._avatarUploading = true
    const tempPath = e.detail.avatarUrl
    if (!tempPath) {
      this._avatarUploading = false
      return
    }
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
        // 更新本地成员列表中的头像
        const members = this.data.members.map(m => {
          if (m.userId === this.data.myOpenId) return { ...m, avatarUrl: newAvatar }
          return m
        })
        const myInfo = { ...this.data.myInfo, avatarUrl: newAvatar }
        this.setData({ members: enrichMemberEmojis(members), myInfo })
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

    this.setData({ members: enrichMemberEmojis(members), myInfo, editingNickname: false, showSettings: true, nicknameFocus: false })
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
      this.setData({ members: enrichMemberEmojis(members), myInfo })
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
            wx.hideLoading()
            wx.showToast({ title: '房间已结束', icon: 'success' })
            this.closeWatchers()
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

  // 分享
  onShareAppMessage() {
    return {
      title: `来打牌！房间号 ${this.data.roomCode}`,
      path: `/pages/room/room?roomCode=${this.data.roomCode}`
    }
  }
})
