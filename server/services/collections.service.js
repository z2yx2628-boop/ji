const { db } = require('../config/db');

function excerptOf(item) {
  const text = item.polished_text || item.raw_text || '';
  return text.length > 72 ? `${text.slice(0, 72)}…` : text;
}

function decorateMemoryRow(item) {
  return {
    ...item,
    excerpt: excerptOf(item),
    like_count: Number(item.like_count) || 0,
    favorite_count: Number(item.favorite_count) || 0,
    comment_count: Number(item.comment_count) || 0,
  };
}

function getOwnedCollection(userId, collectionId) {
  return db.prepare(`
    SELECT
      id,
      user_id AS userId,
      title,
      description,
      cover_memory_id AS coverMemoryId,
      created_at AS createTime,
      updated_at AS updateTime
    FROM collections
    WHERE id = ? AND user_id = ?
  `).get(Number(collectionId), Number(userId));
}

function listCollections(userId) {
  const rows = db.prepare(`
    SELECT
      c.id,
      c.user_id AS userId,
      c.title,
      c.description,
      c.cover_memory_id AS coverMemoryId,
      c.created_at AS createTime,
      c.updated_at AS updateTime,
      (
        SELECT COUNT(*)
        FROM collection_memories cm
        JOIN memories m ON m.id = cm.memory_id
        WHERE cm.collection_id = c.id
          AND m.status != 'blocked'
      ) AS memoryCount,
      (
        SELECT m.polished_text
        FROM collection_memories cm
        JOIN memories m ON m.id = cm.memory_id
        WHERE cm.collection_id = c.id
          AND m.status != 'blocked'
        ORDER BY cm.sort_order DESC, cm.created_at DESC
        LIMIT 1
      ) AS coverText,
      (
        SELECT m.landmark_name
        FROM collection_memories cm
        JOIN memories m ON m.id = cm.memory_id
        WHERE cm.collection_id = c.id
          AND m.status != 'blocked'
        ORDER BY cm.sort_order DESC, cm.created_at DESC
        LIMIT 1
      ) AS coverLandmark
    FROM collections c
    WHERE c.user_id = ?
    ORDER BY c.updated_at DESC, c.id DESC
  `).all(Number(userId));

  return rows.map((row) => ({
    ...row,
    memoryCount: Number(row.memoryCount) || 0,
    excerpt: excerptOf({
      polished_text: row.coverText || '',
      raw_text: '',
    }),
  }));
}

function createCollection(userId, payload = {}) {
  const title = String(payload.title || '').trim().slice(0, 40);
  const description = String(payload.description || '').trim().slice(0, 120);

  if (!title) {
    return { error: '请填写合集标题', status: 400 };
  }

  const result = db.prepare(`
    INSERT INTO collections (user_id, title, description)
    VALUES (?, ?, ?)
  `).run(Number(userId), title, description);

  return getCollectionDetail(userId, result.lastInsertRowid);
}

function updateCollection(userId, collectionId, payload = {}) {
  const current = getOwnedCollection(userId, collectionId);
  if (!current) {
    return { error: '合集不存在', status: 404 };
  }

  const title = payload.title !== undefined
    ? String(payload.title || '').trim().slice(0, 40)
    : current.title;
  const description = payload.description !== undefined
    ? String(payload.description || '').trim().slice(0, 120)
    : current.description;

  if (!title) {
    return { error: '请填写合集标题', status: 400 };
  }

  db.prepare(`
    UPDATE collections
    SET title = ?,
        description = ?,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND user_id = ?
  `).run(title, description, Number(collectionId), Number(userId));

  return getCollectionDetail(userId, collectionId);
}

function deleteCollection(userId, collectionId) {
  const current = getOwnedCollection(userId, collectionId);
  if (!current) {
    return { error: '合集不存在', status: 404 };
  }

  db.prepare(`
    DELETE FROM collections
    WHERE id = ? AND user_id = ?
  `).run(Number(collectionId), Number(userId));

  return { collectionId: Number(collectionId) };
}

