const { authenticate } = require('../middleware/auth');
const {
  listCollections,
  createCollection,
  updateCollection,
  deleteCollection,
  getCollectionDetail,
  addMemoriesToCollection,
  removeMemoryFromCollection,
} = require('../services/collections.service');
const { ok, sendFail } = require('../utils/response');

async function collectionsRoutes(app) {
  app.get('/api/collections', {
    preHandler: authenticate,
  }, async (request) => ok({
    list: listCollections(request.user.userId),
  }));

  app.post('/api/collections', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const result = createCollection(request.user.userId, request.body || {});
    if (result && result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.get('/api/collections/:id', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const result = getCollectionDetail(request.user.userId, request.params.id);
    if (result && result.error) {
      return sendFail(reply, -1, result.error, result.status || 404);
    }
    return ok(result);
  });

  app.put('/api/collections/:id', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const result = updateCollection(request.user.userId, request.params.id, request.body || {});
    if (result && result.error) {
      return sendFail(reply, result.status === 404 ? -1 : -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.delete('/api/collections/:id', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const result = deleteCollection(request.user.userId, request.params.id);
    if (result && result.error) {
      return sendFail(reply, -1, result.error, result.status || 404);
    }
    return ok(result);
  });

  app.post('/api/collections/:id/memories', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    const result = addMemoriesToCollection(
      request.user.userId,
      request.params.id,
      body.memoryIds || body.memory_ids || []
    );
    if (result && result.error) {
      return sendFail(reply, result.status === 403 ? -3 : -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.delete('/api/collections/:id/memories/:memoryId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const result = removeMemoryFromCollection(
      request.user.userId,
      request.params.id,
      request.params.memoryId
    );
    if (result && result.error) {
      return sendFail(reply, -1, result.error, result.status || 404);
    }
    return ok(result);
  });
}

module.exports = collectionsRoutes;
