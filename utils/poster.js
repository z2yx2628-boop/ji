const POSTER_WIDTH = 750
const POSTER_HEIGHT = 1200

const TEMPLATES = [
  {
    id: 'parchment',
    name: '宣纸忆',
    bgTop: '#F7F0E4',
    bgBottom: '#E8D9C4',
    ink: '#34271F',
    accent: '#8B4513',
    muted: '#75665C',
    panel: 'rgba(255,253,248,0.88)',
    border: '#C4A882',
  },
  {
    id: 'seal',
    name: '朱红印',
    bgTop: '#F5EDE0',
    bgBottom: '#EAD8C0',
    ink: '#2C211A',
    accent: '#9A3412',
    muted: '#6F5D4E',
    panel: 'rgba(255,250,243,0.92)',
    border: '#B4532A',
  },
  {
    id: 'alley',
    name: '胡同暖',
    bgTop: '#F8F4EC',
    bgBottom: '#E8D5C4',
    ink: '#3A2A1C',
    accent: '#8B6B4A',
    muted: '#7A6758',
    panel: 'rgba(255,252,246,0.9)',
    border: '#C9B08A',
  },
]

function pickTemplateByCategory(category) {
  const map = {
    traditional: 'seal',
    city: 'seal',
    modern: 'parchment',
    campus: 'parchment',
    hutong: 'alley',
    lake: 'alley',
  }
  return map[category] || TEMPLATES[0].id
}

function formatDecadeLabel(decade) {
  if (!decade || decade === 'unknown') {
    return ''
  }
  if (/^\d{4}s$/.test(decade)) {
    return `${decade.slice(0, 4)}年代`
  }
  return String(decade)
}

function wrapText(ctx, text, maxWidth) {
  const source = String(text || '').replace(/\r\n/g, '\n')
  const paragraphs = source.split('\n')
  const lines = []

  paragraphs.forEach((paragraph, paragraphIndex) => {
    if (!paragraph) {
      lines.push('')
      return
    }

    let current = ''
    for (let i = 0; i < paragraph.length; i += 1) {
      const next = current + paragraph[i]
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current)
        current = paragraph[i]
      } else {
        current = next
      }
    }

    if (current) {
      lines.push(current)
    }

    if (paragraphIndex < paragraphs.length - 1 && lines[lines.length - 1] !== '') {
      // keep paragraph break as empty line only when needed
    }
  })

  return lines
}

function fillRoundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
  ctx.fill()
}

function strokeRoundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
  ctx.stroke()
}

function drawQrPlaceholder(ctx, x, y, size, theme) {
  ctx.save()
  ctx.fillStyle = '#FFFDF8'
  fillRoundRect(ctx, x, y, size, size, 12)
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 3
  strokeRoundRect(ctx, x, y, size, size, 12)

  ctx.strokeStyle = theme.accent
  ctx.lineWidth = 4
  const inset = 18
  ctx.strokeRect(x + inset, y + inset, 28, 28)
  ctx.strokeRect(x + size - inset - 28, y + inset, 28, 28)
  ctx.strokeRect(x + inset, y + size - inset - 28, 28, 28)

  ctx.fillStyle = theme.accent
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      if ((row + col) % 2 === 0) {
        ctx.fillRect(x + 56 + col * 12, y + 56 + row * 12, 8, 8)
      }
    }
  }

  ctx.restore()
}

