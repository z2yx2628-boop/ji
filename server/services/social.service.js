const { db } = require('../config/db');

function runInTransaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch (rollbackError) {
      // ignore
    }
    throw error;
  }
}

function refreshHotScore(memoryId) {
  db.prepare(`
    UPDATE memories
    SET hot_score = like_count + favorite_count * 2 + comment_count * 3,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(Number(memoryId));
}

function getPublishedMemory(memoryId) {
  return db.prepare(`
    SELECT id, user_id, like_count, favorite_count, comment_count
    FROM memories
    WHERE id = ?
      AND status = 'published'
  `).get(Number(memoryId));
}

function hasLiked(userId, memoryId) {
  return Boolean(db.prepare(`
    SELECT id FROM likes WHERE user_id = ? AND memory_id = ?
  `).get(userId, memoryId));
}

function hasFavorited(userId, memoryId) {
  return Boolean(db.prepare(`
    SELECT id FROM favorites WHERE user_id = ? AND memory_id = ?
  `).get(userId, memoryId));
}

function likeMemory(userId, memoryId) {
  const memory = getPublishedMemory(memoryId);
  if (!memory) {
    return { error: '记忆不存在', status: 404 };
  }
  if (hasLiked(userId, memoryId)) {
    return { error: '已点赞，不可重复操作' };
  }

  const likeCount = runInTransaction(() => {
    db.prepare('INSERT INTO likes (user_id, memory_id) VALUES (?, ?)').run(userId, memoryId);
    db.prepare(`
      UPDATE memories
      SET like_count = like_count + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(memoryId);
    refreshHotScore(memoryId);
    return db.prepare('SELECT like_count FROM memories WHERE id = ?').get(memoryId).like_count;
  });

  return { likeCount, liked: true };
}

