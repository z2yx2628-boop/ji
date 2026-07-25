const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const https = require('node:https');
const axios = require('axios');
const config = require('../config');

const SEGMENT_SAMPLES = [
  '那时候我们常去那里转转，街上人特别多。',
  '记得门口有棵老槐树，夏天特别凉快。',
  '周末一家人出门，回来总要在附近再逛一会儿。',
  '那会儿自行车很多，铃声叮叮当当的。',
  '后来再去，地方变了，心里还是很亲切。',
];

const LONG_SAMPLE = [
  '我想慢慢讲讲这处地方。',
  '年轻时常和同事、邻居一起来，说说笑笑就过了一下午。',
  '路边的小吃、湖边的风，还有那些熟悉的声音，到现在都还记得。',
  '如今再站在这里，眼前景象变了不少，可心里的那份温暖还在。',
].join('');

const uploadsRoot = path.join(__dirname, '..', 'uploads');
const DASHSCOPE_ASR_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';

function mockSegmentTranscript({ landmarkName = '', index = 0 } = {}) {
  const sample = SEGMENT_SAMPLES[Math.abs(Number(index) || 0) % SEGMENT_SAMPLES.length];
  const prefix = landmarkName ? `说到${landmarkName}，` : '';
  return {
    text: `${prefix}${sample}`,
    duration: 0,
    mock: true,
    provider: 'mock',
  };
}

function mockLongTranscript({ landmarkName = '' } = {}) {
  const prefix = landmarkName
    ? `关于${landmarkName}，我想好好讲讲。`
    : '我想好好讲讲这处地方。';

  return {
    text: `${prefix}${LONG_SAMPLE}`,
    duration: 0,
    mock: true,
    provider: 'mock',
  };
}

function hasTencentAsrCredentials() {
  return Boolean(config.tencent.secretId && config.tencent.secretKey);
}

function hasDashScopeAsrCredentials() {
  return Boolean(config.dashscope.apiKey);
}

function hasAsrCredentials() {
  return hasTencentAsrCredentials() || hasDashScopeAsrCredentials();
}

/**
 * 仅当显式 ALLOW_MOCK_ASR=true 时才返回固定模板。
 * 有密钥时一律走真实识别；无密钥时抛错，不再悄悄塞假文案。
 */
function shouldUseMockAsr() {
  return Boolean(config.features.allowMockAsr) && !hasAsrCredentials();
}

function getAsrProvider() {
  if (shouldUseMockAsr()) {
    return 'mock';
  }
  if (hasTencentAsrCredentials()) {
    return 'tencent';
  }
  if (hasDashScopeAsrCredentials()) {
    return 'dashscope';
  }
  return 'none';
}

function assertAsrReady() {
  if (shouldUseMockAsr()) {
    return;
  }
  if (hasAsrCredentials()) {
    return;
  }
  throw new Error(
    '未配置语音识别密钥。请在 server/.env 填写 DASHSCOPE_API_KEY（推荐，与润色/朗读共用），或填写 TENCENT_SECRET_ID / TENCENT_SECRET_KEY，然后重启后端'
  );
}

function resolveLocalAudioPath(audioUrl = '') {
  const value = String(audioUrl || '').trim();
  if (!value) {
    return '';
  }

  let pathname = value;
  try {
    if (/^https?:\/\//i.test(value)) {
      pathname = new URL(value).pathname;
    }
  } catch (error) {
    pathname = value;
  }

  const markers = [
    '/static/uploads/',
    '/uploads/',
  ];

  for (const marker of markers) {
    const index = pathname.indexOf(marker);
    if (index >= 0) {
      const relative = pathname.slice(index + marker.length);
      const absolutePath = path.join(uploadsRoot, relative);
      if (fs.existsSync(absolutePath)) {
        return absolutePath;
      }
    }
  }

  if (path.isAbsolute(value) && fs.existsSync(value)) {
    return value;
  }

  return '';
}

function detectVoiceFormat(filePath = '') {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'amr', 'silk'].includes(ext)) {
    return ext === 'm4a' ? 'm4a' : ext;
  }
  return 'mp3';
}

function detectAudioMime(filePath = '') {
  const format = detectVoiceFormat(filePath);
  const mimeMap = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    flac: 'audio/flac',
    amr: 'audio/amr',
  };
  return mimeMap[format] || 'audio/mpeg';
}

function sha256Hex(message) {
  return crypto.createHash('sha256').update(message).digest('hex');
}

