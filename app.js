const { getToken, getUserInfo, ensureLogin } = require('./utils/auth')
const { resolveBackendHost } = require('./utils/backend')
const { syncFontSizeFromUser, getFontSize } = require('./utils/fontSize')

App({
  globalData: {
    token: '',
    userInfo: null,
    userRole: '',
    fontSize: 'normal',
    backendReady: false,
    backendHost: '',
    // 创作会话中（选地标/录音）：禁止任何路径 reLaunch 回引导入场页
    inCreateFlow: false,
  },

  onLaunch() {
    const userRole = wx.getStorageSync('userRole') || ''
    const userInfo = getUserInfo()
    this.globalData.userRole = userRole
    this.globalData.token = getToken()
    this.globalData.userInfo = userInfo
    this.globalData.fontSize = syncFontSizeFromUser(userInfo, getFontSize())

    this.bootstrap()
  },

  /**
   * 先探测可用后端（真机用局域网 IP），再按需校验会话。
   */
  async bootstrap() {
    try {
      const backend = await resolveBackendHost()
      this.globalData.backendHost = backend.host
      this.globalData.backendReady = backend.ok

      if (!backend.ok) {
        console.warn('[app] 本地后端暂不可达', backend.baseURL)
        return
      }

      const token = getToken()
      if (!token) {
        return
      }

      const result = await ensureLogin({
        optional: true,
      })
      if (result) {
        this.globalData.token = result.token
        this.globalData.userInfo = result.user
        this.globalData.fontSize = syncFontSizeFromUser(result.user, getFontSize())
      }
    } catch (error) {
      console.error('启动初始化失败：', error)
      this.globalData.backendReady = false
    }
  },
})
