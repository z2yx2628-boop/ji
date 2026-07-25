const RECORD_OPTIONS = {
  duration: 300000,
  sampleRate: 16000,
  numberOfChannels: 1,
  encodeBitRate: 48000,
  format: 'mp3',
}

let recorderManager = null
let currentHandlers = null
let listenersBound = false
let isRecording = false

function getManager() {
  if (!recorderManager) {
    recorderManager = wx.getRecorderManager()
  }

  if (!listenersBound) {
    listenersBound = true

    recorderManager.onStart(() => {
      isRecording = true
      if (currentHandlers && typeof currentHandlers.onStart === 'function') {
        try {
          currentHandlers.onStart()
        } catch (error) {
          console.error('[recorder] onStart handler error', error)
        }
      }
    })

    recorderManager.onPause(() => {
      if (currentHandlers && typeof currentHandlers.onPause === 'function') {
        try {
          currentHandlers.onPause()
        } catch (error) {
          console.error('[recorder] onPause handler error', error)
        }
      }
    })

    recorderManager.onResume(() => {
      isRecording = true
      if (currentHandlers && typeof currentHandlers.onResume === 'function') {
        try {
          currentHandlers.onResume()
        } catch (error) {
          console.error('[recorder] onResume handler error', error)
        }
      }
    })

    recorderManager.onStop((result) => {
      isRecording = false
      if (currentHandlers && typeof currentHandlers.onStop === 'function') {
        try {
          const maybePromise = currentHandlers.onStop(result)
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch((error) => {
              console.error('[recorder] onStop async error', error)
            })
          }
        } catch (error) {
          console.error('[recorder] onStop handler error', error)
        }
      }
    })

    recorderManager.onError((error) => {
      isRecording = false
      if (currentHandlers && typeof currentHandlers.onError === 'function') {
        try {
          currentHandlers.onError(error)
        } catch (handlerError) {
          console.error('[recorder] onError handler error', handlerError)
        }
      }
    })
  }

  return recorderManager
}

function setHandlers(handlers = {}) {
  currentHandlers = handlers
}

function clearHandlers() {
  currentHandlers = null
}

function ensureRecordAuth() {
  return new Promise((resolve, reject) => {
    wx.getSetting({
      success(settingRes) {
        const granted = settingRes.authSetting && settingRes.authSetting['scope.record']
        if (granted) {
          resolve(true)
          return
        }

        wx.authorize({
          scope: 'scope.record',
          success() {
            resolve(true)
          },
          fail() {
            wx.showModal({
              title: '需要麦克风权限',
              content: '请在设置中允许使用麦克风，才能录音讲述。',
              confirmText: '去设置',
              success(modalRes) {
                if (modalRes.confirm) {
                  wx.openSetting({})
                }
              },
            })
            reject(new Error('未授权麦克风'))
          },
        })
      },
      fail() {
        reject(new Error('无法检查录音权限'))
      },
    })
  })
}

function start(options = {}) {
  const manager = getManager()
  // 乐观标记：部分机型 onStart 回调偏晚，避免「结束」时 isRecording 仍为 false
  isRecording = true
  manager.start({
    ...RECORD_OPTIONS,
    ...options,
  })
}

function pause() {
  if (!isRecording) {
    return
  }
  getManager().pause()
}

function resume() {
  isRecording = true
  getManager().resume()
}

function stop() {
  const wasRecording = isRecording
  isRecording = false
  if (!wasRecording) {
    return false
  }
  try {
    getManager().stop()
    return true
  } catch (error) {
    console.error('[recorder] stop failed', error)
    return false
  }
}

function getIsRecording() {
  return isRecording
}

module.exports = {
  ensureRecordAuth,
  setHandlers,
  clearHandlers,
  start,
  pause,
  resume,
  stop,
  getIsRecording,
}
