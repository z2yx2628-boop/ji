const fontSizeBehavior = require('../../behaviors/fontSize')
const { request, uploadFile } = require('../../utils/request')
const { ensureLogin } = require('../../utils/auth')
const { getDraft, saveDraft } = require('../../utils/draft')
const { beginCreateSession } = require('../../utils/onboarding')
const config = require('../../utils/config')
const recorder = require('../../utils/recorder')

const SEGMENT_MAX_MS = 60000
const CONTINUOUS_MAX_MS = 300000
const CONTINUOUS_WARN_MS = 270000

function resolveMediaUrl(url) {
  if (!url) {
    return ''
  }
  if (/^https?:\/\//i.test(url) || url.indexOf('wxfile://') === 0 || url.indexOf('http://tmp') === 0) {
    return url
  }
  if (url.indexOf('/static/') === 0) {
    return `${config.staticURL.replace(/\/static$/, '')}${url}`
  }
  if (url.indexOf('/') === 0) {
    return `${config.baseURL.replace(/\/api$/, '')}${url}`
  }
  return url
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${String(sec).padStart(2, '0')}`
}

function mergeSegmentTexts(segments) {
  return (segments || [])
    .map((item) => (item && item.text ? String(item.text).trim() : ''))
    .filter(Boolean)
    .join('\n')
}

function createSegmentId() {
  return `seg_${Date.now()}_${Math.floor(Math.random() * 1000)}`
}

Page({
  behaviors: [fontSizeBehavior],

  data: {
    landmarkName: '',
    questions: [],
    mode: 'text',
    rawText: '',
    polishedText: '',
    polishing: false,
    busy: false,
    segments: [],
    segmentRecording: false,
    segmentStarting: false,
    fullAudioUrl: '',
    continuousState: 'idle',
    continuousElapsedMs: 0,
    continuousLabel: '尚未开始',
    continuousNearLimit: false,
    photoUrl: '',
    photoLocalPath: '',
    photoDisplayUrl: '',
    photoUploading: false,
  },

  pageAlive: true,
  continuousTimer: null,
  continuousStartedAt: 0,
  continuousAccumulatedMs: 0,
  pendingStopAction: '',
  processingStop: false,
  // 同步锁：转写/结束过程中禁止重复开录
  sessionBusy: false,
  intentionalStop: false,
  landmarkId: '',
  segmentAutoStopTimer: null,

  onLoad() {
    this.pageAlive = true
    this.sessionBusy = false
    this.intentionalStop = false
    this.landmarkId = ''
    // 尽早绑定，避免 onShow 前点录音时 handler 为空
    this.bindRecorderHandlers()
    beginCreateSession('step2-onLoad')
  },

  isWorkInProgress() {
    return Boolean(
      this.sessionBusy
      || this.intentionalStop
      || this.processingStop
      || this.data.busy
      || this.data.segmentRecording
      || this.data.segmentStarting
      || this.data.continuousState === 'recording'
      || this.data.continuousState === 'paused'
      || this.pendingStopAction === 'segment'
      || this.pendingStopAction === 'continuous'
      || recorder.getIsRecording()
    )
  },

  onShow() {
    this.pageAlive = true
    this.bindRecorderHandlers()
    beginCreateSession('step2-onShow')

    // 录音/转写进行中：不校验草稿、不重置、不跳转
    if (this.isWorkInProgress()) {
      return
    }

    const draft = getDraft()
    const landmarkId = (draft && draft.landmarkId) || this.landmarkId || ''

    if (!landmarkId) {
      // 只提示，绝不 navigateBack/switchTab（那会触发 step1 生命周期连锁）
      console.error('[step2] missing landmark draft; stay on page, no navigation')
      wx.showToast({
        title: '请先选择地标',
        icon: 'none',
      })
      return
    }

    this.landmarkId = landmarkId

    const mode = (draft && draft.mode) || this.data.mode || 'segment'
    const segments = Array.isArray(draft && draft.segments) ? draft.segments : (this.data.segments || [])
    const fullAudioUrl = (draft && draft.fullAudioUrl) || this.data.fullAudioUrl || ''
    const continuousState = fullAudioUrl ? 'finished' : 'idle'

    const photoUrl = (draft && draft.photoUrl) || ''
    const photoLocalPath = (draft && draft.photoLocalPath) || ''

    this.safeSetData({
      landmarkName: (draft && draft.landmarkName) || this.data.landmarkName || '',
      questions: (draft && draft.questions) || this.data.questions || [],
      mode,
      rawText: (draft && draft.rawText) || this.data.rawText || '',
      polishedText: (draft && draft.polishedText) || this.data.polishedText || '',
      segments,
      fullAudioUrl,
      continuousState,
      continuousElapsedMs: 0,
      continuousLabel: fullAudioUrl ? '已完成一段录音，可再录或修改文字' : '尚未开始',
      continuousNearLimit: false,
      segmentRecording: false,
      segmentStarting: false,
      photoUrl,
      photoLocalPath,
      photoDisplayUrl: resolveMediaUrl(photoLocalPath || photoUrl),
    })
  },

  onHide() {
    // 系统停麦条/权限层会触发 onHide。此处绝不 stop / discard，
    // 否则会出现「录不上」或栈回到 step1 后误进场。
    // 只有用户点结束，或页面真正卸载时才处理录音。
  },

  onUnload() {
    this.pageAlive = false

    // 转写仍在进行：保留 handler，让 onStop 把结果写入草稿
    if (this.sessionBusy || this.processingStop || this.intentionalStop) {
      return
    }

    const recording = this.data.segmentRecording
      || this.data.continuousState === 'recording'
      || this.data.continuousState === 'paused'
      || this.data.segmentStarting
      || recorder.getIsRecording()

    if (recording) {
      // 页面被系统打掉时尽量保存，绝不 discard
      this.pendingStopAction = this.data.mode === 'continuous' ? 'continuous' : 'segment'
      this.intentionalStop = true
      this.sessionBusy = true
      if (recorder.getIsRecording()) {
        recorder.stop()
      }
      return
    }

    this.clearContinuousTimer()
    this.clearSegmentAutoStopTimer()
    recorder.clearHandlers()
  },

  safeSetData(patch, callback) {
    if (!this.pageAlive) {
      return
    }
    this.setData(patch, callback)
  },

  setSessionBusy(busy) {
    this.sessionBusy = !!busy
    this.safeSetData({ busy: !!busy })
  },

  clearSegmentAutoStopTimer() {
    if (this.segmentAutoStopTimer) {
      clearTimeout(this.segmentAutoStopTimer)
      this.segmentAutoStopTimer = null
    }
  },

  bindRecorderHandlers() {
    recorder.setHandlers({
      onStart: () => {
        if (!this.pageAlive) {
          return
        }

        if (this.data.mode === 'segment' || this.pendingStopAction === 'segment') {
          this.clearSegmentAutoStopTimer()
          this.segmentAutoStopTimer = setTimeout(() => {
            if (this.data.segmentRecording) {
              this.stopSegmentRecord()
            }
          }, SEGMENT_MAX_MS - 300)

          this.safeSetData({
            segmentRecording: true,
            segmentStarting: false,
          })
          return
        }

        if (this.data.mode === 'continuous' || this.pendingStopAction === 'continuous') {
          this.continuousStartedAt = Date.now()
          this.safeSetData({
            continuousState: 'recording',
            continuousLabel: `录音中 ${formatDuration(this.continuousAccumulatedMs)}`,
          })
          this.startContinuousTimer()
        }
      },
      onPause: () => {
        if (this.data.mode !== 'continuous') {
          return
        }
        if (this.continuousStartedAt) {
          this.continuousAccumulatedMs += Date.now() - this.continuousStartedAt
          this.continuousStartedAt = 0
        }
        this.clearContinuousTimer()
        this.safeSetData({
          continuousState: 'paused',
          continuousElapsedMs: this.continuousAccumulatedMs,
          continuousLabel: `已暂停 ${formatDuration(this.continuousAccumulatedMs)}`,
        })
      },
      onResume: () => {
        if (this.data.mode !== 'continuous') {
          return
        }
        this.continuousStartedAt = Date.now()
        this.safeSetData({
          continuousState: 'recording',
          continuousLabel: `录音中 ${formatDuration(this.continuousAccumulatedMs)}`,
        })
        this.startContinuousTimer()
      },
      onStop: async (result) => {
        const action = this.pendingStopAction
        this.pendingStopAction = ''
        this.intentionalStop = false
        this.clearSegmentAutoStopTimer()
        this.processingStop = true
        this.sessionBusy = true

        try {
          if (action === 'discard') {
            this.setSessionBusy(false)
            this.safeSetData({
              segmentRecording: false,
              segmentStarting: false,
            })
            return
          }

          if (this.data.mode === 'segment' || action === 'segment') {
            this.safeSetData({ segmentRecording: false, segmentStarting: false })
            await this.handleSegmentStop(result)
            return
          }

          if (this.data.mode === 'continuous' || action === 'continuous') {
            this.clearContinuousTimer()
            const extra = this.continuousStartedAt
              ? Date.now() - this.continuousStartedAt
              : 0
            this.continuousAccumulatedMs += extra
            this.continuousStartedAt = 0
            await this.handleContinuousStop(result)
            return
          }

          // 无匹配分支时必须解锁，否则按钮一直 busy，表现为「录不进去」
          console.error('[step2] onStop ignored', { action, mode: this.data.mode })
          this.setSessionBusy(false)
          this.safeSetData({
            segmentRecording: false,
            segmentStarting: false,
          })
          wx.showToast({
            title: '录音已结束，请重试一次',
            icon: 'none',
          })
        } catch (error) {
          console.error('[step2] onStop failed', error)
          this.setSessionBusy(false)
          this.safeSetData({
            segmentRecording: false,
            segmentStarting: false,
          })
          wx.showToast({
            title: (error && error.message) || '录音处理失败',
            icon: 'none',
          })
        } finally {
          this.processingStop = false
          if (!this.pageAlive) {
            recorder.clearHandlers()
          }
        }
      },
      onError: (error) => {
        this.clearContinuousTimer()
        this.clearSegmentAutoStopTimer()
        this.pendingStopAction = ''
        this.intentionalStop = false
        this.processingStop = false
        this.setSessionBusy(false)
        this.safeSetData({
          segmentRecording: false,
          segmentStarting: false,
          continuousState: this.data.fullAudioUrl ? 'finished' : 'idle',
        })
        wx.showToast({
          title: (error && error.errMsg) || '录音失败',
          icon: 'none',
        })
      },
    })
  },

  persistDraft(patch = {}) {
    const current = getDraft() || {}
    const landmarkId = (patch && patch.landmarkId)
      || this.landmarkId
      || current.landmarkId
      || ''
    const landmarkName = (patch && patch.landmarkName)
      || this.data.landmarkName
      || current.landmarkName
      || ''

    const next = {
      ...current,
      mode: this.data.mode,
      rawText: this.data.rawText,
      polishedText: this.data.polishedText,
      segments: this.data.segments,
      fullAudioUrl: this.data.fullAudioUrl,
      photoUrl: this.data.photoUrl,
      photoLocalPath: this.data.photoLocalPath,
      ...patch,
      // 绝不允许用空地标覆盖已有草稿（空 landmarkId 会触发误回跳链路）
      landmarkId: landmarkId || current.landmarkId || '',
      landmarkName: landmarkName || current.landmarkName || '',
      questions: (patch && patch.questions)
        || this.data.questions
        || current.questions
        || [],
    }

    if (!next.landmarkId && current.landmarkId) {
      next.landmarkId = current.landmarkId
      next.landmarkName = next.landmarkName || current.landmarkName || ''
    }
    if (next.landmarkId) {
      this.landmarkId = next.landmarkId
    }
    saveDraft(next)
    return next
  },

  chooseStoryPhoto() {
    if (
      this.data.busy
      || this.data.photoUploading
      || this.data.segmentRecording
      || this.data.segmentStarting
    ) {
      return
    }

    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (mediaResult) => {
        const file = mediaResult.tempFiles && mediaResult.tempFiles[0]
        if (!file || !file.tempFilePath) {
          return
        }
        this.uploadStoryPhoto(file.tempFilePath)
      },
    })
  },

  async uploadStoryPhoto(tempFilePath) {
    this.safeSetData({
      photoUploading: true,
      photoLocalPath: tempFilePath,
      photoDisplayUrl: tempFilePath,
    })

    try {
      await ensureLogin()
      const uploaded = await uploadFile({
        url: '/upload/image',
        filePath: tempFilePath,
        name: 'file',
      })

      if (!uploaded || !uploaded.url) {
        throw new Error('图片上传失败')
      }

      this.safeSetData({
        photoUrl: uploaded.url,
        photoLocalPath: tempFilePath,
        photoDisplayUrl: resolveMediaUrl(tempFilePath || uploaded.url),
        photoUploading: false,
      })
      this.persistDraft({
        photoUrl: uploaded.url,
        photoLocalPath: tempFilePath,
      })

      wx.showToast({
        title: '照片已保存',
        icon: 'success',
      })
    } catch (error) {
      this.safeSetData({
        photoUploading: false,
        photoUrl: this.data.photoUrl || '',
        photoLocalPath: this.data.photoUrl ? this.data.photoLocalPath : '',
        photoDisplayUrl: resolveMediaUrl(this.data.photoUrl || ''),
      })
      wx.showToast({
        title: error.message || '照片上传失败',
        icon: 'none',
      })
    }
  },

  removeStoryPhoto() {
    if (this.data.photoUploading) {
      return
    }

    this.safeSetData({
      photoUrl: '',
      photoLocalPath: '',
      photoDisplayUrl: '',
    })
    this.persistDraft({
      photoUrl: '',
      photoLocalPath: '',
    })
  },

  previewPhoto() {
    const url = this.data.photoDisplayUrl
    if (!url) {
      return
    }
    wx.previewImage({
      current: url,
      urls: [url],
    })
  },

  switchMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (!mode || mode === this.data.mode || this.data.busy || this.data.segmentRecording || this.data.segmentStarting) {
      return
    }

    if (this.data.continuousState === 'recording' || this.data.continuousState === 'paused') {
      wx.showToast({
        title: '请先结束当前录音',
        icon: 'none',
      })
      return
    }

    this.safeSetData({
      mode,
      polishedText: '',
    })
    this.persistDraft({
      mode,
      polishedText: '',
    })
  },

  onTextInput(event) {
    const rawText = event.detail.value || ''
    this.safeSetData({
      rawText,
      polishedText: '',
    })
    this.persistDraft({
      rawText,
      polishedText: '',
    })
  },

  async toggleSegmentRecord() {
    if (
      this.sessionBusy
      || this.data.busy
      || this.data.segmentStarting
      || this.processingStop
      || this.intentionalStop
    ) {
      return
    }

    if (this.data.segmentRecording || recorder.getIsRecording()) {
      this.stopSegmentRecord()
      return
    }

    await this.startSegmentRecord()
  },

  async startSegmentRecord() {
    if (this.data.mode !== 'segment') {
      return
    }

    this.safeSetData({ segmentStarting: true })

    try {
      await ensureLogin()
      await recorder.ensureRecordAuth()

      if (!this.pageAlive || this.data.mode !== 'segment') {
        this.safeSetData({ segmentStarting: false })
        return
      }

      this.pendingStopAction = 'segment'
      recorder.start({ duration: SEGMENT_MAX_MS })
    } catch (error) {
      this.pendingStopAction = ''
      this.safeSetData({ segmentStarting: false })
      if (error && error.message !== '未授权麦克风') {
        wx.showToast({
          title: error.message || '无法开始录音',
          icon: 'none',
        })
      }
    }
  },

  stopSegmentRecord() {
    if (
      !this.data.segmentRecording
      && !this.data.segmentStarting
      && !recorder.getIsRecording()
    ) {
      return
    }
    this.clearSegmentAutoStopTimer()
    // 先同步上锁再 stop，保证 onStop 走转写
    this.intentionalStop = true
    this.pendingStopAction = 'segment'
    this.setSessionBusy(true)
    this.safeSetData({
      segmentRecording: false,
      segmentStarting: false,
    })
    const stopped = recorder.stop()
    if (!stopped) {
      // onStart 尚未到位时强制再停一次；仍无回调则解锁避免卡死
      try {
        wx.getRecorderManager().stop()
      } catch (error) {
        // ignore
      }
      setTimeout(() => {
        if (!this.processingStop && this.intentionalStop && this.sessionBusy) {
          this.intentionalStop = false
          this.pendingStopAction = ''
          this.setSessionBusy(false)
          wx.showToast({
            title: '没能结束录音，请再点一次开始',
            icon: 'none',
          })
        }
      }, 2500)
    }
  },

  async handleSegmentStop(result) {
    const tempFilePath = result && result.tempFilePath
    const duration = Number(result && result.duration) || 0

    if (!tempFilePath) {
      this.setSessionBusy(false)
      wx.showToast({
        title: '没有录到声音',
        icon: 'none',
      })
      return
    }

    if (duration > 0 && duration < 400) {
      this.setSessionBusy(false)
      wx.showToast({
        title: '时间太短，请再试一次',
        icon: 'none',
      })
      return
    }

    this.setSessionBusy(true)
    wx.showLoading({ title: '正在转写…', mask: true })

    try {
      await ensureLogin()
      const uploaded = await uploadFile({
        url: '/upload/audio',
        filePath: tempFilePath,
        name: 'file',
        formData: { type: 'segment' },
      })

      if (!uploaded || !uploaded.url) {
        throw new Error('音频上传失败，请重试')
      }

      console.info('[step2] ASR segment request', uploaded.url)
      const asr = await request({
        url: '/ai/asr-transcribe',
        method: 'POST',
        timeout: 60000,
        data: {
          audioUrl: uploaded.url,
          landmarkName: this.data.landmarkName,
          index: this.data.segments.length,
          duration,
        },
      })
      console.info('[step2] ASR segment ok', { mock: asr && asr.mock, len: String((asr && asr.text) || '').length })

      const text = String((asr && asr.text) || '').trim()
      if (!text) {
        throw new Error('识别结果为空，请再说一遍')
      }
      if (asr && asr.mock) {
        throw new Error('当前仍是演示转写，请检查后端 ASR 配置后重试')
      }

      const segments = this.data.segments.concat([{
        id: createSegmentId(),
        audioUrl: uploaded.url,
        text,
        duration: Number((asr && asr.duration) || duration) || 0,
      }])
      const rawText = mergeSegmentTexts(segments)

      this.persistDraft({
        segments,
        rawText,
        polishedText: '',
      })
      this.setSessionBusy(false)
      this.safeSetData({
        segments,
        rawText,
        polishedText: '',
      })

      wx.hideLoading()
      wx.showToast({
        title: '已转成文字',
        icon: 'success',
      })
    } catch (error) {
      this.setSessionBusy(false)
      wx.hideLoading()
      wx.showToast({
        title: error.message || '转写失败',
        icon: 'none',
        duration: 3000,
      })
    }
  },

  moveSegmentUp(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (!Number.isFinite(index) || index <= 0 || this.data.busy) {
      return
    }

    const segments = this.data.segments.slice()
    const temp = segments[index - 1]
    segments[index - 1] = segments[index]
    segments[index] = temp
    const rawText = mergeSegmentTexts(segments)

    this.safeSetData({
      segments,
      rawText,
      polishedText: '',
    })
    this.persistDraft({
      segments,
      rawText,
      polishedText: '',
    })
  },

  moveSegmentDown(event) {
    const index = Number(event.currentTarget.dataset.index)
    const segments = this.data.segments.slice()
    if (!Number.isFinite(index) || index < 0 || index >= segments.length - 1 || this.data.busy) {
      return
    }

    const temp = segments[index + 1]
    segments[index + 1] = segments[index]
    segments[index] = temp
    const rawText = mergeSegmentTexts(segments)

    this.safeSetData({
      segments,
      rawText,
      polishedText: '',
    })
    this.persistDraft({
      segments,
      rawText,
      polishedText: '',
    })
  },

  removeSegment(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (!Number.isFinite(index) || this.data.busy) {
      return
    }

    const segments = this.data.segments.filter((_, i) => i !== index)
    const rawText = mergeSegmentTexts(segments)

    this.safeSetData({
      segments,
      rawText,
      polishedText: '',
    })
    this.persistDraft({
      segments,
      rawText,
      polishedText: '',
    })
  },

  clearContinuousTimer() {
    if (this.continuousTimer) {
      clearInterval(this.continuousTimer)
      this.continuousTimer = null
    }
  },

  startContinuousTimer() {
    this.clearContinuousTimer()
    this.continuousTimer = setInterval(() => {
      if (!this.pageAlive || !this.continuousStartedAt) {
        return
      }
      const elapsed = this.continuousAccumulatedMs + (Date.now() - this.continuousStartedAt)
      const nearLimit = elapsed >= CONTINUOUS_WARN_MS
      this.safeSetData({
        continuousElapsedMs: elapsed,
        continuousNearLimit: nearLimit,
        continuousLabel: `录音中 ${formatDuration(elapsed)}`,
      })

      if (elapsed >= CONTINUOUS_MAX_MS) {
        this.finishContinuous()
      }
    }, 400)
  },

  async startContinuous() {
    if (this.data.busy || this.data.mode !== 'continuous' || this.processingStop) {
      return
    }

    try {
      await ensureLogin()
      await recorder.ensureRecordAuth()

      this.continuousAccumulatedMs = 0
      this.continuousStartedAt = 0
      this.pendingStopAction = 'continuous'
      this.safeSetData({
        continuousNearLimit: false,
        continuousElapsedMs: 0,
        continuousLabel: '准备中…',
        polishedText: '',
      })
      recorder.start({ duration: CONTINUOUS_MAX_MS })
    } catch (error) {
      this.pendingStopAction = ''
      if (error && error.message !== '未授权麦克风') {
        wx.showToast({
          title: error.message || '无法开始录音',
          icon: 'none',
        })
      }
    }
  },

  pauseContinuous() {
    if (this.data.continuousState !== 'recording') {
      return
    }
    recorder.pause()
  },

  resumeContinuous() {
    if (this.data.continuousState !== 'paused') {
      return
    }
    recorder.resume()
  },

  finishContinuous() {
    if (
      this.data.continuousState !== 'recording'
      && this.data.continuousState !== 'paused'
      && !recorder.getIsRecording()
    ) {
      return
    }

    this.intentionalStop = true
    this.pendingStopAction = 'continuous'
    this.setSessionBusy(true)
    const stopped = recorder.stop()
    if (!stopped) {
      try {
        wx.getRecorderManager().stop()
      } catch (error) {
        // ignore
      }
      setTimeout(() => {
        if (!this.processingStop && this.intentionalStop && this.sessionBusy) {
          this.intentionalStop = false
          this.pendingStopAction = ''
          this.setSessionBusy(false)
          this.safeSetData({
            continuousState: this.data.fullAudioUrl ? 'finished' : 'idle',
            continuousLabel: this.data.fullAudioUrl ? '已完成一段录音，可再录或修改文字' : '尚未开始',
          })
          wx.showToast({
            title: '没能结束录音，请再试一次',
            icon: 'none',
          })
        }
      }, 2500)
    }
  },

  async handleContinuousStop(result) {
    const tempFilePath = result && result.tempFilePath
    const duration = Number(result && result.duration) || this.continuousAccumulatedMs || 0

    if (!tempFilePath) {
      this.setSessionBusy(false)
      this.safeSetData({
        continuousState: 'idle',
        continuousLabel: '尚未开始',
      })
      wx.showToast({
        title: '没有录到声音',
        icon: 'none',
      })
      return
    }

    this.setSessionBusy(true)
    wx.showLoading({ title: '正在转写…', mask: true })

    try {
      await ensureLogin()
      const uploaded = await uploadFile({
        url: '/upload/audio',
        filePath: tempFilePath,
        name: 'file',
        formData: { type: 'full' },
      })

      if (!uploaded || !uploaded.url) {
        throw new Error('音频上传失败，请重试')
      }

      console.info('[step2] ASR continuous request', uploaded.url)
      const asr = await request({
        url: '/ai/asr-long-transcribe',
        method: 'POST',
        timeout: 90000,
        data: {
          audioUrl: uploaded.url,
          landmarkName: this.data.landmarkName,
          duration,
        },
      })
      console.info('[step2] ASR continuous ok', { mock: asr && asr.mock, len: String((asr && asr.text) || '').length })

      const rawText = String((asr && asr.text) || '').trim()
      if (!rawText) {
        throw new Error('识别结果为空，请再说一遍')
      }
      if (asr && asr.mock) {
        throw new Error('当前仍是演示转写，请检查后端 ASR 配置后重试')
      }

      this.persistDraft({
        fullAudioUrl: uploaded.url,
        rawText,
        polishedText: '',
      })
      this.setSessionBusy(false)
      this.safeSetData({
        fullAudioUrl: uploaded.url,
        rawText,
        polishedText: '',
        continuousState: 'finished',
        continuousLabel: `已完成 ${formatDuration(duration)}，可修改文字或再录`,
        continuousNearLimit: false,
      })

      wx.hideLoading()
      wx.showToast({
        title: '已转成文字',
        icon: 'success',
      })
    } catch (error) {
      this.setSessionBusy(false)
      this.safeSetData({
        continuousState: 'idle',
        continuousLabel: '转写失败，请重试',
      })
      wx.hideLoading()
      wx.showToast({
        title: error.message || '转写失败',
        icon: 'none',
        duration: 3000,
      })
    } finally {
      this.continuousAccumulatedMs = 0
      this.continuousStartedAt = 0
    }
  },

  async polishText() {
    const rawText = (this.data.rawText || '').trim()

    if (!rawText) {
      wx.showToast({
        title: '请先写下或录下您想说的话',
        icon: 'none',
      })
      return
    }

    this.safeSetData({ polishing: true })

    try {
      await ensureLogin()
      const result = await request({
        url: '/ai/llm-polish',
        method: 'POST',
        data: {
          rawText,
          landmarkName: this.data.landmarkName,
        },
      })

      const polishedText = result.polishedText || rawText
      const decade = result.decade || ''
      const goldenQuote = result.goldenQuote || ''

      this.safeSetData({
        polishedText,
        polishing: false,
      })

      this.persistDraft({
        rawText,
        polishedText,
        decade: decade || undefined,
        goldenQuote,
      })

      wx.showToast({
        title: result.mock ? '已完成本地整理' : 'AI 整理完成',
        icon: 'success',
      })
    } catch (error) {
      this.safeSetData({ polishing: false })
      wx.showToast({
        title: error.message || '整理失败',
        icon: 'none',
      })
    }
  },

  goNext() {
    if (
      this.sessionBusy
      || this.data.busy
      || this.data.segmentRecording
      || this.data.segmentStarting
      || this.processingStop
    ) {
      wx.showToast({
        title: '请先完成当前录音',
        icon: 'none',
      })
      return
    }

    if (this.data.continuousState === 'recording' || this.data.continuousState === 'paused') {
      wx.showToast({
        title: '请先结束连续录音',
        icon: 'none',
      })
      return
    }

    const rawText = (this.data.rawText || '').trim()

    if (!rawText) {
      wx.showToast({
        title: '请先写下或录下您想说的话',
        icon: 'none',
      })
      return
    }

    this.persistDraft({
      rawText,
      polishedText: this.data.polishedText || rawText,
      segments: this.data.segments,
      fullAudioUrl: this.data.fullAudioUrl || '',
      photoUrl: this.data.photoUrl || '',
      photoLocalPath: this.data.photoLocalPath || '',
      mode: this.data.mode,
    })

    wx.navigateTo({
      url: '/pages/create/step3-preview',
    })
  },
})
