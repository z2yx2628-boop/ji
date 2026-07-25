const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');
const {
  listFollowing,
  listRecommendations,
} = require('../services/users.service');
const { getOfficialAssistant } = require('../services/official-assistant.service');

async function usersRoutes(app) {
  app.get('/api/users/official-assistant', { preHandler: authenticate }, async () => {
    const assistant = getOfficialAssistant();
    return ok({
      id: assistant.id,
      nickName: assistant.nickName,
      avatarUrl: assistant.avatarUrl,
      bio: assistant.bio,
      occupation: assistant.occupation,
      isOfficial: true,
    });
  });

  app.get('/api/users/following', { preHandler: authenticate }, async (request) => {
    return ok(listFollowing(request.user.userId));
  });

  app.get('/api/users/recommendations', { preHandler: authenticate }, async (request, reply) => {
    const result = listRecommendations(request.user.userId);
    if (result.error) {
      return sendFail(reply, -1, result.error, result.status || 400);
    }
    return ok(result);
  });
}

module.exports = usersRoutes;