function unlikeMemory(userId, memoryId) {
  if (!hasLiked(userId, memoryId)) {
    return { error: '尚未点赞，不可取消' };
  }

  const likeCount = runInTransaction(() => {
    db.prepare('DELETE FROM likes WHERE user_id = ? AND memory_id = ?').run(userId, memoryId);
    db.prepare(`
      UPDATE memories
      SET like_count = MAX(like_count - 1, 0),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(memoryId);
    refreshHotScore(memoryId);
    return db.prepare('SELECT like_count FROM memories WHERE id = ?').get(memoryId).like_count;
  });

  return { likeCount, liked: false };
}

function favoriteMemory(userId, memoryId) {
  const memory = getPublishedMemory(memoryId);
  if (!memory) {
    return { error: '记忆不存在', status: 404 };
  }
  if (hasFavorited(userId, memoryId)) {
    return { error: '已收藏，不可重复操作' };
  }

  const favoriteCount = runInTransaction(() => {
    db.prepare('INSERT INTO favorites (user_id, memory_id) VALUES (?, ?)').run(userId, memoryId);
    db.prepare(`
      UPDATE memories
      SET favorite_count = favorite_count + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(memoryId);
    refreshHotScore(memoryId);
    return db.prepare('SELECT favorite_count FROM memories WHERE id = ?').get(memoryId).favorite_count;
  });

  return { favoriteCount, favorited: true };
}

function unfavoriteMemory(userId, memoryId) {
  if (!hasFavorited(userId, memoryId)) {
    return { error: '尚未收藏，不可取消' };
  }

  const favoriteCount = runInTransaction(() => {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND memory_id = ?').run(userId, memoryId);
    db.prepare(`
      UPDATE memories
      SET favorite_count = MAX(favorite_count - 1, 0),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(memoryId);
    refreshHotScore(memoryId);
    return db.prepare('SELECT favorite_count FROM memories WHERE id = ?').get(memoryId).favorite_count;
  });

  return { favoriteCount, favorited: false };
}

function listFavorites(userId, page = 1, size = 20) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Number(size) || 20));
  const offset = (safePage - 1) * safeSize;

  const list = db.prepare(`
    SELECT
      m.id,
      m.user_id,
      m.landmark_id,
      m.landmark_name,
      m.decade,
      m.raw_text,
      m.polished_text,
      m.golden_quote,
      m.photo_url,
      m.poster_url,
      m.visibility,
      m.status,
      m.like_count,
      m.favorite_count,
      m.comment_count,
      m.created_at,
      u.nick_name AS user_nick_name,
      u.avatar_url AS user_avatar_url
    FROM favorites f
    JOIN memories m ON m.id = f.memory_id
    JOIN users u ON u.id = m.user_id
    WHERE f.user_id = ?
      AND m.status = 'published'
    ORDER BY f.created_at DESC
    LIMIT ? OFFSET ?
  `).all(userId, safeSize, offset);

  const total = db.prepare(`
    SELECT COUNT(*) AS total
    FROM favorites f
    JOIN memories m ON m.id = f.memory_id
    WHERE f.user_id = ?
      AND m.status = 'published'
  `).get(userId).total;

  return {
    list,
    total,
    page: safePage,
    size: safeSize,
    hasMore: offset + list.length < total,
  };
}

function followUser(userId, followeeId) {
  if (userId === followeeId) {
    return { error: '不能关注自己' };
  }

  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(followeeId);
  if (!target) {
    return { error: '用户不存在', status: 404 };
  }

  const existing = db.prepare(`
    SELECT id FROM follows WHERE follower_id = ? AND followee_id = ?
  `).get(userId, followeeId);
  if (existing) {
    return { error: '已关注，不可重复操作' };
  }

  db.prepare('INSERT INTO follows (follower_id, followee_id) VALUES (?, ?)').run(userId, followeeId);
  const followCount = db.prepare(`
    SELECT COUNT(*) AS count FROM follows WHERE follower_id = ?
  `).get(userId).count;

  return { followCount, following: true };
}

function unfollowUser(userId, followeeId) {
  const existing = db.prepare(`
    SELECT id FROM follows WHERE follower_id = ? AND followee_id = ?
  `).get(userId, followeeId);
  if (!existing) {
    return { error: '尚未关注，不可取消' };
  }

  db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(userId, followeeId);
  const followCount = db.prepare(`
    SELECT COUNT(*) AS count FROM follows WHERE follower_id = ?
  `).get(userId).count;

  return { followCount, following: false };
}

function createComment(userId, memoryId, content) {
  const text = String(content || '').trim();
  if (!text) {
    return { error: '评论内容不能为空' };
  }
  if (text.length > 200) {
    return { error: '评论内容不能超过 200 字' };
  }

  const memory = getPublishedMemory(memoryId);
  if (!memory) {
    return { error: '记忆不存在', status: 404 };
  }

  const user = db.prepare('SELECT nick_name, avatar_url FROM users WHERE id = ?').get(userId);
  const nickName = (user && user.nick_name) || '匿名用户';
  const avatarUrl = (user && user.avatar_url) || '';

  const commentId = runInTransaction(() => {
    const result = db.prepare(`
      INSERT INTO comments (user_id, memory_id, content, nick_name, avatar_url)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, memoryId, text, nickName, avatarUrl);

    db.prepare(`
      UPDATE memories
      SET comment_count = comment_count + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(memoryId);
    refreshHotScore(memoryId);

    return Number(result.lastInsertRowid);
  });

  return {
    commentId,
    comment: {
      id: commentId,
      userId,
      memoryId: Number(memoryId),
      content: text,
      nickName,
      avatarUrl,
      createTime: new Date().toISOString(),
    },
  };
}

function listComments(memoryId, page = 1, size = 20) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Number(size) || 20));
  const offset = (safePage - 1) * safeSize;

  const list = db.prepare(`
    SELECT
      id,
      user_id AS userId,
      memory_id AS memoryId,
      content,
      nick_name AS nickName,
      avatar_url AS avatarUrl,
      created_at AS createTime
    FROM comments
    WHERE memory_id = ?
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `).all(Number(memoryId), safeSize, offset);

  const total = db.prepare(`
    SELECT COUNT(*) AS total FROM comments WHERE memory_id = ?
  `).get(Number(memoryId)).total;

  return {
    list,
    total,
    page: safePage,
    size: safeSize,
    hasMore: offset + list.length < total,
  };
}

function deleteComment(userId, commentId) {
  const comment = db.prepare(`
    SELECT id, user_id, memory_id FROM comments WHERE id = ?
  `).get(Number(commentId));

  if (!comment) {
    return { error: '评论不存在', status: 404 };
  }

  const memory = db.prepare(`
    SELECT id, user_id FROM memories WHERE id = ?
  `).get(comment.memory_id);

  const isAuthor = comment.user_id === userId;
  const isMemoryOwner = memory && memory.user_id === userId;

  if (!isAuthor && !isMemoryOwner) {
    return { error: '无权删除该评论', status: 403 };
  }

  runInTransaction(() => {
    db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
    db.prepare(`
      UPDATE memories
      SET comment_count = MAX(comment_count - 1, 0),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(comment.memory_id);
    refreshHotScore(comment.memory_id);
  });

  return { commentId: Number(commentId) };
}

function getInteractionState(userId, memoryId) {
  if (!userId || !memoryId) {
    return { liked: false, favorited: false };
  }

  return {
    liked: hasLiked(userId, memoryId),
    favorited: hasFavorited(userId, memoryId),
  };
}

module.exports = {
  likeMemory,
  unlikeMemory,
  favoriteMemory,
  unfavoriteMemory,
  listFavorites,
  followUser,
  unfollowUser,
  createComment,
  listComments,
  deleteComment,
  getInteractionState,
};