function drawPhotoFrame(ctx, image, x, y, width, height, theme) {
  if (!image) {
    return
  }

  ctx.save()
  ctx.fillStyle = '#FFFDF8'
  fillRoundRect(ctx, x, y, width, height, 18)
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 3
  strokeRoundRect(ctx, x, y, width, height, 18)

  const inset = 10
  const iw = width - inset * 2
  const ih = height - inset * 2
  const imgRatio = (image.width || 1) / (image.height || 1)
  const boxRatio = iw / ih
  let dw = iw
  let dh = ih
  let dx = x + inset
  let dy = y + inset

  if (imgRatio > boxRatio) {
    dh = ih
    dw = ih * imgRatio
    dx = x + inset - (dw - iw) / 2
  } else {
    dw = iw
    dh = iw / imgRatio
    dy = y + inset - (dh - ih) / 2
  }

  ctx.beginPath()
  const r = 12
  const cx = x + inset
  const cy = y + inset
  ctx.moveTo(cx + r, cy)
  ctx.arcTo(cx + iw, cy, cx + iw, cy + ih, r)
  ctx.arcTo(cx + iw, cy + ih, cx, cy + ih, r)
  ctx.arcTo(cx, cy + ih, cx, cy, r)
  ctx.arcTo(cx, cy, cx + iw, cy, r)
  ctx.closePath()
  ctx.clip()
  ctx.drawImage(image, dx, dy, dw, dh)
  ctx.restore()
}

function drawMoodTags(ctx, tags, x, y, maxWidth, theme) {
  const list = Array.isArray(tags) ? tags.filter(Boolean).slice(0, 3) : []
  if (!list.length) {
    return 0
  }

  let cursorX = x
  const tagH = 36
  ctx.font = 'bold 22px sans-serif'
  list.forEach((tag) => {
    const label = String(tag).slice(0, 8)
    const tagW = ctx.measureText(label).width + 24
    if (cursorX + tagW > x + maxWidth) {
      return
    }
    ctx.fillStyle = 'rgba(139, 69, 19, 0.08)'
    fillRoundRect(ctx, cursorX, y, tagW, tagH, 10)
    ctx.strokeStyle = theme.border
    ctx.lineWidth = 1.5
    strokeRoundRect(ctx, cursorX, y, tagW, tagH, 10)
    ctx.fillStyle = theme.accent
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, cursorX + 12, y + tagH / 2 + 1)
    cursorX += tagW + 12
  })
  return tagH + 16
}

function drawCoverBackground(ctx, image, width, height, theme) {
  if (!image) {
    return false
  }

  const imgRatio = (image.width || 1) / (image.height || 1)
  const boxRatio = width / height
  let dw = width
  let dh = height
  let dx = 0
  let dy = 0

  if (imgRatio > boxRatio) {
    dh = height
    dw = height * imgRatio
    dx = (width - dw) / 2
  } else {
    dw = width
    dh = width / imgRatio
    dy = (height - dh) / 2
  }

  ctx.drawImage(image, dx, dy, dw, dh)

  // 轻量宣纸罩层：保留 AI 画面主体，只提亮文字区可读性
  const veil = ctx.createLinearGradient(0, 0, 0, height)
  veil.addColorStop(0, 'rgba(247, 240, 228, 0.42)')
  veil.addColorStop(0.35, 'rgba(247, 240, 228, 0.18)')
  veil.addColorStop(0.62, 'rgba(247, 240, 228, 0.28)')
  veil.addColorStop(1, 'rgba(232, 217, 196, 0.55)')
  ctx.fillStyle = veil
  ctx.fillRect(0, 0, width, height)

  const edge = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.25,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.75
  )
  edge.addColorStop(0, 'rgba(52, 39, 31, 0)')
  edge.addColorStop(1, 'rgba(52, 39, 31, 0.22)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, width, height)

  return true
}

