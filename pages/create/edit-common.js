const fontSizeBehavior = require('../../behaviors/fontSize')
const { request } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')
const localLandmarks = require('../../data/landmarks')
const {
  getCustomCommonIds,
  getDefaultCommonIds,
  saveCustomCommonIds,
  resetCustomCommonIds,
} = require('../../utils/commonLandmarks')

const MAX_COUNT = 8

function shortDesc(text) {
  const value = String(text || '').trim()
  if (!value) {
    return ''
  }
  return value.length > 22 ? `${value.slice(0, 22)}…` : value
}

function decorateList(landmarks, selectedIds) {
  const selectedSet = new Set(selectedIds)
  return (landmarks || []).map((item) => ({
    ...item,
    sealChar: item.sealChar || (item.name ? item.name.charAt(0) : '地'),
    shortDesc: shortDesc(item.description),
    selected: selectedSet.has(item.id),
  }))
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    loading: true,
    landmarks: [],
    selectedIds: [],
    selectedCount: 0,
    maxCount: MAX_COUNT,
  },

  sourceLandmarks: [],

  onShow() {
    this.loadLandmarks()
  },

  async loadLandmarks() {
    this.setData({ loading: true })

    let list = localLandmarks
    try {
      await ensureLogin()
      const landmarks = await request({
        url: '/landmarks',
        auth: false,
      })
      if (landmarks && landmarks.length) {
        list = landmarks
      }
    } catch (error) {
      // use local fallback
    }

    this.sourceLandmarks = list
    const selectedIds = getCustomCommonIds(list)
    this.applySelection(selectedIds)
  },

  applySelection(selectedIds) {
    const landmarks = decorateList(this.sourceLandmarks, selectedIds)
    this.setData({
      landmarks,
      selectedIds,
      selectedCount: selectedIds.length,
      loading: false,
    })
  },

  toggleLandmark(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }

    const selectedIds = this.data.selectedIds.slice()
    const index = selectedIds.indexOf(id)

    if (index >= 0) {
      selectedIds.splice(index, 1)
    } else {
      if (selectedIds.length >= MAX_COUNT) {
        wx.showToast({
          title: `最多选 ${MAX_COUNT} 个`,
          icon: 'none',
        })
        return
      }
      selectedIds.push(id)
    }

    this.applySelection(selectedIds)
  },

  resetDefaults() {
    const defaults = getDefaultCommonIds(this.sourceLandmarks)
    this.applySelection(defaults)
    wx.showToast({
      title: '已恢复默认，请保存',
      icon: 'none',
    })
  },

  saveAndBack() {
    if (!this.data.selectedIds.length) {
      wx.showToast({
        title: '请至少选 1 个',
        icon: 'none',
      })
      return
    }

    const defaults = getDefaultCommonIds(this.sourceLandmarks)
    const sameAsDefault = defaults.length === this.data.selectedIds.length
      && defaults.every((id, index) => id === this.data.selectedIds[index])

    if (sameAsDefault) {
      resetCustomCommonIds()
    } else {
      saveCustomCommonIds(this.data.selectedIds)
    }

    wx.showToast({
      title: '常用已更新',
      icon: 'success',
    })
    setTimeout(() => {
      wx.navigateBack({
        fail: () => {
          wx.switchTab({
            url: '/pages/create/step1-landmark',
          })
        },
      })
    }, 350)
  },

  goBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({
          url: '/pages/create/step1-landmark',
        })
      },
    })
  },
})
