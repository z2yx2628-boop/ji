const { request, uploadFile } = require('../../utils/request')
const { ensureLogin, getUserInfo } = require('../../utils/auth')
const { getDraft, saveDraft, clearDraft } = require('../../utils/draft')
const {
  TEMPLATES,
  POSTER_WIDTH,
  POSTER_HEIGHT,
  pickTemplateByCategory,
  formatDecadeLabel,
  renderPosterToTempFile,
  saveImageToAlbum,
} = require('../../utils/poster')

Page({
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
    posterTempPath: '',
    posterGenerating: false,
    posterSaving: false,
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
    const decadeHints = Array.isArray(draft.decadeHints) ? draft.decadeHints : []
    const decade = draft.decade || decadeHints[0] || 'unknown'
    const autoTemplateId = pickTemplateByCategory(draft.category)
    const templateId = draft.posterTemplateId || autoTemplateId || TEMPLATES[0].id

    this.setData({
      landmarkId: draft.landmarkId,
      landmarkName: draft.landmarkName || '',
      nickName: (user && user.nick_name) || '京城讲述人',
      rawText: draft.rawText || '',
      polishedText,
      goldenQuote: draft.goldenQuote || '',
      displayText: polishedText,
      decade,
      decadeLabel: formatDecadeLabel(decade),
      visibility: draft.visibility || 'private',
      templateId,
      posterTempPath: draft.posterTempPath || '',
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

  goBackEdit() {
    wx.navigateBack({
      delta: 1,
    })
  },

  async generatePoster() {
    if (this.data.posterGenerating) {
      return
    }

    this.setData({ posterGenerating: true })
    wx.showLoading({ title: '生成海报…', mask: true })

    try {
      // 等待隐藏 canvas 挂载
      await new Promise((resolve) => setTimeout(resolve, 80))

      const tempFilePath = await renderPosterToTempFile({
        selector: '#posterCanvas',
        templateId: this.data.templateId,
        landmarkName: this.data.landmarkName,
        nickName: this.data.nickName,
        bodyText: this.data.displayText,
        goldenQuote: this.data.goldenQuote,
        decade: this.data.decade,
      })

      this.setData({
        posterTempPath: tempFilePath,
        posterGenerating: false,
      })
      saveDraft({
        posterTempPath: tempFilePath,
        posterTemplateId: this.data.templateId,
      })

      wx.showToast({
        title: '海报已生成',
        icon: 'success',
      })
    } catch (error) {
      this.setData({ posterGenerating: false })
      wx.showToast({
        title: (error && error.message) || '海报生成失败',
        icon: 'none',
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
      // 海报上传失败不阻断发布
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
      const decade = draft.decade || decadeHints[0] || this.data.decade || 'unknown'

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
