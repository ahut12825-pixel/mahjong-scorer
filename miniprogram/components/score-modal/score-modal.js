// components/score-modal/score-modal.js
const cloud = require('../../utils/cloud')

Component({
  properties: {
    visible: {
      type: Boolean,
      value: false
    },
    target: {
      type: Object,
      value: null
    },
    fromUser: {
      type: Object,
      value: null
    },
    roomId: {
      type: String,
      value: ''
    },
    quickScores: {
      type: Array,
      value: [10, 50, 100]
    }
  },

  data: {
    inputValue: '',
    submitting: false
  },

  methods: {
    // 快捷分数按钮：直接设置输入值（不拼接）
    onQuickScore(e) {
      const val = String(e.currentTarget.dataset.value)
      this.setData({ inputValue: val })
    },

    // 数字键盘输入（逐字符拼接）
    onKeyTap(e) {
      const key = e.currentTarget.dataset.key
      if (key === 'delete') {
        this.setData({
          inputValue: this.data.inputValue.slice(0, -1)
        })
        return
      }
      // 限制输入长度（含符号最多5位，如 -999 或 9999）
      const current = this.data.inputValue
      if (current.length >= 5) return
      // 小数点限制：只允许一个
      if (key === '.' && current.includes('.')) return
      this.setData({
        inputValue: current + key
      })
    },

    // 提交分数（15 秒超时防死锁）
    onSubmit() {
      const val = parseFloat(this.data.inputValue)
      if (isNaN(val) || val === 0) {
        wx.showToast({ title: '请输入有效分数', icon: 'none' })
        return
      }
      if (!Number.isInteger(val)) {
        wx.showToast({ title: '分数须为整数', icon: 'none' })
        return
      }

      this.setData({ submitting: true })

      // 超时保护：15 秒未完成则自动解锁
      const timeout = setTimeout(() => {
        if (this.data.submitting) {
          this.setData({ submitting: false })
          wx.showToast({ title: '记分超时，请重试', icon: 'none' })
        }
      }, 15000)

      cloud.recordScore(
        this.properties.roomId,
        this.properties.target.userId,
        this.properties.target.nickname,
        val
      ).then(() => {
        clearTimeout(timeout)
        this.setData({ submitting: false, inputValue: '' })
        this.triggerEvent('done', { score: val })
        wx.showToast({ title: '记分成功', icon: 'success' })
      }).catch(err => {
        clearTimeout(timeout)
        this.setData({ submitting: false })
        wx.showToast({ title: err.message || '记分失败', icon: 'none' })
      })
    },

    // 关闭
    onClose() {
      if (this.data.submitting) return
      this.setData({ inputValue: '' })
      this.triggerEvent('close')
    },

    // 阻止冒泡
    preventBubble() {}
  }
})
