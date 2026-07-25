const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')

Page({
  behaviors: [fontSizeBehavior],

  data: {
    collectionId: '',
    loading: true,
    list: [],
    selectedMap: {},
    selectedCount: 0,
    submitting: false,
    existingIds: {},
  },

  onLoad(options) {
    this.setData({
      collectionId: options.id || '',
    })
  },

  onShow() {
    if (!this.data.collectionId) {
      this.setData({ loading: false })
      wx.showToast({ title: '缺少合集', icon: 'none' })
      return
    }
    this.loadData()
  },

  async loadData() {
    this.setData({ loading: true })
    try {
      await ensureLogin()
      const [mine, detail] = await Promise.all([
        request({
          url: '/memories/my',
          data: { page: 1, size: 100 },
        }),
        request({
          url: `/collections/${this.data.collectionId}`,
        }),
      ])

      const existingIds = {}
      ;((detail && detail.memories) || []).forEach((item) => {
        existingIds[String(item.id)] = true
      })

      const list = ((mine && mine.list) || []).map((item) => {
        const text = item.polished_text || item.raw_text || ''
        return {
          ...item,
          excerpt: text.length > 60 ? `${text.slice(0, 60)}…` : text,
          alreadyIn: Boolean(existingIds[String(item.id)]),
        }
      })

      this.setData({
        list,
        existingIds,
        selectedMap: {},
        selectedCount: 0,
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

  toggleSelect(event) {
    const id = String(event.currentTarget.dataset.id || '')
    const alreadyIn = Boolean(event.currentTarget.dataset.in)
    if (!id || alreadyIn) {
      return
    }

    const selectedMap = { ...this.data.selectedMap }
    if (selectedMap[id]) {
      delete selectedMap[id]
    } else {
      selectedMap[id] = true
    }

    this.setData({
      selectedMap,
      selectedCount: Object.keys(selectedMap).length,
    })
  },

  async submitAdd() {
    const memoryIds = Object.keys(this.data.selectedMap).map((id) => Number(id))
    if (!memoryIds.length) {
      wx.showToast({ title: '请先选择记忆', icon: 'none' })
      return
    }
    if (this.data.submitting) {
      return
    }

    this.setData({ submitting: true })
    try {
      await ensureLogin()
      const result = await request({
        url: `/collections/${this.data.collectionId}/memories`,
        method: 'POST',
        data: { memoryIds },
      })
      this.setData({ submitting: false })
      wx.showToast({
        title: `已加入 ${Number((result && result.added) || memoryIds.length)} 条`,
        icon: 'success',
      })
      setTimeout(() => {
        wx.navigateBack()
      }, 400)
    } catch (error) {
      this.setData({ submitting: false })
      wx.showToast({
        title: error.message || '添加失败',
        icon: 'none',
      })
    }
  },
})
