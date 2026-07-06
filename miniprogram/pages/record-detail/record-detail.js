// pages/record-detail/record-detail.js
const cloud = require('../../utils/cloud')

// 分数 → CSS class
function scoreClass(score) {
  return score > 0 ? 'score-pos' : score < 0 ? 'score-neg' : 'score-zero'
}

// 分数 → 显示字符串
function scoreStr(score) {
  return score > 0 ? `+${score}` : score === 0 ? '+0' : `${score}`
}

Page({
  data: {
    loading: true,
    loadError: false,
    roomId: '',
    room: null,

    // 我的积分变化
    myScoreStr: '+0',
    myScoreDesc: '本次持平',
    myScoreTag: '平',
    scoreBigClass: 'score-zero',
    scoreTagClass: 'tag-draw',

    // 记录信息
    roomCode: '',
    startTimeStr: '',
    endTimeStr: '',
    durationStr: '',
    memberCount: 0,

    // 成员积分变化
    sortedMembers: [],
    memberCountText: '共0人',

    // 流水记录
    scoreLogs: [],
    logCountText: '共0笔'
  },

  onLoad(options) {
    const roomId = options.roomId || ''
    if (!roomId) {
      wx.showToast({ title: '参数错误', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1500)
      return
    }
    this.setData({ roomId })
    this.loadRoomData(roomId)
  },

  async loadRoomData(roomId) {
    this.setData({ loading: true, loadError: false })
    const db = cloud.getDb()
    const openid = getApp().globalData.openid

    try {
      const [roomRes, logRes] = await Promise.all([
        db.collection('rooms').doc(roomId).get(),
        db.collection('scoreLogs')
          .where({ roomId })
          .orderBy('createdAt', 'asc')
          .limit(100)
          .get()
      ])

      const room = roomRes.data
      if (!room) {
        this.setData({ loading: false, loadError: true })
        return
      }

      const members = room.members || []

      // 我的积分
      const myMember = members.find(m => m.userId === openid)
      const myScore = myMember ? myMember.score : 0

      let myScoreDesc, myScoreTag, scoreTagClass
      if (myScore > 0) {
        myScoreDesc = '大获全胜'
        myScoreTag = '赢'
        scoreTagClass = 'tag-win'
      } else if (myScore < 0) {
        myScoreDesc = '本次亏损'
        myScoreTag = '输'
        scoreTagClass = 'tag-loss'
      } else {
        myScoreDesc = '本次持平'
        myScoreTag = '平'
        scoreTagClass = 'tag-draw'
      }

      // 时间信息
      const createdAt = room.createdAt ? new Date(room.createdAt) : null
      const archivedAt = room.archivedAt ? new Date(room.archivedAt) : null
      const startTimeStr = createdAt ? this.formatShort(createdAt) : '—'
      const endTimeStr = archivedAt ? this.formatShort(archivedAt) : '—'

      let durationStr = ''
      if (createdAt && archivedAt) {
        const diffMin = Math.max(1, Math.round((archivedAt - createdAt) / 60000))
        if (diffMin < 60) {
          durationStr = `${diffMin}分钟`
        } else {
          const h = Math.floor(diffMin / 60)
          const m = diffMin % 60
          durationStr = m > 0 ? `${h}小时${m}分钟` : `${h}小时`
        }
      }

      // 成员积分排序（降序），预计算 CSS class
      const sortedMembers = [...members]
        .sort((a, b) => b.score - a.score)
        .map((m, idx) => ({
          ...m,
          rank: idx + 1,
          isMe: m.userId === openid,
          scoreStr: scoreStr(m.score),
          scoreClass: scoreClass(m.score),
          avatarUrl: m.avatarUrl || '/images/default-avatar.jpg'
        }))

      // 流水记录，预计算分数 class
      const logs = (logRes.data || []).map(log => ({
        ...log,
        fromName: log.fromUser ? log.fromUser.nickname : '—',
        toName: log.toUser ? log.toUser.nickname : '—',
        scoreStr: scoreStr(log.score),
        scoreClass: log.score > 0 ? 'score-pos' : 'score-neg',
        timeDisplay: log.timeStr || ''
      }))

      this.setData({
        loading: false,
        room,
        myScoreStr: scoreStr(myScore),
        myScoreDesc,
        myScoreTag,
        scoreBigClass: scoreClass(myScore),
        scoreTagClass,
        roomCode: room.roomCode || '',
        startTimeStr,
        endTimeStr,
        durationStr,
        memberCount: members.length,
        sortedMembers,
        memberCountText: `共${members.length}人`,
        scoreLogs: logs,
        logCountText: `共${logs.length}笔`
      })
    } catch (err) {
      console.error('加载记录详情失败:', err)
      this.setData({ loading: false, loadError: true })
    }
  },

  // 重试加载
  onRetry() {
    this.loadRoomData(this.data.roomId)
  },

  // 返回上一页
  onBack() {
    wx.navigateBack()
  },

  // 格式化为短日期：M月D日 HH:mm
  formatShort(date) {
    const m = date.getMonth() + 1
    const d = date.getDate()
    const h = String(date.getHours()).padStart(2, '0')
    const min = String(date.getMinutes()).padStart(2, '0')
    return `${m}月${d}日 ${h}:${min}`
  },

  onShareAppMessage() {
    const { roomId, roomCode, myScoreStr, myScoreTag } = this.data
    return {
      title: `房间${roomCode} · ${myScoreTag}${myScoreStr}分`,
      path: `/pages/record-detail/record-detail?roomId=${roomId}`
    }
  }
})