function getCollectionDetail(userId, collectionId) {
  const collection = getOwnedCollection(userId, collectionId);
  if (!collection) {
    return { error: '合集不存在', status: 404 };
  }

  const memories = db.prepare(`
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
      m.visibility,
      m.status,
      m.like_count,
      m.favorite_count,
      m.comment_count,
      m.created_at,
      cm.created_at AS added_at
    FROM collection_memories cm
    JOIN memories m ON m.id = cm.memory_id
    WHERE cm.collection_id = ?
      AND m.user_id = ?
      AND m.status != 'blocked'
    ORDER BY cm.sort_order DESC, cm.created_at DESC, m.id DESC
  `).all(Number(collectionId), Number(userId)).map(decorateMemoryRow);

  return {
    ...collection,
    memoryCount: memories.length,
    memories,
  };
}

function addMemoriesToCollection(userId, collectionId, memoryIds = []) {
  const collection = getOwnedCollection(userId, collectionId);
  if (!collection) {
    return { error: '合集不存在', status: 404 };
  }

  const ids = Array.from(new Set(
    (Array.isArray(memoryIds) ? memoryIds : [])
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0)
  ));

  if (!ids.length) {
    return { error: '请先选择记忆', status: 400 };
  }

  const owned = db.prepare(`
    SELECT id FROM memories
    WHERE user_id = ?
      AND status != 'blocked'
      AND id IN (${ids.map(() => '?').join(',')})
  `).all(Number(userId), ...ids).map((row) => Number(row.id));

  if (!owned.length) {
    return { error: '只能添加自己的记忆', status: 403 };
  }

  const maxOrderRow = db.prepare(`
    SELECT COALESCE(MAX(sort_order), 0) AS maxOrder
    FROM collection_memories
    WHERE collection_id = ?
  `).get(Number(collectionId));
  let nextOrder = Number(maxOrderRow.maxOrder) || 0;

  const insert = db.prepare(`
    INSERT OR IGNORE INTO collection_memories (collection_id, memory_id, sort_order)
    VALUES (?, ?, ?)
  `);

  let added = 0;
  owned.forEach((memoryId) => {
    nextOrder += 1;
    const result = insert.run(Number(collectionId), memoryId, nextOrder);
    if (result.changes) {
      added += 1;
    }
  });

  if (!collection.coverMemoryId && owned[0]) {
    db.prepare(`
      UPDATE collections
      SET cover_memory_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(owned[0], Number(collectionId));
  } else {
    db.prepare(`
      UPDATE collections
      SET updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(Number(collectionId));
  }

  const detail = getCollectionDetail(userId, collectionId);
  return {
    ...detail,
    added,
  };
}

function removeMemoryFromCollection(userId, collectionId, memoryId) {
  const collection = getOwnedCollection(userId, collectionId);
  if (!collection) {
    return { error: '合集不存在', status: 404 };
  }

  const result = db.prepare(`
    DELETE FROM collection_memories
    WHERE collection_id = ? AND memory_id = ?
  `).run(Number(collectionId), Number(memoryId));

  if (!result.changes) {
    return { error: '该记忆不在合集中', status: 404 };
  }

  if (Number(collection.coverMemoryId) === Number(memoryId)) {
    const nextCover = db.prepare(`
      SELECT memory_id AS memoryId
      FROM collection_memories
      WHERE collection_id = ?
      ORDER BY sort_order DESC, created_at DESC
      LIMIT 1
    `).get(Number(collectionId));

    db.prepare(`
      UPDATE collections
      SET cover_memory_id = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(nextCover ? nextCover.memoryId : null, Number(collectionId));
  } else {
    db.prepare(`
      UPDATE collections
      SET updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(Number(collectionId));
  }

  return getCollectionDetail(userId, collectionId);
}

module.exports = {
  listCollections,
  createCollection,
  updateCollection,
  deleteCollection,
  getCollectionDetail,
  addMemoriesToCollection,
  removeMemoryFromCollection,
};
