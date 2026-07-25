const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');
const {
  likeMemory,
  unlikeMemory,
  favoriteMemory,
  unfavoriteMemory,
  listFavorites,
  followUser,
  unfollowUser,
} = require('../services/social.service');

async function socialRoutes(app) {
  app.post('/api/social/like', { preHandler: authenticate }, async (request, reply) => {
    const memoryId = Number((request.body || {}).memoryId);
    if (!memoryId) {
      return sendFail(reply, -1, '缺少参数 memoryId');
    }

    const result = likeMemory(request.user.userId, memoryId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.post('/api/social/unlike', { preHandler: authenticate }, async (request, reply) => {
    const memoryId = Number((request.body || {}).memoryId);
    if (!memoryId) {
      return sendFail(reply, -1, '缺少参数 memoryId');
    }

    const result = unlikeMemory(request.user.userId, memoryId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.post('/api/social/favorite', { preHandler: authenticate }, async (request, reply) => {
    const memoryId = Number((request.body || {}).memoryId);
    if (!memoryId) {
      return sendFail(reply, -1, '缺少参数 memoryId');
    }

    const result = favoriteMemory(request.user.userId, memoryId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.post('/api/social/unfavorite', { preHandler: authenticate }, async (request, reply) => {
    const memoryId = Number((request.body || {}).memoryId);
    if (!memoryId) {
      return sendFail(reply, -1, '缺少参数 memoryId');
    }

    const result = unfavoriteMemory(request.user.userId, memoryId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.get('/api/social/favorites', { preHandler: authenticate }, async (request) => {
    const { page = 1, size = 20 } = request.query || {};
    return ok(listFavorites(request.user.userId, page, size));
  });

  app.post('/api/social/follow', { preHandler: authenticate }, async (request, reply) => {
    const followeeId = Number((request.body || {}).followeeId);
    if (!followeeId) {
      return sendFail(reply, -1, '缺少参数 followeeId');
    }

    const result = followUser(request.user.userId, followeeId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.post('/api/social/unfollow', { preHandler: authenticate }, async (request, reply) => {
    const followeeId = Number((request.body || {}).followeeId);
    if (!followeeId) {
      return sendFail(reply, -1, '缺少参数 followeeId');
    }

    const result = unfollowUser(request.user.userId, followeeId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });
}

module.exports = socialRoutes;
