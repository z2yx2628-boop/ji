const { db } = require('../config/db');
const {
  getOfficialAssistant,
  isOfficialUserId,
  buildAssistantReply,
  WELCOME_MESSAGE,
} = require('./official-assistant.service');

function getConversationForUser(conversationId, userId) {
  return db.prepare(`
    SELECT *
    FROM conversations
    WHERE id = ?
      AND (user1_id = ? OR user2_id = ?)
  `).get(conversationId, userId, userId) || null;
}

function insertMessage(conversationId, senderId, receiverId, content) {
  const text = String(content || '').trim();
  const result = db.prepare(`
    INSERT INTO messages (conversation_id, sender_id, receiver_id, content, msg_type, is_read)
    VALUES (?, ?, ?, ?, 'text', 0)
  `).run(conversationId, senderId, receiverId, text);

  const now = new Date().toISOString();
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
  if (!conv) {
    return null;
  }

  if (senderId === conv.user1_id) {
    db.prepare(`
      UPDATE conversations
      SET last_message = ?,
          last_message_time = ?,
          unread_count_user2 = unread_count_user2 + 1
      WHERE id = ?
    `).run(text, now, conversationId);
  } else {
    db.prepare(`
      UPDATE conversations
      SET last_message = ?,
          last_message_time = ?,
          unread_count_user1 = unread_count_user1 + 1
      WHERE id = ?
    `).run(text, now, conversationId);
  }

  return db.prepare(`
    SELECT
      id,
      sender_id AS senderId,
      receiver_id AS receiverId,
      content,
      msg_type AS msgType,
      is_read AS isRead,
      created_at AS createdAt
    FROM messages
    WHERE id = ?
  `).get(result.lastInsertRowid);
}

function ensureOfficialConversation(userId) {
  const official = getOfficialAssistant();
  if (Number(official.id) === Number(userId)) {
    return null;
  }

  const existing = db.prepare(`
    SELECT id
    FROM conversations
    WHERE (user1_id = ? AND user2_id = ?)
       OR (user1_id = ? AND user2_id = ?)
  `).get(userId, official.id, official.id, userId);

  if (existing) {
    const messageCount = db.prepare(`
      SELECT COUNT(1) AS c
      FROM messages
      WHERE conversation_id = ?
    `).get(existing.id);

    if (!messageCount || Number(messageCount.c) === 0) {
      insertMessage(existing.id, official.id, userId, WELCOME_MESSAGE);
    }
    return existing.id;
  }

  const user1Id = Math.min(userId, official.id);
  const user2Id = Math.max(userId, official.id);
  const result = db.prepare(`
    INSERT INTO conversations (user1_id, user2_id)
    VALUES (?, ?)
  `).run(user1Id, user2Id);

  const conversationId = Number(result.lastInsertRowid);
  insertMessage(conversationId, official.id, userId, WELCOME_MESSAGE);
  return conversationId;
}

function listConversations(userId) {
  ensureOfficialConversation(userId);
  const official = getOfficialAssistant();

  const list = db.prepare(`
    SELECT
      c.id,
      c.last_message AS lastMessage,
      c.last_message_time AS lastMessageTime,
      c.created_at AS createdAt,
      CASE
        WHEN c.user1_id = ? THEN c.unread_count_user1
        ELSE c.unread_count_user2
      END AS unreadCount,
      CASE
        WHEN c.user1_id = ? THEN c.user2_id
        ELSE c.user1_id
      END AS targetUserId,
      u.nick_name AS targetNickName,
      u.avatar_url AS targetAvatarUrl,
      u.openid AS targetOpenid
    FROM conversations c
    JOIN users u ON u.id = CASE
      WHEN c.user1_id = ? THEN c.user2_id
      ELSE c.user1_id
    END
    WHERE c.user1_id = ? OR c.user2_id = ?
    ORDER BY
      CASE WHEN c.last_message_time IS NULL OR c.last_message_time = '' THEN 0 ELSE 1 END DESC,
      c.last_message_time DESC,
      c.id DESC
  `).all(userId, userId, userId, userId, userId);

  const mapped = list.map((item) => ({
    id: item.id,
    lastMessage: item.lastMessage,
    lastMessageTime: item.lastMessageTime,
    createdAt: item.createdAt,
    unreadCount: item.unreadCount,
    targetUserId: item.targetUserId,
    targetNickName: item.targetNickName,
    targetAvatarUrl: item.targetAvatarUrl,
    isOfficial: Number(item.targetUserId) === Number(official.id),
  }));

  mapped.sort((a, b) => {
    if (a.isOfficial && !b.isOfficial) {
      return -1;
    }
    if (!a.isOfficial && b.isOfficial) {
      return 1;
    }
    return 0;
  });

  return mapped;
}

