const STORAGE_KEY = 'customCommonLandmarkIds'

function getDefaultCommonIds(landmarks = []) {
  return (landmarks || [])
    .filter((item) => item && item.isCommon)
    .map((item) => item.id)
}

function getCustomCommonIds(landmarks = []) {
  try {
    const saved = wx.getStorageSync(STORAGE_KEY)
    if (Array.isArray(saved) && saved.length) {
      const valid = new Set((landmarks || []).map((item) => item.id))
      const filtered = saved.filter((id) => valid.has(id))
      if (filtered.length) {
        return filtered
      }
    }
  } catch (error) {
    // ignore
  }

  return getDefaultCommonIds(landmarks)
}

function hasCustomCommonIds() {
  try {
    const saved = wx.getStorageSync(STORAGE_KEY)
    return Array.isArray(saved) && saved.length > 0
  } catch (error) {
    return false
  }
}

function saveCustomCommonIds(ids = []) {
  const unique = []
  const seen = new Set()

  ;(ids || []).forEach((id) => {
    const value = String(id || '').trim()
    if (!value || seen.has(value)) {
      return
    }
    seen.add(value)
    unique.push(value)
  })

  wx.setStorageSync(STORAGE_KEY, unique)
  return unique
}

function resetCustomCommonIds() {
  try {
    wx.removeStorageSync(STORAGE_KEY)
  } catch (error) {
    // ignore
  }
}

function isCommonLandmark(landmarkId, landmarks = []) {
  return getCustomCommonIds(landmarks).indexOf(landmarkId) >= 0
}

const MAX_COMMON_COUNT = 8

function addCommonId(landmarkId, landmarks = [], maxCount = MAX_COMMON_COUNT) {
  const id = String(landmarkId || '').trim()
  if (!id) {
    return { ok: false, message: '地标无效', ids: getCustomCommonIds(landmarks) }
  }

  const ids = getCustomCommonIds(landmarks).slice()
  if (ids.indexOf(id) >= 0) {
    return { ok: true, message: '已在常用里', ids, added: false }
  }
  if (ids.length >= maxCount) {
    return {
      ok: false,
      message: `常用最多 ${maxCount} 个，请先去掉一个`,
      ids,
    }
  }

  ids.push(id)
  saveCustomCommonIds(ids)
  return { ok: true, message: '已加入常用', ids, added: true }
}

function removeCommonId(landmarkId, landmarks = []) {
  const id = String(landmarkId || '').trim()
  const ids = getCustomCommonIds(landmarks).filter((item) => item !== id)

  if (!ids.length) {
    return {
      ok: false,
      message: '至少保留 1 个常用地标',
      ids: getCustomCommonIds(landmarks),
    }
  }

  saveCustomCommonIds(ids)
  return { ok: true, message: '已移出常用', ids }
}

module.exports = {
  STORAGE_KEY,
  MAX_COMMON_COUNT,
  getDefaultCommonIds,
  getCustomCommonIds,
  hasCustomCommonIds,
  saveCustomCommonIds,
  resetCustomCommonIds,
  isCommonLandmark,
  addCommonId,
  removeCommonId,
}
