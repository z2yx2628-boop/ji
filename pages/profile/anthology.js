const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')

Page({
  behaviors: [fontSizeBehavior],

  data: {
    activeTab: 'auto',
    groupBy: 'decade',
    loading: true,
    groups: [],
    total: 0,
    expandedKey: '',
    collections: [],
    collectionsLoading: false,
    showCreate: false,
    creating: false,
    createTitle: '',
    createDesc: '',
  },

  onShow() {
    this.bootstrap()
  },

  onHide() {
    // 避免新建弹层遮罩残留导致其它页“按键失灵”
    if (this.data.showCreate) {
      this.setData({ showCreate: false, creating: false })
    }
  },

  async bootstrap() {
    try {
      const session = await ensureLogin({ optional: true })
      if (!session) {
        wx.showToast({ title: '请先登录', icon: 'none' })
        setTimeout(() => {
          wx.navigateBack({
            fail: () => wx.switchTab({ url: '/pages/profile/profile' }),
          })
        }, 400)
        return
      }

      if (this.data.activeTab === 'auto') {
        await this.loadAnthology()
      } else {
        await this.loadCollections()
      }
    } catch (error) {
      this.setData({ loading: false, collectionsLoading: false })
      wx.showToast({
        title: error.message || '加载失败',
        icon: 'none',
      })
    }
  },

  switchTab(event) {
    const tab = event.currentTarget.dataset.tab
    if (!tab || tab === this.data.activeTab) {
      return
    }
    this.setData({ activeTab: tab })
    if (tab === 'auto') {
      this.loadAnthology()
    } else {
      this.loadCollections()
    }
  },

  switchGroupBy(event) {
    const groupBy = event.currentTarget.dataset.value
    if (!groupBy || groupBy === this.data.groupBy) {
      return
    }
    this.setData({ groupBy, expandedKey: '' })
    this.loadAnthology()
  },

  async loadAnthology() {
    this.setData({ loading: true })
    try {
      await ensureLogin()
      const result = await request({
        url: '/memories/anthology',
        data: { groupBy: this.data.groupBy },
      })
      this.setData({
        groups: (result && result.groups) || [],
        total: Number((result && result.total) || 0),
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

  async loadCollections() {
    this.setData({ collectionsLoading: true })
    try {
      await ensureLogin()
      const result = await request({
        url: '/collections',
      })
      this.setData({
        collections: (result && result.list) || [],
        collectionsLoading: false,
        loading: false,
      })
    } catch (error) {
      this.setData({ collectionsLoading: false, loading: false })
      wx.showToast({
        title: error.message || '加载失败',
        icon: 'none',
      })
    }
  },

  toggleGroup(event) {
    const key = event.currentTarget.dataset.key
    this.setData({
      expandedKey: this.data.expandedKey === key ? '' : key,
    })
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

  goGroupDiary(event) {
    const key = event.currentTarget.dataset.key
    const group = (this.data.groups || []).find((item) => item.key === key)
    if (!group || !group.list || !group.list.length) {
      wx.showToast({ title: '该分组暂无记忆', icon: 'none' })
      return
    }

    wx.setStorageSync('collectionDiaryDraft', {
      title: group.label || '记忆合集',
      description: this.data.groupBy === 'landmark'
        ? `围绕「${group.label}」的口述记忆`
        : `${group.label}的口述记忆整理`,
      memories: group.list,
      diaryText: '',
      wordCount: 0,
    })
    wx.navigateTo({
      url: '/pages/profile/collection-diary',
    })
  },

  openCollection(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    wx.navigateTo({
      url: `/pages/profile/collection-detail?id=${id}`,
    })
  },

  openCreateSheet() {
    this.setData({
      showCreate: true,
      createTitle: '',
      createDesc: '',
    })
  },

  closeCreateSheet() {
    if (this.data.creating) {
      return
    }
    this.setData({ showCreate: false })
  },

  onCreateTitleInput(event) {
    this.setData({ createTitle: (event.detail && event.detail.value) || '' })
  },

  onCreateDescInput(event) {
    this.setData({ createDesc: (event.detail && event.detail.value) || '' })
  },

  async submitCreate() {
    const title = (this.data.createTitle || '').trim()
    if (!title) {
      wx.showToast({ title: '请填写合集标题', icon: 'none' })
      return
    }
    if (this.data.creating) {
      return
    }

    this.setData({ creating: true })
    try {
      await ensureLogin()
      const result = await request({
        url: '/collections',
        method: 'POST',
        data: {
          title,
          description: (this.data.createDesc || '').trim(),
        },
      })
      this.setData({
        creating: false,
        showCreate: false,
        activeTab: 'custom',
      })
      wx.showToast({ title: '已创建', icon: 'success' })
      if (result && result.id) {
        wx.navigateTo({
          url: `/pages/profile/collection-detail?id=${result.id}`,
        })
      } else {
        this.loadCollections()
      }
    } catch (error) {
      this.setData({ creating: false })
      wx.showToast({
        title: error.message || '创建失败',
        icon: 'none',
      })
    }
  },

  goCreateMemory() {
    wx.switchTab({
      url: '/pages/create/step1-landmark',
    })
  },
})