function drawPoster(ctx, options = {}) {
  const theme = TEMPLATES.find((item) => item.id === options.templateId) || TEMPLATES[0]
  const width = POSTER_WIDTH
  const height = POSTER_HEIGHT
  const landmarkName = options.landmarkName || '北京地标'
  const nickName = options.nickName || '京城讲述人'
  const bodyText = options.bodyText || ''
  const goldenQuote = String(options.goldenQuote || '').trim()
  const decadeLabel = formatDecadeLabel(options.decade)
  const sealChar = String(options.sealChar || '忆').slice(0, 1) || '忆'
  const subtitle = String(options.subtitle || '').trim()
  const moodTags = Array.isArray(options.moodTags) ? options.moodTags : []
  const photoImage = options.photoImage || null
  const backgroundImage = options.backgroundImage || null

  ctx.clearRect(0, 0, width, height)

  const usedAiBackground = drawCoverBackground(ctx, backgroundImage, width, height, theme)
  if (!usedAiBackground) {
    const gradient = ctx.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, theme.bgTop)
    gradient.addColorStop(1, theme.bgBottom)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
  }

  // subtle paper grain lines
  ctx.strokeStyle = 'rgba(139, 69, 19, 0.05)'
  ctx.lineWidth = 1
  for (let i = 0; i < 18; i += 1) {
    const y = 80 + i * 60
    ctx.beginPath()
    ctx.moveTo(40, y)
    ctx.lineTo(width - 40, y + (i % 2 === 0 ? 8 : -6))
    ctx.stroke()
  }

  // outer frame
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 6
  strokeRoundRect(ctx, 28, 28, width - 56, height - 56, 28)

  ctx.strokeStyle = 'rgba(139, 69, 19, 0.18)'
  ctx.lineWidth = 2
  strokeRoundRect(ctx, 42, 42, width - 84, height - 84, 22)

  // seal — 用地标印字个性化
  const sealSize = 88
  const sealX = width - 48 - sealSize
  const sealY = 72
  ctx.save()
  ctx.translate(sealX + sealSize / 2, sealY + sealSize / 2)
  ctx.rotate(-0.08)
  ctx.fillStyle = theme.accent
  fillRoundRect(ctx, -sealSize / 2, -sealSize / 2, sealSize, sealSize, 16)
  ctx.fillStyle = '#FFFDF8'
  ctx.font = 'bold 48px STKaiti, KaiTi, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(sealChar, 0, 2)
  ctx.restore()

  // landmark
  ctx.fillStyle = theme.ink
  ctx.font = 'bold 56px STKaiti, KaiTi, serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const landmarkLines = wrapText(ctx, landmarkName, width - 180)
  landmarkLines.slice(0, 2).forEach((line, index) => {
    ctx.fillText(line, 72, 88 + index * 66)
  })

  // nick + decade
  let metaY = 88 + Math.min(landmarkLines.length, 2) * 66 + 18
  ctx.fillStyle = theme.accent
  ctx.font = 'bold 30px sans-serif'
  ctx.textBaseline = 'top'
  ctx.fillText(nickName, 72, metaY)

  if (decadeLabel) {
    const nickWidth = ctx.measureText(nickName).width
    const tagX = 72 + nickWidth + 20
    ctx.font = 'bold 26px sans-serif'
    const tagW = ctx.measureText(decadeLabel).width + 28
    ctx.fillStyle = 'rgba(139, 69, 19, 0.08)'
    fillRoundRect(ctx, tagX, metaY - 6, tagW, 42, 12)
    ctx.strokeStyle = theme.border
    ctx.lineWidth = 2
    strokeRoundRect(ctx, tagX, metaY - 6, tagW, 42, 12)
    ctx.fillStyle = theme.accent
    ctx.fillText(decadeLabel, tagX + 14, metaY + 2)
  }

  let cursorY = metaY + 56

  // mood tags from voice content
  const tagsHeight = drawMoodTags(ctx, moodTags, 72, cursorY, width - 160, theme)
  if (tagsHeight) {
    cursorY += tagsHeight
  }

  if (subtitle) {
    ctx.fillStyle = theme.muted
    ctx.font = '24px sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(subtitle.slice(0, 28), 72, cursorY)
    cursorY += 38
  }

  // photo from recording step
  if (photoImage) {
    drawPhotoFrame(ctx, photoImage, 64, cursorY, width - 128, 220, theme)
    cursorY += 240
  }

  // golden quote
  if (goldenQuote) {
    ctx.fillStyle = theme.accent
    ctx.font = 'bold 30px STKaiti, KaiTi, serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const quoteLines = wrapText(ctx, `「${goldenQuote}」`, width - 160)
    quoteLines.slice(0, 2).forEach((line, index) => {
      ctx.fillText(line, 72, cursorY + index * 40)
    })
    cursorY += Math.min(quoteLines.length, 2) * 40 + 22
  }

  // footer first so body panel can size against remaining space
  const footerY = height - 210
  const panelX = 64
  const panelW = width - 128
  const panelGap = 22
  const panelY = cursorY
  const panelH = Math.max(180, footerY - panelGap - panelY)
  ctx.fillStyle = theme.panel
  fillRoundRect(ctx, panelX, panelY, panelW, panelH, 24)
  ctx.strokeStyle = theme.border
  ctx.lineWidth = 2
  strokeRoundRect(ctx, panelX, panelY, panelW, panelH, 24)

  ctx.fillStyle = theme.ink
  ctx.font = '32px sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const bodyLines = wrapText(ctx, bodyText, panelW - 56)
  const lineHeight = 46
  const paddingY = 28
  const usableH = panelH - paddingY * 2
  const maxLines = Math.max(1, Math.floor(usableH / lineHeight))
  const truncated = bodyLines.length > maxLines
  const visibleCount = truncated ? Math.max(1, maxLines - 1) : Math.min(bodyLines.length, maxLines)

  ctx.save()
  ctx.beginPath()
  const clipR = 20
  const cx = panelX + 8
  const cy = panelY + 8
  const cw = panelW - 16
  const ch = panelH - 16
  ctx.moveTo(cx + clipR, cy)
  ctx.arcTo(cx + cw, cy, cx + cw, cy + ch, clipR)
  ctx.arcTo(cx + cw, cy + ch, cx, cy + ch, clipR)
  ctx.arcTo(cx, cy + ch, cx, cy, clipR)
  ctx.arcTo(cx, cy, cx + cw, cy, clipR)
  ctx.closePath()
  ctx.clip()

  bodyLines.slice(0, visibleCount).forEach((line, index) => {
    ctx.fillText(line, panelX + 28, panelY + paddingY + index * lineHeight)
  })
  if (truncated) {
    ctx.fillStyle = theme.muted
    ctx.fillText('……', panelX + 28, panelY + paddingY + visibleCount * lineHeight)
  }
  ctx.restore()

  // footer: qr placeholder + slogan
  drawQrPlaceholder(ctx, 72, footerY, 120, theme)

  ctx.fillStyle = theme.accent
  ctx.font = 'bold 28px sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('扫码听原声', 214, footerY + 28)

  ctx.fillStyle = theme.muted
  ctx.font = '26px sans-serif'
  ctx.fillText('内容为老人口述整理 · AI不编造', 214, footerY + 72)

  ctx.fillStyle = theme.ink
  ctx.font = 'bold 40px STKaiti, KaiTi, serif'
  ctx.fillText('京忆城章', 214, footerY + 118)

  return {
    width,
    height,
    templateId: theme.id,
    usedAiBackground,
  }
}

