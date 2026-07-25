const config = require('./config')

function uniqueHosts(list) {
  const seen = {}
  const result = []
  list.forEach((host) => {
    const value = String(host || '').trim()
    if (!value || seen[value]) {
      return
    }
    seen[value] = true
    result.push(value)
  })
  return result
}

function probeHealth(host, timeout = 2500) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `http://${host}:${config.port}/api/health`,
      method: 'GET',
      timeout,
      success(response) {
        const body = response.data || {}
        if (response.statusCode >= 200 && response.statusCode < 300 && body.code === 0) {
          resolve(true)
          return
        }
        reject(new Error(body.message || 'health check failed'))
      },
      fail(error) {
        reject(new Error(error.errMsg || 'unreachable'))
      },
    })
  })
}

/**
 * 按环境探测可用后端地址，并写入 config。
 * 真机优先局域网 IP；开发者工具优先 127.0.0.1。
 */
async function resolveBackendHost() {
  let platform = 'devtools'
  try {
    platform = (wx.getSystemInfoSync() || {}).platform || 'devtools'
  } catch (error) {
    // ignore
  }

  const saved = wx.getStorageSync('apiHost') || ''
  const ordered = platform === 'devtools'
    ? [saved, '127.0.0.1', config.lanHost]
    : [saved, config.lanHost, '127.0.0.1']

  const hosts = uniqueHosts(ordered)

  for (let i = 0; i < hosts.length; i += 1) {
    const host = hosts[i]
    try {
      await probeHealth(host)
      config.applyHost(host)
      wx.setStorageSync('apiHost', host)
      console.log('[backend] 已连接', config.baseURL)
      return {
        ok: true,
        host,
        baseURL: config.baseURL,
      }
    } catch (error) {
      console.warn('[backend] 不可达', host, error.message || error)
    }
  }

  // 真机默认落到局域网 IP，便于错误提示展示正确地址
  if (platform !== 'devtools') {
    config.applyHost(config.lanHost)
  } else {
    config.applyHost('127.0.0.1')
  }

  return {
    ok: false,
    host: config.host,
    baseURL: config.baseURL,
  }
}

function getBackendHint() {
  return [
    `当前接口：${config.baseURL}`,
    '1. 电脑进入 server 目录执行 npm start',
    `2. 手机与电脑同一 Wi‑Fi/热点，并确认 utils/config.js 里 lanHost 为电脑 IP（现为 ${config.lanHost}）`,
    '3. 开发者工具勾选：不校验合法域名',
  ].join('\n')
}

module.exports = {
  resolveBackendHost,
  getBackendHint,
  probeHealth,
}
