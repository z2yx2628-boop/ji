const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin, getUserInfo } = require('../../utils/auth')
const config = require('../../utils/config')
const { saveImageToAlbum } = require('../../utils/poster')

function formatDecade(decade) {
  if (!decade || decade === 'unknown') {
    return ''
  }
  if (/^\d{4}s$/.test(decade)) {
    return `${decade.slice(0, 4)}年代`
  }
  return decade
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

const BODY_COLLAPSE_LEN = 160

Page({
  behaviors: [fontSizeBehavior],

  data: {
    id: '',
    memory: null,
    loading: true,
    error: '',
    bgVisible: true,
    liked: false,
    favorited: false,
    likeCount: 0,
    favoriteCount: 0,
    commentCount: 0,
    decadeLabel: '',
    goldenQuote: '',
    hasRawCompare: false,
    audioUrl: '',
    audioPlaying: false,
    audioHint: '',
    ttsUrl: '',
    ttsPlaying: false,
    ttsLoading: false,
    ttsHint: '由通义千问 qwen-audio-3.0-tts-flash 朗读',
    posterUrl: '',
    photoUrl: '',
    posterSaving: false,
    posterExpanded: false,
    bodyExpanded: false,
    bodyNeedExpand: false,
    comments: [],
    commentText: '',
    commentLoading: false,
    commentSubmitting: false,
    currentUserId: null,
    isOwner: false,
    visibilityUpdating: false,
    deleting: false,
  },

  audioCtx: null,
  ttsCtx: null,

  onLoad(options) {
    this.setData({
      id: options.id || '',
    })
  },

  onShow() {
    const user = getUserInfo()
    this.setData({
      currentUserId: user && user.id ? Number(user.id) : null,
    })

    if (this.data.id) {
      this.loadDetail()
    } else {
      this.setData({
        loading: false,
        error: '未找到这条记忆',
      })
    }
  },

  onUnload() {
    this.destroyAudio()
    this.destroyTts()
  },

  onHide() {
    if (this.audioCtx && this.data.audioPlaying) {
      this.audioCtx.pause()
      this.setData({ audioPlaying: false })
    }
    if (this.ttsCtx && this.data.ttsPlaying) {
      this.ttsCtx.pause()
      this.setData({ ttsPlaying: false })
    }
  },

  onBgError() {
    this.setData({ bgVisible: false })
  },

  destroyAudio() {
    if (this.audioCtx) {
      try {
        this.audioCtx.stop()
        this.audioCtx.destroy()
      } catch (error) {
        // ignore
      }
      this.audioCtx = null
    }
  },

  destroyTts() {
    if (this.ttsCtx) {
      try {
        this.ttsCtx.stop()
        this.ttsCtx.destroy()
      } catch (error) {
        // ignore
      }
      this.ttsCtx = null
    }
  },

  async ensureTtsUrl() {
    if (this.data.ttsUrl) {
      return this.data.ttsUrl
    }

    const memory = this.data.memory || {}
    const text = (memory.polished_text || memory.raw_text || '').trim()
    if (!text) {
      throw new Error('没有可朗读的文字')
    }

    this.setData({ ttsLoading: true, ttsHint: '正在用千问合成语音…' })
    await ensureLogin()
    const result = await request({
      url: '/ai/tts',
      method: 'POST',
      data: {
        text,
      },
    })

    const audioUrl = resolveMediaUrl((result && result.audioUrl) || '')
    if (!audioUrl) {
      throw new Error('未获得朗读音频')
    }

    this.setData({
      ttsUrl: audioUrl,
      ttsLoading: false,
      ttsHint: '由通义千问 qwen-audio-3.0-tts-flash 朗读',
    })
    return audioUrl
  },

  async toggleTts() {
    if (this.data.ttsLoading) {
      return
    }

    try {
      if (this.data.ttsPlaying && this.ttsCtx) {
        this.ttsCtx.pause()
        this.setData({ ttsPlaying: false })
        return
      }

      // 与原声互斥，避免叠音
      if (this.audioCtx && this.data.audioPlaying) {
        this.audioCtx.pause()
        this.setData({ audioPlaying: false })
      }

      const audioUrl = await this.ensureTtsUrl()
      if (!this.ttsCtx) {
        this.ttsCtx = wx.createInnerAudioContext()
        this.ttsCtx.onEnded(() => {
          this.setData({ ttsPlaying: false })
        })
        this.ttsCtx.onError(() => {
          this.setData({
            ttsPlaying: false,
            ttsHint: '朗读播放失败，请稍后重试',
          })
        })
      }

      if (this.ttsCtx.src !== audioUrl) {
        this.ttsCtx.src = audioUrl
      }
      this.ttsCtx.play()
      this.setData({ ttsPlaying: true })
    } catch (error) {
      this.setData({
        ttsLoading: false,
        ttsPlaying: false,
        ttsHint: error.message || '朗读失败',
      })
      wx.showToast({
        title: error.message || '朗读失败',
        icon: 'none',
      })
    }
  },

  toggleAudio() {
    if (!this.data.audioUrl) {
      return
    }

    if (!this.audioCtx) {
      this.audioCtx = wx.createInnerAudioContext()
      this.audioCtx.src = this.data.audioUrl
      this.audioCtx.onEnded(() => {
        this.setData({ audioPlaying: false })
      })
      this.audioCtx.onError(() => {
        this.setData({
          audioPlaying: false,
          audioHint: '原声暂时无法播放',
        })
      })
    }

    if (this.data.audioPlaying) {
      this.audioCtx.pause()
      this.setData({ audioPlaying: false })
      return
    }

    if (this.ttsCtx && this.data.ttsPlaying) {
      this.ttsCtx.pause()
      this.setData({ ttsPlaying: false })
    }

    this.audioCtx.play()
    this.setData({ audioPlaying: true })
  },

  previewPhoto() {
    if (!this.data.photoUrl) {
      return
    }
    wx.previewImage({
      current: this.data.photoUrl,
      urls: [this.data.photoUrl],
    })
  },

  toggleBodyExpand() {
    if (!this.data.bodyNeedExpand) {
      return
    }
    this.setData({
      bodyExpanded: !this.data.bodyExpanded,
    })
  },

  togglePosterExpand() {
    if (!this.data.posterUrl) {
      return
    }
    this.setData({
      posterExpanded: !this.data.posterExpanded,
    })
  },

  async savePosterToAlbum() {
    if (!this.data.posterUrl || this.data.posterSaving) {
      return
    }

    this.setData({ posterSaving: true })

    try {
      const localPath = await new Promise((resolve, reject) => {
        wx.downloadFile({
          url: this.data.posterUrl,
          success(res) {
            if (res.statusCode === 200 && res.tempFilePath) {
              resolve(res.tempFilePath)
              return
            }
            reject(new Error('海报下载失败'))
          },
          fail() {
            reject(new Error('海报下载失败'))
          },
        })
      })

      await saveImageToAlbum(localPath)
      wx.showToast({
        title: '已保存到相册',
        icon: 'success',
      })
    } catch (error) {
      wx.showToast({
        title: (error && error.message) || '保存失败',
        icon: 'none',
      })
    } finally {
      this.setData({ posterSaving: false })
    }
  },

  async loadDetail() {
    this.setData({
      loading: true,
      error: '',
    })

    try {
      let sessionUser = null
      try {
        const session = await ensureLogin()
        sessionUser = (session && session.user) || getUserInfo()
      } catch (error) {
        // 公开记忆无需登录
        sessionUser = getUserInfo()
      }

      const memory = await request({
        url: `/memories/${this.data.id}`,
      })

      const segments = Array.isArray(memory.segments) ? memory.segments : []
      const segmentAudio = segments.find((item) => item && item.audio_url)
      const audioUrl = resolveMediaUrl(memory.full_audio_url || (segmentAudio && segmentAudio.audio_url) || '')
      const posterUrl = resolveMediaUrl(memory.poster_url || '')
      const photoUrl = resolveMediaUrl(memory.photo_url || '')
      const polished = memory.polished_text || ''
      const raw = memory.raw_text || ''

      const currentUserId = sessionUser && sessionUser.id
        ? Number(sessionUser.id)
        : this.data.currentUserId
      const isOwner = !!(currentUserId && Number(memory.user_id) === currentUserId)

      const bodyText = String(polished || raw || '').trim()

      this.setData({
        memory,
        loading: false,
        currentUserId,
        isOwner,
        liked: Boolean(memory.liked),
        favorited: Boolean(memory.favorited),
        likeCount: Number(memory.like_count) || 0,
        favoriteCount: Number(memory.favorite_count) || 0,
        commentCount: Number(memory.comment_count) || 0,
        decadeLabel: formatDecade(memory.decade),
        goldenQuote: memory.golden_quote || '',
        hasRawCompare: !!(raw && polished && raw !== polished),
        audioUrl,
        audioPlaying: false,
        audioHint: audioUrl ? '可收听原声讲述' : '',
        posterUrl,
        photoUrl,
        bodyNeedExpand: bodyText.length > BODY_COLLAPSE_LEN,
        bodyExpanded: false,
        posterExpanded: false,
      })

      if (memory.visibility === 'public' || isOwner) {
        this.loadComments()
      }
    } catch (error) {
      this.setData({
        loading: false,
        error: error.message || '加载失败',
      })
    }
  },

  async loadComments() {
    if (!this.data.id) {
      return
    }

    this.setData({ commentLoading: true })
    try {
      const result = await request({
        url: '/comments',
        data: {
          memoryId: this.data.id,
          page: 1,
          size: 50,
        },
        auth: false,
      })
      this.setData({
        comments: (result && result.list) || [],
        commentCount: Number((result && result.total) || this.data.commentCount) || 0,
        commentLoading: false,
      })
    } catch (error) {
      this.setData({ commentLoading: false })
    }
  },

  onCommentInput(event) {
    this.setData({
      commentText: event.detail.value || '',
    })
  },

  async submitComment() {
    const content = (this.data.commentText || '').trim()
    if (!content) {
      wx.showToast({ title: '请先写一句留言', icon: 'none' })
      return
    }
    if (this.data.commentSubmitting) {
      return
    }

    this.setData({ commentSubmitting: true })
    try {
      await ensureLogin()
      const result = await request({
        url: '/comments',
        method: 'POST',
        data: {
          memoryId: Number(this.data.id),
          content,
        },
      })

      const comment = result.comment || {
        id: result.commentId,
        content,
        nickName: (getUserInfo() && getUserInfo().nick_name) || '京城讲述人',
        createTime: new Date().toISOString(),
        userId: this.data.currentUserId,
      }

      this.setData({
        comments: [comment, ...this.data.comments],
        commentText: '',
        commentCount: (Number(this.data.commentCount) || 0) + 1,
        commentSubmitting: false,
      })
      wx.showToast({ title: '已留言', icon: 'success' })
    } catch (error) {
      this.setData({ commentSubmitting: false })
      wx.showToast({
        title: error.message || '留言失败',
        icon: 'none',
      })
    }
  },

  async deleteComment(event) {
    const commentId = Number(event.currentTarget.dataset.id)
    if (!commentId) {
      return
    }

    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: '删除留言',
        content: '确定删除这条留言吗？',
        confirmText: '删除',
        confirmColor: '#8b4513',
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

    try {
      await ensureLogin()
      await request({
        url: `/comments/${commentId}`,
        method: 'DELETE',
      })
      const comments = this.data.comments.filter((item) => Number(item.id) !== commentId)
      this.setData({
        comments,
        commentCount: Math.max(0, (Number(this.data.commentCount) || 0) - 1),
      })
      wx.showToast({ title: '已删除', icon: 'success' })
    } catch (error) {
      wx.showToast({
        title: error.message || '删除失败',
        icon: 'none',
      })
    }
  },

  async deleteMemory() {
    const memory = this.data.memory
    if (!memory || !this.data.isOwner || this.data.deleting) {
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

    this.setData({ deleting: true })
    try {
      await ensureLogin()
      await request({
        url: `/memories/${memory.id}`,
        method: 'DELETE',
      })

      this.destroyAudio()
      this.destroyTts()

      wx.showToast({
        title: '已删除',
        icon: 'success',
      })

      setTimeout(() => {
        const pages = getCurrentPages()
        if (pages.length > 1) {
          wx.navigateBack({
            fail() {
              wx.switchTab({ url: '/pages/profile/profile' })
            },
          })
          return
        }
        wx.switchTab({ url: '/pages/profile/profile' })
      }, 500)
    } catch (error) {
      this.setData({ deleting: false })
      wx.showToast({
        title: error.message || '删除失败',
        icon: 'none',
      })
    }
  },

  async toggleVisibility() {
    const memory = this.data.memory
    if (!memory || !this.data.isOwner || this.data.visibilityUpdating || this.data.deleting) {
      return
    }

    const nextVisibility = memory.visibility === 'public' ? 'private' : 'public'
    const content = nextVisibility === 'public'
      ? '公开后会出现在记忆广场，其他人可以点赞、收藏和留言。确定公开吗？'
      : '改为私密后将从记忆广场撤下，仅自己可见。确定改为私密吗？'

    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: nextVisibility === 'public' ? '公开记忆' : '设为私密',
        content,
        confirmText: nextVisibility === 'public' ? '公开' : '设为私密',
        confirmColor: '#8b4513',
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

    this.setData({ visibilityUpdating: true })
    try {
      await ensureLogin()
      const result = await request({
        url: `/memories/${memory.id}/visibility`,
        method: 'PATCH',
        data: { visibility: nextVisibility },
      })

      const updated = (result && result.memory) || {
        ...memory,
        visibility: (result && result.visibility) || nextVisibility,
      }

      this.setData({
        memory: updated,
        visibilityUpdating: false,
      })

      if (updated.visibility === 'public' || this.data.isOwner) {
        this.loadComments()
      }

      wx.showToast({
        title: updated.visibility === 'public' ? '已公开' : '已设为私密',
        icon: 'success',
      })
    } catch (error) {
      this.setData({ visibilityUpdating: false })
      wx.showToast({
        title: error.message || '修改失败',
        icon: 'none',
      })
    }
  },

  async toggleLike() {
    const id = Number(this.data.id)
    if (!id || !this.data.memory || this.data.memory.visibility !== 'public') {
      return
    }

    const wasLiked = this.data.liked
    const prevCount = Number(this.data.likeCount) || 0
    this.setData({
      liked: !wasLiked,
      likeCount: wasLiked ? Math.max(0, prevCount - 1) : prevCount + 1,
    })

    try {
      await ensureLogin()
      const result = await request({
        url: wasLiked ? '/social/unlike' : '/social/like',
        method: 'POST',
        data: { memoryId: id },
      })
      if (result && typeof result.likeCount === 'number') {
        this.setData({
          likeCount: result.likeCount,
          liked: Boolean(result.liked),
        })
      }
    } catch (error) {
      this.setData({
        liked: wasLiked,
        likeCount: prevCount,
      })
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none',
      })
    }
  },

  async toggleFavorite() {
    const id = Number(this.data.id)
    if (!id || !this.data.memory || this.data.memory.visibility !== 'public') {
      return
    }

    const wasFavorited = this.data.favorited
    const prevCount = Number(this.data.favoriteCount) || 0
    this.setData({
      favorited: !wasFavorited,
      favoriteCount: wasFavorited ? Math.max(0, prevCount - 1) : prevCount + 1,
    })

    try {
      await ensureLogin()
      const result = await request({
        url: wasFavorited ? '/social/unfavorite' : '/social/favorite',
        method: 'POST',
        data: { memoryId: id },
      })
      if (result && typeof result.favoriteCount === 'number') {
        this.setData({
          favoriteCount: result.favoriteCount,
          favorited: Boolean(result.favorited),
        })
      }
    } catch (error) {
      this.setData({
        favorited: wasFavorited,
        favoriteCount: prevCount,
      })
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none',
      })
    }
  },

  copyShareText() {
    const memory = this.data.memory
    if (!memory) {
      return
    }

    const quote = this.data.goldenQuote
      ? `「${this.data.goldenQuote}」\n`
      : ''
    const body = memory.polished_text || memory.raw_text || ''
    const text = [
      `#京忆城章 #${memory.landmark_name || '北京记忆'}`,
      quote.trim(),
      body.slice(0, 120) + (body.length > 120 ? '…' : ''),
      '',
      '—— 来自京忆城章，把北京的故事讲给家人听',
    ].filter(Boolean).join('\n')

    wx.setClipboardData({
      data: text,
      success() {
        wx.showToast({
          title: '文案已复制',
          icon: 'success',
        })
      },
    })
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

  goHome() {
    // 退出详情：回到上一页（广场/我的等），绝不进 splash / 身份首页
    const pages = getCurrentPages()
    if (pages.length > 1) {
      wx.navigateBack({
        fail: () => {
          wx.switchTab({ url: '/pages/square/square' })
        },
      })
      return
    }
    wx.switchTab({ url: '/pages/square/square' })
  },
})


