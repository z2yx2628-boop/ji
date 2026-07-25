/**
 * 引导完成标记。创作流程（选地标/录音）中不得因短暂 hide 或草稿抖动被清掉，
 * 也不得再 reLaunch 回入场页。
 */
const ONBOARDING_KEY = 'onboardingCompleted'

function getAppSafe() {
  try {
    return getApp()
  } catch (error) {
    return null
  }
}

function isOnboardingCompleted() {
  return !!wx.getStorageSync(ONBOARDING_KEY)
}

function markOnboardingCompleted(reason) {
  if (!isOnboardingCompleted()) {
    wx.setStorageSync(ONBOARDING_KEY, true)
    console.info('[onboarding] marked completed', reason || '')
  }
}

/**
 * 内存级创作会话：不依赖 storage，录音生命周期中即使 storage 短暂读空
 * 也视为已进入应用，禁止踢回引导入场页。
 */
function beginCreateSession(reason) {
  const app = getAppSafe()
  if (app && app.globalData) {
    app.globalData.inCreateFlow = true
  }
  markOnboardingCompleted(reason || 'create-session')
}

function endCreateSession() {
  const app = getAppSafe()
  if (app && app.globalData) {
    app.globalData.inCreateFlow = false
  }
}

function isCreateSessionActive() {
  const app = getAppSafe()
  return !!(app && app.globalData && app.globalData.inCreateFlow)
}

/**
 * 是否已进入过应用（有身份/隐私同意/引导标记/创作草稿/创作会话任一即可）。
 * 用于禁止创作 Tab 误踢回引导入场页。
 */
function hasEnteredApp() {
  if (isCreateSessionActive()) {
    return true
  }
  if (isOnboardingCompleted()) {
    return true
  }
  if (wx.getStorageSync('userRole')) {
    return true
  }
  if (wx.getStorageSync('privacyAgreed')) {
    return true
  }
  try {
    const draft = wx.getStorageSync('createDraft')
    if (draft && draft.landmarkId) {
      return true
    }
  } catch (error) {
    // ignore
  }
  return false
}

module.exports = {
  ONBOARDING_KEY,
  isOnboardingCompleted,
  markOnboardingCompleted,
  beginCreateSession,
  endCreateSession,
  isCreateSessionActive,
  hasEnteredApp,
}
