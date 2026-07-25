const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const config = require('../../utils/config')
const { ensureLogin, getUserInfo } = require('../../utils/auth')

const AVATAR_COLORS = ['#8B4513', '#C4A35A', '#5C4033', '#9A6B4F', '#A0522D', '#6B8E9F']

const OFFICIAL_QUICK_REPLIES = [
  '怎么记录记忆',
  '记忆广场怎么用',
  '怎么关注和私聊',
  '字号怎么调',
]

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

function getAvatarMeta(nickName, avatarUrl) {
  const name = String(nickName || '').trim()
  const initial = name ? name.charAt(0) : '京'
  const color = AVATAR_COLORS[name.length % AVATAR_COLORS.length]
  return {
    avatarUrl: resolveMediaUrl(avatarUrl || ''),
    avatarInitial: initial,
    avatarColor: color,
  }
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    bgVisible: true,
    targetUserId: '',
    targetNickName: '',
    targetAvatarUrl: '',
    targetAvatarInitial: '京',
    targetAvatarColor: '#8B4513',
    myAvatarUrl: '',
    myAvatarInitial: '我',
    myAvatarColor: '#8B4513',
    conversationId: '',
    isOfficial: false,
    quickReplies: [],
    messages: [],
    inputValue: '',
    scrollToView: '',
    sending: false,
    loading: true,
    emptyHint: '打个招呼，开始这段对话吧',
  },

  async onLoad(options) {
    const targetUserId = options.targetUserId || ''
    const conversationId = options.conversationId || ''
    const targetNickName = decodeURIComponent(options.targetNickName || '')
    const isOfficial = options.isOfficial === '1' || options.isOfficial === 'true'
    const me = getUserInfo() || {}
    const myAvatar = getAvatarMeta(me.nick_name || '我', me.avatar_url || '')
    const targetAvatar = getAvatarMeta(
      isOfficial ? '京忆城章官方助手' : targetNickName,
      ''
    )

    this.setData({
      targetUserId,
      targetNickName: isOfficial ? '京忆城章官方助手' : targetNickName,
      targetAvatarInitial: isOfficial ? '京' : targetAvatar.avatarInitial,
      targetAvatarColor: isOfficial ? '#8B4513' : targetAvatar.avatarColor,
      myAvatarUrl: myAvatar.avatarUrl,
      myAvatarInitial: myAvatar.avatarInitial,
      myAvatarColor: myAvatar.avatarColor,
      conversationId,
      isOfficial,
      quickReplies: isOfficial ? OFFICIAL_QUICK_REPLIES : [],
      emptyHint: isOfficial
        ? '问问官方助手，了解如何记录北京记忆'
        : '打个招呼，开始这段对话吧',
    })

    wx.setNavigationBarTitle({
      title: isOfficial ? '京忆城章官方助手' : (targetNickName || '私聊'),
    })

    try {
      await ensureLogin()
      const latestMe = getUserInfo() || me
      const latestAvatar = getAvatarMeta(latestMe.nick_name || '我', latestMe.avatar_url || '')
      this.setData({
        myAvatarUrl: latestAvatar.avatarUrl,
        myAvatarInitial: latestAvatar.avatarInitial,
        myAvatarColor: latestAvatar.avatarColor,
      })
    } catch (error) {
      wx.showToast({ title: error.message || '请先登录', icon: 'none' })
      this.setData({ loading: false })
      return
    }

    if (!conversationId) {
      await this.initConversation()
    } else {
      await this.loadMessages()
    }
  },

  onShow() {
    this.startPolling()
  },

  onHide() {
    this.stopPolling()
  },

  onUnload() {
    this.stopPolling()
  },

  onBgError() {
    this.setData({ bgVisible: false })
  },

  async initConversation() {
    const { targetUserId } = this.data
    if (!targetUserId) {
      wx.showToast({ title: '缺少聊天对象', icon: 'none' })
      this.setData({ loading: false })
      return
    }

    try {
      const data = await request({
        url: '/conversations',
        method: 'POST',
        data: { targetUserId: Number(targetUserId) },
      })
      const isOfficial = !!(data && data.isOfficial) || this.data.isOfficial
      this.setData({
        conversationId: String(data.id),
        isOfficial,
        quickReplies: isOfficial ? OFFICIAL_QUICK_REPLIES : [],
        emptyHint: isOfficial
          ? '问问官方助手，了解如何记录北京记忆'
          : '打个招呼，开始这段对话吧',
      })
      await this.loadMessages()
    } catch (error) {
      console.error('初始化会话失败:', error)
      wx.showToast({ title: error.message || '会话创建失败', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  async loadMessages(options = {}) {
    const { silent = false } = options
    const { conversationId } = this.data
    if (!conversationId) {
      return
    }

    if (!silent) {
      this.setData({ loading: this.data.messages.length === 0 })
    }

    try {
      const data = await request({
        url: `/conversations/${conversationId}/messages`,
        method: 'GET',
      })
      const list = (data && data.list) || []
      const patch = {
        loading: false,
      }

      if (data && data.targetUser) {
        const nickName = data.targetUser.nickName || this.data.targetNickName
        const avatar = getAvatarMeta(nickName, data.targetUser.avatarUrl || '')
        if (nickName && !this.data.isOfficial) {
          patch.targetNickName = nickName
          wx.setNavigationBarTitle({ title: nickName })
        }
        if (this.data.isOfficial) {
          patch.targetNickName = '京忆城章官方助手'
          patch.targetAvatarInitial = '京'
          patch.targetAvatarColor = '#8B4513'
          patch.targetAvatarUrl = ''
        } else {
          patch.targetAvatarUrl = avatar.avatarUrl
          patch.targetAvatarInitial = avatar.avatarInitial
          patch.targetAvatarColor = avatar.avatarColor
        }
      }

      if (typeof data.isOfficial === 'boolean') {
        patch.isOfficial = data.isOfficial
        patch.quickReplies = data.isOfficial ? OFFICIAL_QUICK_REPLIES : []
        patch.emptyHint = data.isOfficial
          ? '问问官方助手，了解如何记录北京记忆'
          : '打个招呼，开始这段对话吧'
        if (data.isOfficial) {
          patch.targetNickName = '京忆城章官方助手'
          patch.targetAvatarInitial = '京'
          patch.targetAvatarColor = '#8B4513'
        }
      }

      const messages = this.formatMessages(list)
      const shouldStickBottom = !silent || this.shouldAutoScroll()
      this.setData({
        ...patch,
        messages,
      }, () => {
        if (shouldStickBottom) {
          this.scrollToBottom()
        }
      })
      this.markAsRead()
    } catch (error) {
      console.error('加载消息失败:', error)
      this.setData({ loading: false })
    }
  },

  shouldAutoScroll() {
    return true
  },

  formatMessages(list) {
    const FIVE_MIN = 5 * 60 * 1000
    const me = getUserInfo()
    const myId = me && me.id

    return list.map((msg, index) => {
      const time = new Date(msg.createdAt || msg.createTime)
      let showTime = index === 0
      let timeText = ''

      if (!showTime && index > 0) {
        const prev = list[index - 1]
        const prevTime = new Date(prev.createdAt || prev.createTime)
        if (time - prevTime > FIVE_MIN) {
          showTime = true
        }
      }

      if (showTime && !Number.isNaN(time.getTime())) {
        timeText = this.formatTime(time)
      }

      const isMine = typeof msg.isMine === 'boolean'
        ? msg.isMine
        : Number(msg.senderId) === Number(myId)

      return {
        ...msg,
        isMine,
        showTime,
        timeText,
        msgType: msg.msgType || 'text',
        statusText: '',
      }
    })
  },

  formatTime(date) {
    const now = new Date()
    const h = String(date.getHours()).padStart(2, '0')
    const m = String(date.getMinutes()).padStart(2, '0')
    if (date.toDateString() === now.toDateString()) {
      return `${h}:${m}`
    }
    const yesterday = new Date(now)
    yesterday.setDate(now.getDate() - 1)
    if (date.toDateString() === yesterday.toDateString()) {
      return `昨天 ${h}:${m}`
    }
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${month}-${day} ${h}:${m}`
  },

  onQuickReply(e) {
    const text = e.currentTarget.dataset.text
    if (!text || this.data.sending) {
      return
    }
    this.setData({ inputValue: text }, () => {
      this.onSend()
    })
  },

  onGreetingTap() {
    if (this.data.sending) {
      return
    }
    const text = this.data.isOfficial ? '你好' : '你好，很高兴认识你'
    this.setData({ inputValue: text }, () => {
      this.onSend()
    })
  },

  async onSend() {
    const { inputValue, conversationId, sending } = this.data
    const content = (inputValue || '').trim()
    if (!content || !conversationId || sending) {
      return
    }

    this.setData({
      inputValue: '',
      sending: true,
    })

    const tempId = `temp_${Date.now()}`
    const tempMsg = {
      id: tempId,
      content,
      msgType: 'text',
      isMine: true,
      createdAt: new Date().toISOString(),
      showTime: false,
      timeText: '',
      pending: true,
      statusText: '发送中',
    }
    this.setData({
      messages: [...this.data.messages, tempMsg],
    }, () => this.scrollToBottom())

    try {
      await request({
        url: `/conversations/${conversationId}/messages`,
        method: 'POST',
        data: { content },
      })
      await this.loadMessages({ silent: true })
    } catch (error) {
      console.error('发送消息失败:', error)
      const messages = this.data.messages.map((msg) => (
        msg.id === tempId
          ? { ...msg, pending: false, failed: true, statusText: '发送失败' }
          : msg
      ))
      this.setData({ messages })
      wx.showToast({ title: error.message || '发送失败', icon: 'none' })
    } finally {
      this.setData({ sending: false })
    }
  },

  onInput(e) {
    this.setData({ inputValue: e.detail.value })
  },

  async markAsRead() {
    const { conversationId } = this.data
    if (!conversationId) {
      return
    }
    try {
      await request({
        url: `/conversations/${conversationId}/read`,
        method: 'PUT',
      })
    } catch (error) {
      // ignore read failures during polling
    }
  },

  scrollToBottom() {
    this.setData({ scrollToView: '' }, () => {
      this.setData({ scrollToView: 'msg-bottom' })
    })
  },

  startPolling() {
    this.stopPolling()
    this._pollTimer = setInterval(() => {
      this.loadMessages({ silent: true })
    }, 3000)
  },

  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer)
      this._pollTimer = null
    }
  },
})
