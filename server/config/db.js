const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dataDirectory = path.join(__dirname, '..', 'data');
const databasePath = path.join(dataDirectory, 'memory.db');

fs.mkdirSync(dataDirectory, {
  recursive: true,
});

const db = new DatabaseSync(databasePath);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    openid TEXT NOT NULL UNIQUE,
    nick_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    font_size TEXT NOT NULL DEFAULT 'normal'
      CHECK (font_size IN ('normal', 'large', 'xlarge')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    landmark_id TEXT NOT NULL,
    landmark_name TEXT NOT NULL,
    decade TEXT NOT NULL DEFAULT 'unknown',
    raw_text TEXT NOT NULL DEFAULT '',
    polished_text TEXT NOT NULL DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    full_audio_url TEXT NOT NULL DEFAULT '',
    poster_url TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL DEFAULT 'private'
      CHECK (visibility IN ('private', 'public')),
    status TEXT NOT NULL DEFAULT 'draft'
      CHECK (status IN ('draft', 'published', 'blocked')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audio_segments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    memory_id INTEGER NOT NULL,
    audio_url TEXT NOT NULL DEFAULT '',
    transcript TEXT NOT NULL DEFAULT '',
    duration INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_memories_user
    ON memories(user_id);
  CREATE INDEX IF NOT EXISTS idx_memories_landmark
    ON memories(landmark_id);
  CREATE INDEX IF NOT EXISTS idx_memories_created
    ON memories(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_audio_segments_memory
    ON audio_segments(memory_id, sort_order);

  CREATE TABLE IF NOT EXISTS likes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    memory_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, memory_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    memory_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, memory_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    memory_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    nick_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS follows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    follower_id INTEGER NOT NULL,
    followee_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(follower_id, followee_id),
    FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (followee_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_likes_memory ON likes(memory_id);
  CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_comments_memory ON comments(memory_id, created_at DESC);
`);

(function ensureMemoryColumns() {
  const columns = db
    .prepare('PRAGMA table_info(memories)')
    .all()
    .map((column) => column.name);

  const addColumn = (name, sql) => {
    if (!columns.includes(name)) {
      db.exec(sql);
    }
  };

  addColumn('like_count', `
    ALTER TABLE memories
    ADD COLUMN like_count INTEGER NOT NULL DEFAULT 0
  `);
  addColumn('favorite_count', `
    ALTER TABLE memories
    ADD COLUMN favorite_count INTEGER NOT NULL DEFAULT 0
  `);
  addColumn('comment_count', `
    ALTER TABLE memories
    ADD COLUMN comment_count INTEGER NOT NULL DEFAULT 0
  `);
  addColumn('golden_quote', `
    ALTER TABLE memories
    ADD COLUMN golden_quote TEXT NOT NULL DEFAULT ''
  `);
  addColumn('hot_score', `
    ALTER TABLE memories
    ADD COLUMN hot_score INTEGER NOT NULL DEFAULT 0
  `);
})();

function checkDatabase() {
  const result = db.prepare('SELECT 1 AS ok').get();
  return result.ok === 1;
}

function getTableNames() {
  return db
    .prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name NOT LIKE 'sqlite_%'
      ORDER BY name
    `)
    .all()
    .map((row) => row.name);
}

function closeDatabase() {
  db.close();
}

module.exports = {
  db,
  databasePath,
  checkDatabase,
  getTableNames,
  closeDatabase,
};