function hmacSha256(key, message) {
  return crypto.createHmac('sha256', key).update(message).digest();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestTencentApi(action, payload, options = {}) {
  const secretId = config.tencent.secretId;
  const secretKey = config.tencent.secretKey;
  const region = config.tencent.region || 'ap-beijing';
  const host = 'asr.tencentcloudapi.com';
  const service = 'asr';
  const version = '2019-06-14';
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const payloadText = JSON.stringify(payload);

  const hashedRequestPayload = sha256Hex(payloadText);
  const canonicalHeaders = `content-type:application/json; charset=utf-8\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const canonicalRequest = [
    'POST',
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    hashedRequestPayload,
  ].join('\n');

  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(timestamp),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const secretDate = hmacSha256(`TC3${secretKey}`, date);
  const secretService = hmacSha256(secretDate, service);
  const secretSigning = hmacSha256(secretService, 'tc3_request');
  const signature = hmacSha256(secretSigning, stringToSign).toString('hex');

  const authorization = [
    'TC3-HMAC-SHA256',
    `Credential=${secretId}/${credentialScope},`,
    `SignedHeaders=${signedHeaders},`,
    `Signature=${signature}`,
  ].join(' ');

  const timeoutMs = Number(options.timeoutMs) || 20000;

  return new Promise((resolve, reject) => {
    const request = https.request({
      host,
      method: 'POST',
      path: '/',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Host: host,
        'X-TC-Action': action,
        'X-TC-Version': version,
        'X-TC-Timestamp': String(timestamp),
        'X-TC-Region': region,
        Authorization: authorization,
        'Content-Length': Buffer.byteLength(payloadText),
      },
      timeout: timeoutMs,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const bodyText = Buffer.concat(chunks).toString('utf8');
        let body;
        try {
          body = JSON.parse(bodyText);
        } catch (error) {
          reject(new Error('腾讯云 ASR 响应解析失败'));
          return;
        }

        if (body.Response && body.Response.Error) {
          const err = body.Response.Error;
          reject(new Error(err.Message || err.Code || '腾讯云 ASR 调用失败'));
          return;
        }

        resolve(body.Response || body);
      });
    });

    request.on('timeout', () => {
      request.destroy();
      reject(new Error('腾讯云 ASR 请求超时'));
    });
    request.on('error', (error) => {
      reject(new Error(error.message || '腾讯云 ASR 网络错误'));
    });
    request.write(payloadText);
    request.end();
  });
}

function extractDashScopeText(payload) {
  if (!payload || typeof payload !== 'object') {
    return '';
  }

  const output = payload.output || {};
  const choices = Array.isArray(output.choices) ? output.choices : [];
  if (choices.length) {
    const message = choices[0].message || {};
    const content = message.content;
    if (typeof content === 'string' && content.trim()) {
      return content.trim();
    }
    if (Array.isArray(content)) {
      const parts = content
        .map((item) => {
          if (typeof item === 'string') {
            return item;
          }
          if (item && typeof item.text === 'string') {
            return item.text;
          }
          return '';
        })
        .filter(Boolean);
      if (parts.length) {
        return parts.join('').trim();
      }
    }
  }

  if (typeof output.text === 'string' && output.text.trim()) {
    return output.text.trim();
  }

  if (output.output && output.output.sentence && output.output.sentence.text) {
    return String(output.output.sentence.text).trim();
  }

  return '';
}

async function recognizeWithDashScope(filePath, options = {}) {
  const buffer = fs.readFileSync(filePath);
  const maxBytes = 9 * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw new Error('录音文件过大（超过约 9MB），请缩短后再试');
  }

  const mime = detectAudioMime(filePath);
  const dataUri = `data:${mime};base64,${buffer.toString('base64')}`;
  const model = config.dashscope.asrModel || 'qwen3-asr-flash';

  let response;
  try {
    response = await axios.post(
      DASHSCOPE_ASR_ENDPOINT,
      {
        model,
        input: {
          messages: [
            {
              role: 'user',
              content: [
                {
                  audio: dataUri,
                },
              ],
            },
          ],
        },
        parameters: {
          asr_options: {
            enable_itn: true,
            language: 'zh',
          },
        },
      },
      {
        headers: {
          Authorization: `Bearer ${config.dashscope.apiKey}`,
          'Content-Type': 'application/json',
        },
        timeout: Number(options.timeoutMs) || 90000,
        validateStatus: () => true,
      }
    );
  } catch (error) {
    throw new Error(error.message || '百炼语音识别网络错误');
  }

  const body = response.data || {};
  if (response.status < 200 || response.status >= 300) {
    const message = (body.message || body.code || `HTTP ${response.status}`).toString();
    throw new Error(`百炼语音识别失败：${message}`);
  }

  if (body.code && String(body.code) !== '200' && body.code !== 200) {
    throw new Error(`百炼语音识别失败：${body.message || body.code}`);
  }

  const text = extractDashScopeText(body);
  if (!text) {
    throw new Error('识别结果为空，请再清楚说一遍后重试');
  }

  return {
    text,
    duration: Number(options.duration) || 0,
    mock: false,
    provider: 'dashscope',
    model,
  };
}

async function recognizeSentenceFromFile(filePath, options = {}) {
  const buffer = fs.readFileSync(filePath);
  const maxBytes = 3 * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw new Error('分句录音过长，请改用整段录音模式');
  }

  const voiceFormat = detectVoiceFormat(filePath);
  const response = await requestTencentApi('SentenceRecognition', {
    EngSerViceType: config.tencent.engineModel || '16k_zh',
    SourceType: 1,
    VoiceFormat: voiceFormat,
    Data: buffer.toString('base64'),
    DataLen: buffer.length,
    UsrAudioKey: `segment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  }, options);

  const text = String(response.Result || '').trim();
  if (!text) {
    throw new Error('识别结果为空，请再试一次');
  }

  return {
    text,
    duration: Number(options.duration) || 0,
    mock: false,
    provider: 'tencent',
  };
}

