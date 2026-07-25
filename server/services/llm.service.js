/**
 * 文本润色服务（阿里通义千问 + Mock 降级）
 */

const axios = require('axios');
const config = require('../config');
const { LLM_POLISH_PROMPT } = require('../config/prompts');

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

module.exports = {
  polishText,
  parseDecade,
  shouldUseMockLlm,
};
