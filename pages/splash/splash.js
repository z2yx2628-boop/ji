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
    }, 800)
  },

  onShow() {
    if (this.data.leaving) {
      this.isEntering = false
      this.setData({
        leaving: false,
        readyToEnter: true,
      })
    }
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

  recoverEntry(message) {
    this.isEntering = false
    this.clearTimers()
    this.setData({
      leaving: false,
      readyToEnter: true,
    })
    if (message) {
      wx.showToast({
        title: message,
        icon: 'none',
      })
    }
  },

  goIdentityHome() {
    // 启动后固定进入身份选择首页
    wx.redirectTo({
      url: '/pages/index/index',
      success: () => {
        this.isEntering = false
      },
      fail: () => {
        wx.reLaunch({
          url: '/pages/index/index',
          success: () => {
            this.isEntering = false
          },
          fail: () => {
            this.recoverEntry('无法打开身份首页，请重新编译')
          },
        })
      },
    })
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
      this.goIdentityHome()
    }, 200)
  },
})
