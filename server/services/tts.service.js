const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const axios = require('axios');
const config = require('../config');

const TTS_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer';
const uploadsRoot = path.join(__dirname, '..', 'uploads', 'tts');

function ensureTtsDir() {
  fs.mkdirSync(uploadsRoot, { recursive: true });
}

function hasTtsCredentials() {
  return Boolean(config.dashscope.apiKey);
}

function shouldUseMockTts() {
  return !hasTtsCredentials();
}

function mockSynthesize(text = '') {
  return {
    mock: true,
    provider: 'mock',
    model: config.dashscope.ttsModel,
    text: String(text || '').trim(),
    audioUrl: '',
    message: '未配置 DASHSCOPE_API_KEY，无法合成语音',
  };
}

function clipText(text = '') {
  const value = String(text || '').trim().replace(/\s+/g, ' ');
  // qwen-audio-tts 建议控制在较短段落，避免超时
  if (value.length <= 500) {
    return value;
  }
  return `${value.slice(0, 500)}…`;
}

async function downloadToLocal(remoteUrl, ext = 'mp3') {
  ensureTtsDir();
  const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const absolutePath = path.join(uploadsRoot, filename);
  const response = await axios.get(remoteUrl, {
    responseType: 'arraybuffer',
    timeout: 60000,
  });
  fs.writeFileSync(absolutePath, Buffer.from(response.data));
  return {
    absolutePath,
    publicUrl: `/static/uploads/tts/${filename}`,
  };
}

async function saveBase64Audio(base64Data, ext = 'mp3') {
  ensureTtsDir();
  const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const absolutePath = path.join(uploadsRoot, filename);
  fs.writeFileSync(absolutePath, Buffer.from(base64Data, 'base64'));
  return {
    absolutePath,
    publicUrl: `/static/uploads/tts/${filename}`,
  };
}

/**
 * 使用阿里百炼 qwen-audio-3.0-tts-flash 合成语音。
 * 文档：非实时语音合成 SpeechSynthesizer
 */
async function synthesizeSpeech({
  text = '',
  voice = '',
  format = 'mp3',
} = {}) {
  const content = clipText(text);
  if (!content) {
    throw new Error('合成文本不能为空');
  }

  if (shouldUseMockTts()) {
    return mockSynthesize(content);
  }

  const model = config.dashscope.ttsModel || 'qwen-audio-3.0-tts-flash';
  const selectedVoice = voice || config.dashscope.ttsVoice || 'longanhuan_v3.6';
  const audioFormat = format === 'wav' ? 'wav' : 'mp3';

  const response = await axios.post(
    TTS_ENDPOINT,
    {
      model,
      input: {
        text: content,
        voice: selectedVoice,
        format: audioFormat,
        sample_rate: 24000,
      },
    },
    {
      headers: {
        Authorization: `Bearer ${config.dashscope.apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 60000,
      validateStatus: () => true,
    }
  );

  const body = response.data || {};
  if (response.status >= 400 || body.code) {
    const message = body.message || body.code || `TTS 请求失败（${response.status}）`;
    throw new Error(message);
  }

  const audio = (body.output && body.output.audio) || body.audio || {};
  const remoteUrl = audio.url || body.output?.url || '';
  const base64Data = audio.data || body.output?.audio_data || '';

  let publicUrl = '';
  if (remoteUrl) {
    ({ publicUrl } = await downloadToLocal(remoteUrl, audioFormat));
  } else if (base64Data) {
    ({ publicUrl } = await saveBase64Audio(base64Data, audioFormat));
  } else {
    throw new Error('TTS 未返回音频数据');
  }

  return {
    mock: false,
    provider: 'dashscope',
    model,
    voice: selectedVoice,
    text: content,
    audioUrl: publicUrl,
    remoteUrl: remoteUrl || '',
  };
}

module.exports = {
  hasTtsCredentials,
  shouldUseMockTts,
  synthesizeSpeech,
};
