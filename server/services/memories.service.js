const { db } = require('../config/db');
const { createMockUser } = require('./auth.service');

const insertMemory = db.prepare(`
  INSERT INTO memories (
    user_id,
    landmark_id,
    landmark_name,
    decade,
    raw_text,
    polished_text,
    golden_quote,
    photo_url,
    full_audio_url,
    poster_url,
    visibility,
    status,
    like_count,
    favorite_count,
    comment_count
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const getMemoryById = db.prepare(`
  SELECT
    m.*,
    u.nick_name AS user_nick_name,
    u.avatar_url AS user_avatar_url
  FROM memories m
  JOIN users u ON u.id = m.user_id
  WHERE m.id = ?
`);

const listAudioSegments = db.prepare(`
  SELECT
    id,
    memory_id,
    audio_url,
    transcript,
    duration,
    sort_order
  FROM audio_segments
  WHERE memory_id = ?
  ORDER BY sort_order ASC, id ASC
`);

const insertAudioSegment = db.prepare(`
  INSERT INTO audio_segments (
    memory_id,
    audio_url,
    transcript,
    duration,
    sort_order
  ) VALUES (?, ?, ?, ?, ?)
`);

const listMyMemories = db.prepare(`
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
    m.full_audio_url,
    m.visibility,
    m.status,
    m.like_count,
    m.favorite_count,
    m.comment_count,
    m.created_at,
    u.nick_name AS user_nick_name,
    u.avatar_url AS user_avatar_url
  FROM memories m
  JOIN users u ON u.id = m.user_id
  WHERE m.user_id = ?
    AND m.status != 'blocked'
  ORDER BY m.created_at DESC
  LIMIT ? OFFSET ?
`);

const countMyMemories = db.prepare(`
  SELECT COUNT(*) AS total
  FROM memories
  WHERE user_id = ?
    AND status != 'blocked'
`);

const incrementLikeCount = db.prepare(`
  UPDATE memories
  SET like_count = like_count + 1,
      updated_at = CURRENT_TIMESTAMP
  WHERE id = ?
    AND visibility = 'public'
    AND status = 'published'
`);

const PUBLIC_SELECT = `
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
    m.full_audio_url,
    m.visibility,
    m.status,
    m.like_count,
    m.favorite_count,
    m.comment_count,
    m.hot_score,
    m.created_at,
    u.nick_name AS user_nick_name,
    u.avatar_url AS user_avatar_url
  FROM memories m
  JOIN users u ON u.id = m.user_id
  WHERE m.visibility = 'public'
    AND m.status = 'published'
`;

function buildPublicFilters(filters = {}) {
  const where = [];
  const params = [];

  if (filters.landmarkId) {
    where.push('m.landmark_id = ?');
    params.push(String(filters.landmarkId));
  }

  if (filters.decade && filters.decade !== 'unknown') {
    where.push('m.decade = ?');
    params.push(String(filters.decade));
  }

  return {
    whereSql: where.length ? ` AND ${where.join(' AND ')}` : '',
    params,
  };
}

function createMemory(userId, payload) {
  const result = insertMemory.run(
    userId,
    payload.landmark_id,
    payload.landmark_name,
    payload.decade || 'unknown',
    payload.raw_text || '',
    payload.polished_text || payload.raw_text || '',
    payload.golden_quote || '',
    payload.photo_url || '',
    payload.full_audio_url || '',
    payload.poster_url || '',
    payload.visibility || 'private',
    payload.status || 'published',
    Number(payload.like_count) || 0,
    Number(payload.favorite_count) || 0,
    Number(payload.comment_count) || 0
  );

  const memoryId = result.lastInsertRowid;
  const segments = Array.isArray(payload.segments) ? payload.segments : [];

  // node:sqlite 无 db.transaction，顺序插入即可
  segments.forEach((segment, index) => {
    if (!segment) {
      return;
    }

    insertAudioSegment.run(
      memoryId,
      String(segment.audio_url || segment.audioUrl || ''),
      String(segment.transcript || segment.text || ''),
      Number(segment.duration) || 0,
      Number.isFinite(Number(segment.sort_order))
        ? Number(segment.sort_order)
        : index
    );
  });

  return getMemory(memoryId);
}

function getMemory(id) {
  const memory = getMemoryById.get(id);
  if (!memory) {
    return null;
  }

  const segments = listAudioSegments.all(id);
  return {
    ...memory,
    segments,
  };
}

function decorateMemory(item) {
  const text = item.polished_text || item.raw_text || '';
  const excerpt = text.length > 90 ? `${text.slice(0, 90)}…` : text;

  return {
    ...item,
    excerpt,
    golden_quote: item.golden_quote || '',
    like_count: Number(item.like_count) || 0,
    favorite_count: Number(item.favorite_count) || 0,
    comment_count: Number(item.comment_count) || 0,
  };
}

function getPublicMemories(page = 1, size = 10, filters = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Number(size) || 10));
  const offset = (safePage - 1) * safeSize;
  const sort = filters.sort === 'hot' ? 'hot' : 'latest';
  const { whereSql, params } = buildPublicFilters(filters);

  const orderSql = sort === 'hot'
    ? 'ORDER BY m.hot_score DESC, m.like_count DESC, m.favorite_count DESC, m.created_at DESC'
    : 'ORDER BY m.created_at DESC';

  const listSql = `
    ${PUBLIC_SELECT}
    ${whereSql}
    ${orderSql}
    LIMIT ? OFFSET ?
  `;
  const countSql = `
    SELECT COUNT(*) AS total
    FROM memories m
    WHERE m.visibility = 'public'
      AND m.status = 'published'
      ${whereSql}
  `;

  const list = db.prepare(listSql).all(...params, safeSize, offset).map(decorateMemory);
  const total = db.prepare(countSql).get(...params).total;

  return {
    list,
    total,
    page: safePage,
    size: safeSize,
    hasMore: offset + list.length < total,
    filters: {
      landmarkId: filters.landmarkId || '',
      decade: filters.decade || '',
      sort,
    },
  };
}

function getMyMemories(userId, page = 1, size = 20) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Number(size) || 20));
  const offset = (safePage - 1) * safeSize;
  const list = listMyMemories.all(userId, safeSize, offset).map(decorateMemory);
  const total = countMyMemories.get(userId).total;

  return {
    list,
    total,
    page: safePage,
    size: safeSize,
    hasMore: offset + list.length < total,
  };
}

function likeMemory(id) {
  const result = incrementLikeCount.run(Number(id));
  if (!result.changes) {
    return null;
  }
  return getMemory(Number(id));
}

function ensureDemoPublicMemories() {
  const user = createMockUser('mock_openid_square_demo');
  const demoCount = db.prepare(`
    SELECT COUNT(*) AS total
    FROM memories
    WHERE user_id = ?
      AND visibility = 'public'
      AND status = 'published'
  `).get(user.id).total;

  if (demoCount > 0) {
    return;
  }

  const samples = [
    {
      landmark_id: 'zhongguancun',
      landmark_name: '中关村',
      decade: '1980s',
      raw_text: '那时候电子一条街特别热闹，周末都去海淀书店逛逛，再看看电脑。',
      polished_text: '上世纪八十年代，中关村电子一条街热闹非凡。周末常去海淀书店转转，再看看那些新鲜的电脑，心里满是对未来的好奇。',
      like_count: 12,
    },
    {
      landmark_id: 'forbidden-city',
      landmark_name: '故宫',
      decade: '1970s',
      raw_text: '第一次去故宫是跟家里人一起，角楼特别好看，到现在还记得。',
      polished_text: '第一次走进故宫，是和家人同行。角楼在夕阳里格外好看，那一刻的惊喜，直到今天仍记得清楚。',
      like_count: 9,
    },
    {
      landmark_id: 'shichahai',
      landmark_name: '什刹海',
      decade: '1960s',
      raw_text: '夏天在银锭桥附近纳凉，湖风很凉快，邻居们都坐在一块儿聊天。',
      polished_text: '夏日傍晚，银锭桥边的湖风很凉快。邻居们坐在一起聊天，胡同里的烟火气至今难忘。',
      like_count: 7,
    },
  ];

  samples.forEach((sample) => {
    createMemory(user.id, {
      ...sample,
      photo_url: '',
      full_audio_url: '',
      poster_url: '',
      visibility: 'public',
      status: 'published',
    });
  });
}

ensureDemoPublicMemories();

module.exports = {
  createMemory,
  getMemory,
  getPublicMemories,
  getMyMemories,
  likeMemory,
};
