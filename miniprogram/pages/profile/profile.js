// pages/profile/profile.js
const cloud = require('../../utils/cloud')
const { BUILTIN_TEMPLATES, getRulesByPresetId } = require('../../utils/rulePresets')
const { checkAchievements } = require('../../utils/achievements')
const nearby = require('../../utils/nearby')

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
    ruleTemplates: [],
    selectedRuleId: '',
    selectedRuleName: '',
    // 玩法详情弹窗
    showRuleDetail: false,
    detailRule: null
  },

  _originalNickname: '',

  onShow() {
    this.loadProfile()
    this.loadRuleTemplates()
  },

  loadProfile() {
    this.setData({ loading: true })
    const app = getApp()
    const userInfo = app.globalData.userInfo || {}
    const nickname = userInfo.nickname || '微信用户'
    this._originalNickname = nickname

    cloud.getUserStats().then(res => {
      if (res.code === 0) {
        const stats = res.data
        const ties = Math.max(0, (stats.games || 0) - (stats.wins || 0) - (stats.losses || 0))
        stats.ties = ties
        this.setData({ userInfo, stats, loading: false })
        // 检查成就解锁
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
    const value = e.detail.value || ''
    if (!value) return
    this.setData({ editNickname: value })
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
    const selectedRuleId = wx.getStorageSync('selectedRuleId') || ''
    const selectedRuleName = wx.getStorageSync('selectedRuleName') || ''
    this.setData({ selectedRuleId, selectedRuleName })

    // 先用内置模板填充，云函数返回后再替换
    this.setData({ ruleTemplates: BUILTIN_TEMPLATES })

    cloud.getRuleTemplates().then(res => {
      if (res.code === 0 && res.data.templates && res.data.templates.length > 0) {
        this.setData({ ruleTemplates: res.data.templates })
      }
    }).catch(err => {
      console.error('获取规则模板失败:', err)
      // 云函数未部署时静默失败，内置模板已可用
    })
  },

  onToggleRules() {
    this.setData({ rulesShow: !this.data.rulesShow })
  },

  onShowRuleDetail(e) {
    const rule = e.currentTarget.dataset.rule
    if (!rule) return
    const presetId = rule.presetId || rule._id
    const rules = rule.rules || getRulesByPresetId(presetId)
    this.setData({ showRuleDetail: true, detailRule: { ...rule, rules } })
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

    // 已加载则切换展开/收起
    if (this.data.nearbyLoaded) {
      this.setData({ nearbyShow: !this.data.nearbyShow })
      return
    }

    // 检查缓存
    const cached = nearby.getCache()
    if (cached) {
      this.setData({
        nearbyLoading: false,
        nearbyLoaded: true,
        nearbyShow: true,
        nearbyPlaces: cached.places || []
      })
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

  // ===== 分享 =====
  onShareAppMessage() {
    const stats = this.data.stats || {}
    const userInfo = this.data.userInfo || {}
    return {
      title: `${userInfo.nickname || '我'}的战绩 - 总积分${stats.totalScore || 0}`,
      path: '/pages/index/index',
      imageUrl: '/images/app-icon.png'
    }
  },

  onShareTimeline() {
    const stats = this.data.stats || {}
    const userInfo = this.data.userInfo || {}
    return {
      title: `${userInfo.nickname || '打牌计分GO'} - 总积分${stats.totalScore || 0}`,
      imageUrl: '/images/app-icon.png'
    }
  }
})
