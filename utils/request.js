const config = require('./config')

function request(options = {}) {
  const {
    url,
    method = 'GET',
    data = {},
    header = {},
    auth = true,
    timeout = 15000,
  } = options

  const token = wx.getStorageSync('token') || ''

  return new Promise((resolve, reject) => {
    wx.request({
      url: `${config.baseURL}${url}`,
      method,
      data,
      header: {
        'content-type': 'application/json',
        ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
        ...header,
      },
      timeout,
      success(response) {
        const isHttpSuccess = response.statusCode >= 200 && response.statusCode < 300
        const body = response.data || {}
        const isBusinessSuccess = body.code === 0

        if (isHttpSuccess && isBusinessSuccess) {
          resolve(body.data)
          return
        }

        if (response.statusCode === 401 || body.code === -3) {
          wx.removeStorageSync('token')
          wx.removeStorageSync('userInfo')
        }

        reject(new Error(body.message || `请求失败（${response.statusCode}）`))
      },
      fail(error) {
        const hint = config.host === '127.0.0.1'
          ? '手机预览请改用电脑局域网 IP（见 utils/config.js 的 lanHost）'
          : `请确认电脑已 npm start，且手机与电脑同一网络（${config.host}）`
        reject(new Error(hint))
      },
    })
  })
}

function uploadFile(options = {}) {
  const {
    url,
    filePath,
    name = 'file',
    formData = {},
    header = {},
    auth = true,
  } = options

  const token = wx.getStorageSync('token') || ''

  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${config.baseURL}${url}`,
      filePath,
      name,
      formData,
      header: {
        ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
        ...header,
      },
      timeout: 60000,
      success(response) {
        let body = {}
        try {
          body = typeof response.data === 'string'
            ? JSON.parse(response.data)
            : (response.data || {})
        } catch (error) {
          reject(new Error('上传响应解析失败'))
          return
        }

        const isHttpSuccess = response.statusCode >= 200 && response.statusCode < 300
        if (isHttpSuccess && body.code === 0) {
          resolve(body.data)
          return
        }

        if (response.statusCode === 401 || body.code === -3) {
          wx.removeStorageSync('token')
          wx.removeStorageSync('userInfo')
        }

        reject(new Error(body.message || `上传失败（${response.statusCode}）`))
      },
      fail(error) {
        const hint = config.host === '127.0.0.1'
          ? '手机预览请改用电脑局域网 IP（见 utils/config.js 的 lanHost）'
          : `上传失败：请确认后端已启动（${config.host}）`
        reject(new Error(hint))
      },
    })
  })
}

module.exports = {
  request,
  uploadFile,
}
