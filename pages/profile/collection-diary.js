const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')

const DRAFT_KEY = 'collectionDiaryDraft'

function readDraft() {
  return wx.getStorageSync(DRAFT_KEY) || null
}

function buildExportText(title, diaryText) {
  const head = title ? `# ${title}\n\n` : ''
  return `${head}${diaryText}\n\n—— 来自京忆城章 · 记忆合集日记`.trim()
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    title: '',
    description: '',
    memoryCount: 0,
    diaryText: '',
    wordCount: 0,
    generating: false,
    exporting: false,
    mock: false,
    ready: false,
  },

  memories: [],

  onLoad() {
    const draft = readDraft()
    if (!draft || !Array.isArray(draft.memories) || !draft.memories.length) {
      wx.showToast({ title: '未找到合集内容', icon: 'none' })
      setTimeout(() => {
        wx.navigateBack({
          fail: () => wx.redirectTo({ url: '/pages/profile/anthology' }),
        })
      }, 400)
      return
    }

    this.memories = draft.memories
    this.setData({
      title: draft.title || '记忆日记',
      description: draft.description || '',
      memoryCount: draft.memories.length,
      diaryText: draft.diaryText || '',
      wordCount: Number(draft.wordCount) || 0,
      ready: true,
    })
    wx.setNavigationBarTitle({
      title: draft.title ? `${draft.title}·日记` : '合集日记',
    })

    if (!draft.diaryText) {
      this.generateDiary()
    }
  },

  onUnload() {
    // 保留草稿方便返回再看；重新进入合集生成时会覆盖
  },

  async generateDiary() {
    if (this.data.generating || !this.memories.length) {
      return
    }

    this.setData({ generating: true })
    wx.showLoading({ title: '正在写成日记…', mask: true })

    try {
      await ensureLogin()
      const result = await request({
        url: '/ai/collection-diary',
        method: 'POST',
        timeout: 60000,
        data: {
          title: this.data.title,
          description: this.data.description,
          memories: this.memories,
        },
      })

      const diaryText = (result && result.diaryText) || ''
      const wordCount = Number((result && result.wordCount) || diaryText.length) || 0
      const mock = Boolean(result && result.mock)

      this.setData({
        diaryText,
        wordCount,
        mock,
        generating: false,
      })

      const draft = readDraft() || {}
      wx.setStorageSync(DRAFT_KEY, {
        ...draft,
        title: this.data.title,
        description: this.data.description,
        memories: this.memories,
        diaryText,
        wordCount,
      })

      wx.showToast({
        title: mock ? '已整理成日记' : '日记已生成',
        icon: 'success',
      })
    } catch (error) {
      const message = error.message || '生成失败'
      const hint = /404|not found|请求失败/i.test(message)
        ? '后端未更新，请重启电脑上的 npm start 后再试'
        : message
      this.setData({ generating: false })
      wx.showModal({
        title: '日记生成失败',
        content: hint,
        showCancel: false,
        confirmText: '知道了',
      })
    } finally {
      wx.hideLoading()
    }
  },

  copyDiary() {
    const text = (this.data.diaryText || '').trim()
    if (!text) {
      wx.showToast({ title: '还没有日记内容', icon: 'none' })
      return
    }

    const exportText = buildExportText(this.data.title, text)
    wx.setClipboardData({
      data: exportText,
      success: () => {
        wx.showToast({ title: '已复制全文', icon: 'success' })
      },
    })
  },

  async exportDiary() {
    const text = (this.data.diaryText || '').trim()
    if (!text || this.data.exporting) {
      if (!text) {
        wx.showToast({ title: '还没有日记内容', icon: 'none' })
      }
      return
    }

    this.setData({ exporting: true })
    const exportText = buildExportText(this.data.title, text)

    try {
      await new Promise((resolve, reject) => {
        wx.setClipboardData({
          data: exportText,
          success: resolve,
          fail: reject,
        })
      })

      wx.showModal({
        title: '已导出到剪贴板',
        content: '全文已复制。可粘贴到备忘录、微信或文档中保存分享。',
        showCancel: false,
        confirmText: '知道了',
      })
    } catch (error) {
      wx.showToast({
        title: '导出失败',
        icon: 'none',
      })
    } finally {
      this.setData({ exporting: false })
    }
  },

  onShareAppMessage() {
    const title = this.data.title || '记忆合集日记'
    const summary = (this.data.diaryText || '').replace(/\s+/g, ' ').slice(0, 40)
    return {
      title: summary ? `${title}：${summary}` : `${title} · 京忆城章`,
      path: '/pages/profile/anthology',
    }
  },
})
