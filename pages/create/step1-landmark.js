const { request, uploadFile } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')
const { getDraft, saveDraft } = require('../../utils/draft')
const { markOnboardingCompleted, hasEnteredApp } = require('../../utils/onboarding')
const localLandmarks = require('../../data/landmarks')
const {
  getCustomCommonIds,
  addCommonId,
  removeCommonId,
} = require('../../utils/commonLandmarks')
const { getRoleConfig, can } = require('../../utils/role')

const CATEGORY_DEFS = [
  {
    id: 'common',
    name: '常用',
    hint: '您设定的常用地标',
  },
  {
    id: 'campus',
    name: '校园',
    hint: '清华、北大一带',
    match(item) {
      return item.category === 'campus'
    },
  },
  {
    id: 'heritage',
    name: '名胜',
    hint: '故宫、天坛、颐和园等',
    match(item) {
      return item.category === 'traditional' || item.category === 'city'
    },
  },
  {
    id: 'street',
    name: '街巷',
    hint: '胡同、湖海与老街',
    match(item) {
      return item.category === 'hutong' || item.category === 'lake'
    },
  },
  {
    id: 'modern',
    name: '现代',
    hint: '国贸、奥体、首钢等',
    match(item) {
      return item.category === 'modern'
    },
  },
]

function draftHasStory(draft) {
  if (!draft) {
    return false
  }

  if ((draft.rawText || '').trim()) {
    return true
  }

  if (Array.isArray(draft.segments) && draft.segments.length) {
    return true
  }

  if (draft.fullAudioUrl || draft.polishedText) {
    return true
  }

  return false
}

function shortDesc(text) {
  const value = String(text || '').trim()
  if (!value) {
    return '点选后可看讲述提示'
  }
  return value.length > 28 ? `${value.slice(0, 28)}…` : value
}

function resolveCoverImage(item) {
  if (!item) {
    return ''
  }
  if (item.coverImage) {
    return item.coverImage
  }
  if (item.id) {
    return `/assets/images/landmarks/${item.id}.jpg`
  }
  return item.oldImage || ''
}

function withDisplayFields(list, commonIds = []) {
  const commonSet = new Set(commonIds || [])
  return (list || []).map((item) => ({
    ...item,
    sealChar: item.sealChar || (item.name ? item.name.charAt(0) : '地'),
    coverImage: resolveCoverImage(item),
    shortDesc: shortDesc(item.description),
    inCommon: commonSet.has(item.id),
  }))
}

function buildCategories(list, commonIds) {
  const commonSet = new Set(commonIds || [])

  return CATEGORY_DEFS.map((def) => {
    if (def.id === 'common') {
      return {
        id: def.id,
        name: def.name,
        hint: def.hint,
        count: commonSet.size,
      }
    }

    return {
      id: def.id,
      name: def.name,
      hint: def.hint,
      count: list.filter((item) => def.match(item)).length,
    }
  }).filter((item) => item.id === 'common' || item.count > 0)
}

function filterLandmarks(list, category, keyword, commonIds) {
  const key = String(keyword || '').trim().toLowerCase()
  let result = list || []

  if (key) {
    return result.filter((item) => {
      const name = String(item.name || '').toLowerCase()
      const aliases = (item.aliases || []).join(' ').toLowerCase()
      const desc = String(item.description || '').toLowerCase()
      return name.includes(key) || aliases.includes(key) || desc.includes(key)
    })
  }

  if (category === 'common') {
    const order = new Map((commonIds || []).map((id, index) => [id, index]))
    return result
      .filter((item) => order.has(item.id))
      .sort((a, b) => (order.get(a.id) || 0) - (order.get(b.id) || 0))
  }

  const def = CATEGORY_DEFS.find((item) => item.id === category)
  if (!def || !def.match) {
    return result
  }

  return result.filter((item) => def.match(item))
}

