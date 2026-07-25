const { request, uploadFile } = require('../../utils/request')
const config = require('../../utils/config')
const {
  clearAuth,
  getUserInfo,
  isLoggedIn,
  login,
  ensureLogin,
  updateMyProfile,
} = require('../../utils/auth')
const { getRole, getRoleConfig, setRole, can } = require('../../utils/role')
const {
  FONT_LABELS,
  fontClassOf,
  fontLabelOf,
  setFontSize,
  syncFontSizeFromUser,
} = require('../../utils/fontSize')
const fontSizeBehavior = require('../../behaviors/fontSize')

const ROLE_LABELS = {
  senior: '我是长辈',
  family: '我来协助长辈',
  visitor: '我先看看',
}

function makeAvatarChar(userInfo) {
  const name = (userInfo && userInfo.nick_name) || ''
  return name ? String(name).charAt(0) : '京'
}

function resolveMediaUrl(url) {
  if (!url) {
    return ''
  }
  if (/^https?:\/\//i.test(url) || url.indexOf('wxfile://') === 0) {
    return url
  }
  if (url.indexOf('/static/') === 0) {
    return `${config.staticURL.replace(/\/static$/, '')}${url}`
  }
  if (url.indexOf('/') === 0) {
    return `${config.baseURL.replace(/\/api$/, '')}${url}`
  }
  return url
}