function createOrGetConversation(userId, targetUserId) {
  if (userId === targetUserId) {
    return { error: '不能和自己聊天' };
  }

  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId);
  if (!target) {
    return { error: '用户不存在', status: 404 };
  }

  if (isOfficialUserId(targetUserId)) {
    const conversationId = ensureOfficialConversation(userId);
    return { id: conversationId, created: false, isOfficial: true };
  }

  const existing = db.prepare(`
    SELECT id
    FROM conversations
    WHERE (user1_id = ? AND user2_id = ?)
       OR (user1_id = ? AND user2_id = ?)
  `).get(userId, targetUserId, targetUserId, userId);

  if (existing) {
    return { id: existing.id, created: false };
  }

  const user1Id = Math.min(userId, targetUserId);
  const user2Id = Math.max(userId, targetUserId);
  const result = db.prepare(`
    INSERT INTO conversations (user1_id, user2_id)
    VALUES (?, ?)
  `).run(user1Id, user2Id);

  return { id: Number(result.lastInsertRowid), created: true };
}

function listMessages(userId, conversationId, page = 1, size = 30) {
  const conv = getConversationForUser(conversationId, userId);
  if (!conv) {
    return { error: '会话不存在', status: 404 };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Number(size) || 30));
  const offset = (safePage - 1) * safeSize;

  const messages = db.prepare(`
    SELECT
      id,
      sender_id AS senderId,
      receiver_id AS receiverId,
      content,
      msg_type AS msgType,
      is_read AS isRead,
      created_at AS createdAt
    FROM messages
    WHERE conversation_id = ?
    ORDER BY created_at ASC, id ASC
    LIMIT ? OFFSET ?
  `).all(conversationId, safeSize, offset);

  const targetUserId = conv.user1_id === userId ? conv.user2_id : conv.user1_id;
  const targetUser = db.prepare(`
    SELECT id, nick_name AS nickName, avatar_url AS avatarUrl
    FROM users
    WHERE id = ?
  `).get(targetUserId) || null;

  return {
    list: messages.map((msg) => ({
      ...msg,
      isMine: msg.senderId === userId,
      isRead: !!msg.isRead,
    })),
    targetUser,
    isOfficial: isOfficialUserId(targetUserId),
    page: safePage,
    size: safeSize,
  };
}

function sendMessage(userId, conversationId, content) {
  const text = String(content || '').trim();
  if (!text) {
    return { error: '消息不能为空' };
  }
  if (text.length > 2000) {
    return { error: '消息最多 2000 字' };
  }

  const conv = getConversationForUser(conversationId, userId);
  if (!conv) {
    return { error: '会话不存在', status: 404 };
  }

  const receiverId = conv.user1_id === userId ? conv.user2_id : conv.user1_id;
  const newMsg = insertMessage(conversationId, userId, receiverId, text);
  if (!newMsg) {
    return { error: '发送失败', status: 500 };
  }

  let assistantReply = null;
  if (isOfficialUserId(receiverId)) {
    const replyText = buildAssistantReply(text);
    assistantReply = insertMessage(conversationId, receiverId, userId, replyText);
  }

  return {
    ...newMsg,
    isMine: true,
    isRead: false,
    assistantReply: assistantReply
      ? {
          ...assistantReply,
          isMine: false,
          isRead: false,
        }
      : null,
  };
}

function markConversationRead(userId, conversationId) {
  const conv = getConversationForUser(conversationId, userId);
  if (!conv) {
    return { error: '会话不存在', status: 404 };
  }

  db.prepare(`
    UPDATE messages
    SET is_read = 1
    WHERE conversation_id = ?
      AND receiver_id = ?
      AND is_read = 0
  `).run(conversationId, userId);

  if (userId === conv.user1_id) {
    db.prepare(`
      UPDATE conversations
      SET unread_count_user1 = 0
      WHERE id = ?
    `).run(conversationId);
  } else {
    db.prepare(`
      UPDATE conversations
      SET unread_count_user2 = 0
      WHERE id = ?
    `).run(conversationId);
  }

  return { ok: true };
}

function deleteConversation(userId, conversationId) {
  const conv = getConversationForUser(conversationId, userId);
  if (!conv) {
    return { error: '会话不存在', status: 404 };
  }

  const targetUserId = conv.user1_id === userId ? conv.user2_id : conv.user1_id;
  if (isOfficialUserId(targetUserId)) {
    return { error: '官方助手会话不可删除', status: 400 };
  }

  db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversationId);
  db.prepare('DELETE FROM conversations WHERE id = ?').run(conversationId);
  return { ok: true };
}

module.exports = {
  listConversations,
  createOrGetConversation,
  listMessages,
  sendMessage,
  markConversationRead,
  deleteConversation,
  ensureOfficialConversation,
};