Page({
  data: {
    loading: true,
    recognizing: false,
    landmarks: [],
    filteredLandmarks: [],
    categories: [],
    activeCategory: 'common',
    activeCategoryMeta: null,
    keyword: '',
    selectedId: '',
    selectedLandmark: null,
    selectedInCommon: false,
    commonIds: [],
    roleId: 'visitor',
    roleBanner: '',
    canManageCommon: true,
  },

  onLoad() {
    const draft = getDraft()
    if (draft && draft.landmarkId) {
      this.setData({
        selectedId: draft.landmarkId,
      })
    }
  },

  refreshRoleUi() {
    const config = getRoleConfig()
    let roleBanner = ''
    if (config.id === 'senior') {
      roleBanner = '长辈模式：选一处熟悉的地方，慢慢讲即可'
    } else if (config.id === 'family') {
      roleBanner = '协助模式：可帮长辈选地标、录音，并整理常用'
    } else {
      roleBanner = '看看模式：也可以直接记录；想更省事可切到长辈/协助'
    }

    this.setData({
      roleId: config.id,
      roleBanner,
      canManageCommon: can('manageCommon', config.id),
    })
  },

  onShow() {
    const draft = getDraft()

    // 记录记忆是 Tab 页：只要进过应用就允许停留，绝不 reLaunch 回引导入场页
    // （录音结束回到 step1 时，曾因 !onboardingCompleted 误 reLaunch /pages/index/index）
    if (hasEnteredApp()) {
      markOnboardingCompleted('step1-onShow')
    } else {
      console.error('[step1] relaunch onboarding: fresh install, no role/draft')
      wx.reLaunch({
        url: '/pages/index/index',
      })
      return
    }

    this.refreshRoleUi()

    if (draft && draft.landmarkId && !this.data.selectedId) {
      this.setData({
        selectedId: draft.landmarkId,
      })
    }

    this.loadLandmarks()
  },

  refreshView(rawList, options = {}) {
    const category = options.category || this.data.activeCategory || 'common'
    const keyword = options.keyword !== undefined ? options.keyword : this.data.keyword
    const selectedId = options.selectedId !== undefined ? options.selectedId : this.data.selectedId
    const source = rawList && rawList.length ? rawList : this.data.landmarks
    const commonIds = getCustomCommonIds(source)
    const list = withDisplayFields(source, commonIds)
    const categories = buildCategories(list, commonIds)
    const safeCategory = categories.some((item) => item.id === category)
      ? category
      : (categories[0] && categories[0].id) || 'common'
    const filteredLandmarks = filterLandmarks(list, safeCategory, keyword, commonIds)
    const selectedLandmark = list.find((item) => item.id === selectedId) || null
    const activeCategoryMeta = categories.find((item) => item.id === safeCategory) || null

    this.setData({
      landmarks: list,
      categories,
      filteredLandmarks,
      activeCategory: safeCategory,
      activeCategoryMeta,
      keyword,
      selectedId,
      selectedLandmark,
      selectedInCommon: !!(selectedLandmark && selectedLandmark.inCommon),
      commonIds,
      loading: false,
    })
  },

  async loadLandmarks() {
    this.setData({ loading: true })

    try {
      await ensureLogin()
      const landmarks = await request({
        url: '/landmarks',
        auth: false,
      })
      const source = landmarks && landmarks.length ? landmarks : localLandmarks
      this.refreshView(source)
    } catch (error) {
      this.refreshView(localLandmarks)
    }
  },

  switchCategory(event) {
    const id = event.currentTarget.dataset.id
    if (!id || id === this.data.activeCategory) {
      return
    }
    this.refreshView(this.data.landmarks, {
      category: id,
      keyword: '',
    })
  },

  openEditCommon() {
    wx.navigateTo({
      url: '/pages/create/edit-common',
    })
  },

  toggleSelectedCommon() {
    const landmark = this.data.selectedLandmark
    if (!landmark) {
      return
    }

    const result = this.data.selectedInCommon
      ? removeCommonId(landmark.id, this.data.landmarks)
      : addCommonId(landmark.id, this.data.landmarks)

    wx.showToast({
      title: result.message,
      icon: 'none',
    })

    if (!result.ok) {
      return
    }

    this.refreshView(this.data.landmarks, {
      selectedId: landmark.id,
    })
  },

  onKeywordInput(event) {
    const keyword = (event.detail && event.detail.value) || ''
    this.refreshView(this.data.landmarks, { keyword })
  },

  onKeywordConfirm(event) {
    const keyword = (event.detail && event.detail.value) || this.data.keyword
    this.refreshView(this.data.landmarks, { keyword })
  },

  clearKeyword() {
    this.refreshView(this.data.landmarks, { keyword: '' })
  },

  resetBrowse() {
    this.refreshView(this.data.landmarks, {
      category: 'common',
      keyword: '',
    })
  },

  hasExistingStory() {
    return draftHasStory(getDraft())
  },

  confirmChangeLandmark(nextLandmark, onConfirm) {
    const draft = getDraft() || {}
    const changing = draft.landmarkId && draft.landmarkId !== nextLandmark.id

    if (!changing || !this.hasExistingStory()) {
      onConfirm(false)
      return
    }

    wx.showModal({
      title: '更换地标？',
      content: `您已经为「${draft.landmarkName || '当前地标'}」写过或录过内容。换到「${nextLandmark.name}」后，这些内容会被清空。`,
      confirmText: '确认更换',
      cancelText: '先不换',
      confirmColor: '#8B4513',
      success(result) {
        if (result.confirm) {
          onConfirm(true)
        }
      },
    })
  },

  applySelectedLandmark(landmark, clearStory) {
    const draft = getDraft() || {}

    // 选地标即视为进入创作，防止后续录音生命周期误判「未引导」踢回入场页
    markOnboardingCompleted('select-landmark')

    this.setData({
      selectedId: landmark.id,
      selectedLandmark: landmark,
      selectedInCommon: !!landmark.inCommon || this.data.commonIds.indexOf(landmark.id) >= 0,
    })

    saveDraft({
      landmarkId: landmark.id,
      landmarkName: landmark.name,
      category: landmark.category || '',
      sealChar: landmark.sealChar || '',
      questions: landmark.questions || [],
      decadeHints: landmark.decadeHints || [],
      rawText: clearStory ? '' : (draft.rawText || ''),
      polishedText: clearStory ? '' : (draft.polishedText || ''),
      goldenQuote: clearStory ? '' : (draft.goldenQuote || ''),
      segments: clearStory ? [] : (draft.segments || []),
      fullAudioUrl: clearStory ? '' : (draft.fullAudioUrl || ''),
      photoUrl: clearStory ? '' : (draft.photoUrl || ''),
      photoLocalPath: clearStory ? '' : (draft.photoLocalPath || ''),
      mode: draft.mode || 'segment',
      visibility: draft.visibility || 'private',
    })

    try {
      wx.vibrateShort({ type: 'light' })
    } catch (error) {
      // ignore
    }
  },

  selectLandmark(event) {
    const id = event.currentTarget.dataset.id
    if (!id) {
      return
    }

    const landmark = this.data.landmarks.find((item) => item.id === id)
    if (!landmark) {
      return
    }

    if (id === this.data.selectedId) {
      return
    }

    this.confirmChangeLandmark(landmark, (clearStory) => {
      this.applySelectedLandmark(landmark, clearStory)
    })
  },

  async choosePhoto() {
    if (this.data.recognizing) {
      return
    }

    try {
      await ensureLogin()
    } catch (error) {
      wx.showToast({
        title: '请先连接本地服务',
        icon: 'none',
      })
      return
    }

    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: async (mediaResult) => {
        const file = mediaResult.tempFiles && mediaResult.tempFiles[0]
        if (!file) {
          return
        }

        this.setData({ recognizing: true })
        wx.showLoading({
          title: '正在识别…',
          mask: true,
        })

        try {
          const result = await uploadFile({
            url: '/ai/recognize-landmark',
            filePath: file.tempFilePath,
            name: 'file',
          })

          wx.hideLoading()
          this.setData({ recognizing: false })

          if (result && result.fallback && !result.landmarkId) {
            wx.showModal({
              title: '没有识别出来',
              content: '请点下方印章手动选择地标。',
              showCancel: false,
              confirmText: '好的',
              confirmColor: '#8B4513',
            })
            return
          }

          const landmark = (result && result.landmark)
            || this.data.landmarks.find((item) => item.id === result.landmarkId)

          if (!landmark) {
            wx.showModal({
              title: '没有识别出来',
              content: '请点下方印章手动选择地标。',
              showCancel: false,
              confirmText: '好的',
              confirmColor: '#8B4513',
            })
            return
          }

          if (result.photoUrl) {
            saveDraft({ photoUrl: result.photoUrl })
          }

          const confidence = Number(result.confidence || 0)
          if (confidence < 0.7) {
            wx.showModal({
              title: '识别不太确定',
              content: `看起来可能是「${landmark.name}」。识别不准也没关系，您也可以改选手动选择。`,
              confirmText: '就用这个',
              cancelText: '我自己选',
              confirmColor: '#8B4513',
              success: (modalResult) => {
                if (modalResult.confirm) {
                  this.confirmChangeLandmark(landmark, (clearStory) => {
                    this.applySelectedLandmark(landmark, clearStory)
                    this.ensureCategoryShowsLandmark(landmark)
                  })
                }
              },
            })
            return
          }

          this.confirmChangeLandmark(landmark, (clearStory) => {
            this.applySelectedLandmark(landmark, clearStory)
            this.ensureCategoryShowsLandmark(landmark)
            wx.showToast({
              title: `已选中${landmark.name}`,
              icon: 'none',
            })
          })
        } catch (error) {
          wx.hideLoading()
          this.setData({ recognizing: false })
          wx.showModal({
            title: '识别失败',
            content: '请改点下方印章手动选择地标。',
            showCancel: false,
            confirmText: '好的',
            confirmColor: '#8B4513',
          })
        }
      },
      fail: () => {
        // 用户取消选图
      },
    })
  },

  ensureCategoryShowsLandmark(landmark) {
    const visible = filterLandmarks(
      this.data.landmarks,
      this.data.activeCategory,
      this.data.keyword,
      this.data.commonIds
    ).some((item) => item.id === landmark.id)

    if (!visible) {
      const matched = CATEGORY_DEFS.find((def) => def.id !== 'common' && def.match && def.match(landmark))
      this.refreshView(this.data.landmarks, {
        category: matched ? matched.id : 'common',
        keyword: '',
        selectedId: landmark.id,
      })
    }
  },

  goNext() {
    if (!this.data.selectedLandmark) {
      wx.showToast({
        title: '请先选择一处地标',
        icon: 'none',
      })
      return
    }

    const landmark = this.data.selectedLandmark
    const draft = getDraft() || {}

    if (draft.landmarkId && draft.landmarkId !== landmark.id && this.hasExistingStory()) {
      this.confirmChangeLandmark(landmark, (clearStory) => {
        this.applySelectedLandmark(landmark, clearStory)
        wx.navigateTo({
          url: '/pages/create/step2-record',
        })
      })
      return
    }

    this.applySelectedLandmark(landmark, false)
    wx.navigateTo({
      url: '/pages/create/step2-record',
    })
  },
})
