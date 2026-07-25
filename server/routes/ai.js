const config = require('../config');
const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');
const {
  polishText,
  shouldUseMockLlm,
  buildPosterProfile,
  composeCollectionDiary,
} = require('../services/llm.service');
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
const {
  shouldUseMockImage,
  hasImageCredentials,
  generatePosterBackground,
} = require('../services/image.service');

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

  app.post('/api/ai/poster-profile', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    const text = String(body.rawText || body.polishedText || '').trim();
    const landmarkName = String(body.landmarkName || '').trim();

    if (!text) {
      return sendFail(reply, -1, '缺少讲述内容');
    }

    try {
      const result = await buildPosterProfile(text, landmarkName);
      return ok(result);
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, '海报个性化失败', 500);
    }
  });

  app.post('/api/ai/collection-diary', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    const memories = Array.isArray(body.memories) ? body.memories : [];
    if (!memories.length) {
      return sendFail(reply, -1, '请先选择合集记忆');
    }

    try {
      const result = await composeCollectionDiary({
        title: body.title || '',
        description: body.description || '',
        memories,
      });
      if (!result.diaryText) {
        return sendFail(reply, -1, result.message || '暂无可生成的日记内容');
      }
      return ok(result);
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, error.message || '日记生成失败', 500);
    }
  });

  app.post('/api/ai/poster-background', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    const text = String(body.rawText || body.polishedText || '').trim();
    const landmarkName = String(body.landmarkName || '').trim();

    if (!text && !landmarkName) {
      return sendFail(reply, -1, '缺少讲述内容或地标');
    }

    try {
      const result = await generatePosterBackground({
        rawText: text,
        landmarkName,
        decade: body.decade || '',
        goldenQuote: body.goldenQuote || '',
        moodTags: Array.isArray(body.moodTags) ? body.moodTags : [],
        size: body.size || '928*1664',
      });
      return ok(result);
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, error.message || 'AI 生图失败', 500);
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
    image: {
      hasCredentials: hasImageCredentials(),
      usingMock: shouldUseMockImage(),
      provider: shouldUseMockImage() ? 'mock' : 'dashscope',
      model: config.dashscope.imageModel || 'qwen-image-plus',
    },
  }));
}

module.exports = aiRoutes;
