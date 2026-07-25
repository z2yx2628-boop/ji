/**
 * 文本润色服务（阿里通义千问 + Mock 降级）
 */

const axios = require('axios');
const config = require('../config');
const {
  LLM_POLISH_PROMPT,
  POSTER_PROFILE_PROMPT,
  COLLECTION_DIARY_PROMPT,
} = require('../config/prompts');

const POSTER_TEMPLATE_IDS = new Set(['parchment', 'seal', 'alley']);

const DASHSCOPE_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';

function shouldUseMockLlm() {
  return config.features.mockAI || !config.dashscope.apiKey;
}

function parseDecade(text) {
  if (!text) return 'unknown';

  const chineseDecadeMap = {
    五十年代: '1950s',
    六十年代: '1960s',
    七十年代: '1970s',
    八十年代: '1980s',
    九十年代: '1990s',
    五零年代: '1950s',
    六零年代: '1960s',
    七零年代: '1970s',
    八零年代: '1980s',
    九零年代: '1990s',
  };

  for (const [chinese, decade] of Object.entries(chineseDecadeMap)) {
    if (text.includes(chinese)) {
      return decade;
    }
  }

  const yearMatch = text.match(/(19\d{2})/);
  if (yearMatch) {
    const year = Number.parseInt(yearMatch[1], 10);
    return `${Math.floor(year / 10) * 10}s`;
  }

  const year2000Match = text.match(/(20[0-2]\d)/);
  if (year2000Match) {
    const year = Number.parseInt(year2000Match[1], 10);
    return `${Math.floor(year / 10) * 10}s`;
  }

  return 'unknown';
}

function parseLLMResponse(llmContent, rawText) {
  let polishedText = llmContent;
  let decade = 'unknown';
  let goldenQuote = '';

  const yearMatch = llmContent.match(/\[YEAR:(\S+)\]/);
  if (yearMatch) {
    decade = yearMatch[1];
    polishedText = polishedText.replace(/\[YEAR:\S+\]/, '').trim();
  }

  const quoteMatch = llmContent.match(/\[QUOTE:([^\]]+)\]/);
  if (quoteMatch) {
    goldenQuote = quoteMatch[1].trim();
    polishedText = polishedText.replace(/\[QUOTE:[^\]]+\]/, '').trim();
  }

  if (decade === 'unknown') {
    decade = parseDecade(rawText);
  }

  polishedText = polishedText.replace(/\n{3,}/g, '\n\n').trim();

  return {
    polishedText,
    decade,
    goldenQuote,
    wordCount: polishedText.length,
  };
}

function buildMockPolish(rawText, landmarkName) {
  const prefix = landmarkName
    ? `关于${landmarkName}，我想慢慢讲给家人听。`
    : '我想慢慢讲给家人听。';

  const polishedText = `${prefix}\n\n${rawText}`;
  const decade = parseDecade(rawText);
  const firstSentence = String(rawText).split(/[。！？\n]/).map((s) => s.trim()).find(Boolean) || '';

  return {
    polishedText,
    decade,
    goldenQuote: firstSentence.slice(0, 40),
    wordCount: polishedText.length,
    mock: true,
  };
}

