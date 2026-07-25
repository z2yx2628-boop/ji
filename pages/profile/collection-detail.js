const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')

Page({
  behaviors: [fontSizeBehavior],

  data: {
    id: '',
    loading: true,
    title: '',
    description: '',
    memories: [],
    memoryCount: 0,
    editing: false,
    editTitle: '',
    editDesc: '',
    saving: false,
  },

  onLoad(options) {
    this.setData({
      id: options.id || '',
    })
  },

  onShow() {
    if (this.data.id) {
      this.loadDetail()
    } else {
      this.setData({ loading: false })
      wx.showToast({ title: '未找到合集', icon: 'none' })
    }
  },

  async loadDetail() {
    this.setData({ loading: true })
    try {
      await ensureLogin()
      const result = await request({
        url: `/collections/${this.data.id}`,
      })
      this.setData({
        title: (result && result.title) || '',
        description: (result && result.description) || '',
        memories: (result && result.memories) || [],
        memoryCount: Number((result && result.memoryCount) || 0),
        loading: false,
        editing: false,
      })
      wx.setNavigationBarTitle({
        title: (result && result.title) || '合集详情',
      })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({
        title: error.message || '加载失败',
        icon: 'none',
      })
    }
  },

  openDetail(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    wx.navigateTo({
      url: `/pages/memory/detail?id=${id}`,
    })
  },

  goAddMemories() {
    wx.navigateTo({
      url: `/pages/profile/collection-picker?id=${this.data.id}`,
    })
  },

  goDiary() {
    const memories = this.data.memories || []
    if (!memories.length) {
      wx.showToast({ title: '合集还没有记忆', icon: 'none' })
      return
    }

    wx.setStorageSync('collectionDiaryDraft', {
      title: this.data.title || '记忆合集',
      description: this.data.description || '',
      memories,
      diaryText: '',
      wordCount: 0,
    })
    wx.navigateTo({
      url: '/pages/profile/collection-diary',
    })
  },

  startEdit() {
    this.setData({
      editing: true,
      editTitle: this.data.title,
      editDesc: this.data.description,
    })
  },

  cancelEdit() {
    this.setData({ editing: false })
  },

  onEditTitleInput(event) {
    this.setData({ editTitle: (event.detail && event.detail.value) || '' })
  },

  onEditDescInput(event) {
    this.setData({ editDesc: (event.detail && event.detail.value) || '' })
  },

  async saveEdit() {
    const title = (this.data.editTitle || '').trim()
    if (!title) {
      wx.showToast({ title: '请填写合集标题', icon: 'none' })
      return
    }
    if (this.data.saving) {
      return
    }

    this.setData({ saving: true })
    try {
      await ensureLogin()
      const result = await request({
        url: `/collections/${this.data.id}`,
        method: 'PUT',
        data: {
          title,
          description: (this.data.editDesc || '').trim(),
        },
      })
      this.setData({
        saving: false,
        editing: false,
        title: result.title,
        description: result.description || '',
      })
      wx.setNavigationBarTitle({ title: result.title || '合集详情' })
      wx.showToast({ title: '已保存', icon: 'success' })
    } catch (error) {
      this.setData({ saving: false })
      wx.showToast({
        title: error.message || '保存失败',
        icon: 'none',
      })
    }
  },

  async removeMemory(event) {
    const memoryId = Number(event.currentTarget.dataset.id)
    if (!memoryId) {
      return
    }

    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: '移出合集',
        content: '确定把这条记忆移出当前合集吗？记忆本身不会被删除。',
        confirmText: '移出',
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
      const result = await request({
        url: `/collections/${this.data.id}/memories/${memoryId}`,
        method: 'DELETE',
      })
      this.setData({
        memories: (result && result.memories) || [],
        memoryCount: Number((result && result.memoryCount) || 0),
      })
      wx.showToast({ title: '已移出', icon: 'success' })
    } catch (error) {
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none',
      })
    }
  },

  async deleteCollection() {
    const confirmed = await new Promise((resolve) => {
      wx.showModal({
        title: '删除合集',
        content: '删除后不可恢复，合集内记忆不会被删除。确定删除吗？',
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

    try {
      await ensureLogin()
      await request({
        url: `/collections/${this.data.id}`,
        method: 'DELETE',
      })
      wx.showToast({ title: '已删除', icon: 'success' })
      setTimeout(() => {
        wx.navigateBack({
          fail: () => {
            wx.redirectTo({ url: '/pages/profile/anthology' })
          },
        })
      }, 400)
    } catch (error) {
      wx.showToast({
        title: error.message || '删除失败',
        icon: 'none',
      })
    }
  },
})
