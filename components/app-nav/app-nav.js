Component({
  properties: {
    title: {
      type: String,
      value: '京忆城章',
    },
  },

  data: {
    statusBarHeight: 20,
    navBarHeight: 44,
    totalHeight: 64,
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
    },
  },

  methods: {
    goHome() {
      // 「首页」= 身份选择页 pages/index/index（非 Tab，不能用 switchTab）
      console.info('[app-nav] goHome -> /pages/index/index')
      const pages = getCurrentPages()
      const current = pages[pages.length - 1]
      const route = (current && current.route) || ''

      if (route === 'pages/index/index') {
        return
      }

      wx.reLaunch({
        url: '/pages/index/index',
        fail: () => {
          wx.redirectTo({
            url: '/pages/index/index',
            fail: () => {
              wx.navigateTo({
                url: '/pages/index/index',
                fail: () => {
                  wx.showToast({
                    title: '暂时无法打开首页',
                    icon: 'none',
                  })
                },
              })
            },
          })
        },
      })
    },
  },
})