async function callDashScope(rawText, landmarkName) {
  const prompt = LLM_POLISH_PROMPT
    .replace('{landmarkName}', landmarkName || '北京')
    .replace('{rawText}', rawText);

  const response = await axios.post(
    `${DASHSCOPE_BASE_URL}/chat/completions`,
    {
      model: 'qwen-turbo',
      messages: [
        {
          role: 'system',
          content: '你是一位老北京记忆整理助手，擅长整理老人的口述回忆。',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.7,
      max_tokens: 2000,
    },
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.dashscope.apiKey}`,
      },
      timeout: 15000,
    }
  );

  const content = response.data.choices?.[0]?.message?.content || '';
  if (!content) {
    return {
      polishedText: rawText,
      decade: parseDecade(rawText),
      goldenQuote: '',
      wordCount: rawText.length,
      mock: false,
    };
  }

  return {
    ...parseLLMResponse(content, rawText),
    mock: false,
  };
}

async function polishText(rawText, landmarkName = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    return {
      polishedText: '',
      decade: 'unknown',
      goldenQuote: '',
      wordCount: 0,
      mock: true,
    };
  }

  if (shouldUseMockLlm()) {
    return buildMockPolish(text, landmarkName);
  }

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await callDashScope(text, landmarkName);
    } catch (error) {
      lastError = error;
      console.error(`[LLM] 通义千问调用失败 (第 ${attempt + 1} 次):`, error.message);
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }

  console.error('[LLM] 所有重试均已失败，降级为本地整理:', lastError && lastError.message);
  return buildMockPolish(text, landmarkName);
}

function pickLocalTemplateId(text) {
  const source = String(text || '');
  if (/故宫|天安门|国庆|红旗|城楼|历史/.test(source)) {
    return 'seal';
  }
  if (/邻居|胡同|纳凉|家人|孩子|热闹|湖/.test(source)) {
    return 'alley';
  }
  return 'parchment';
}

function buildMockPosterProfile(rawText, landmarkName = '') {
  const text = String(rawText || '').trim();
  const decade = parseDecade(text);
  const sentences = text.split(/[。！？\n]/).map((item) => item.trim()).filter(Boolean);
  const goldenQuote = (sentences.find((item) => item.length >= 8 && item.length <= 36) || sentences[0] || '')
    .slice(0, 28);
  const bodyExcerpt = text.length > 180 ? `${text.slice(0, 179)}…` : text;
  const templateId = pickLocalTemplateId(text);
  const moodTags = [];
  if (decade !== 'unknown') {
    moodTags.push(`${decade.slice(0, 4)}年代`);
  }
  if (/邻居|胡同|家人/.test(text)) moodTags.push('邻里温情');
  if (/记得|那时候|从前|小时候/.test(text)) moodTags.push('岁月回望');
  if (!moodTags.length) moodTags.push('口述记忆');

  return {
    templateId,
    goldenQuote,
    decade,
    moodTags: moodTags.slice(0, 3),
    subtitle: landmarkName ? `${landmarkName}的口述记忆` : '口述记忆·留给家人',
    bodyExcerpt,
    reason: '已根据讲述内容匹配海报风格',
    mock: true,
  };
}

function parsePosterProfileResponse(content, rawText, landmarkName) {
  const fallback = buildMockPosterProfile(rawText, landmarkName);
  if (!content) {
    return fallback;
  }

  let jsonText = String(content).trim();
  const fenced = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    jsonText = fenced[1].trim();
  }
  const braceMatch = jsonText.match(/\{[\s\S]*\}/);
  if (braceMatch) {
    jsonText = braceMatch[0];
  }

  try {
    const parsed = JSON.parse(jsonText);
    const templateId = POSTER_TEMPLATE_IDS.has(parsed.templateId)
      ? parsed.templateId
      : fallback.templateId;
    const moodTags = Array.isArray(parsed.moodTags)
      ? parsed.moodTags.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 3)
      : fallback.moodTags;

    return {
      templateId,
      goldenQuote: String(parsed.goldenQuote || fallback.goldenQuote || '').trim().slice(0, 48),
      decade: parsed.decade ? String(parsed.decade).trim() : fallback.decade,
      moodTags: moodTags.length ? moodTags : fallback.moodTags,
      subtitle: String(parsed.subtitle || fallback.subtitle || '').trim().slice(0, 24),
      bodyExcerpt: String(parsed.bodyExcerpt || fallback.bodyExcerpt || '').trim().slice(0, 220),
      reason: String(parsed.reason || fallback.reason || '').trim().slice(0, 40),
      mock: false,
    };
  } catch (error) {
    return fallback;
  }
}

async function callDashScopePosterProfile(rawText, landmarkName) {
  const prompt = POSTER_PROFILE_PROMPT
    .replace('{landmarkName}', landmarkName || '北京')
    .replace('{rawText}', rawText);

  const response = await axios.post(
    `${DASHSCOPE_BASE_URL}/chat/completions`,
    {
      model: 'qwen-turbo',
      messages: [
        {
          role: 'system',
          content: '你是记忆海报策划助手，只输出合法 JSON。',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.5,
      max_tokens: 800,
    },
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.dashscope.apiKey}`,
      },
      timeout: 15000,
    }
  );

  const content = response.data.choices?.[0]?.message?.content || '';
  return parsePosterProfileResponse(content, rawText, landmarkName);
}

async function buildPosterProfile(rawText, landmarkName = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    return buildMockPosterProfile('', landmarkName);
  }

  if (shouldUseMockLlm()) {
    return buildMockPosterProfile(text, landmarkName);
  }

  try {
    return await callDashScopePosterProfile(text, landmarkName);
  } catch (error) {
    console.error('[LLM] 海报个性化失败，降级本地规则:', error.message);
    return buildMockPosterProfile(text, landmarkName);
  }
}

