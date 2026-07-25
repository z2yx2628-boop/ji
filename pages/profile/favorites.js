const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')

function decorateItem(item) {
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
    loading: true,
    list: [],
    total: 0,
  },

  onShow() {
    this.loadFavorites()
  },

  async loadFavorites() {
    this.setData({ loading: true })

    try {
      const session = await ensureLogin({ optional: true })
      if (!session) {
        wx.showToast({
          title: '请先登录',
          icon: 'none',
        })
        setTimeout(() => {
          wx.navigateBack({ fail: () => {
            wx.switchTab({ url: '/pages/profile/profile' })
          } })
        }, 400)
        return
      }

      const result = await request({
        url: '/social/favorites',
        data: {
          page: 1,
          size: 50,
        },
      })

      this.setData({
        list: (result.list || []).map(decorateItem),
        total: result.total || 0,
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

  openDetail(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }
    wx.navigateTo({
      url: `/pages/memory/detail?id=${id}`,
    })
  },

  goSquare() {
    wx.switchTab({
      url: '/pages/square/square',
    })
  },
})
