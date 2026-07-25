Page({
  data: {
    leaving: false,
    readyToEnter: false,
  },

  onLoad() {
    this.revealTimer = setTimeout(() => {
      this.setData({
        readyToEnter: true,
      })
    }, 3000)
  },

  onUnload() {
    this.clearTimers()
  },

  clearTimers() {
    if (this.revealTimer) {
      clearTimeout(this.revealTimer)
      this.revealTimer = null
    }

    if (this.leaveTimer) {
      clearTimeout(this.leaveTimer)
      this.leaveTimer = null
    }
  },

  enterApp() {
    if (!this.data.readyToEnter || this.isEntering) {
      return
    }

    this.isEntering = true
    this.clearTimers()
    this.setData({
      leaving: true,
    })

    this.leaveTimer = setTimeout(() => {
      wx.redirectTo({
        url: '/pages/index/index',
      })
    }, 420)
  },
})
