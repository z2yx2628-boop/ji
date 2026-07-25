const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')

const DECADE_OPTIONS = [
  { id: '', name: '全部年代' },
  { id: '1950s', name: '1950年代' },
  { id: '1960s', name: '1960年代' },
  { id: '1970s', name: '1970年代' },
  { id: '1980s', name: '1980年代' },
  { id: '1990s', name: '1990年代' },
  { id: '2000s', name: '2000年代' },
]

function formatDecade(decade) {
  if (!decade || decade === 'unknown') {
    return ''
  }
  if (/^\d{4}s$/.test(decade)) {
    return `${decade.slice(0, 4)}年代`
  }
  return decade
}

function decorateListItem(item) {
  const text = item.excerpt || item.golden_quote || item.polished_text || item.raw_text || ''
  const excerpt = text.length > 56 ? `${text.slice(0, 56)}…` : text
  return {
    ...item,
    decadeLabel: formatDecade(item.decade),
    excerpt,
    like_count: Number(item.like_count) || 0,
    liked: Boolean(item.liked),
  }
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    bgVisible: true,
    list: [],
    page: 1,
    hasMore: true,
    loading: false,
    sort: 'latest',
    landmarkId: '',
    decade: '',
    landmarks: [],
    landmarkNames: ['全部地标'],
    landmarkIndex: 0,
    landmarkLabel: '全部',
    decadeOptions: DECADE_OPTIONS,
    decadeNames: DECADE_OPTIONS.map((item) => item.name),
    decadeIndex: 0,
    decadeLabel: '全部',
    hasActiveFilter: false,
    filterSummary: '',
  },

  onShow() {
    if (!this.data.landmarks.length) {
      this.loadLandmarks()
    }
    this.reload()
  },

  onPullDownRefresh() {
    this.reload().finally(() => {
      wx.stopPullDownRefresh()
    })
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.loadMore()
    }
  },

  onBgError() {
    this.setData({ bgVisible: false })
  },

  updateFilterSummary(extra = {}) {
    const landmarkId = extra.landmarkId !== undefined ? extra.landmarkId : this.data.landmarkId
    const decade = extra.decade !== undefined ? extra.decade : this.data.decade
    const landmarkLabel = extra.landmarkLabel !== undefined
      ? extra.landmarkLabel
      : this.data.landmarkLabel
    const decadeLabel = extra.decadeLabel !== undefined
      ? extra.decadeLabel
      : this.data.decadeLabel

    const parts = []
    if (landmarkId) {
      parts.push(landmarkLabel)
    }
    if (decade) {
      parts.push(decadeLabel)
    }

    return {
      hasActiveFilter: parts.length > 0,
      filterSummary: parts.length ? `当前：${parts.join(' · ')}` : '',
    }
  },

  async loadLandmarks() {
    try {
      const landmarks = await request({
        url: '/landmarks',
        auth: false,
      })
      const list = Array.isArray(landmarks) ? landmarks : []
      this.setData({
        landmarks: list,
        landmarkNames: ['全部地标'].concat(list.map((item) => item.name)),
      })
    } catch (error) {
      // 筛选可降级
    }
  },

  setSort(event) {
    const sort = event.currentTarget.dataset.sort
    if (!sort || sort === this.data.sort) {
      return
    }
    this.setData({ sort })
    this.reload()
  },

  onLandmarkPick(event) {
    const index = Number(event.detail.value) || 0
    const landmark = index > 0 ? this.data.landmarks[index - 1] : null
    const landmarkId = landmark ? landmark.id : ''
    const landmarkLabel = landmark ? landmark.name : '全部'
    const summary = this.updateFilterSummary({
      landmarkId,
      landmarkLabel,
    })

    this.setData({
      landmarkIndex: index,
      landmarkId,
      landmarkLabel,
      ...summary,
    })
    this.reload()
  },

  onDecadePick(event) {
    const index = Number(event.detail.value) || 0
    const option = this.data.decadeOptions[index] || this.data.decadeOptions[0]
    const summary = this.updateFilterSummary({
      decade: option.id,
      decadeLabel: option.id ? option.name : '全部',
    })

    this.setData({
      decadeIndex: index,
      decade: option.id,
      decadeLabel: option.id ? option.name : '全部',
      ...summary,
    })
    this.reload()
  },

  clearFilters() {
    this.setData({
      landmarkId: '',
      landmarkIndex: 0,
      landmarkLabel: '全部',
      decade: '',
      decadeIndex: 0,
      decadeLabel: '全部',
      hasActiveFilter: false,
      filterSummary: '',
    })
    this.reload()
  },

  async reload() {
    this.setData({
      page: 1,
      hasMore: true,
      list: [],
    })
    await this.loadMore(true)
  },

  buildQuery() {
    const query = {
      page: this.data.page,
      size: 10,
      sort: this.data.sort || 'latest',
    }

    if (this.data.landmarkId) {
      query.landmarkId = this.data.landmarkId
    }
    if (this.data.decade) {
      query.decade = this.data.decade
    }

    return query
  },

  async loadMore(isReload = false) {
    if (this.data.loading) {
      return
    }

    this.setData({ loading: true })

    try {
      const result = await request({
        url: '/memories',
        data: this.buildQuery(),
      })

      const rows = (result.list || []).map((item) => decorateListItem(item))
      const nextList = isReload ? rows : this.data.list.concat(rows)

      this.setData({
        list: nextList,
        page: this.data.page + 1,
        hasMore: !!result.hasMore,
        loading: false,
      })
    } catch (error) {
      this.setData({ loading: false })
      if (!this.data.list.length) {
        wx.showToast({
          title: error.message || '加载失败',
          icon: 'none',
        })
      }
    }
  },

  async toggleLike(event) {
    const id = Number(event.currentTarget.dataset.id)
    if (!id) {
      return
    }

    const index = this.data.list.findIndex((item) => Number(item.id) === id)
    if (index < 0) {
      return
    }

    const current = this.data.list[index]
    const wasLiked = Boolean(current.liked)
    const prevCount = Number(current.like_count) || 0
    const nextCount = wasLiked ? Math.max(0, prevCount - 1) : prevCount + 1

    this.setData({
      [`list[${index}].liked`]: !wasLiked,
      [`list[${index}].like_count`]: nextCount,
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
          [`list[${index}].like_count`]: result.likeCount,
          [`list[${index}].liked`]: Boolean(result.liked),
        })
      }
    } catch (error) {
      this.setData({
        [`list[${index}].liked`]: wasLiked,
        [`list[${index}].like_count`]: prevCount,
      })
      wx.showToast({
        title: error.message || '操作失败',
        icon: 'none',
      })
    }
  },

  openDetail(event) {
    const id = event.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/memory/detail?id=${id}`,
    })
  },

  goCreate() {
    wx.switchTab({
      url: '/pages/create/step1-landmark',
    })
  },
})
