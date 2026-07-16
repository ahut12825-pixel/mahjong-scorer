// pages/profile/profile.js
const cloud = require('../../utils/cloud')
const { BUILTIN_CATEGORIES, getRulesByPresetId } = require('../../utils/rulePresets')
const { checkAchievements } = require('../../utils/achievements')
const nearby = require('../../utils/nearby')

// 骰子点阵映射（3×3 网格，true = 显示圆点）
// 布局: [0,1,2 / 3,4,5 / 6,7,8] = [左上,上,右上 / 左,中,右 / 左下,下,右下]
const DICE_DOT_MAP = {
  1: [0,0,0, 0,1,0, 0,0,0],
  2: [0,0,1, 0,0,0, 1,0,0],
  3: [0,0,1, 0,1,0, 1,0,0],
  4: [1,0,1, 0,0,0, 1,0,1],
  5: [1,0,1, 0,1,0, 1,0,1],
  6: [1,0,1, 1,0,1, 1,0,1]
}

// 四川麻将底番选项
const FAN_BASE_OPTIONS = [
  { key: 'pinghu',       name: '平胡',       fan: 0, multiplier: 1 },
  { key: 'pengpenghu',   name: '碰碰胡',     fan: 1, multiplier: 2 },
  { key: 'qidui',        name: '七对',       fan: 2, multiplier: 4 },
  { key: 'qingyise',     name: '清一色',     fan: 2, multiplier: 4 },
  { key: 'longqidui',    name: '龙七对',     fan: 3, multiplier: 8 },
  { key: 'jingoudiao',   name: '金钩钓',     fan: 3, multiplier: 8 },
  { key: 'qingqidui',    name: '清七对',     fan: 4, multiplier: 16 },
  { key: 'shuanglongqd', name: '双龙七对',   fan: 4, multiplier: 16 },
  { key: 'qingjingou',   name: '清金钩钓',   fan: 4, multiplier: 16 },
  { key: 'sanlongqd',    name: '三龙七对',   fan: 5, multiplier: 32 },
  { key: 'shibaluohan',  name: '十八罗汉',   fan: 5, multiplier: 32 },
  { key: 'qingsblh',     name: '清十八罗汉', fan: 6, multiplier: 64 }
]

// 叠加番选项
const FAN_OVERLAY_OPTIONS = [
  { key: 'zimo',      name: '自摸' },
  { key: 'ganghua',   name: '杠上花' },
  { key: 'gangpao',   name: '杠上炮' },
  { key: 'qianggang', name: '抢杠胡' },
  { key: 'haidi',     name: '海底捞月' }
]

