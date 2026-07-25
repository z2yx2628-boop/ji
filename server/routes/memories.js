const { authenticate } = require('../middleware/auth');
const {
  createMemory,
  getMemory,
  getMyMemories,
  getAnthology,
  getPublicMemories,
  likeMemory,
  updateMemoryVisibility,
  deleteMemory,
} = require('../services/memories.service');
const { getInteractionState } = require('../services/social.service');
const { ok, sendFail } = require('../utils/response');

async function memoriesRoutes(app) {
  app.get('/api/memories', async (request) => {
    const query = request.query || {};
    const page = query.page || 1;
    const size = query.size || 10;
    const landmarkId = query.landmarkId || query.landmark_id || '';
    const decade = query.decade || '';
    const sort = query.sort === 'hot' ? 'hot' : 'latest';

    const result = getPublicMemories(page, size, {
      landmarkId: landmarkId ? String(landmarkId) : '',
      decade: decade ? String(decade) : '',
      sort,
    });

    let userId = null;
    try {
      await request.jwtVerify();
      userId = request.user.userId;
    } catch (error) {
      // 广场可匿名浏览
    }

    if (userId) {
      result.list = result.list.map((item) => {
        const state = getInteractionState(userId, item.id);
        return {
          ...item,
          liked: state.liked,
          favorited: state.favorited,
        };
      });
    }

    return ok(result);
  });

  app.get('/api/memories/my', {
    preHandler: authenticate,
  }, async (request) => {
    const { page = 1, size = 20 } = request.query || {};
    return ok(getMyMemories(request.user.userId, page, size));
  });

  app.get('/api/memories/anthology', {
    preHandler: authenticate,
  }, async (request) => {
    const groupBy = request.query && request.query.groupBy === 'landmark'
      ? 'landmark'
      : 'decade';
    return ok(getAnthology(request.user.userId, groupBy));
  });

  app.post('/api/memories/:id/like', async (request, reply) => {
    const memory = likeMemory(Number(request.params.id));

    if (!memory) {
      return sendFail(reply, -1, '记忆不存在或不可点赞', 404);
    }

    return ok({
      id: memory.id,
      like_count: Number(memory.like_count) || 0,
    });
  });

  app.get('/api/memories/:id', async (request, reply) => {
    const memory = getMemory(Number(request.params.id));

    if (!memory || memory.status === 'blocked') {
      return sendFail(reply, -1, '记忆不存在', 404);
    }

    let userId = null;
    try {
      await request.jwtVerify();
      userId = request.user.userId;
    } catch (error) {
      // 公开记忆允许未登录访问
    }

    if (memory.visibility === 'private') {
      if (!userId || userId !== memory.user_id) {
        return sendFail(reply, -5, '该记忆仅本人和家人可见', 403);
      }
    }

    const state = userId
      ? getInteractionState(userId, memory.id)
      : { liked: false, favorited: false };

    return ok({
      ...memory,
      liked: state.liked,
      favorited: state.favorited,
    });
  });

  app.patch('/api/memories/:id/visibility', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const memoryId = Number(request.params.id);
    if (!memoryId) {
      return sendFail(reply, -1, '缺少记忆 ID');
    }

    const body = request.body || {};
    const visibility = body.visibility === 'public' ? 'public' : 'private';
    const result = updateMemoryVisibility(request.user.userId, memoryId, visibility);

    if (result && result.error) {
      return sendFail(reply, result.status === 403 ? -3 : -1, result.error, result.status || 400);
    }

    return ok({
      id: result.id,
      visibility: result.visibility,
      memory: result,
    });
  });

  app.delete('/api/memories/:id', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const memoryId = Number(request.params.id);
    if (!memoryId) {
      return sendFail(reply, -1, '缺少记忆 ID');
    }

    const result = deleteMemory(request.user.userId, memoryId);
    if (result && result.error) {
      return sendFail(reply, result.status === 403 ? -3 : -1, result.error, result.status || 400);
    }

    return ok(result);
  });

  app.post('/api/memories', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};

    if (!body.landmark_id || !body.landmark_name) {
      return sendFail(reply, -1, '请先选择地标');
    }

    if (!body.raw_text && !body.polished_text) {
      return sendFail(reply, -1, '请先填写或整理口述内容');
    }

    const visibility = body.visibility === 'public' ? 'public' : 'private';
    const status = body.status === 'draft' ? 'draft' : 'published';

    const segments = Array.isArray(body.segments)
      ? body.segments.map((item, index) => ({
        audio_url: item.audio_url || item.audioUrl || '',
        transcript: item.transcript || item.text || '',
        duration: Number(item.duration) || 0,
        sort_order: Number.isFinite(Number(item.sort_order))
          ? Number(item.sort_order)
          : index,
      }))
      : [];

    const memory = createMemory(request.user.userId, {
      landmark_id: String(body.landmark_id),
      landmark_name: String(body.landmark_name),
      decade: body.decade || 'unknown',
      raw_text: String(body.raw_text || ''),
      polished_text: String(body.polished_text || body.raw_text || ''),
      golden_quote: String(body.golden_quote || ''),
      photo_url: body.photo_url || '',
      full_audio_url: body.full_audio_url || '',
      poster_url: body.poster_url || '',
      visibility,
      status,
      segments,
    });

    return ok(memory);
  });
}

module.exports = memoriesRoutes;