function formatMemoryDate(value) {
  if (!value) return '';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.slice(0, 10);
  }
  return text.slice(0, 16);
}

function buildMaterials(memories = []) {
  return (Array.isArray(memories) ? memories : [])
    .map((item, index) => {
      const body = String(item.polished_text || item.raw_text || item.polishedText || item.rawText || '')
        .trim()
        .slice(0, 500);
      if (!body) return '';
      const landmark = item.landmark_name || item.landmarkName || '北京';
      const decade = item.decade && item.decade !== 'unknown' ? item.decade : '';
      const date = formatMemoryDate(item.created_at || item.createdAt || item.added_at || '');
      return [
        `【记忆${index + 1}】`,
        `地标：${landmark}`,
        decade ? `年代：${decade}` : '',
        date ? `记录时间：${date}` : '',
        `内容：${body}`,
      ].filter(Boolean).join('\n');
    })
    .filter(Boolean)
    .join('\n\n');
}

function buildMockCollectionDiary({ title = '', description = '', memories = [] } = {}) {
  const list = Array.isArray(memories) ? memories.filter((item) => {
    const body = item.polished_text || item.raw_text || item.polishedText || item.rawText;
    return Boolean(String(body || '').trim());
  }) : [];

  if (!list.length) {
    return {
      diaryText: '',
      wordCount: 0,
      mock: true,
    };
  }

  const heading = title ? `关于「${title}」，我想慢慢写给家人看。` : '我想把这些日子慢慢写下来。';
  const intro = description
    ? `${heading}\n\n${description}\n`
    : `${heading}\n`;

  const body = list.map((item, index) => {
    const landmark = item.landmark_name || item.landmarkName || '京城某处';
    const decade = item.decade && item.decade !== 'unknown'
      ? `${String(item.decade).replace(/s$/, '')}年代`
      : '';
    const content = String(item.polished_text || item.raw_text || item.polishedText || item.rawText || '').trim();
    const lead = decade
      ? `又想起${decade}的${landmark}。`
      : `又想起${landmark}。`;
    return `${index === 0 ? '今天翻看这些记忆，' : ''}${lead}\n${content}`;
  }).join('\n\n');

  const diaryText = `${intro}\n${body}\n\n写到这里，心里还是暖的。这些话，就留给家人慢慢看。`.trim();
  return {
    diaryText,
    wordCount: diaryText.length,
    mock: true,
  };
}

async function callDashScopeCollectionDiary({ title, description, materials }) {
  const prompt = COLLECTION_DIARY_PROMPT
    .replace('{title}', title || '我的记忆合集')
    .replace('{description}', description || '无')
    .replace('{materials}', materials);

  const response = await axios.post(
    `${DASHSCOPE_BASE_URL}/chat/completions`,
    {
      model: 'qwen-turbo',
      messages: [
        {
          role: 'system',
          content: '你是老北京口述记忆的日记整理助手，只输出日记正文。',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.7,
      max_tokens: 2800,
    },
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.dashscope.apiKey}`,
      },
      timeout: 45000,
    }
  );

  const content = response.data.choices?.[0]?.message?.content || '';
  const diaryText = String(content || '')
    .replace(/^```(?:markdown|text)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!diaryText) {
    throw new Error('日记生成为空');
  }

  return {
    diaryText,
    wordCount: diaryText.length,
    mock: false,
  };
}

async function composeCollectionDiary(payload = {}) {
  const title = String(payload.title || '').trim().slice(0, 40);
  const description = String(payload.description || '').trim().slice(0, 120);
  const memories = Array.isArray(payload.memories) ? payload.memories : [];
  const materials = buildMaterials(memories);

  if (!materials) {
    return {
      diaryText: '',
      wordCount: 0,
      mock: true,
      message: '合集里还没有可整理的记忆正文',
    };
  }

  if (shouldUseMockLlm()) {
    return buildMockCollectionDiary({ title, description, memories });
  }

  try {
    return await callDashScopeCollectionDiary({ title, description, materials });
  } catch (error) {
    console.error('[LLM] 合集日记生成失败，降级本地整理:', error.message);
    return buildMockCollectionDiary({ title, description, memories });
  }
}

module.exports = {
  polishText,
  parseDecade,
  shouldUseMockLlm,
  buildPosterProfile,
  composeCollectionDiary,
};