async function createLongRecTask(filePath) {
  const buffer = fs.readFileSync(filePath);
  const maxBytes = 5 * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw new Error('长录音文件过大，请缩短录音或稍后重试');
  }

  const voiceFormat = detectVoiceFormat(filePath);
  const response = await requestTencentApi('CreateRecTask', {
    EngineModelType: config.tencent.engineModel || '16k_zh',
    ChannelNum: 1,
    ResTextFormat: 0,
    SourceType: 1,
    VoiceFormat: voiceFormat,
    Data: buffer.toString('base64'),
    DataLen: buffer.length,
  }, { timeoutMs: 30000 });

  const taskId = response.Data && response.Data.TaskId;
  if (!taskId) {
    throw new Error('未能创建长录音识别任务');
  }

  return taskId;
}

async function pollLongRecTask(taskId, options = {}) {
  const timeoutMs = Number(options.timeoutMs) || 55000;
  const started = Date.now();
  let delay = 1200;

  while (Date.now() - started < timeoutMs) {
    const response = await requestTencentApi('DescribeTaskStatus', {
      TaskId: Number(taskId),
    }, { timeoutMs: 15000 });

    const data = response.Data || {};
    const status = Number(data.Status);

    // 0=等待 1=执行中 2=成功 3=失败
    if (status === 2) {
      const text = String(data.Result || '').trim();
      if (!text) {
        throw new Error('长录音识别结果为空');
      }
      return text;
    }

    if (status === 3) {
      throw new Error(data.ErrorMsg || '长录音识别失败');
    }

    await sleep(delay);
    delay = Math.min(delay + 400, 3000);
  }

  throw new Error('长录音识别超时，请稍后重试或先使用文字编辑');
}

async function recognizeRealFromFile(localPath, options = {}) {
  const provider = getAsrProvider();

  if (provider === 'tencent') {
    const duration = Number(options.duration) || 0;
    const preferLong = Boolean(options.preferLong)
      || duration > 55000
      || fs.statSync(localPath).size >= 1024 * 1024;

    if (!preferLong) {
      try {
        return await recognizeSentenceFromFile(localPath, options);
      } catch (error) {
        // 一句话识别失败时，再走长录音任务
      }
    }

    const taskId = await createLongRecTask(localPath);
    const text = await pollLongRecTask(taskId, { timeoutMs: 55000 });
    return {
      text,
      duration,
      mock: false,
      provider: 'tencent',
    };
  }

  if (provider === 'dashscope') {
    return recognizeWithDashScope(localPath, options);
  }

  throw new Error('未找到可用的语音识别服务');
}

async function transcribeSegment({ audioUrl = '', landmarkName = '', index = 0, duration = 0 } = {}) {
  assertAsrReady();

  if (shouldUseMockAsr()) {
    return mockSegmentTranscript({ landmarkName, index });
  }

  const localPath = resolveLocalAudioPath(audioUrl);
  if (!localPath) {
    throw new Error('找不到本地音频文件，请重新上传后再转写');
  }

  return recognizeRealFromFile(localPath, {
    duration,
    preferLong: false,
    timeoutMs: 60000,
  });
}

async function transcribeLong({ audioUrl = '', landmarkName = '', duration = 0 } = {}) {
  assertAsrReady();

  if (shouldUseMockAsr()) {
    return mockLongTranscript({ landmarkName });
  }

  const localPath = resolveLocalAudioPath(audioUrl);
  if (!localPath) {
    throw new Error('找不到本地音频文件，请重新上传后再转写');
  }

  return recognizeRealFromFile(localPath, {
    duration,
    preferLong: true,
    timeoutMs: 90000,
  });
}

module.exports = {
  mockSegmentTranscript,
  mockLongTranscript,
  hasTencentAsrCredentials,
  hasDashScopeAsrCredentials,
  hasAsrCredentials,
  shouldUseMockAsr,
  getAsrProvider,
  resolveLocalAudioPath,
  transcribeSegment,
  transcribeLong,
};
