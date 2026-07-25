const { db } = require('../config/db');

const getUserByOpenid = db.prepare(`
  SELECT id, openid, nick_name, avatar_url, font_size, created_at, updated_at
  FROM users
  WHERE openid = ?
`);

const getUserById = db.prepare(`
  SELECT id, openid, nick_name, avatar_url, font_size, created_at, updated_at
  FROM users
  WHERE id = ?
`);

const insertUser = db.prepare(`
  INSERT INTO users (openid, nick_name, avatar_url, font_size)
  VALUES (?, ?, ?, ?)
`);

const updateUserTimestamp = db.prepare(`
  UPDATE users
  SET updated_at = CURRENT_TIMESTAMP
  WHERE id = ?
`);

const updateUserProfile = db.prepare(`
  UPDATE users
  SET nick_name = ?,
      avatar_url = ?,
      font_size = ?,
      updated_at = CURRENT_TIMESTAMP
  WHERE id = ?
`);

/**
 * Mock / 首次登录即注册：按 openid 查找或创建用户。
 */
function findOrCreateUser(openid, defaults = {}) {
  const existing = getUserByOpenid.get(openid);

  if (existing) {
    updateUserTimestamp.run(existing.id);
    return {
      user: getUserById.get(existing.id),
      isNew: false,
    };
  }

  const nickName = defaults.nick_name || '京城讲述人';
  const avatarUrl = defaults.avatar_url || '';
  const result = insertUser.run(openid, nickName, avatarUrl, 'normal');

  return {
    user: getUserById.get(result.lastInsertRowid),
    isNew: true,
  };
}

function createMockUser(openid = 'mock_openid_local_demo') {
  return findOrCreateUser(openid, {
    nick_name: '京城讲述人',
  }).user;
}

function getUser(userId) {
  return getUserById.get(userId) || null;
}

function updateUser(userId, patch = {}) {
  const current = getUserById.get(userId);
  if (!current) {
    return null;
  }

  const nickName = typeof patch.nick_name === 'string'
    ? patch.nick_name.trim().slice(0, 32)
    : current.nick_name;
  const avatarUrl = typeof patch.avatar_url === 'string'
    ? patch.avatar_url.trim().slice(0, 500)
    : current.avatar_url;
  const fontSize = typeof patch.font_size === 'string'
    && ['normal', 'large', 'xlarge'].includes(patch.font_size)
    ? patch.font_size
    : current.font_size;

  if (!nickName) {
    return null;
  }

  updateUserProfile.run(nickName, avatarUrl, fontSize, userId);
  return getUserById.get(userId);
}

module.exports = {
  createMockUser,
  findOrCreateUser,
  getUser,
  updateUser,
};
