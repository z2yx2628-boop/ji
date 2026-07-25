const config = require('../config');
const { authenticate } = require('../middleware/auth');
const {
  createMockUser,
  findOrCreateUser,
  getUser,
  updateUser,
} = require('../services/auth.service');
const { ok, sendFail } = require('../utils/response');

async function authRoutes(app) {
  /**
   * 登录（首次登录即注册）
   * - MOCK_LOGIN=true：固定测试用户，本地演示
   * - MOCK_LOGIN=false：预留 wx.login code → code2session 结构
   */
  app.post('/api/auth/login', async (request, reply) => {
    const body = request.body || {};
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    if (config.features.mockLogin) {
      const user = createMockUser('mock_openid_local_demo');
      const token = app.jwt.sign({
        userId: user.id,
        openid: user.openid,
      });

      return ok({
        token,
        user,
        isNewUser: false,
      });
    }

    if (!code) {
      return sendFail(reply, -1, '缺少微信登录 code', 400);
    }

    // 真实微信登录预留：用 code 换 openid / session_key 后 findOrCreateUser
    // 需配置 WECHAT_APPID / WECHAT_SECRET，并调用 jscode2session
    void findOrCreateUser;
    return sendFail(
      reply,
      -2,
      '真实微信登录尚未接入：请配置小程序 AppID/AppSecret 并实现 code2session，或在 .env 设置 MOCK_LOGIN=true',
      501
    );
  });

  app.get('/api/users/me', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const user = getUser(request.user.userId);

    if (!user) {
      return sendFail(reply, -3, '用户不存在', 401);
    }

    return ok(user);
  });

  app.put('/api/users/me', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = request.body || {};
    const hasNick = typeof body.nick_name === 'string';
    const hasAvatar = typeof body.avatar_url === 'string';
    const hasFontSize = typeof body.font_size === 'string';
    const nickName = hasNick ? body.nick_name.trim() : '';

    if (!hasNick && !hasAvatar && !hasFontSize) {
      return sendFail(reply, -1, '没有可更新的资料', 400);
    }

    if (hasNick) {
      if (!nickName) {
        return sendFail(reply, -1, '昵称不能为空', 400);
      }
      if (nickName.length > 32) {
        return sendFail(reply, -1, '昵称最多 32 个字', 400);
      }
    }

    const fontSize = hasFontSize ? String(body.font_size).trim() : undefined;
    if (fontSize && !['normal', 'large', 'xlarge'].includes(fontSize)) {
      return sendFail(reply, -1, '字号参数无效', 400);
    }

    const user = updateUser(request.user.userId, {
      nick_name: hasNick ? nickName : undefined,
      avatar_url: hasAvatar ? body.avatar_url : undefined,
      font_size: fontSize,
    });

    if (!user) {
      return sendFail(reply, -3, '用户不存在', 401);
    }

    return ok(user);
  });
}

module.exports = authRoutes;
