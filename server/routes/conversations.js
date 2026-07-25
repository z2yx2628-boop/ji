const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');
const {
  listConversations,
  createOrGetConversation,
  listMessages,
  sendMessage,
  markConversationRead,
  deleteConversation,
} = require('../services/conversation.service');

async function conversationRoutes(app) {
  app.get('/api/conversations', { preHandler: authenticate }, async (request) => {
    return ok({
      list: listConversations(request.user.userId),
    });
  });

  app.post('/api/conversations', { preHandler: authenticate }, async (request, reply) => {
    const targetUserId = Number((request.body || {}).targetUserId);
    if (!targetUserId) {
      return sendFail(reply, -1, '缺少参数 targetUserId');
    }

    const result = createOrGetConversation(request.user.userId, targetUserId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok({
      id: result.id,
      created: result.created,
      isOfficial: !!result.isOfficial,
    });
  });

  app.get('/api/conversations/:id/messages', { preHandler: authenticate }, async (request, reply) => {
    const conversationId = Number(request.params.id);
    if (!conversationId) {
      return sendFail(reply, -1, '会话 ID 无效');
    }

    const { page = 1, size = 30 } = request.query || {};
    const result = listMessages(request.user.userId, conversationId, page, size);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.post('/api/conversations/:id/messages', { preHandler: authenticate }, async (request, reply) => {
    const conversationId = Number(request.params.id);
    if (!conversationId) {
      return sendFail(reply, -1, '会话 ID 无效');
    }

    const content = (request.body || {}).content;
    const result = sendMessage(request.user.userId, conversationId, content);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });

  app.put('/api/conversations/:id/read', { preHandler: authenticate }, async (request, reply) => {
    const conversationId = Number(request.params.id);
    if (!conversationId) {
      return sendFail(reply, -1, '会话 ID 无效');
    }

    const result = markConversationRead(request.user.userId, conversationId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(null, '已读');
  });

  app.delete('/api/conversations/:id', { preHandler: authenticate }, async (request, reply) => {
    const conversationId = Number(request.params.id);
    if (!conversationId) {
      return sendFail(reply, -1, '会话 ID 无效');
    }

    const result = deleteConversation(request.user.userId, conversationId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(null, '会话已删除');
  });
}

module.exports = conversationRoutes;
