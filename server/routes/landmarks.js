const { getLandmarkById, listLandmarks } = require('../services/landmarks.service');
const { ok, sendFail } = require('../utils/response');

async function landmarksRoutes(app) {
  app.get('/api/landmarks', async () => ok(listLandmarks()));

  app.get('/api/landmarks/:id', async (request, reply) => {
    const landmark = getLandmarkById(request.params.id);

    if (!landmark) {
      return sendFail(reply, -1, '未找到该地标', 404);
    }

    return ok(landmark);
  });
}

module.exports = landmarksRoutes;