function downloadToTempPath(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve('')
      return
    }

    // 本地临时路径可直接用于 canvas
    if (src.indexOf('wxfile://') === 0 || src.indexOf('http://tmp/') === 0) {
      resolve(src)
      return
    }

    // 非 http(s) 的本地路径直接使用
    if (!/^https?:\/\//i.test(src)) {
      resolve(src)
      return
    }

    wx.downloadFile({
      url: src,
      success(res) {
        if (res.statusCode === 200 && res.tempFilePath) {
          resolve(res.tempFilePath)
          return
        }
        resolve('')
      },
      fail() {
        resolve('')
      },
    })
  })
}

function loadCanvasImage(canvas, src) {
  return new Promise(async (resolve) => {
    if (!src || !canvas || typeof canvas.createImage !== 'function') {
      resolve(null)
      return
    }

    const localSrc = await downloadToTempPath(src)
    if (!localSrc) {
      resolve(null)
      return
    }

    const image = canvas.createImage()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = localSrc
  })
}

function getCanvasNode(selector) {
  return new Promise((resolve, reject) => {
    wx.createSelectorQuery()
      .select(selector)
      .fields({ node: true, size: true })
      .exec((res) => {
        const item = res && res[0]
        if (!item || !item.node) {
          reject(new Error('画布未就绪，请稍后再试'))
          return
        }
        resolve(item)
      })
  })
}

