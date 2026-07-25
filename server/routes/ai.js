const config = require('../config');
const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');
const { polishText, shouldUseMockLlm } = require('../services/llm.service');
const {
  recognizeLandmark,
  hasBaiduCredentials,
} = require('../services/vision.service');
const {
  shouldUseMockAsr,
  hasTencentAsrCredentials,
  hasDashScopeAsrCredentials,
  hasAsrCredentials,
  getAsrProvider,
  transcribeSegment,
  transcribeLong,
} = require('../services/asr.service');
const {
  shouldUseMockTts,
  hasTtsCredentials,
  synthesizeSpeech,
} = require('../services/tts.service');

async function aiRoutes(app) {
  app.post('/api/ai/recognize-landmark', {
    preHandler: authenticate,
  }, async (request, reply) => {
    try {
      const file = await request.file();
      if (!file) {
        return sendFail(reply, -1, '请选择要上传的图片');
      }

      const buffer = await file.toBuffer();
      if (!buffer || buffer.length === 0) {
        return sendFail(reply, -1, '请选择要上传的图片');
      }

      const userId = request.user.userId;
      const result = await recognizeLandmark(buffer, userId);

      if (result.success) {
        return ok({
          landmarkId: result.landmarkId,
          landmarkName: result.landmarkName,
          confidence: result.confidence || 0.9,
          landmark: result.landmark || null,
          photoUrl: result.photoUrl || '',
          mock: Boolean(result.mock),
        });
      }

      return ok({
        fallback: true,
        photoUrl: result.photoUrl || '',
        mock: Boolean(result.mock),
      });
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, '识别服务异常', 500);
    }
  });

  app.post('/api/ai/llm-polish', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { rawText = '', landmarkName = '' } = request.body || {};
    const text = String(rawText).trim();

    if (!text) {
      return sendFail(reply, -1, '口述原文不能为空');
    }

    try {
      const result = await polishText(text, landmarkName);
      return ok({
        polishedText: result.polishedText,
        decade: result.decade || 'unknown',
        goldenQuote: result.goldenQuote || '',
        wordCount: result.wordCount || 0,
        mock: Boolean(result.mock),
      });
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, '文本润色失败', 500);
    }
  });

  app.post('/api/ai/asr-transcribe', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    if (!body.audioUrl) {
      return sendFail(reply, -1, '缺少音频地址');
    }

    try {
      const result = await transcribeSegment({
        audioUrl: body.audioUrl,
        landmarkName: body.landmarkName || '',
        index: body.index || 0,
        duration: Number(body.duration) || 0,
      });

      return ok({
        text: result.text,
        duration: Number(body.duration) || result.duration || 0,
        mock: Boolean(result.mock),
        provider: result.provider || (result.mock ? 'mock' : getAsrProvider()),
      });
    } catch (error) {
      request.log.error(error);
      const message = error.message || '语音转写失败';
      return sendFail(reply, -2, message, 502);
    }
  });

  app.post('/api/ai/asr-long-transcribe', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    if (!body.audioUrl) {
      return sendFail(reply, -1, '缺少音频地址');
    }

    try {
      const result = await transcribeLong({
        audioUrl: body.audioUrl,
        landmarkName: body.landmarkName || '',
        duration: Number(body.duration) || 0,
      });

      return ok({
        text: result.text,
        duration: Number(body.duration) || result.duration || 0,
        mock: Boolean(result.mock),
        provider: result.provider || (result.mock ? 'mock' : getAsrProvider()),
      });
    } catch (error) {
      request.log.error(error);
      const message = error.message || '长语音转写失败';
      return sendFail(reply, -2, message, 502);
    }
  });

  app.post('/api/ai/tts', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    const text = String(body.text || '').trim();
    if (!text) {
      return sendFail(reply, -1, '合成文本不能为空');
    }

    try {
      const result = await synthesizeSpeech({
        text,
        voice: body.voice || '',
        format: body.format || 'mp3',
      });

      if (result.mock) {
        return sendFail(reply, -2, result.message || '未配置千问 TTS 密钥', 501);
      }

      return ok({
        audioUrl: result.audioUrl,
        model: result.model,
        voice: result.voice,
        provider: result.provider,
        mock: false,
      });
    } catch (error) {
      request.log.error(error);
      return sendFail(
        reply,
        -2,
        error.message || '语音合成失败',
        502
      );
    }
  });

  app.get('/api/ai/asr-status', {
    preHandler: authenticate,
  }, async () => ok({
    mockAI: config.features.mockAI,
    llm: {
      usingMock: shouldUseMockLlm(),
      hasCredentials: Boolean(config.dashscope.apiKey),
      provider: shouldUseMockLlm() ? 'mock' : 'dashscope',
    },
    vision: {
      usingMock: config.features.mockAI || !hasBaiduCredentials(),
      hasCredentials: hasBaiduCredentials(),
      provider: (config.features.mockAI || !hasBaiduCredentials()) ? 'mock' : 'baidu',
    },
    asr: {
      hasCredentials: hasAsrCredentials(),
      hasTencent: hasTencentAsrCredentials(),
      hasDashScope: hasDashScopeAsrCredentials(),
      usingMock: shouldUseMockAsr(),
      allowMockAsr: Boolean(config.features.allowMockAsr),
      provider: getAsrProvider(),
      model: getAsrProvider() === 'dashscope'
        ? (config.dashscope.asrModel || 'qwen3-asr-flash')
        : (config.tencent.engineModel || '16k_zh'),
    },
    tts: {
      hasCredentials: hasTtsCredentials(),
      usingMock: shouldUseMockTts(),
      provider: shouldUseMockTts() ? 'mock' : 'dashscope',
      model: config.dashscope.ttsModel,
      voice: config.dashscope.ttsVoice,
    },
  }));
}

module.exports = aiRoutes;
