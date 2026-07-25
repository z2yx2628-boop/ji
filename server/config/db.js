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

  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    cover_memory_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (cover_memory_id) REFERENCES memories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS collection_memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    collection_id INTEGER NOT NULL,
    memory_id INTEGER NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(collection_id, memory_id),
    FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_collections_user
    ON collections(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_collection_memories_collection
    ON collection_memories(collection_id, sort_order DESC, created_at DESC);

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user1_id INTEGER NOT NULL,
    user2_id INTEGER NOT NULL,
    last_message TEXT NOT NULL DEFAULT '',
    last_message_time TEXT,
    unread_count_user1 INTEGER NOT NULL DEFAULT 0,
    unread_count_user2 INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user1_id, user2_id),
    FOREIGN KEY (user1_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (user2_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    msg_type TEXT NOT NULL DEFAULT 'text',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_conversations_user1
    ON conversations(user1_id);
  CREATE INDEX IF NOT EXISTS idx_conversations_user2
    ON conversations(user2_id);
  CREATE INDEX IF NOT EXISTS idx_messages_conversation
    ON messages(conversation_id, created_at ASC);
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

(function ensureUserColumns() {
  const columns = db
    .prepare('PRAGMA table_info(users)')
    .all()
    .map((column) => column.name);

  const addColumn = (name, sql) => {
    if (!columns.includes(name)) {
      db.exec(sql);
    }
  };

  addColumn('bio', `
    ALTER TABLE users
    ADD COLUMN bio TEXT NOT NULL DEFAULT ''
  `);
  addColumn('occupation', `
    ALTER TABLE users
    ADD COLUMN occupation TEXT NOT NULL DEFAULT ''
  `);
  addColumn('location', `
    ALTER TABLE users
    ADD COLUMN location TEXT NOT NULL DEFAULT ''
  `);
  addColumn('landmark_preferences', `
    ALTER TABLE users
    ADD COLUMN landmark_preferences TEXT NOT NULL DEFAULT '[]'
  `);
})();

(function seedDemoContacts() {
  const demoUsers = [
    {
      openid: 'system_official_assistant',
      nick_name: '京忆城章官方助手',
      bio: '京忆城章官方客服助手，解答使用问题',
      occupation: '官方助手',
      location: '北京',
      landmark_preferences: '[]',
    },
    {
      openid: 'demo_openid_zhang',
      nick_name: '张教授',
      bio: '中关村与故宫的老北京故事',
      occupation: '退休教师',
      location: '海淀',
      landmark_preferences: '["中关村","故宫"]',
    },
    {
      openid: 'demo_openid_li',
      nick_name: '李老师',
      bio: '什刹海的夏天与冬天',
      occupation: '社区讲解员',
      location: '西城',
      landmark_preferences: '["什刹海","颐和园"]',
    },
    {
      openid: 'demo_openid_wang',
      nick_name: '王工',
      bio: '鸟巢开幕式那天的北京',
      occupation: '工程师',
      location: '朝阳',
      landmark_preferences: '["奥林匹克公园","天坛"]',
    },
    {
      openid: 'demo_openid_zhao',
      nick_name: '赵奶奶',
      bio: '前门大街的电车与同仁堂',
      occupation: '退休职工',
      location: '东城',
      landmark_preferences: '["前门大街","天坛"]',
    },
  ];

  const findUser = db.prepare('SELECT id FROM users WHERE openid = ?');
  const insertUser = db.prepare(`
    INSERT INTO users (
      openid, nick_name, avatar_url, font_size,
      bio, occupation, location, landmark_preferences
    ) VALUES (?, ?, '', 'normal', ?, ?, ?, ?)
  `);

  for (const user of demoUsers) {
    if (!findUser.get(user.openid)) {
      insertUser.run(
        user.openid,
        user.nick_name,
        user.bio,
        user.occupation,
        user.location,
        user.landmark_preferences
      );
    }
  }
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
