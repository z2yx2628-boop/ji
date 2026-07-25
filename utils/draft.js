const DRAFT_KEY = 'createDraft'

function getDraft() {
  return wx.getStorageSync(DRAFT_KEY) || null
}

function saveDraft(patch = {}) {
  const current = getDraft() || {}
  const next = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  }
  wx.setStorageSync(DRAFT_KEY, next)
  return next
}

function clearDraft() {
  wx.removeStorageSync(DRAFT_KEY)
}

module.exports = {
  getDraft,
  saveDraft,
  clearDraft,
}
