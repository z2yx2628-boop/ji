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
      // 根因修复：旧实现 wx.reLaunch('/pages/index/index') 会毁掉页面栈并进引导入场页。
      // 录音结束若栈回到 step1，误触「首页」或生命周期连带跳转时就会表现为「录完进引导页」。
      // 应用内首页改为记忆广场 Tab，创作中永不进场。
      console.info('[app-nav] goHome -> /pages/square/square (not onboarding index)')
      wx.switchTab({
        url: '/pages/square/square',
      })
    },
  },
})
