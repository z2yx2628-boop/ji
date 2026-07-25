const { ensureLogin } = require('../../utils/auth')
const { getBackendHint, resolveBackendHost } = require('../../utils/backend')
const { setRole } = require('../../utils/role')
const { markOnboardingCompleted } = require('../../utils/onboarding')

Page({
  data: {
    selectedRole: '',
    privacyAgreed: false,
    roles: [
      {
        id: 'senior',
        title: '我是长辈',
        description: '记录自己的北京往事',
      },
      {
        id: 'family',
        title: '我来协助长辈',
        description: '陪家人一起整理和保存故事',
      },
      {
        id: 'visitor',
        title: '我先看看',
        description: '先浏览北京城市记忆',
      },
    ],
  },

  onLoad() {
    const savedRole = wx.getStorageSync('userRole') || ''
    const privacyAgreed = !!wx.getStorageSync('privacyAgreed')

    if (savedRole || privacyAgreed) {
      this.setData({
        selectedRole: savedRole,
        privacyAgreed,
      })
    }
  },

  onShow() {
    // 从「我的」再次进入时，确保页面可交互
    const savedRole = wx.getStorageSync('userRole') || this.data.selectedRole || ''
    const privacyAgreed = !!wx.getStorageSync('privacyAgreed') || this.data.privacyAgreed
    this.setData({
      selectedRole: savedRole,
      privacyAgreed,
    })
  },

  selectRole(event) {
    this.setData({
      selectedRole: event.currentTarget.dataset.role,
    })
  },

  onPrivacyChange(event) {
    this.setData({
      privacyAgreed: event.detail.value.includes('agree'),
    })
  },

  showPrivacyNotice() {
    wx.showModal({
      title: '隐私与记忆保护说明',
      content:
        '录音和照片只用于保存、整理您的故事。AI只会帮助校对和整理表达，不会编造经历，也不会覆盖原始讲述。新记忆默认仅自己和家人可见，公开分享前会再次向您确认。',
      showCancel: false,
      confirmText: '我知道了',
      confirmColor: '#8B4513',
    })
  },

  async startRecording() {
    if (!this.data.selectedRole) {
      wx.showToast({
        title: '请先选择您的身份',
        icon: 'none',
      })
      return
    }

    if (!this.data.privacyAgreed) {
      wx.showToast({
        title: '请先阅读并同意隐私说明',
        icon: 'none',
      })
      return
    }

    wx.showLoading({
      title: '正在准备…',
      mask: true,
    })

    try {
      await ensureLogin()

      setRole(this.data.selectedRole)
      wx.setStorageSync('privacyAgreed', true)
      markOnboardingCompleted('index-startRecording')

      wx.hideLoading()

      if (this.data.selectedRole === 'visitor') {
        wx.switchTab({
          url: '/pages/square/square',
        })
        return
      }

      wx.switchTab({
        url: '/pages/create/step1-landmark',
      })
    } catch (error) {
      wx.hideLoading()

      // 清掉可能失效的缓存地址后重探一次，再给一次机会
      try {
        wx.removeStorageSync('apiHost')
        const backend = await resolveBackendHost()
        if (backend.ok) {
          await ensureLogin()
          setRole(this.data.selectedRole)
          wx.setStorageSync('privacyAgreed', true)
          markOnboardingCompleted('index-startRecording-retry')
          wx.switchTab({
            url: this.data.selectedRole === 'visitor'
              ? '/pages/square/square'
              : '/pages/create/step1-landmark',
          })
          return
        }
      } catch (retryError) {
        // fall through to modal
      }

      wx.showModal({
        title: '暂时连不上本地服务',
        content: `${error.message || '网络失败'}\n\n${getBackendHint()}`,
        showCancel: false,
        confirmText: '我知道了',
        confirmColor: '#8B4513',
      })
    }
  },

})