Page({
  data: {
    userInfo: null,
    stats: null,
    loading: true,
    // 头像编辑
    tempAvatarPath: '',
    avatarChanged: false,
    saving: false,
    // 昵称弹窗
    showNicknameModal: false,
    nicknameFocus: false,
    editNickname: '',
    // 附近棋牌室
    nearbyLoading: false,
    nearbyLoaded: false,
    nearbyShow: false,
    nearbyPlaces: [],
    // 成就徽章
    badges: [],
    // 工具箱 - 地方玩法
    rulesShow: false,
    ruleCategories: [],
    expandedCategory: '',
    selectedRuleId: '',
    selectedRuleName: '',
    // 玩法详情弹窗
    showRuleDetail: false,
    detailRule: null,
    // 掷骰子
    showDice: false,
    diceRolling: false,
    diceValues: [1, 1],
    diceDots: [DICE_DOT_MAP[1], DICE_DOT_MAP[1]],
    // 番数计算器
    showFanCalc: false,
    fanSpecial: '',
    fanBase: 'pinghu',
    fanOverlay: {},
    fanRootCount: 0,
    fanBaseOptions: FAN_BASE_OPTIONS,
    fanOverlayOptions: FAN_OVERLAY_OPTIONS,
    fanResult: { totalFan: 0, multiplier: 1, formula: '请选择底番' },
    // 战绩海报
    showPosterPreview: false,
    posterTempPath: '',
    // 版本号
    version: ''
  },

  _originalNickname: '',

  onShow() {
    this.loadProfile()
    this.loadRuleTemplates()
    // 读取小程序版本号
    try {
      const accountInfo = wx.getAccountInfoSync()
      const version = accountInfo.miniProgram.version
      if (version) this.setData({ version })
    } catch (e) {}
  },

  onHide() {
    if (this._diceTimer) {
      clearInterval(this._diceTimer)
      this._diceTimer = null
    }
  },

  onUnload() {
    if (this._diceTimer) {
      clearInterval(this._diceTimer)
      this._diceTimer = null
    }
  },

  loadProfile() {
    const app = getApp()
    const userInfo = app.globalData.userInfo || {}
    const nickname = userInfo.nickname || '微信用户'
    this._originalNickname = nickname

    // 先用缓存数据立即渲染，不显示 loading
    const cached = wx.getStorageSync('cachedStats')
    if (cached && cached.data) {
      const stats = { ...cached.data }
      stats.ties = Math.max(0, (stats.games || 0) - (stats.wins || 0) - (stats.losses || 0))
      stats.winRateInt = Math.round(parseFloat(stats.winRate)) || 0
      this.setData({ userInfo, stats })
      const result = checkAchievements(stats)
      this.setData({ badges: result.badges })
      // 缓存 60 秒内不重复请求
      if (cached.ts && Date.now() - cached.ts < 60000) return
    } else {
      this.setData({ loading: true, userInfo })
    }

    // 后台静默刷新
    cloud.appInit().then(res => {
      if (res.code === 0) {
        const stats = res.data
        const ties = Math.max(0, (stats.games || 0) - (stats.wins || 0) - (stats.losses || 0))
        stats.ties = ties
        stats.winRateInt = Math.round(parseFloat(stats.winRate)) || 0
        this.setData({ userInfo, stats, loading: false })
        // 写入缓存
        wx.setStorageSync('cachedStats', { data: stats, ts: Date.now() })
        const result = checkAchievements(stats)
        this.setData({ badges: result.badges })
      } else {
        this.setData({ userInfo, loading: false })
      }
    }).catch(err => {
      console.error('获取统计失败', err)
      this.setData({ userInfo, loading: false })
    })
  },

  // ===== 头像 =====
  onChooseAvatar(e) {
    const tempPath = e.detail.avatarUrl
    if (tempPath) {
      this.setData({ tempAvatarPath: tempPath, avatarChanged: true })
    }
  },

  async onSaveAvatar() {
    if (this.data.saving) return
    if (!this.data.avatarChanged || !this.data.tempAvatarPath) return

    this.setData({ saving: true })
    try {
      wx.showLoading({ title: '上传头像...', mask: true })
      const app = getApp()
      const openid = app.globalData.openid || 'user'
      const ext = this.data.tempAvatarPath.split('.').pop() || 'png'
      const cloudPath = `avatars/${openid}_${Date.now()}.${ext}`

      const uploadRes = await wx.cloud.uploadFile({
        cloudPath,
        filePath: this.data.tempAvatarPath
      })
      const fileID = uploadRes.fileID

      const res = await cloud.updateProfile({ avatarUrl: fileID })
      wx.hideLoading()

      if (res.code === 0) {
        const newAvatar = (res.data && res.data.avatarUrl) || fileID
        app.globalData.userInfo.avatarUrl = newAvatar
        this.setData({
          saving: false,
          avatarChanged: false,
          tempAvatarPath: '',
          'userInfo.avatarUrl': newAvatar
        })
        wx.showToast({ title: '保存成功', icon: 'success' })
      } else {
        this.setData({ saving: false })
        wx.showToast({ title: res.message || '保存失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      console.error('保存头像失败:', JSON.stringify(err), err)
      this.setData({ saving: false })
      wx.showToast({ title: err.message || '保存头像失败', icon: 'none' })
    }
  },

  // ===== 昵称编辑弹窗 =====
  onEditNickname() {
    this.setData({
      showNicknameModal: true,
      editNickname: this._originalNickname,
      nicknameFocus: false
    })
    setTimeout(() => {
      this.setData({ nicknameFocus: true })
    }, 150)
  },

  onCloseNicknameModal() {
    this.setData({ showNicknameModal: false, nicknameFocus: false })
  },

  onNicknameInput(e) {
    this.setData({ editNickname: e.detail.value })
  },

  async onConfirmNickname() {
    const nickname = this.data.editNickname.trim()
    if (!nickname) {
      wx.showToast({ title: '昵称不能为空', icon: 'none' })
      return
    }
    if (nickname === this._originalNickname) {
      this.onCloseNicknameModal()
      return
    }

    this.setData({ showNicknameModal: false, nicknameFocus: false })
    wx.showLoading({ title: '保存中...', mask: true })

    try {
      const res = await cloud.updateProfile({ nickname })
      wx.hideLoading()

      if (res.code === 0) {
        const newNickname = (res.data && res.data.nickname) || nickname
        const app = getApp()
        app.globalData.userInfo.nickname = newNickname
        this._originalNickname = newNickname
        this.setData({ 'userInfo.nickname': newNickname })
        wx.showToast({ title: '修改成功', icon: 'success' })
      } else {
        wx.showToast({ title: res.message || '修改失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      console.error('修改昵称失败:', JSON.stringify(err), err)
      wx.showToast({ title: err.message || '修改失败', icon: 'none' })
    }
  },

  preventBubble() {},

  // ===== 成就徽章 =====
  onBadgeTap(e) {
    const badge = e.currentTarget.dataset.badge
    if (!badge) return
    wx.showToast({
      title: badge.unlocked ? `${badge.name} ✓` : badge.desc,
      icon: 'none',
      duration: 1500
    })
  },

  // ===== 工具箱 - 地方玩法 =====
  loadRuleTemplates() {
    if (this._templatesLoadedAt && Date.now() - this._templatesLoadedAt < 60000) return

    const selectedRuleId = wx.getStorageSync('selectedRuleId') || ''
    const selectedRuleName = wx.getStorageSync('selectedRuleName') || ''
    this.setData({ selectedRuleId, selectedRuleName })

    // 自动展开包含已选玩法的分类
    let expandedCategory = ''
    if (selectedRuleId) {
      for (const cat of BUILTIN_CATEGORIES) {
        if (cat.children.some(c => c._id === selectedRuleId)) {
          expandedCategory = cat.id
          break
        }
      }
    }

    // 先用内置分类填充，云函数返回后再替换
    this.setData({ ruleCategories: BUILTIN_CATEGORIES, expandedCategory })
    this._templatesLoadedAt = Date.now()

    cloud.getRuleTemplates().then(res => {
      if (res.code === 0 && res.data.templates && res.data.templates.length > 0) {
        // 云函数返回扁平列表时，按分类重组
        const cloudTemplates = res.data.templates
        const categories = BUILTIN_CATEGORIES.map(cat => ({
          ...cat,
          children: cat.children.map(child =>
            cloudTemplates.find(t => t._id === child._id) || child
          )
        }))
        this.setData({ ruleCategories: categories })
      }
    }).catch(err => {
      console.error('获取规则模板失败:', err)
      // 云函数未部署时静默失败，内置模板已可用
    })
  },

  onToggleRules() {
    this.setData({ rulesShow: !this.data.rulesShow })
  },

  onToggleCategory(e) {
    const catId = e.currentTarget.dataset.catId
    this.setData({
      expandedCategory: this.data.expandedCategory === catId ? '' : catId
    })
  },

  onShowRuleDetail(e) {
    const rule = e.currentTarget.dataset.rule
    if (!rule) return
    const presetId = rule.presetId || rule._id
    const rules = rule.rules || getRulesByPresetId(presetId)
    // 找到所属分类的 icon
    let catIcon = '🎴'
    for (const cat of this.data.ruleCategories) {
      if (cat.children.some(c => c._id === rule._id)) {
        catIcon = cat.icon
        break
      }
    }
    this.setData({ showRuleDetail: true, detailRule: { ...rule, rules, catIcon } })
  },

  onCloseRuleDetail() {
    this.setData({ showRuleDetail: false, detailRule: null })
  },

  onConfirmRule() {
    const rule = this.data.detailRule
    if (!rule) return
    const id = rule._id || ''
    const name = rule.name || ''
    this.setData({
      selectedRuleId: id,
      selectedRuleName: name,
      rulesShow: false,
      showRuleDetail: false,
      detailRule: null
    })
    wx.setStorageSync('selectedRuleId', id)
    wx.setStorageSync('selectedRuleName', name)
    wx.showToast({ title: `已选: ${name}`, icon: 'none' })
  },

  // ===== 附近棋牌室 =====
  onToggleNearby() {
    if (this.data.nearbyLoading) return

    if (this.data.nearbyLoaded) {
      this.setData({ nearbyShow: !this.data.nearbyShow })
      return
    }

    this.loadNearby()
  },

  loadNearby() {
    this.setData({ nearbyLoading: true })

    nearby.searchNearby()
      .then(places => {
        this.setData({
          nearbyLoading: false,
          nearbyLoaded: true,
          nearbyShow: true,
          nearbyPlaces: places
        })
      })
      .catch(err => {
        console.error('搜索附近失败:', err.message)
        this.setData({ nearbyLoading: false })
        if (err.isAuthError) {
          wx.showModal({
            title: '需要定位权限',
            content: '请在设置中允许获取位置信息，用于查找附近棋牌室',
            confirmText: '去设置',
            success: (res) => {
              if (res.confirm) wx.openSetting()
            }
          })
        } else {
          wx.showToast({ title: err.message || '搜索失败', icon: 'none', duration: 2500 })
        }
      })
  },

  onCallPlace(e) {
    nearby.callPlace(e.currentTarget.dataset.phone)
  },

  onNavToPlace(e) {
    const { lat, lng, name, addr } = e.currentTarget.dataset
    nearby.navToPlace({ lat, lng, name, addr })
  },

  // ===== 掷骰子 =====
  onOpenDice() {
    this.setData({ showDice: true })
  },

  onCloseDice() {
    if (this._diceTimer) {
      clearTimeout(this._diceTimer)
      this._diceTimer = null
    }
    this.setData({ showDice: false, diceRolling: false })
  },

  _setDiceValues(values) {
    this.setData({
      diceValues: values,
      diceDots: values.map(v => DICE_DOT_MAP[v] || DICE_DOT_MAP[1])
    })
  },

  onRollDice() {
    if (this.data.diceRolling) return
    this.setData({ diceRolling: true })

    const finalValues = [
      Math.floor(Math.random() * 6) + 1,
      Math.floor(Math.random() * 6) + 1
    ]

    let elapsed = 0
    const roll = () => {
      elapsed += 60
      if (elapsed < 600) {
        this._setDiceValues([Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1])
        this._diceTimer = setTimeout(roll, 60)
      } else if (elapsed < 1000) {
        this._setDiceValues([Math.floor(Math.random() * 6) + 1, Math.floor(Math.random() * 6) + 1])
        this._diceTimer = setTimeout(roll, 120)
      } else {
        this._setDiceValues(finalValues)
        this._diceTimer = setTimeout(() => {
          this.setData({ diceRolling: false })
          this._diceTimer = null
        }, 200)
      }
    }
    this._diceTimer = setTimeout(roll, 60)
  },

  // ===== 番数计算器 =====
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
    this.setData({ [`fanOverlay.${key}`]: !this.data.fanOverlay[key] })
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

  // ===== 战绩海报 =====
  onGeneratePoster() {
    wx.showLoading({ title: '生成海报中...', mask: true })
    const myOpenId = getApp().globalData.openid || ''
    const db = cloud.getDb()

    // 并行获取所有数据（房间可选，不强制要求活跃房间）
    Promise.all([
      db.collection('rooms')
        .where({ 'members.userId': myOpenId, status: 'active' })
        .orderBy('updatedAt', 'desc').limit(1).get()
        .catch(() => ({ data: [] })),
      db.collection('scoreLogs')
        .where({ $or: [{ 'fromUser.userId': myOpenId }, { 'toUser.userId': myOpenId }] })
        .orderBy('createdAt', 'desc').limit(1).get()
        .catch(() => ({ data: [] }))
    ]).then(([roomRes, logRes]) => {
      const rooms = roomRes.data || []
      const room = rooms.length > 0 ? rooms[0] : null
      const logs = logRes.data || []
      const qrTempPath = '/images/poster-qr.jpg'

      // 最近一次牌局得分
      let recentGame = null
      if (logs.length > 0) {
        const log = logs[0]
        const isFrom = log.fromUser && log.fromUser.userId === myOpenId
        const score = isFrom ? -log.score : log.score
        const opponent = isFrom ? log.toUser.nickname : log.fromUser.nickname
        recentGame = { score, opponent, timeStr: log.timeStr || '' }
      }

      // 用户数据：优先页面已加载的，否则取默认
      const stats = this.data.stats || { totalScore: 0, wins: 0, losses: 0, ties: 0, winRate: 0 }
      const badges = (this.data.badges || []).filter(b => b.unlocked)
      const userInfo = this.data.userInfo || { nickname: '微信用户', avatarUrl: '' }

      this._posterRoomData = room
      setTimeout(() => {
        this._drawPoster({ room, stats, badges, recentGame, qrTempPath, userInfo }).then(tempPath => {
          wx.hideLoading()
          this.setData({ showPosterPreview: true, posterTempPath: tempPath })
        }).catch(err => {
          wx.hideLoading()
          console.error('海报生成失败:', err)
          wx.showToast({ title: '海报生成失败', icon: 'none' })
        })
      }, 100)
    }).catch(err => {
      wx.hideLoading()
      console.error('获取数据失败:', err)
      wx.showToast({ title: '数据加载失败', icon: 'none' })
    })
  },

  _drawPoster({ room, stats, badges, recentGame, qrTempPath, userInfo }) {
    return new Promise((resolve, reject) => {
      const query = wx.createSelectorQuery()
      query.select('#posterCanvas').fields({ node: true, size: true }).exec(res => {
        if (!res || !res[0] || !res[0].node) {
          reject(new Error('Canvas not found'))
          return
        }

        const canvas = res[0].node
        const ctx = canvas.getContext('2d')
        const dpr = wx.getSystemInfoSync().pixelRatio || 2
        const W = 375, H = 600
        canvas.width = W * dpr
        canvas.height = H * dpr
        ctx.scale(dpr, dpr)
        this._posterCanvas = canvas
        this._posterDpr = dpr
        const P = 28

        // 预加载头像图片（cloud:// URL 需先转为 HTTPS 临时链接）
        const avatarUrl = userInfo.avatarUrl || ''
        const loadAvatar = () => new Promise(resImg => {
          if (!avatarUrl) { resImg(null); return }

          const doLoad = (url) => {
            const img = canvas.createImage()
            img.onload = () => resImg(img)
            img.onerror = () => resImg(null)
            img.src = url
          }

          if (avatarUrl.startsWith('cloud://')) {
            wx.cloud.getTempFileURL({
              fileList: [avatarUrl],
              success: r => {
                const httpsUrl = r.fileList && r.fileList[0] && r.fileList[0].tempFileURL
                httpsUrl ? doLoad(httpsUrl) : resImg(null)
              },
              fail: () => resImg(null)
            })
          } else {
            doLoad(avatarUrl)
          }
        })

        loadAvatar().then(avatarImg => {
          // ===== 1. 白色背景 =====
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, W, H)

          // ===== 2. 顶部红色细条 =====
          ctx.fillStyle = '#e53935'
          ctx.fillRect(0, 0, W, 5)

          // 品牌名（居中）
          ctx.fillStyle = '#e53935'
          ctx.font = 'bold 24px sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('胡了没', W / 2, 36)
          ctx.font = '10px sans-serif'
          ctx.fillStyle = '#bbb'
          ctx.fillText('麻将计分助手', W / 2, 52)

          // 头像 + 昵称行
          const avatarCY = 82
          const avatarR = 20
          const nickname = (userInfo.nickname || '微信用户').trim()
          const nickDisplay = nickname.length > 10 ? nickname.slice(0, 10) + '...' : nickname

          // 先量昵称宽度，整体居中
          ctx.font = 'bold 15px sans-serif'
          const nickW = ctx.measureText(nickDisplay).width
          const totalW = avatarR * 2 + 10 + nickW
          const startX = (W - totalW) / 2
          const avatarCX = startX + avatarR

          // 圆形头像
          ctx.save()
          ctx.beginPath()
          ctx.arc(avatarCX, avatarCY, avatarR, 0, Math.PI * 2)
          ctx.closePath()
          ctx.clip()
          if (avatarImg) {
            ctx.drawImage(avatarImg, avatarCX - avatarR, avatarCY - avatarR, avatarR * 2, avatarR * 2)
          } else {
            ctx.fillStyle = '#f5f5f5'
            ctx.fill()
            ctx.fillStyle = '#999'
            ctx.font = 'bold 18px sans-serif'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            const initial = (userInfo.nickname || '?').charAt(0)
            ctx.fillText(initial, avatarCX, avatarCY)
            ctx.textBaseline = 'alphabetic'
          }
          ctx.restore()
          // 头像边框
          ctx.beginPath()
          ctx.arc(avatarCX, avatarCY, avatarR, 0, Math.PI * 2)
          ctx.strokeStyle = '#eee'
          ctx.lineWidth = 1
          ctx.stroke()

          // 昵称
          ctx.fillStyle = '#333'
          ctx.font = 'bold 15px sans-serif'
          ctx.textAlign = 'left'
          ctx.fillText(nickDisplay, avatarCX + avatarR + 10, avatarCY + 5)

          // ===== 3. 战绩区 =====
          const totalScore = stats.totalScore || 0
          const wins = stats.wins || 0
          const losses = stats.losses || 0
          const ties = stats.ties || 0
          const winRate = Math.round(parseFloat(stats.winRate)) || 0

          const statsY = 120
          const colW = (W - P * 2) / 4
          const cols = [
            { value: (totalScore >= 0 ? '+' : '') + totalScore, label: '总积分', color: totalScore >= 0 ? '#e53935' : '#2e7d32' },
            { value: wins, label: '胜', color: '#2e7d32' },
            { value: losses, label: '负', color: '#e53935' },
            { value: winRate + '%', label: '胜率', color: '#333' }
          ]
          cols.forEach((col, i) => {
            const cx = P + colW * i + colW / 2
            ctx.textAlign = 'center'
            ctx.font = 'bold 22px sans-serif'
            ctx.fillStyle = col.color
            ctx.fillText(String(col.value), cx, statsY)
            ctx.font = '10px sans-serif'
            ctx.fillStyle = '#999'
            ctx.fillText(col.label, cx, statsY + 16)
          })
          if (ties > 0) {
            ctx.font = '9px sans-serif'
            ctx.fillStyle = '#bbb'
            ctx.textAlign = 'center'
            ctx.fillText(`(${ties}平)`, P + colW * 3 + colW / 2, statsY + 28)
          }

          let curY = statsY + 42

          // ===== 4. 成就徽章 =====
          if (badges.length > 0) {
            ctx.strokeStyle = '#f0f0f0'
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(P, curY)
            ctx.lineTo(W - P, curY)
            ctx.stroke()
            curY += 14

            ctx.textAlign = 'left'
            ctx.font = 'bold 12px sans-serif'
            ctx.fillStyle = '#999'
            ctx.fillText('成就', P, curY)
            curY += 18

            let bx = P
            const maxBadges = Math.min(badges.length, 5)
            for (let i = 0; i < maxBadges; i++) {
              const badge = badges[i]
              const label = `${badge.icon || '🏆'} ${badge.name}`
              ctx.font = '11px sans-serif'
              const tw = ctx.measureText(label).width
              const pillW = tw + 16
              if (bx + pillW > W - P) { bx = P; curY += 26 }
              ctx.fillStyle = '#fff8e1'
              this._roundRect(ctx, bx, curY - 10, pillW, 20, 10)
              ctx.fill()
              ctx.fillStyle = '#e65100'
              ctx.textAlign = 'left'
              ctx.font = '11px sans-serif'
              ctx.fillText(label, bx + 8, curY + 4)
              bx += pillW + 8
            }
            curY += 26
          }

          // ===== 5. 最近牌局 =====
          ctx.strokeStyle = '#f0f0f0'
          ctx.beginPath()
          ctx.moveTo(P, curY)
          ctx.lineTo(W - P, curY)
          ctx.stroke()
          curY += 14

          ctx.textAlign = 'left'
          ctx.font = 'bold 12px sans-serif'
          ctx.fillStyle = '#999'
          ctx.fillText('最近牌局', P, curY)
          curY += 20

          if (recentGame) {
            ctx.fillStyle = '#333'
            ctx.font = '14px sans-serif'
            const oppName = (recentGame.opponent || '玩家').trim()
            const oppDisplay = oppName.length > 8 ? oppName.slice(0, 8) + '...' : oppName
            ctx.textAlign = 'left'
            ctx.fillText(`vs ${oppDisplay}`, P, curY)

            ctx.textAlign = 'right'
            ctx.font = 'bold 18px sans-serif'
            ctx.fillStyle = recentGame.score >= 0 ? '#e53935' : '#2e7d32'
            ctx.fillText(
              (recentGame.score >= 0 ? '+' : '') + recentGame.score,
              W - P, curY + 1
            )

            if (recentGame.timeStr) {
              curY += 16
              ctx.textAlign = 'left'
              ctx.font = '10px sans-serif'
              ctx.fillStyle = '#ccc'
              ctx.fillText(recentGame.timeStr, P, curY)
            }
          } else {
            ctx.fillStyle = '#ddd'
            ctx.font = '12px sans-serif'
            ctx.textAlign = 'left'
            ctx.fillText('暂无牌局记录', P, curY)
          }
          curY += 30

          // 在画二维码之前，先导出当前画面作为分享缩略图（不含QR码）
          wx.canvasToTempFilePath({
            canvas,
            x: 0, y: 0,
            width: W * dpr, height: H * dpr,
            destWidth: W * dpr, destHeight: H * dpr,
            fileType: 'png',
            quality: 1,
            success: r => { this._posterThumbPath = r.tempFilePath }
          })

          // ===== 6. 二维码 =====
          const finishPoster = () => {
            setTimeout(() => {
              this._exportCanvas(canvas, W, H, dpr).then(resolve).catch(reject)
            }, 300)
          }

          if (qrTempPath) {
            const qrImg = canvas.createImage()
            qrImg.onload = () => {
              const qrSize = 210
              const qrX = (W - qrSize) / 2
              ctx.drawImage(qrImg, qrX, curY, qrSize, qrSize)
              ctx.fillStyle = '#999'
              ctx.font = '12px sans-serif'
              ctx.textAlign = 'center'
              ctx.fillText('扫码加入「胡了没」', W / 2, curY + qrSize + 18)
              finishPoster()
            }
            qrImg.onerror = () => {
              this._drawQrFallback(ctx, W, curY)
              finishPoster()
            }
            qrImg.src = qrTempPath
          } else {
            this._drawQrFallback(ctx, W, curY)
            finishPoster()
          }
        })
      })
    })
  },

  _drawQrFallback(ctx, W, curY) {
    // 无二维码时显示文字提示
    ctx.fillStyle = '#bbb'
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('搜索「胡了没」小程序加入', W / 2, curY + 20)
  },

  // 兼容性圆角矩形（替代 ctx.roundRect）
  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.lineTo(x + w - r, y)
    ctx.arcTo(x + w, y, x + w, y + r, r)
    ctx.lineTo(x + w, y + h - r)
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
    ctx.lineTo(x + r, y + h)
    ctx.arcTo(x, y + h, x, y + h - r, r)
    ctx.lineTo(x, y + r)
    ctx.arcTo(x, y, x + r, y, r)
    ctx.closePath()
  },

  _exportCanvas(canvas, W, H, dpr) {
    return new Promise((resolve, reject) => {
      wx.canvasToTempFilePath({
        canvas,
        x: 0, y: 0,
        width: W * dpr, height: H * dpr,
        destWidth: W * dpr, destHeight: H * dpr,
        fileType: 'png',
        quality: 1,
        success: r => resolve(r.tempFilePath),
        fail: reject
      })
    })
  },

  // 保存海报到相册
  onSavePosterToAlbum() {
    const tempPath = this.data.posterTempPath
    if (!tempPath) {
      wx.showToast({ title: '海报未生成', icon: 'none' })
      return
    }

    wx.authorize({
      scope: 'scope.writePhotosAlbum',
      success: () => this._doSavePoster(tempPath),
      fail: () => {
        // 权限被拒绝，引导去设置
        wx.showModal({
          title: '需要相册权限',
          content: '请允许保存到相册，以便分享战绩海报',
          confirmText: '去设置',
          success: (res) => {
            if (res.confirm) wx.openSetting()
          }
        })
      }
    })
  },

  _doSavePoster(tempPath) {
    wx.saveImageToPhotosAlbum({
      filePath: tempPath,
      success: () => {
        wx.showToast({ title: '已保存到相册', icon: 'success' })
      },
      fail: (err) => {
        console.error('保存海报失败:', err)
        wx.showToast({ title: '保存失败', icon: 'none' })
      }
    })
  },

  onClosePosterPreview() {
    this.setData({ showPosterPreview: false, posterTempPath: '' })
  },

  // ===== 分享 =====
  onShareAppMessage() {
    // 海报预览中 → 分享战绩海报（用上半部分缩略图作为卡片封面）
    if (this.data.showPosterPreview) {
      const room = this._posterRoomData
      const thumbImg = this._posterThumbPath || this.data.posterTempPath || '/images/app-icon.jpg'
      if (room) {
        return {
          title: `我的战绩 - 房间号 ${room.roomCode}`,
          path: `/pages/room/room?roomCode=${room.roomCode}`,
          imageUrl: thumbImg
        }
      }
      return {
        title: '我在「胡了没」的战绩，来看看吧！',
        path: '/pages/index/index',
        imageUrl: thumbImg
      }
    }
    const stats = this.data.stats || {}
    const userInfo = this.data.userInfo || {}
    return {
      title: `${userInfo.nickname || '我'}的战绩 - 总积分${stats.totalScore || 0}`,
      path: '/pages/index/index',
      imageUrl: '/images/app-icon.jpg'
    }
  },

  onShareTimeline() {
    if (this.data.showPosterPreview) {
      const room = this._posterRoomData
      if (room) {
        return {
          title: `我的战绩 - 房间号 ${room.roomCode}`,
          query: `roomCode=${room.roomCode}`,
          imageUrl: '/images/app-icon.jpg'
        }
      }
      return {
        title: '我在「胡了没」的战绩，来看看吧！',
        imageUrl: '/images/app-icon.jpg'
      }
    }
    const stats = this.data.stats || {}
    const userInfo = this.data.userInfo || {}
    return {
      title: `${userInfo.nickname || '胡了没'} - 总积分${stats.totalScore || 0}`,
      imageUrl: '/images/app-icon.jpg'
    }
  }
})
