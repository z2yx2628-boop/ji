/**
 * 根据口述/润色文本，为记忆海报生成个性化配置。
 * 纯本地规则，无网络依赖；可与服务端 AI 结果合并。
 */

const { TEMPLATES, pickTemplateByCategory, formatDecadeLabel } = require('./poster')

const MOOD_RULES = [
  {
    id: 'nostalgia',
    label: '岁月回望',
    keywords: ['记得', '那时候', '从前', '当年', '小时候', '年轻时', '以前', '往事', '旧时', '童年'],
    templateId: 'parchment',
  },
  {
    id: 'warmth',
    label: '邻里温情',
    keywords: ['邻居', '家人', '妈妈', '爸爸', '爷', '奶', '孩子', '一块', '热闹', '温暖', '笑', '胡同'],
    templateId: 'alley',
  },
  {
    id: 'solemn',
    label: '家国情怀',
    keywords: ['故宫', '天安门', '国庆', '解放', '革命', '红旗', '广场', '城楼', '历史'],
    templateId: 'seal',
  },
  {
    id: 'youth',
    label: '青春记忆',
    keywords: ['上学', '同学', '工厂', '工作', '恋爱', '结婚', '八十', '九十', '大学', '知青'],
    templateId: 'parchment',
  },
  {
    id: 'season',
    label: '四季烟火',
    keywords: ['夏天', '冬天', '春天', '秋天', '下雪', '纳凉', '湖', '风', '夕阳', '月亮'],
    templateId: 'alley',
  },
]

const DECADE_CN = [
  ['五十年代', '1950s'],
  ['六十年代', '1960s'],
  ['七十年代', '1970s'],
  ['八十年代', '1980s'],
  ['九十年代', '1990s'],
  ['五零年代', '1950s'],
  ['六零年代', '1960s'],
  ['七零年代', '1970s'],
  ['八零年代', '1980s'],
  ['九零年代', '1990s'],
]

