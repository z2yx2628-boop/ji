const path = require('node:path');

require('dotenv').config({
  path: path.join(__dirname, '..', '.env'),
  quiet: true,
});

function parseBoolean(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  return String(value).toLowerCase() === 'true';
}

const config = Object.freeze({
  server: Object.freeze({
    port: Number(process.env.PORT || 3000),
    host: process.env.HOST || '0.0.0.0',
    nodeEnv: process.env.NODE_ENV || 'development',
  }),
  auth: Object.freeze({
    jwtSecret: process.env.JWT_SECRET || 'local-development-only',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
  }),
  features: Object.freeze({
    mockLogin: parseBoolean(process.env.MOCK_LOGIN, true),
    mockAI: parseBoolean(process.env.MOCK_AI, true),
    // 仅显式开启时，ASR 才返回固定模板；默认关闭，避免“假识别”
    allowMockAsr: parseBoolean(process.env.ALLOW_MOCK_ASR, false),
  }),
  openaiNext: Object.freeze({
    apiKey: process.env.OPENAI_NEXT_API_KEY || '',
    baseURL: process.env.OPENAI_NEXT_BASE_URL || '',
    model: process.env.OPENAI_NEXT_MODEL || '',
  }),
  dashscope: Object.freeze({
    apiKey: process.env.DASHSCOPE_API_KEY || '',
    // 语音合成：https://help.aliyun.com/zh/model-studio/non-realtime-tts-user-guide
    ttsModel: process.env.DASHSCOPE_TTS_MODEL || 'qwen-audio-3.0-tts-flash',
    ttsVoice: process.env.DASHSCOPE_TTS_VOICE || 'longanhuan_v3.6',
    // 语音识别（无腾讯云密钥时使用）：https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference
    asrModel: process.env.DASHSCOPE_ASR_MODEL || 'qwen3-asr-flash',
    // 海报背景文生图：https://help.aliyun.com/zh/model-studio/qwen-image-api
    imageModel: process.env.DASHSCOPE_IMAGE_MODEL || 'qwen-image-plus',
  }),
  baiduAI: Object.freeze({
    apiKey: process.env.BAIDU_API_KEY || '',
    secretKey: process.env.BAIDU_SECRET_KEY || '',
  }),
  tencent: Object.freeze({
    secretId: process.env.TENCENT_SECRET_ID || '',
    secretKey: process.env.TENCENT_SECRET_KEY || '',
    region: process.env.TENCENT_ASR_REGION || 'ap-beijing',
    engineModel: process.env.TENCENT_ASR_ENGINE || '16k_zh',
  }),
});

module.exports = config;
