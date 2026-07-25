const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');
const {
  createComment,
  listComments,
  deleteComment,
} = require('../services/social.service');

async function commentsRoutes(app) {
  app.post('/api/comments', { preHandler: authenticate }, async (request, reply) => {
    const body = request.body || {};
    const memoryId = Number(body.memoryId);
    const content = body.content;

    if (!memoryId) {
      return sendFail(reply, -1, '缺少参数 memoryId');
    }

    const result = createComment(request.user.userId, memoryId, content);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.get('/api/comments', async (request, reply) => {
    const { memoryId, page = 1, size = 20 } = request.query || {};
    if (!memoryId) {
      return sendFail(reply, -1, '缺少参数 memoryId');
    }
    return ok(listComments(memoryId, page, size));
  });

  app.delete('/api/comments/:id', { preHandler: authenticate }, async (request, reply) => {
    const commentId = Number(request.params.id);
    if (!commentId) {
      return sendFail(reply, -1, '缺少评论 ID');
    }

    const result = deleteComment(request.user.userId, commentId);
    if (result.error) {
      return sendFail(reply, result.status === 403 ? -3 : -1, result.error, result.status || 400);
    }
    return ok(result);
  });
}

module.exports = commentsRoutes;
