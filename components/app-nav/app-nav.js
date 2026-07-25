Component({
  properties: {
    title: {
      type: String,
      value: '京忆城章',
    },
    /** navigateBack 失败时回落的 Tab 页 */
    fallbackTab: {
      type: String,
      value: '/pages/square/square',
    },
  },

  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    totalHeight: 64,
    showBack: false,
  },

  lifetimes: {
    attached() {
      const windowInfo = typeof wx.getWindowInfo === 'function'
        ? wx.getWindowInfo()
        : wx.getSystemInfoSync()

      const statusBarHeight = windowInfo.statusBarHeight || 20
      const navBarHeight = 44
      this.setData({
        statusBarHeight,
        navBarHeight,
        totalHeight: statusBarHeight + navBarHeight,
      })
      this.updateBackVisibility()
    },
  },

  pageLifetimes: {
    show() {
      this.updateBackVisibility()
    },
  },

  methods: {
    updateBackVisibility() {
      const pages = getCurrentPages()
      // 仅子页显示返回；四个 Tab 根页不显示，避免误进引导入场/身份页
      this.setData({
        showBack: pages.length > 1,
      })
    },

    goBack() {
      const pages = getCurrentPages()
      if (pages.length > 1) {
        wx.navigateBack({
          fail: () => this.fallbackToTab(),
        })
        return
      }
      // 已在 Tab 根页：停留，绝不 reLaunch 到 splash/index
    },

    fallbackToTab() {
      const url = this.properties.fallbackTab || '/pages/square/square'
      wx.switchTab({
        url,
        fail: () => {
          wx.showToast({
            title: '暂时无法返回',
            icon: 'none',
          })
        },
      })
    },
  },
})
