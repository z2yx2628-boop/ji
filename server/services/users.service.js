const { db } = require('../config/db');
const { OFFICIAL_OPENID } = require('./official-assistant.service');

function parseJSON(value, fallback) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (error) {
    return fallback;
  }
}

function extractKeywords(text) {
  if (!text) {
    return [];
  }
  return [...new Set(
    String(text)
      .split(/[\s,，。、；：！？!?.]+/)
      .filter((word) => word.length >= 2)
  )];
}

function calcJaccard(arr1, arr2) {
  if (!arr1.length && !arr2.length) {
    return 0;
  }
  const set1 = new Set(arr1);
  const set2 = new Set(arr2);
  let intersection = 0;
  set1.forEach((item) => {
    if (set2.has(item)) {
      intersection += 1;
    }
  });
  const union = new Set([...arr1, ...arr2]).size;
  return union === 0 ? 0 : intersection / union;
}

function calcKeywordScore(keywords, text) {
  if (!keywords.length || !text) {
    return 0;
  }
  return keywords.filter((word) => text.includes(word)).length / keywords.length;
}

function getIntersection(arr1, arr2) {
  const set2 = new Set(arr2);
  return arr1.filter((item) => set2.has(item));
}

function getUserLandmarks(userId) {
  const prefs = db.prepare(`
    SELECT landmark_preferences
    FROM users
    WHERE id = ?
  `).get(userId);

  const fromProfile = parseJSON(prefs && prefs.landmark_preferences, []);
  if (fromProfile.length) {
    return fromProfile;
  }

  const rows = db.prepare(`
    SELECT DISTINCT landmark_name
    FROM memories
    WHERE user_id = ?
      AND status = 'published'
      AND landmark_name != ''
    LIMIT 20
  `).all(userId);

  return rows.map((row) => row.landmark_name);
}

function getCommonFollowsCount(userId1, userId2) {
  const result = db.prepare(`
    SELECT COUNT(*) AS cnt
    FROM follows f1
    INNER JOIN follows f2 ON f1.followee_id = f2.followee_id
    WHERE f1.follower_id = ?
      AND f2.follower_id = ?
  `).get(userId1, userId2);
  return result ? Number(result.cnt) : 0;
}

function listFollowing(userId) {
  const list = db.prepare(`
    SELECT
      u.id,
      u.nick_name AS nickName,
      u.avatar_url AS avatarUrl,
      u.bio,
      u.occupation,
      u.location,
      u.landmark_preferences AS landmarkPreferences,
      f.created_at AS followTime
    FROM follows f
    INNER JOIN users u ON u.id = f.followee_id
    WHERE f.follower_id = ?
    ORDER BY f.created_at DESC
  `).all(userId);

  return {
    list: list.map((item) => ({
      ...item,
      landmarkPreferences: parseJSON(item.landmarkPreferences, []),
    })),
    total: list.length,
  };
}

function listRecommendations(userId) {
  const currentUser = db.prepare(`
    SELECT id, bio, occupation, landmark_preferences
    FROM users
    WHERE id = ?
  `).get(userId);

  if (!currentUser) {
    return { error: '用户不存在', status: 404 };
  }

  const userLandmarks = getUserLandmarks(userId);
  const userKeywords = extractKeywords(
    [currentUser.bio, currentUser.occupation].filter(Boolean).join(' ')
  );

  const allUsers = db.prepare(`
    SELECT
      u.id,
      u.nick_name AS nickName,
      u.avatar_url AS avatarUrl,
      u.bio,
      u.occupation,
      u.location,
      u.landmark_preferences AS landmarkPreferences,
      CASE WHEN EXISTS (
        SELECT 1 FROM follows f
        WHERE f.follower_id = ? AND f.followee_id = u.id
      ) THEN 1 ELSE 0 END AS isFollowed
    FROM users u
    WHERE u.id != ?
      AND u.openid != ?
  `).all(userId, userId, OFFICIAL_OPENID);

  const scored = allUsers.map((user) => {
    const landmarks = parseJSON(user.landmarkPreferences, []).length
      ? parseJSON(user.landmarkPreferences, [])
      : getUserLandmarks(user.id);
    const jaccard = calcJaccard(userLandmarks, landmarks);
    const keywordScore = calcKeywordScore(
      userKeywords,
      [user.bio, user.occupation, user.nickName].filter(Boolean).join(' ')
    );
    const commonFollows = getCommonFollowsCount(userId, user.id);
    const score = jaccard * 0.4
      + keywordScore * 0.3
      + (Math.min(commonFollows, 5) / 5) * 0.3;

    return {
      id: user.id,
      nickName: user.nickName,
      avatarUrl: user.avatarUrl,
      bio: user.bio || '',
      occupation: user.occupation || '',
      location: user.location || '',
      isFollowed: user.isFollowed === 1,
      commonLandmarks: getIntersection(userLandmarks, landmarks).slice(0, 3),
      score: Math.round(score * 100) / 100,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.id - b.id;
  });

  const list = scored.slice(0, 20);
  return {
    list,
    total: list.length,
  };
}

module.exports = {
  listFollowing,
  listRecommendations,
};
