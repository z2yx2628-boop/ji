const ROLE_CONFIG = {
  senior: {
    id: 'senior',
    label: '我是长辈',
    shortLabel: '长辈',
    tip: '已切换为长辈模式：字号更大，流程更简单',
    preferFontSize: 'large',
    defaultEntry: 'create',
    features: {
      record: true,
      browseSquare: true,
      manageCommon: true,
      assistTools: false,
      simplifiedCopy: true,
      emphasizeAudio: true,
    },
    menuHints: [
      '用大字号慢慢讲述',
      '录音与文字都可以',
      '新记忆默认仅自己可见',
    ],
  },
  family: {
    id: 'family',
    label: '我来协助长辈',
    shortLabel: '协助',
    tip: '已切换为协助模式：可代为记录与整理常用地标',
    preferFontSize: '',
    defaultEntry: 'create',
    features: {
      record: true,
      browseSquare: true,
      manageCommon: true,
      assistTools: true,
      simplifiedCopy: false,
      emphasizeAudio: true,
    },
    menuHints: [
      '可陪长辈一起选地标、录音',
      '帮长辈整理常用地标',
      '发布前请再给长辈确认一遍',
    ],
  },
  visitor: {
    id: 'visitor',
    label: '我先看看',
    shortLabel: '看看',
    tip: '已切换为看看模式：先逛广场；想记录随时可切换身份',
    preferFontSize: '',
    defaultEntry: 'square',
    features: {
      record: true,
      browseSquare: true,
      manageCommon: false,
      assistTools: false,
      simplifiedCopy: false,
      emphasizeAudio: false,
    },
    menuHints: [
      '先听大家的北京故事',
      '想留下自己的记忆时，切到长辈或协助',
      '浏览不强制登录',
    ],
  },
}

function normalizeRole(role) {
  if (ROLE_CONFIG[role]) {
    return role
  }
  return 'visitor'
}

function getRole() {
  try {
    return normalizeRole(wx.getStorageSync('userRole') || '')
  } catch (error) {
    return 'visitor'
  }
}

function getRoleConfig(role) {
  return ROLE_CONFIG[normalizeRole(role || getRole())]
}

function can(feature, role) {
  const config = getRoleConfig(role)
  return Boolean(config.features && config.features[feature])
}

function setRole(role) {
  const next = normalizeRole(role)
  const config = getRoleConfig(next)
  wx.setStorageSync('userRole', next)

  const app = getApp()
  if (app && app.globalData) {
    app.globalData.userRole = next
  }

  // 长辈默认更大字号（不覆盖用户已选的 xlarge）
  if (config.preferFontSize) {
    const current = wx.getStorageSync('fontSize') || ''
    if (!current || current === 'normal') {
      wx.setStorageSync('fontSize', config.preferFontSize)
      if (app && app.globalData) {
        app.globalData.fontSize = config.preferFontSize
      }
    }
  }

  return config
}

module.exports = {
  ROLE_CONFIG,
  getRole,
  getRoleConfig,
  can,
  setRole,
  normalizeRole,
}