function splitSentences(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/[。！？!?\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseDecadeFromText(text) {
  const source = String(text || '')
  for (let i = 0; i < DECADE_CN.length; i += 1) {
    if (source.includes(DECADE_CN[i][0])) {
      return DECADE_CN[i][1]
    }
  }

  const yearMatch = source.match(/(19\d{2}|20[0-2]\d)/)
  if (yearMatch) {
    const year = Number.parseInt(yearMatch[1], 10)
    return `${Math.floor(year / 10) * 10}s`
  }
  return 'unknown'
}

function scoreSentence(sentence) {
  let score = 0
  const len = sentence.length
  if (len >= 8 && len <= 36) score += 4
  else if (len >= 6 && len <= 48) score += 2
  else if (len > 48) score -= 1

  const emotional = ['最', '特别', '忘不了', '还记得', '心里', '真', '好', '美', '热闹', '感动', '喜欢', '难忘']
  emotional.forEach((word) => {
    if (sentence.includes(word)) score += 2
  })

  if (/[，,]/.test(sentence)) score += 1
  return score
}

function pickGoldenQuote(text, existing = '') {
  const current = String(existing || '').trim()
  if (current && current.length >= 4 && current.length <= 48) {
    return current
  }

  const sentences = splitSentences(text)
  if (!sentences.length) {
    return current.slice(0, 40)
  }

  let best = sentences[0]
  let bestScore = -Infinity
  sentences.forEach((sentence) => {
    const score = scoreSentence(sentence)
    if (score > bestScore) {
      bestScore = score
      best = sentence
    }
  })

  return best.slice(0, 40)
}

function pickBodyExcerpt(text, maxChars = 220) {
  const source = String(text || '').trim()
  if (!source) {
    return ''
  }
  if (source.length <= maxChars) {
    return source
  }

  const paragraphs = source.split(/\n+/).map((item) => item.trim()).filter(Boolean)
  if (paragraphs.length > 1) {
    // 优先取中间或第二段，避开开场套话
    const candidate = paragraphs[1] || paragraphs[0]
    if (candidate.length >= 40) {
      return candidate.length > maxChars
        ? `${candidate.slice(0, maxChars - 1)}…`
        : candidate
    }
  }

  const sentences = splitSentences(source)
  if (sentences.length <= 2) {
    return `${source.slice(0, maxChars - 1)}…`
  }

  // 从高分句子附近拼一段更有画面感的摘录
  let bestIndex = 0
  let bestScore = -Infinity
  sentences.forEach((sentence, index) => {
    const score = scoreSentence(sentence)
    if (score > bestScore) {
      bestScore = score
      bestIndex = index
    }
  })

  const start = Math.max(0, bestIndex - 1)
  let excerpt = ''
  for (let i = start; i < sentences.length; i += 1) {
    const next = excerpt ? `${excerpt}。${sentences[i]}` : sentences[i]
    if (next.length > maxChars) {
      break
    }
    excerpt = next
  }

  if (!excerpt) {
    excerpt = source.slice(0, maxChars - 1)
  }
  return excerpt.endsWith('…') || excerpt.length >= source.length
    ? excerpt
    : `${excerpt}…`
}

function detectMoods(text) {
  const source = String(text || '')
  const hits = MOOD_RULES.map((rule) => {
    let score = 0
    rule.keywords.forEach((word) => {
      if (source.includes(word)) score += 1
    })
    return { ...rule, score }
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)

  return hits
}

function pickTemplateByContent(text, category = '') {
  const moods = detectMoods(text)
  if (moods.length && moods[0].score >= 2) {
    const moodTheme = TEMPLATES.find((item) => item.id === moods[0].templateId) || TEMPLATES[0]
    return {
      templateId: moods[0].templateId,
      reason: `根据讲述语气，推荐「${moodTheme.name}」· ${moods[0].label}`,
      mood: moods[0],
    }
  }

  const byCategory = pickTemplateByCategory(category)
  const theme = TEMPLATES.find((item) => item.id === byCategory) || TEMPLATES[0]
  return {
    templateId: theme.id,
    reason: `结合地标气质，推荐「${theme.name}」`,
    mood: moods[0] || null,
  }
}

function buildLocalPosterProfile(options = {}) {
  const rawText = String(options.rawText || '').trim()
  const polishedText = String(options.polishedText || '').trim()
  const sourceText = polishedText || rawText
  const category = options.category || ''
  const existingQuote = options.goldenQuote || ''
  const existingDecade = options.decade || ''

  const decade = (existingDecade && existingDecade !== 'unknown')
    ? existingDecade
    : parseDecadeFromText(sourceText)
  const goldenQuote = pickGoldenQuote(sourceText, existingQuote)
  const bodyExcerpt = pickBodyExcerpt(sourceText)
  const templatePick = pickTemplateByContent(sourceText, category)
  const moods = detectMoods(sourceText)
  const moodTags = moods.slice(0, 2).map((item) => item.label)

  if (decade && decade !== 'unknown') {
    const decadeLabel = formatDecadeLabel(decade)
    if (decadeLabel && !moodTags.includes(decadeLabel)) {
      moodTags.unshift(decadeLabel)
    }
  }

  const subtitle = moodTags.length
    ? `口述记忆 · ${moodTags.slice(0, 2).join(' · ')}`
    : '口述记忆 · 留给家人的声音'

  return {
    templateId: options.templateId || templatePick.templateId,
    recommendedTemplateId: templatePick.templateId,
    recommendReason: templatePick.reason,
    goldenQuote,
    decade,
    decadeLabel: formatDecadeLabel(decade),
    bodyExcerpt,
    moodTags: moodTags.slice(0, 3),
    subtitle,
    sealChar: (options.sealChar || '忆').slice(0, 1),
    source: 'local',
  }
}

function mergePosterProfile(localProfile, remoteProfile = null) {
  if (!remoteProfile || typeof remoteProfile !== 'object') {
    return localProfile
  }

  const templateId = remoteProfile.templateId
    && TEMPLATES.some((item) => item.id === remoteProfile.templateId)
    ? remoteProfile.templateId
    : localProfile.recommendedTemplateId

  return {
    ...localProfile,
    templateId: localProfile.templateId || templateId,
    recommendedTemplateId: templateId || localProfile.recommendedTemplateId,
    recommendReason: remoteProfile.reason || localProfile.recommendReason,
    goldenQuote: String(remoteProfile.goldenQuote || localProfile.goldenQuote || '').trim().slice(0, 48),
    decade: (remoteProfile.decade && remoteProfile.decade !== 'unknown')
      ? remoteProfile.decade
      : localProfile.decade,
    decadeLabel: formatDecadeLabel(
      (remoteProfile.decade && remoteProfile.decade !== 'unknown')
        ? remoteProfile.decade
        : localProfile.decade
    ),
    bodyExcerpt: String(remoteProfile.bodyExcerpt || localProfile.bodyExcerpt || '').trim()
      || localProfile.bodyExcerpt,
    moodTags: Array.isArray(remoteProfile.moodTags) && remoteProfile.moodTags.length
      ? remoteProfile.moodTags.slice(0, 3)
      : localProfile.moodTags,
    subtitle: String(remoteProfile.subtitle || localProfile.subtitle || '').trim()
      || localProfile.subtitle,
    source: remoteProfile.mock === false ? 'ai' : (remoteProfile.source || localProfile.source),
  }
}

module.exports = {
  buildLocalPosterProfile,
  mergePosterProfile,
  pickTemplateByContent,
  pickGoldenQuote,
  pickBodyExcerpt,
  parseDecadeFromText,
}
