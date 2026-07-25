/**
 * 海报背景文生图（阿里百炼 / 通义千问图像）
 * 文档：https://help.aliyun.com/zh/model-studio/qwen-image-api
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const axios = require('axios');
const config = require('../config');

const IMAGE_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';
const uploadsRoot = path.join(__dirname, '..', 'uploads', 'poster-bg');

function ensureDir() {
  fs.mkdirSync(uploadsRoot, { recursive: true });
}

function hasImageCredentials() {
  return Boolean(config.dashscope.apiKey);
}

function shouldUseMockImage() {
  return config.features.mockAI || !hasImageCredentials();
}

function sanitizePromptText(value, maxLen = 180) {
  return String(value || '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function buildPrompt({
  rawText = '',
  landmarkName = '',
  decade = '',
  goldenQuote = '',
  moodTags = [],
} = {}) {
  const text = sanitizePromptText(rawText, 160);
  const place = sanitizePromptText(landmarkName || '北京', 24);
  const era = decade && decade !== 'unknown'
    ? `${String(decade).replace(/s$/, '')}年代`
    : '怀旧岁月';
  const tags = Array.isArray(moodTags)
    ? moodTags.map((item) => sanitizePromptText(item, 12)).filter(Boolean).slice(0, 3).join('、')
    : '';
  const quote = sanitizePromptText(goldenQuote, 28);

  return [
    `竖版中国风水彩插画背景，老北京地标「${place}」的怀旧风景，时代氛围${era}。`,
    tags ? `气质：${tags}。` : '',
    quote ? `画面意境安静温暖，呼应「${quote}」。` : '',
    text ? `场景参考：${text}` : '',
    '画风：宣纸水彩、柔和黄昏光、低对比、无文字、无水印、无二维码、无人脸特写，适合作为竖版海报背景。',
  ].filter(Boolean).join('');
}

function buildSafeFallbackPrompt({ landmarkName = '', decade = '' } = {}) {
  const place = sanitizePromptText(landmarkName || '北京', 24);
  const era = decade && decade !== 'unknown'
    ? `${String(decade).replace(/s$/, '')}年代`
    : '怀旧岁月';
  return `竖版中国风水彩插画，老北京「${place}」风景，${era}氛围，宣纸质感，黄昏柔光，无文字无水印，适合海报背景`;
}

const NEGATIVE_PROMPT = [
  'text', 'watermark', 'logo', 'qr code', 'subtitle',
  'low resolution', 'blurry', 'neon', 'cyberpunk',
].join(', ');

async function downloadToLocal(remoteUrl) {
  ensureDir();
  const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.png`;
  const absolutePath = path.join(uploadsRoot, filename);
  const response = await axios.get(remoteUrl, {
    responseType: 'arraybuffer',
    timeout: 90000,
  });
  fs.writeFileSync(absolutePath, Buffer.from(response.data));
  return {
    absolutePath,
    publicUrl: `/static/uploads/poster-bg/${filename}`,
  };
}

function extractImageUrl(payload) {
  const choices = payload && payload.output && payload.output.choices;
  if (!Array.isArray(choices) || !choices.length) {
    return '';
  }

  const content = choices[0].message && choices[0].message.content;
  if (!Array.isArray(content)) {
    return '';
  }

  for (let i = 0; i < content.length; i += 1) {
    const item = content[i] || {};
    if (item.image) {
      return String(item.image);
    }
    if (item.url) {
      return String(item.url);
    }
  }
  return '';
}

function formatImageError(error) {
  const data = error && error.response && error.response.data;
  if (data && data.code === 'DataInspectionFailed') {
    return '生图内容未通过安全审核，请换一段讲述或稍后重试';
  }
  if (data && data.message) {
    return String(data.message);
  }
  return (error && error.message) || 'AI 生图失败';
}

async function callQwenImage(prompt, size) {
  const model = config.dashscope.imageModel || 'qwen-image-plus';
  const response = await axios.post(
    IMAGE_ENDPOINT,
    {
      model,
      input: {
        messages: [
          {
            role: 'user',
            content: [{ text: prompt }],
          },
        ],
      },
      parameters: {
        negative_prompt: NEGATIVE_PROMPT,
        size: size || '928*1664',
        prompt_extend: true,
        watermark: false,
      },
    },
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${config.dashscope.apiKey}`,
      },
      timeout: 120000,
    }
  );

  if (response.data && response.data.code && response.data.code !== 'Success') {
    throw new Error(response.data.message || `生图失败：${response.data.code}`);
  }

  const imageUrl = extractImageUrl(response.data);
  if (!imageUrl) {
    throw new Error('生图成功但未返回图片地址');
  }
  return imageUrl;
}

/**
 * 根据口述内容生成海报竖版背景，并落盘到本地静态目录。
 */
async function generatePosterBackground(options = {}) {
  const prompt = buildPrompt(options);

  if (shouldUseMockImage()) {
    return {
      mock: true,
      backgroundUrl: '',
      prompt,
      model: config.dashscope.imageModel || 'qwen-image-plus',
      message: '未配置生图能力或 MOCK_AI=true，已跳过 AI 背景',
    };
  }

  let remoteUrl = '';
  let usedPrompt = prompt;
  try {
    remoteUrl = await callQwenImage(prompt, options.size);
  } catch (error) {
    const code = error && error.response && error.response.data && error.response.data.code;
    if (code === 'DataInspectionFailed') {
      usedPrompt = buildSafeFallbackPrompt(options);
      try {
        remoteUrl = await callQwenImage(usedPrompt, options.size);
      } catch (retryError) {
        throw new Error(formatImageError(retryError));
      }
    } else {
      throw new Error(formatImageError(error));
    }
  }

  const saved = await downloadToLocal(remoteUrl);

  return {
    mock: false,
    backgroundUrl: saved.publicUrl,
    remoteUrl,
    prompt: usedPrompt,
    model: config.dashscope.imageModel || 'qwen-image-plus',
  };
}

module.exports = {
  hasImageCredentials,
  shouldUseMockImage,
  buildPrompt,
  generatePosterBackground,
};