async function renderPosterToTempFile(options = {}) {
  const selector = options.selector || '#posterCanvas'
  const canvasInfo = await getCanvasNode(selector)
  const canvas = canvasInfo.node
  const dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : (wx.getSystemInfoSync().pixelRatio || 2)

  canvas.width = POSTER_WIDTH * dpr
  canvas.height = POSTER_HEIGHT * dpr

  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(dpr, dpr)

  let photoImage = options.photoImage || null
  if (!photoImage && options.photoUrl) {
    photoImage = await loadCanvasImage(canvas, options.photoUrl)
  }

  let backgroundImage = options.backgroundImage || null
  if (!backgroundImage && options.backgroundUrl) {
    backgroundImage = await loadCanvasImage(canvas, options.backgroundUrl)
    if (!backgroundImage) {
      throw new Error('AI 背景图加载失败，请检查后端静态资源是否可访问')
    }
  }

  const drawn = drawPoster(ctx, {
    ...options,
    photoImage,
    backgroundImage,
  })

  if (options.backgroundUrl && !drawn.usedAiBackground) {
    throw new Error('AI 背景未能绘制到海报上')
  }

  return new Promise((resolve, reject) => {
    wx.canvasToTempFilePath({
      canvas,
      x: 0,
      y: 0,
      width: POSTER_WIDTH,
      height: POSTER_HEIGHT,
      destWidth: POSTER_WIDTH,
      destHeight: POSTER_HEIGHT,
      fileType: 'png',
      quality: 1,
      success(res) {
        resolve(res.tempFilePath)
      },
      fail(error) {
        reject(new Error((error && error.errMsg) || '海报导出失败'))
      },
    })
  })
}

function ensureAlbumPermission() {
  return new Promise((resolve, reject) => {
    wx.getSetting({
      success(settingRes) {
        const granted = settingRes.authSetting && settingRes.authSetting['scope.writePhotosAlbum']
        if (granted) {
          resolve(true)
          return
        }

        wx.authorize({
          scope: 'scope.writePhotosAlbum',
          success() {
            resolve(true)
          },
          fail() {
            wx.showModal({
              title: '需要相册权限',
              content: '保存记忆海报到相册前，请允许访问相册。',
              confirmText: '去设置',
              success(modalRes) {
                if (!modalRes.confirm) {
                  reject(new Error('未授权相册权限'))
                  return
                }
                wx.openSetting({
                  success(openRes) {
                    if (openRes.authSetting && openRes.authSetting['scope.writePhotosAlbum']) {
                      resolve(true)
                    } else {
                      reject(new Error('未授权相册权限'))
                    }
                  },
                  fail() {
                    reject(new Error('无法打开设置'))
                  },
                })
              },
            })
          },
        })
      },
      fail() {
        reject(new Error('无法读取权限设置'))
      },
    })
  })
}

function saveImageToAlbum(filePath) {
  return ensureAlbumPermission().then(() => new Promise((resolve, reject) => {
    wx.saveImageToPhotosAlbum({
      filePath,
      success() {
        resolve(true)
      },
      fail(error) {
        reject(new Error((error && error.errMsg) || '保存到相册失败'))
      },
    })
  }))
}

module.exports = {
  POSTER_WIDTH,
  POSTER_HEIGHT,
  TEMPLATES,
  pickTemplateByCategory,
  formatDecadeLabel,
  wrapText,
  drawPoster,
  renderPosterToTempFile,
  saveImageToAlbum,
}
