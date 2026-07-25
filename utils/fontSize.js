const FONT_LABELS = {
  normal: '标准',
  large: '较大',
  xlarge: '更大',
}

function normalizeFontSize(size) {
  if (FONT_LABELS[size]) {
    return size
  }
  return 'normal'
}

function fontClassOf(size) {
  const next = normalizeFontSize(size)
  if (next === 'large') {
    return 'font-large'
  }
  if (next === 'xlarge') {
    return 'font-xlarge'
  }
  return 'font-normal'
}

function getFontSize() {
  try {
    const app = getApp()
    if (app && app.globalData && app.globalData.fontSize) {
      return normalizeFontSize(app.globalData.fontSize)
    }
  } catch (error) {
    // ignore before app ready
  }

  try {
    return normalizeFontSize(wx.getStorageSync('fontSize') || 'normal')
  } catch (error) {
    return 'normal'
  }
}

function setFontSize(size) {
  const next = normalizeFontSize(size)
  try {
    wx.setStorageSync('fontSize', next)
  } catch (error) {
    // ignore
  }

  try {
    const app = getApp()
    if (app && app.globalData) {
      app.globalData.fontSize = next
    }
  } catch (error) {
    // ignore
  }

  return next
}

function syncFontSizeFromUser(userInfo, fallback = 'normal') {
  const preferred = (userInfo && userInfo.font_size) || getFontSize() || fallback
  return setFontSize(preferred)
}

function fontLabelOf(size) {
  return FONT_LABELS[normalizeFontSize(size)] || '标准'
}

module.exports = {
  FONT_LABELS,
  normalizeFontSize,
  fontClassOf,
  fontLabelOf,
  getFontSize,
  setFontSize,
  syncFontSizeFromUser,
}
