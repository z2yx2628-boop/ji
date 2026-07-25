const fontSizeBehavior = require('../../behaviors/fontSize')
const { request, uploadFile } = require('../../utils/request')
const { ensureLogin, getUserInfo } = require('../../utils/auth')
const { getDraft, saveDraft, clearDraft } = require('../../utils/draft')
const config = require('../../utils/config')
const {
  TEMPLATES,
  POSTER_WIDTH,
  POSTER_HEIGHT,
  formatDecadeLabel,
  renderPosterToTempFile,
  saveImageToAlbum,
} = require('../../utils/poster')
const {
  buildLocalPosterProfile,
  mergePosterProfile,
} = require('../../utils/posterPersonalize')

const BODY_COLLAPSE_LEN = 160

function resolveMediaUrl(url) {
  if (!url) {
    return ''
  }
  if (/^https?:\/\//i.test(url) || url.indexOf('wxfile://') === 0 || url.indexOf('http://tmp') === 0) {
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

Page({
  behaviors: [fontSizeBehavior],

  data: {
    landmarkId: '',
    landmarkName: '',
    nickName: '京城讲述人',
    displayText: '',
    rawText: '',
    polishedText: '',
    goldenQuote: '',
    decade: 'unknown',
    decadeLabel: '',
    visibility: 'private',
    publishing: false,
    templates: TEMPLATES,
    templateId: TEMPLATES[0].id,
    recommendedTemplateId: '',
    recommendReason: '',
    moodTags: [],
    subtitle: '',
    bodyExcerpt: '',
    sealChar: '忆',
    photoUrl: '',
    photoDisplayUrl: '',
    personalizing: false,
    useAiBackground: true,
    aiBackgroundUrl: '',
    aiBackgroundMock: false,
    aiBackgroundHint: '生成时将按讲述内容绘制 AI 背景',
    posterTempPath: '',
    posterGenerating: false,
    posterSaving: false,
    posterExpanded: false,
    bodyExpanded: false,
    bodyNeedExpand: false,
    canvasCssWidth: POSTER_WIDTH / 2,
    canvasCssHeight: POSTER_HEIGHT / 2,
  },

  onShow() {
    const draft = getDraft()

    if (!draft || !draft.landmarkId || !(draft.rawText || draft.polishedText)) {
      wx.showToast({
        title: '请先完成讲述',
        icon: 'none',
      })
      setTimeout(() => {
        wx.navigateBack({
          fail() {
            wx.switchTab({
              url: '/pages/create/step1-landmark',
            })
          },
        })
      }, 400)
      return
    }

    const user = getUserInfo()
    const polishedText = draft.polishedText || draft.rawText || ''
    const rawText = draft.rawText || ''
    const photoLocalPath = draft.photoLocalPath || ''
    const photoUrl = draft.photoUrl || ''
    const photoDisplayUrl = resolveMediaUrl(photoLocalPath || photoUrl)

    const localProfile = buildLocalPosterProfile({
      rawText,
      polishedText,
      goldenQuote: draft.goldenQuote || '',
      decade: draft.decade || '',
      category: draft.category || '',
      sealChar: draft.sealChar || '',
      templateId: draft.posterTemplateId || '',
    })

    const templateId = draft.posterTemplateId || localProfile.recommendedTemplateId || TEMPLATES[0].id

    this.setData({
      landmarkId: draft.landmarkId,
      landmarkName: draft.landmarkName || '',
      nickName: (user && user.nick_name) || '京城讲述人',
      rawText,
      polishedText,
      goldenQuote: localProfile.goldenQuote,
      displayText: polishedText,
      decade: localProfile.decade,
      decadeLabel: localProfile.decadeLabel,
      visibility: draft.visibility || 'private',
      templateId,
      recommendedTemplateId: localProfile.recommendedTemplateId,
      recommendReason: localProfile.recommendReason,
      moodTags: localProfile.moodTags,
      subtitle: localProfile.subtitle,
      bodyExcerpt: localProfile.bodyExcerpt,
      sealChar: localProfile.sealChar,
      photoUrl,
      photoDisplayUrl,
      useAiBackground: draft.useAiBackground !== false,
      aiBackgroundUrl: draft.aiBackgroundUrl || '',
      aiBackgroundMock: Boolean(draft.aiBackgroundMock),
      aiBackgroundHint: draft.aiBackgroundUrl
        ? '已有 AI 背景，生成海报时将使用'
        : '生成时将按讲述内容绘制 AI 背景',
      posterTempPath: draft.posterTempPath || '',
      bodyNeedExpand: String(polishedText || '').trim().length > BODY_COLLAPSE_LEN,
      bodyExpanded: false,
      posterExpanded: false,
    })

    // 异步用 AI 进一步个性化（失败则保留本地结果）
    this.enhancePosterProfile()
  },

  async enhancePosterProfile() {
    if (this.data.personalizing) {
      return
    }

    const sourceText = this.data.polishedText || this.data.rawText
    if (!sourceText) {
      return
    }

    this.setData({ personalizing: true })
    try {
      await ensureLogin({ optional: true }).catch(() => null)
      const remote = await request({
        url: '/ai/poster-profile',
        method: 'POST',
        data: {
          rawText: sourceText,
          polishedText: this.data.polishedText,
          landmarkName: this.data.landmarkName,
        },
      })

      const localProfile = buildLocalPosterProfile({
        rawText: this.data.rawText,
        polishedText: this.data.polishedText,
        goldenQuote: this.data.goldenQuote,
        decade: this.data.decade,
        category: (getDraft() && getDraft().category) || '',
        sealChar: this.data.sealChar,
        templateId: this.data.templateId,
      })
      const draft = getDraft() || {}
      const merged = mergePosterProfile(localProfile, remote)
      const keepUserTemplate = Boolean(draft.posterTemplateId)
      const nextTemplateId = keepUserTemplate
        ? this.data.templateId
        : (merged.recommendedTemplateId || this.data.templateId)

      this.setData({
        templateId: nextTemplateId,
        recommendedTemplateId: merged.recommendedTemplateId,
        recommendReason: merged.recommendReason,
        goldenQuote: merged.goldenQuote,
        decade: merged.decade,
        decadeLabel: merged.decadeLabel,
        moodTags: merged.moodTags,
        subtitle: merged.subtitle,
        bodyExcerpt: merged.bodyExcerpt,
        personalizing: false,
        // AI 更新后清空旧海报，提示用户重新生成
        posterTempPath: keepUserTemplate ? this.data.posterTempPath : '',
      })

      saveDraft({
        goldenQuote: merged.goldenQuote,
        decade: merged.decade,
        posterTemplateId: nextTemplateId,
        posterTempPath: keepUserTemplate ? (draft.posterTempPath || '') : '',
      })
    } catch (error) {
      this.setData({ personalizing: false })
    }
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
    if (!this.data.posterTempPath) {
      return
    }
    this.setData({
      posterExpanded: !this.data.posterExpanded,
    })
  },

  selectVisibility(event) {
    const visibility = event.currentTarget.dataset.value
    this.setData({ visibility })
    saveDraft({ visibility })
  },

  selectTemplate(event) {
    const templateId = event.currentTarget.dataset.id
    if (!templateId || templateId === this.data.templateId) {
      return
    }

    this.setData({
      templateId,
      posterTempPath: '',
    })
    saveDraft({
      posterTemplateId: templateId,
      posterTempPath: '',
    })
  },

  useRecommendedTemplate() {
    const templateId = this.data.recommendedTemplateId
    if (!templateId || templateId === this.data.templateId) {
      return
    }
    this.setData({
      templateId,
      posterTempPath: '',
    })
    saveDraft({
      posterTemplateId: templateId,
      posterTempPath: '',
    })
  },

  toggleAiBackground() {
    const useAiBackground = !this.data.useAiBackground
    this.setData({
      useAiBackground,
      posterTempPath: '',
      aiBackgroundHint: useAiBackground
        ? (this.data.aiBackgroundUrl ? '已有 AI 背景，生成海报时将使用' : '生成时将按讲述内容绘制 AI 背景')
        : '已关闭 AI 生图，将使用复古色纸背景',
    })
    saveDraft({
      useAiBackground,
      posterTempPath: '',
    })
  },

  onQuoteInput(event) {
    const goldenQuote = String((event.detail && event.detail.value) || '').trim()
    this.setData({
      goldenQuote,
      posterTempPath: '',
    })
    saveDraft({
      goldenQuote,
      posterTempPath: '',
    })
  },

  goBackEdit() {
    wx.navigateBack({
      delta: 1,
    })
  },

  async ensureAiBackground(force = false) {
    if (!this.data.useAiBackground) {
      return ''
    }

    if (!force && this.data.aiBackgroundUrl) {
      return this.data.aiBackgroundUrl
    }

    wx.showLoading({ title: 'AI 绘制背景中…', mask: true })
    await ensureLogin()
    const sourceText = this.data.polishedText || this.data.rawText || ''
    if (!sourceText) {
      throw new Error('缺少讲述内容，无法生图')
    }

    const result = await request({
      url: '/ai/poster-background',
      method: 'POST',
      timeout: 120000,
      data: {
        rawText: sourceText,
        polishedText: this.data.polishedText,
        landmarkName: this.data.landmarkName,
        decade: this.data.decade,
        goldenQuote: this.data.goldenQuote,
        moodTags: this.data.moodTags,
      },
    })

    const backgroundUrl = resolveMediaUrl((result && result.backgroundUrl) || '')
    const mock = Boolean(result && result.mock)

    if (mock || !backgroundUrl) {
      const message = (result && result.message) || 'AI 生图未返回图片，请确认后端已重启且百炼已开通图像模型'
      this.setData({
        aiBackgroundUrl: '',
        aiBackgroundMock: true,
        aiBackgroundHint: message,
      })
      saveDraft({
        aiBackgroundUrl: '',
        aiBackgroundMock: true,
        useAiBackground: true,
      })
      throw new Error(message)
    }

    this.setData({
      aiBackgroundUrl: backgroundUrl,
      aiBackgroundMock: false,
      aiBackgroundHint: 'AI 背景已生成，正在合成海报…',
    })
    saveDraft({
      aiBackgroundUrl: backgroundUrl,
      aiBackgroundMock: false,
      useAiBackground: true,
    })

    return backgroundUrl
  },

  async generatePoster() {
    if (this.data.posterGenerating) {
      return
    }

    this.setData({ posterGenerating: true })
    wx.showLoading({ title: '生成个性化海报…', mask: true })

    try {
      let backgroundUrl = ''
      if (this.data.useAiBackground) {
        backgroundUrl = await this.ensureAiBackground(false)
      }

      wx.showLoading({ title: '合成记忆海报…', mask: true })
      await new Promise((resolve) => setTimeout(resolve, 80))

      const bodyText = this.data.bodyExcerpt
        || this.data.displayText
        || this.data.polishedText
        || this.data.rawText

      const tempFilePath = await renderPosterToTempFile({
        selector: '#posterCanvas',
        templateId: this.data.templateId,
        landmarkName: this.data.landmarkName,
        nickName: this.data.nickName,
        bodyText,
        goldenQuote: this.data.goldenQuote,
        decade: this.data.decade,
        sealChar: this.data.sealChar,
        subtitle: this.data.subtitle,
        moodTags: this.data.moodTags,
        photoUrl: this.data.photoDisplayUrl || this.data.photoUrl || '',
        backgroundUrl: this.data.useAiBackground ? backgroundUrl : '',
      })

      this.setData({
        posterTempPath: tempFilePath,
        posterGenerating: false,
        posterExpanded: false,
        aiBackgroundHint: backgroundUrl ? 'AI 背景已应用于海报' : this.data.aiBackgroundHint,
      })
      saveDraft({
        posterTempPath: tempFilePath,
        posterTemplateId: this.data.templateId,
        goldenQuote: this.data.goldenQuote,
        decade: this.data.decade,
        aiBackgroundUrl: this.data.aiBackgroundUrl || '',
      })

      wx.showToast({
        title: backgroundUrl ? 'AI 背景海报已生成' : '海报已生成',
        icon: 'success',
      })
    } catch (error) {
      this.setData({
        posterGenerating: false,
        aiBackgroundHint: (error && error.message) || '海报生成失败',
      })
      wx.showToast({
        title: (error && error.message) || '海报生成失败',
        icon: 'none',
        duration: 3000,
      })
    } finally {
      wx.hideLoading()
    }
  },

  async regenerateAiBackground() {
    if (this.data.posterGenerating) {
      return
    }

    this.setData({
      useAiBackground: true,
      aiBackgroundUrl: '',
      aiBackgroundHint: '正在按讲述内容重绘 AI 背景…',
      posterTempPath: '',
      posterGenerating: true,
    })
    saveDraft({
      useAiBackground: true,
      aiBackgroundUrl: '',
      posterTempPath: '',
    })

    wx.showLoading({ title: 'AI 重绘背景…', mask: true })
    try {
      const backgroundUrl = await this.ensureAiBackground(true)
      wx.showLoading({ title: '合成记忆海报…', mask: true })
      await new Promise((resolve) => setTimeout(resolve, 80))

      const bodyText = this.data.bodyExcerpt
        || this.data.displayText
        || this.data.polishedText
        || this.data.rawText

      const tempFilePath = await renderPosterToTempFile({
        selector: '#posterCanvas',
        templateId: this.data.templateId,
        landmarkName: this.data.landmarkName,
        nickName: this.data.nickName,
        bodyText,
        goldenQuote: this.data.goldenQuote,
        decade: this.data.decade,
        sealChar: this.data.sealChar,
        subtitle: this.data.subtitle,
        moodTags: this.data.moodTags,
        photoUrl: this.data.photoDisplayUrl || this.data.photoUrl || '',
        backgroundUrl,
      })

      this.setData({
        posterTempPath: tempFilePath,
        posterGenerating: false,
        posterExpanded: false,
        aiBackgroundHint: 'AI 背景已重新绘制',
      })
      saveDraft({
        posterTempPath: tempFilePath,
        aiBackgroundUrl: backgroundUrl,
      })
      wx.showToast({ title: 'AI 背景已更新', icon: 'success' })
    } catch (error) {
      this.setData({
        posterGenerating: false,
        aiBackgroundHint: (error && error.message) || 'AI 生图失败',
      })
      wx.showToast({
        title: (error && error.message) || 'AI 生图失败',
        icon: 'none',
        duration: 3000,
      })
    } finally {
      wx.hideLoading()
    }
  },

  async savePosterToAlbum() {
    if (!this.data.posterTempPath || this.data.posterSaving) {
      return
    }

    this.setData({ posterSaving: true })

    try {
      await saveImageToAlbum(this.data.posterTempPath)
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

  async uploadPosterIfNeeded() {
    const filePath = this.data.posterTempPath
    if (!filePath) {
      return ''
    }

    try {
      const uploaded = await uploadFile({
        url: '/upload/poster',
        filePath,
        name: 'file',
      })
      return (uploaded && uploaded.url) || ''
    } catch (error) {
      console.warn('poster upload failed', error)
      return ''
    }
  },

  async publishMemory() {
    if (this.data.publishing) {
      return
    }

    this.setData({ publishing: true })

    try {
      await ensureLogin()

      const draft = getDraft() || {}
      const decadeHints = Array.isArray(draft.decadeHints) ? draft.decadeHints : []
      const decade = this.data.decade || draft.decade || decadeHints[0] || 'unknown'

      const segments = Array.isArray(draft.segments)
        ? draft.segments.map((item, index) => ({
          audio_url: item.audioUrl || item.audio_url || '',
          transcript: item.text || item.transcript || '',
          duration: Number(item.duration) || 0,
          sort_order: index,
        }))
        : []

      let posterUrl = ''
      if (this.data.posterTempPath) {
        wx.showLoading({ title: '上传海报…', mask: true })
        posterUrl = await this.uploadPosterIfNeeded()
        wx.hideLoading()
      }

      const memory = await request({
        url: '/memories',
        method: 'POST',
        data: {
          landmark_id: this.data.landmarkId,
          landmark_name: this.data.landmarkName,
          decade,
          raw_text: this.data.rawText,
          polished_text: this.data.polishedText || this.data.rawText,
          golden_quote: this.data.goldenQuote || draft.goldenQuote || '',
          photo_url: draft.photoUrl || '',
          full_audio_url: draft.fullAudioUrl || '',
          poster_url: posterUrl,
          segments,
          visibility: this.data.visibility,
          status: 'published',
        },
      })

      clearDraft()
      this.setData({ publishing: false })

      wx.redirectTo({
        url: `/pages/memory/detail?id=${memory.id}`,
      })
    } catch (error) {
      wx.hideLoading()
      this.setData({ publishing: false })
      wx.showToast({
        title: error.message || '保存失败',
        icon: 'none',
      })
    }
  },
})