function decorateMemoryItem(item) {
  const text = item.polished_text || item.raw_text || ''
  const excerpt = text.length > 48 ? `${text.slice(0, 48)}…` : text
  return {
    ...item,
    excerpt,
  }
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    isLoggedIn: false,
    userInfo: null,
    avatarChar: '京',
    avatarDisplayUrl: '',
    userRole: '',
    roleLabel: '未设置',
    list: [],
    total: 0,
    publicCount: 0,
    privateCount: 0,
    loading: false,
    loggingIn: false,
    uploadingAvatar: false,
    editingNick: false,
    nickDraft: '',
    editingFont: false,
    fontSize: 'normal',
    fontLabel: '标准',
    fontClass: 'font-normal',
    roleHints: [],
    canManageCommon: true,
    canAssistTools: false,
    showRecordEntry: true,
    deletingMemoryId: null,
  },

  onShow() {
    this.refreshAuthState()
  },

  applyRoleUi(role) {
    const config = getRoleConfig(role)
    return {
      userRole: config.id,
      roleLabel: config.label,
      roleHints: config.menuHints || [],
      canManageCommon: can('manageCommon', config.id),
      canAssistTools: can('assistTools', config.id),
      showRecordEntry: can('record', config.id),
    }
  },

  refreshAuthState() {
    const loggedIn = isLoggedIn()
    const userRole = getRole()
    const userInfo = getUserInfo()
    const roleUi = this.applyRoleUi(userRole)
    const preferred = (getRoleConfig(userRole).preferFontSize) || 'normal'
    const fontSize = syncFontSizeFromUser(userInfo, preferred)

    this.setData({
      isLoggedIn: loggedIn,
      userInfo,
      avatarChar: makeAvatarChar(userInfo),
      avatarDisplayUrl: resolveMediaUrl((userInfo && userInfo.avatar_url) || ''),
      ...roleUi,
      nickDraft: (userInfo && userInfo.nick_name) || '',
      fontSize,
      fontLabel: fontLabelOf(fontSize),
      fontClass: fontClassOf(fontSize),
    })

    if (loggedIn) {
      this.loadMyMemories()
    } else {
      this.setData({
        list: [],
        total: 0,
        publicCount: 0,
        privateCount: 0,
        loading: false,
      })
    }
  },

  async loadMyMemories() {
    this.setData({ loading: true })

    try {
      const session = await ensureLogin({
        optional: true,
      })

      if (!session) {
        this.setData({
          isLoggedIn: false,
          loading: false,
          list: [],
          total: 0,
          publicCount: 0,
          privateCount: 0,
        })
        return
      }

      const result = await request({
        url: '/memories/my',
        data: {
          page: 1,
          size: 20,
        },
      })

      const list = (result.list || []).map(decorateMemoryItem)
      let publicCount = 0
      let privateCount = 0
      list.forEach((item) => {
        if (item.visibility === 'public') {
          publicCount += 1
        } else {
          privateCount += 1
        }
      })
      const userInfo = getUserInfo()
      const fontSize = syncFontSizeFromUser(userInfo, this.data.fontSize || 'normal')

      this.setData({
        list,
        total: result.total || 0,
        publicCount,
        privateCount,
        userInfo,
        avatarChar: makeAvatarChar(userInfo),
        avatarDisplayUrl: resolveMediaUrl((userInfo && userInfo.avatar_url) || ''),
        fontSize,
        fontLabel: fontLabelOf(fontSize),
        fontClass: fontClassOf(fontSize),
        isLoggedIn: true,
        loading: false,
      })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({
        title: error.message || '加载失败',
        icon: 'none',
      })
    }
  },

  async onDemoLogin() {
    if (this.data.loggingIn) {
      return
    }

    this.setData({ loggingIn: true })
    wx.showLoading({
      title: '登录中…',
      mask: true,
    })

    try {
      await login({
        code: 'mock',
      })
      wx.hideLoading()
      wx.showToast({
        title: '登录成功',
        icon: 'none',
      })
      this.refreshAuthState()
    } catch (error) {
      wx.hideLoading()
      wx.showToast({
        title: error.message || '登录失败',
        icon: 'none',
      })
    } finally {
      this.setData({ loggingIn: false })
    }
  },

  async onWxLogin() {
    if (this.data.loggingIn) {
      return
    }

    this.setData({ loggingIn: true })
    wx.showLoading({
      title: '登录中…',
      mask: true,
    })

    try {
      const loginResult = await new Promise((resolve, reject) => {
        wx.login({
          success: resolve,
          fail: reject,
        })
      })

      const code = loginResult.code || 'mock'
      await login({
        code,
      })

      wx.hideLoading()
      wx.showToast({
        title: '登录成功',
        icon: 'none',
      })
      this.refreshAuthState()
    } catch (error) {
      wx.hideLoading()
      try {
        await login({
          code: 'mock',
        })
        wx.showToast({
          title: '已用演示账号登录',
          icon: 'none',
        })
        this.refreshAuthState()
      } catch (fallbackError) {
        wx.showToast({
          title: fallbackError.message || error.message || '登录失败',
          icon: 'none',
        })
      }
    } finally {
      this.setData({ loggingIn: false })
    }
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后仍可浏览广场；记录记忆时需重新登录。',
      confirmText: '退出',
      confirmColor: '#8B4513',
      success: (result) => {
        if (!result.confirm) {
          return
        }
        clearAuth()
        this.setData({
          isLoggedIn: false,
          userInfo: null,
          avatarDisplayUrl: '',
          list: [],
          total: 0,
          publicCount: 0,
          privateCount: 0,
          editingNick: false,
          editingFont: false,
          nickDraft: '',
        })
        wx.showToast({
          title: '已退出',
          icon: 'none',
        })
      },
    })
  },

  onChangeAvatar() {
    if (this.data.uploadingAvatar) {
      return
    }

    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (mediaResult) => {
        const file = mediaResult.tempFiles && mediaResult.tempFiles[0]
        if (!file || !file.tempFilePath) {
          return
        }
        this.uploadAvatar(file.tempFilePath)
      },
    })
  },

  async uploadAvatar(tempFilePath) {
    this.setData({
      uploadingAvatar: true,
      avatarDisplayUrl: tempFilePath,
    })

    wx.showLoading({
      title: '上传中…',
      mask: true,
    })

    try {
      await ensureLogin()
      const uploaded = await uploadFile({
        url: '/upload/image',
        filePath: tempFilePath,
        name: 'file',
      })

      if (!uploaded || !uploaded.url) {
        throw new Error('头像上传失败')
      }

      const user = await updateMyProfile({
        avatar_url: uploaded.url,
      })

      this.setData({
        userInfo: user,
        avatarChar: makeAvatarChar(user),
        avatarDisplayUrl: resolveMediaUrl(user.avatar_url || tempFilePath),
        uploadingAvatar: false,
      })

      wx.hideLoading()
      wx.showToast({
        title: '头像已更新',
        icon: 'none',
      })
    } catch (error) {
      const userInfo = getUserInfo()
      this.setData({
        uploadingAvatar: false,
        avatarDisplayUrl: resolveMediaUrl((userInfo && userInfo.avatar_url) || ''),
      })
      wx.hideLoading()
      wx.showToast({
        title: error.message || '更换失败',
        icon: 'none',
      })
    }
  },

  startEditNick() {
    const userInfo = this.data.userInfo || {}
    this.setData({
      editingNick: true,
      editingFont: false,
      nickDraft: userInfo.nick_name || '',
    })
  },

  onNickInput(event) {
    this.setData({
      nickDraft: event.detail.value || '',
    })
  },

  cancelEditNick() {
    const userInfo = this.data.userInfo || {}
    this.setData({
      editingNick: false,
      nickDraft: userInfo.nick_name || '',
    })
  },

  async saveNick() {
    const nickName = (this.data.nickDraft || '').trim()
    if (!nickName) {
      wx.showToast({
        title: '请填写昵称',
        icon: 'none',
      })
      return
    }

    wx.showLoading({
      title: '保存中…',
      mask: true,
    })

    try {
      const user = await updateMyProfile({
        nick_name: nickName,
      })
      this.setData({
        userInfo: user,
        avatarChar: makeAvatarChar(user),
        editingNick: false,
        nickDraft: user.nick_name || '',
      })
      wx.hideLoading()
      wx.showToast({
        title: '已保存',
        icon: 'none',
      })
    } catch (error) {
      wx.hideLoading()
      wx.showToast({
        title: error.message || '保存失败',
        icon: 'none',
      })
    }
  },

  openFontSheet() {
    this.setData({
      editingFont: true,
      editingNick: false,
    })
  },

  closeFontSheet() {
    this.setData({
      editingFont: false,
    })
  },

  async pickFontSize(event) {
    const size = event.currentTarget.dataset.size
    if (!FONT_LABELS[size] || size === this.data.fontSize) {
      return
    }

    const prev = this.data.fontSize
    setFontSize(size)
    this.setData({
      fontSize: size,
      fontLabel: fontLabelOf(size),
      fontClass: fontClassOf(size),
    })

    try {
      const user = await updateMyProfile({
        font_size: size,
      })
      this.setData({
        userInfo: user,
      })
      wx.showToast({
        title: `已设为${fontLabelOf(size)}（全小程序生效）`,
        icon: 'none',
      })
    } catch (error) {
      setFontSize(prev)
      this.setData({
        fontSize: prev,
        fontLabel: fontLabelOf(prev),
        fontClass: fontClassOf(prev),
      })
      wx.showToast({
        title: error.message || '保存失败',
        icon: 'none',
      })
    }
  },

  goFavorites() {
    wx.navigateTo({
      url: '/pages/profile/favorites',
    })
  },

  goAnthology() {
    wx.navigateTo({
      url: '/pages/profile/anthology',
    })
  },

  goOnboardingHome() {
    wx.navigateTo({
      url: '/pages/index/index',
      fail: () => {
        wx.redirectTo({
          url: '/pages/index/index',
          fail: () => {
            wx.showToast({ title: '无法打开身份页', icon: 'none' })
          },
        })
      },
    })
  },

  goCommonLandmarks() {
    wx.navigateTo({
      url: '/pages/create/edit-common',
    })
  },

  openDetail(event) {
    const id = event.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/memory/detail?id=${id}`,
    })
  },

  async deleteMemory(event) {
    const id = Number(event.currentTarget.dataset.id)
    if (!id || this.data.deletingMemoryId) {
      return
    }

    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: '删除记忆',
        content: '删除后不可恢复，相关留言、点赞和收藏也会一并清除。确定删除吗？',
        confirmText: '删除',
        confirmColor: '#b42318',
        success(res) {
          resolve(Boolean(res.confirm))
        },
        fail() {
          resolve(false)
        },
      })
    })
    if (!confirmed) {
      return
    }

    this.setData({ deletingMemoryId: id })
    try {
      await ensureLogin()
      await request({
        url: `/memories/${id}`,
        method: 'DELETE',
      })

      const list = (this.data.list || []).filter((item) => Number(item.id) !== id)
      const removed = (this.data.list || []).find((item) => Number(item.id) === id)
      let publicCount = Number(this.data.publicCount) || 0
      let privateCount = Number(this.data.privateCount) || 0
      if (removed) {
        if (removed.visibility === 'public') {
          publicCount = Math.max(0, publicCount - 1)
        } else {
          privateCount = Math.max(0, privateCount - 1)
        }
      }

      this.setData({
        list,
        total: Math.max(0, (Number(this.data.total) || 0) - 1),
        publicCount,
        privateCount,
        deletingMemoryId: null,
      })
      wx.showToast({ title: '已删除', icon: 'success' })
    } catch (error) {
      this.setData({ deletingMemoryId: null })
      wx.showToast({
        title: error.message || '删除失败',
        icon: 'none',
      })
    }
  },

  goCreate() {
    wx.switchTab({
      url: '/pages/create/step1-landmark',
    })
  },

  goSquare() {
    wx.switchTab({
      url: '/pages/square/square',
    })
  },

  changeRole(event) {
    const role = event.currentTarget.dataset.role
    if (!role || role === this.data.userRole) {
      return
    }

    const config = setRole(role)
    const fontSize = setFontSize(
      wx.getStorageSync('fontSize') || config.preferFontSize || 'normal'
    )

    this.setData({
      ...this.applyRoleUi(config.id),
      fontSize,
      fontLabel: fontLabelOf(fontSize),
      fontClass: fontClassOf(fontSize),
    })

    wx.showToast({
      title: config.tip || '已更新身份',
      icon: 'none',
      duration: 2200,
    })
  },
})
