const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const config = require('../../utils/config')
const { ensureLogin, isLoggedIn } = require('../../utils/auth')

const AVATAR_COLORS = ['#8B4513', '#C4A35A', '#5C4033', '#9A6B4F', '#A0522D', '#6B8E9F']
const SWIPE_ACTIONS_WIDTH = 280

function getAvatarInfo(nickName) {
  const initial = nickName ? String(nickName).charAt(0) : '京'
  const index = nickName ? String(nickName).length % AVATAR_COLORS.length : 0
  return {
    avatarInitial: initial,
    avatarColor: AVATAR_COLORS[index],
  }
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
  return `${config.staticURL}/${url.replace(/^\//, '')}`
}

function formatSessionTime(value) {
  if (!value || value === '系统消息') {
    return value || ''
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return String(value)
  }
  const now = new Date()
  const h = String(date.getHours()).padStart(2, '0')
  const m = String(date.getMinutes()).padStart(2, '0')
  if (date.toDateString() === now.toDateString()) {
    return `${h}:${m}`
  }
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}-${day}`
}

function matchSearch(item, key) {
  if (!key) {
    return true
  }
  const haystack = [
    item.nickName,
    item.lastMessage,
    item.bio,
    item.occupation,
    ...(item.commonLandmarks || []),
    ...(item.landmarkPreferences || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return haystack.includes(key.toLowerCase())
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    bgVisible: true,
    activeTab: 'messages',
    searchKey: '',
    unreadTotal: 0,
    sessions: [],
    filteredSessions: [],
    contacts: [],
    filteredContacts: [],
    recommendedUsers: [],
    filteredRecommendedUsers: [],
  },

  onShow() {
    this.checkLoginAndLoad()
  },

  onBgError() {
    this.setData({ bgVisible: false })
  },

  async checkLoginAndLoad() {
    if (!isLoggedIn()) {
      wx.showModal({
        title: '请先登录',
        content: '使用联系人功能需要先登录',
        confirmText: '去登录',
        cancelText: '取消',
        confirmColor: '#8B4513',
        success: async (res) => {
          if (res.confirm) {
            try {
              await ensureLogin()
              this.loadActiveTab()
            } catch (error) {
              wx.showToast({
                title: error.message || '登录失败',
                icon: 'none',
              })
              wx.switchTab({ url: '/pages/square/square' })
            }
          } else {
            wx.switchTab({ url: '/pages/square/square' })
          }
        },
      })
      return
    }

    try {
      await ensureLogin({ optional: true })
    } catch (error) {
      // ignore optional refresh failure
    }
    this.loadActiveTab()
  },

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ activeTab: tab })
    this.loadActiveTab()
  },

  loadActiveTab() {
    const { activeTab } = this.data
    if (activeTab === 'messages') {
      this.loadSessions()
    } else if (activeTab === 'contacts') {
      this.loadContacts()
    } else if (activeTab === 'discover') {
      this.loadRecommendedUsers()
    }
  },

  applySearchFilter() {
    const key = (this.data.searchKey || '').trim()
    this.setData({
      filteredSessions: this.data.sessions.filter((item) => matchSearch(item, key)),
      filteredContacts: this.data.contacts.filter((item) => matchSearch(item, key)),
      filteredRecommendedUsers: this.data.recommendedUsers.filter((item) => matchSearch(item, key)),
    })
  },

  buildOfficialSession(extra = {}) {
    return {
      id: extra.id || 'official_assistant',
      targetUserId: extra.targetUserId || '',
      nickName: '京忆城章官方助手',
      avatarUrl: '',
      avatarInitial: '京',
      avatarColor: '#8B4513',
      lastMessage: extra.lastMessage || '欢迎来到京忆城章，记录你的北京记忆',
      lastMessageTime: formatSessionTime(extra.lastMessageTime) || '系统消息',
      unreadCount: Number(extra.unreadCount) || 0,
      isOfficial: true,
      moveX: 0,
      isMuted: false,
      swipeDisabled: true,
    }
  },

  decorateSession(item) {
    const isOfficial = !!item.isOfficial
    const rawName = String(item.targetNickName || item.nickName || '').trim()
    const nickName = isOfficial
      ? '京忆城章官方助手'
      : (rawName || '未知用户')
    const avatar = getAvatarInfo(nickName)
    const lastMessage = String(item.lastMessage || '')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      ...item,
      nickName,
      avatarUrl: resolveMediaUrl(item.targetAvatarUrl || item.avatarUrl || ''),
      lastMessage: lastMessage || (isOfficial ? '欢迎来到京忆城章，记录你的北京记忆' : ''),
      lastMessageTime: formatSessionTime(item.lastMessageTime) || (isOfficial ? '系统消息' : ''),
      ...avatar,
      avatarInitial: isOfficial ? '京' : avatar.avatarInitial,
      avatarColor: isOfficial ? '#8B4513' : avatar.avatarColor,
      isOfficial,
      moveX: 0,
      isMuted: false,
      swipeDisabled: isOfficial,
    }
  },

  async ensureOfficialSession(list) {
    const sessions = Array.isArray(list) ? list.slice() : []
    const existing = sessions.find((item) => item.isOfficial)
    if (existing) {
      return sessions
    }

    try {
      const official = await request({ url: '/users/official-assistant' })
      if (!official || !official.id) {
        sessions.unshift(this.buildOfficialSession())
        return sessions
      }

      const created = await request({
        url: '/conversations',
        method: 'POST',
        data: { targetUserId: Number(official.id) },
      })

      const refreshed = await request({ url: '/conversations' })
      const nextList = (refreshed && refreshed.list) || []
      if (nextList.some((item) => item.isOfficial)) {
        return nextList
      }

      sessions.unshift(this.buildOfficialSession({
        id: created && created.id,
        targetUserId: official.id,
        lastMessage: '你好，我是京忆城章官方助手。直接问我怎么用吧～',
      }))
      return sessions
    } catch (error) {
      console.error('确保官方助手会话失败:', error)
      sessions.unshift(this.buildOfficialSession())
      return sessions
    }
  },

  async loadSessions() {
    try {
      const res = await request({ url: '/conversations' })
      let list = await this.ensureOfficialSession((res && res.list) || [])
      const sessions = list.map((item) => this.decorateSession(item))

      // 再保险：列表里仍没有官方助手时，强制置顶
      if (!sessions.some((item) => item.isOfficial)) {
        sessions.unshift(this.buildOfficialSession())
      } else {
        sessions.sort((a, b) => {
          if (a.isOfficial && !b.isOfficial) return -1
          if (!a.isOfficial && b.isOfficial) return 1
          return 0
        })
      }

      const unreadTotal = sessions.reduce((sum, item) => sum + (item.unreadCount || 0), 0)
      this.setData({ sessions, unreadTotal }, () => this.applySearchFilter())
    } catch (error) {
      console.error('加载会话列表失败:', error)
      this.setData({
        sessions: [this.buildOfficialSession()],
        unreadTotal: 0,
      }, () => this.applySearchFilter())
    }
  },

  onAvatarError(e) {
    const index = e.currentTarget.dataset.index
    const sessions = this.data.sessions.map((item, i) => (
      i === index ? { ...item, avatarUrl: '' } : item
    ))
    this.setData({ sessions }, () => this.applySearchFilter())
  },

  async loadContacts() {
    try {
      const res = await request({ url: '/users/following' })
      const list = (res && res.list) || []
      const contacts = list.map((item) => {
        const avatar = getAvatarInfo(item.nickName || '')
        const prefs = Array.isArray(item.landmarkPreferences)
          ? item.landmarkPreferences
          : []
        return {
          ...item,
          avatarUrl: resolveMediaUrl(item.avatarUrl || ''),
          landmarkPreferences: prefs,
          bioText: item.bio || item.occupation || (prefs.length ? prefs.join('、') : '暂无简介'),
          ...avatar,
        }
      })
      this.setData({ contacts }, () => this.applySearchFilter())
    } catch (error) {
      console.error('加载联系人失败:', error)
      this.setData({ contacts: [] }, () => this.applySearchFilter())
    }
  },

  async loadRecommendedUsers() {
    try {
      const res = await request({ url: '/users/recommendations' })
      const list = (res && res.list) || []
      const recommendedUsers = list.map((item) => {
        const avatar = getAvatarInfo(item.nickName || '')
        const matchPercent = Math.round((Number(item.score) || 0) * 100)
        return {
          ...item,
          avatarUrl: resolveMediaUrl(item.avatarUrl || ''),
          matchPercent,
          ...avatar,
        }
      })
      this.setData({ recommendedUsers }, () => this.applySearchFilter())
    } catch (error) {
      console.error('加载推荐用户失败:', error)
      this.setData({ recommendedUsers: [] }, () => this.applySearchFilter())
    }
  },

  async onRefreshRecommendations() {
    wx.showLoading({ title: '加载中...' })
    await this.loadRecommendedUsers()
    wx.hideLoading()
    wx.showToast({ title: '已刷新', icon: 'success' })
  },

  onChatWithUser(e) {
    const item = e.currentTarget.dataset.item
    if (!item) {
      return
    }
    wx.navigateTo({
      url: `/pages/chat/chat?targetUserId=${item.id}&targetNickName=${encodeURIComponent(item.nickName || '')}`,
    })
  },

  onSearch(e) {
    this.setData({ searchKey: e.detail.value }, () => this.applySearchFilter())
  },

  onSwipeChange(e) {
    const id = e.currentTarget.dataset.id
    const x = e.detail.x
    if (x > 0) {
      return
    }
    const clampedX = Math.max(x, -SWIPE_ACTIONS_WIDTH)
    const sessions = this.data.sessions.map((item) => (
      String(item.id) === String(id)
        ? { ...item, moveX: clampedX }
        : { ...item, moveX: 0 }
    ))
    this.setData({ sessions }, () => this.applySearchFilter())
  },

  onSwipeEnd(e) {
    const id = e.currentTarget.dataset.id
    const session = this.data.sessions.find((item) => String(item.id) === String(id))
    if (!session || session.isOfficial) {
      return
    }

    const x = session.moveX || 0
    const threshold = -SWIPE_ACTIONS_WIDTH / 2
    const targetX = x < threshold ? -SWIPE_ACTIONS_WIDTH : 0
    const sessions = this.data.sessions.map((item) => (
      String(item.id) === String(id)
        ? { ...item, moveX: targetX, swipeDisabled: targetX !== 0 }
        : { ...item, moveX: 0, swipeDisabled: false }
    ))
    this.setData({ sessions }, () => this.applySearchFilter())
  },

  onToggleMute(e) {
    const id = e.currentTarget.dataset.id
    const sessions = this.data.sessions.map((item) => {
      if (String(item.id) !== String(id)) {
        return item
      }
      const isMuted = !item.isMuted
      wx.showToast({
        title: isMuted ? '已开启免打扰' : '已取消免打扰',
        icon: 'none',
      })
      return { ...item, isMuted, moveX: 0, swipeDisabled: false }
    })
    this.setData({ sessions }, () => this.applySearchFilter())
  },

  onDeleteSession(e) {
    const id = e.currentTarget.dataset.id
    const session = this.data.sessions.find((item) => String(item.id) === String(id))
    if (session && session.isOfficial) {
      wx.showToast({ title: '官方助手不可删除', icon: 'none' })
      return
    }

    wx.showModal({
      title: '确认删除',
      content: '删除后将清空该会话的所有消息记录',
      confirmColor: '#8B4513',
      success: async (res) => {
        if (!res.confirm) {
          const sessions = this.data.sessions.map((item) => (
            String(item.id) === String(id)
              ? { ...item, moveX: 0, swipeDisabled: false }
              : item
          ))
          this.setData({ sessions }, () => this.applySearchFilter())
          return
        }

        try {
          await request({
            url: `/conversations/${id}`,
            method: 'DELETE',
          })
          wx.showToast({ title: '已删除', icon: 'success' })
          this.loadSessions()
        } catch (error) {
          wx.showToast({ title: error.message || '删除失败', icon: 'none' })
        }
      },
    })
  },

  onSessionTap(e) {
    const item = e.currentTarget.dataset.item
    if (!item) {
      return
    }

    if (item.moveX < 0) {
      const sessions = this.data.sessions.map((session) => (
        String(session.id) === String(item.id)
          ? { ...session, moveX: 0, swipeDisabled: false }
          : session
      ))
      this.setData({ sessions }, () => this.applySearchFilter())
      return
    }

    if (item.isOfficial && (!item.targetUserId || item.id === 'official_assistant')) {
      this.openOfficialChat()
      return
    }

    if (!item.targetUserId) {
      wx.showToast({ title: '会话信息异常', icon: 'none' })
      return
    }

    const conversationQuery = item.id && item.id !== 'official_assistant'
      ? `&conversationId=${item.id}`
      : ''
    wx.navigateTo({
      url: `/pages/chat/chat?targetUserId=${item.targetUserId}&targetNickName=${encodeURIComponent(item.nickName || '')}${conversationQuery}&isOfficial=${item.isOfficial ? 1 : 0}`,
    })
  },

  async openOfficialChat() {
    wx.showLoading({ title: '正在进入…', mask: true })
    try {
      await ensureLogin()
      const official = await request({ url: '/users/official-assistant' })
      if (!official || !official.id) {
        throw new Error('官方助手暂不可用，请先重启后端')
      }
      const created = await request({
        url: '/conversations',
        method: 'POST',
        data: { targetUserId: Number(official.id) },
      })
      wx.hideLoading()
      wx.navigateTo({
        url: `/pages/chat/chat?targetUserId=${official.id}&targetNickName=${encodeURIComponent(official.nickName || '京忆城章官方助手')}&conversationId=${created.id}&isOfficial=1`,
      })
    } catch (error) {
      wx.hideLoading()
      wx.showToast({
        title: error.message || '进入失败，请确认后端已重启',
        icon: 'none',
      })
    }
  },

  onContactTap(e) {
    this.onChatWithContact(e)
  },

  onChatWithContact(e) {
    const item = e.currentTarget.dataset.item
    if (!item) {
      return
    }
    wx.navigateTo({
      url: `/pages/chat/chat?targetUserId=${item.id}&targetNickName=${encodeURIComponent(item.nickName || '')}`,
    })
  },

  async onFollowUser(e) {
    const item = e.currentTarget.dataset.item
    if (!item) {
      return
    }

    try {
      await request({
        url: '/social/follow',
        method: 'POST',
        data: { followeeId: item.id },
      })
      wx.showToast({ title: '已关注', icon: 'success' })
      const recommendedUsers = this.data.recommendedUsers.map((user) => (
        user.id === item.id ? { ...user, isFollowed: true } : user
      ))
      this.setData({ recommendedUsers }, () => this.applySearchFilter())
    } catch (error) {
      wx.showToast({ title: error.message || '关注失败', icon: 'none' })
    }
  },

  onNewMessage() {
    this.setData({ activeTab: 'contacts' })
    this.loadContacts()
  },

  onDiscoverFriends() {
    this.setData({ activeTab: 'discover' })
    this.loadRecommendedUsers()
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadActiveTab()).finally(() => {
      wx.stopPullDownRefresh()
    })
  },
})
