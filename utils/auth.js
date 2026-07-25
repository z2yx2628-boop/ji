const { request } = require('./request')

function getToken() {
  return wx.getStorageSync('token') || ''
}

function setToken(token) {
  wx.setStorageSync('token', token || '')
}

function clearAuth() {
  wx.removeStorageSync('token')
  wx.removeStorageSync('userInfo')

  const app = getApp()
  if (app && app.globalData) {
    app.globalData.token = ''
    app.globalData.userInfo = null
  }
}

function getUserInfo() {
  return wx.getStorageSync('userInfo') || null
}

function setUserInfo(user) {
  wx.setStorageSync('userInfo', user || null)

  const app = getApp()
  if (app && app.globalData) {
    app.globalData.userInfo = user || null
  }
}

function isLoggedIn() {
  return !!getToken()
}

function syncGlobalAuth(token, user) {
  const app = getApp()
  if (app && app.globalData) {
    app.globalData.token = token || ''
    app.globalData.userInfo = user || null
  }
}

/**
 * 显式登录（首次登录即注册）。
 * Mock 环境下传任意 code 即可；真实环境需传 wx.login 的 code。
 */
async function login(options = {}) {
  const code = options.code || 'mock'
  const result = await request({
    url: '/auth/login',
    method: 'POST',
    data: {
      code,
    },
    auth: false,
  })

  setToken(result.token)
  setUserInfo(result.user)
  syncGlobalAuth(result.token, result.user)

  return result
}

/**
 * 校验已有会话；无 token 时按需发起 Mock 登录（供记录记忆等主流程使用）。
 * 传入 { optional: true } 时：无 token 不登录，返回 null。
 */
async function ensureLogin(options = {}) {
  const { optional = false } = options
  const existingToken = getToken()

  if (existingToken) {
    try {
      const user = await request({
        url: '/users/me',
      })
      setUserInfo(user)
      syncGlobalAuth(existingToken, user)
      return {
        token: existingToken,
        user,
      }
    } catch (error) {
      clearAuth()
      if (optional) {
        return null
      }
    }
  } else if (optional) {
    return null
  }

  return login({
    code: 'mock',
  })
}

async function updateMyProfile(patch = {}) {
  const user = await request({
    url: '/users/me',
    method: 'PUT',
    data: patch,
  })
  setUserInfo(user)
  syncGlobalAuth(getToken(), user)
  return user
}

module.exports = {
  getToken,
  setToken,
  clearAuth,
  getUserInfo,
  setUserInfo,
  isLoggedIn,
  login,
  ensureLogin,
  updateMyProfile,
}
