const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'chat.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin','member')),
    avatar_color TEXT NOT NULL,
    status_text TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('dm','group')),
    name TEXT,
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    member_role TEXT NOT NULL DEFAULT 'member' CHECK(member_role IN ('owner','member')),
    last_read_message_id INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (conversation_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id INTEGER NOT NULL REFERENCES users(id),
    content TEXT NOT NULL DEFAULT '',
    msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text','image','file','system','call')),
    file_url TEXT,
    file_name TEXT,
    file_size INTEGER,
    reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS message_reactions (
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id, emoji)
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id, id);
  CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members(user_id);
`);

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    avatarColor: row.avatar_color,
    statusText: row.status_text || '',
    isActive: row.is_active === 1,
    createdAt: row.created_at,
  };
}

function getUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

function ensureGeneralGroup(creatorId) {
  const existing = db
    .prepare("SELECT id FROM conversations WHERE type = 'group' AND name = 'Phòng Chung' ORDER BY id ASC LIMIT 1")
    .get();
  if (existing) return existing.id;

  const res = db
    .prepare("INSERT INTO conversations (type, name, created_by) VALUES ('group', 'Phòng Chung', ?)")
    .run(creatorId);
  return Number(res.lastInsertRowid);
}

function isConversationMember(conversationId, userId) {
  const row = db
    .prepare('SELECT 1 AS ok FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId);
  return Boolean(row);
}

function getConversationMemberIds(conversationId) {
  return db
    .prepare('SELECT user_id FROM conversation_members WHERE conversation_id = ?')
    .all(conversationId)
    .map((r) => r.user_id);
}

function getMessageReactions(messageId) {
  const rows = db
    .prepare('SELECT emoji, user_id FROM message_reactions WHERE message_id = ? ORDER BY rowid ASC')
    .all(messageId);
  const grouped = new Map();
  for (const r of rows) {
    if (!grouped.has(r.emoji)) {
      grouped.set(r.emoji, []);
    }
    grouped.get(r.emoji).push(r.user_id);
  }
  return Array.from(grouped.entries()).map(([emoji, userIds]) => ({
    emoji,
    count: userIds.length,
    userIds,
  }));
}

function formatMessage(msgRow) {
  if (!msgRow) return null;
  const sender = getUserById(msgRow.sender_id);
  let replyTo = null;
  if (msgRow.reply_to_id) {
    const replyRow = db
      .prepare('SELECT m.id, m.content, m.msg_type, m.is_deleted, u.display_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
      .get(msgRow.reply_to_id);
    if (replyRow) {
      replyTo = {
        id: replyRow.id,
        senderName: replyRow.display_name,
        content: replyRow.is_deleted ? 'Tin nhắn đã bị thu hồi' : replyRow.content,
        msgType: replyRow.msg_type,
        isDeleted: replyRow.is_deleted === 1,
      };
    }
  }

  return {
    id: msgRow.id,
    conversationId: msgRow.conversation_id,
    senderId: msgRow.sender_id,
    sender: sender
      ? {
          id: sender.id,
          username: sender.username,
          displayName: sender.display_name,
          avatarColor: sender.avatar_color,
          role: sender.role,
        }
      : {
          id: msgRow.sender_id,
          username: 'unknown',
          displayName: 'Người dùng',
          avatarColor: '#6E675F',
          role: 'member',
        },
    content: msgRow.is_deleted ? '' : msgRow.content,
    msgType: msgRow.msg_type,
    fileUrl: msgRow.is_deleted ? null : msgRow.file_url,
    fileName: msgRow.is_deleted ? null : msgRow.file_name,
    fileSize: msgRow.is_deleted ? null : msgRow.file_size,
    replyToId: msgRow.reply_to_id,
    replyTo,
    isDeleted: msgRow.is_deleted === 1,
    reactions: msgRow.is_deleted ? [] : getMessageReactions(msgRow.id),
    createdAt: msgRow.created_at,
  };
}

function getConversationDetail(conversationId, viewerUserId) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
  if (!conv) return null;

  const memberRows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.avatar_color, u.status_text, u.is_active,
              cm.member_role, cm.last_read_message_id, cm.joined_at
       FROM conversation_members cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.conversation_id = ?
       ORDER BY CASE cm.member_role WHEN 'owner' THEN 0 ELSE 1 END, u.display_name COLLATE NOCASE ASC`
    )
    .all(conversationId);

  const viewerMembership = memberRows.find((m) => m.id === viewerUserId);
  const members = memberRows.map((m) => ({
    id: m.id,
    username: m.username,
    displayName: m.display_name,
    role: m.role,
    avatarColor: m.avatar_color,
    statusText: m.status_text || '',
    isActive: m.is_active === 1,
    memberRole: m.member_role,
    lastReadMessageId: m.last_read_message_id,
    joinedAt: m.joined_at,
  }));

  const otherUser = conv.type === 'dm' ? members.find((m) => m.id !== viewerUserId) || members[0] || null : null;

  const lastMsgRow = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1')
    .get(conversationId);

  const lastReadId = viewerMembership ? viewerMembership.last_read_message_id : 0;
  const unreadRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM messages
       WHERE conversation_id = ? AND id > ? AND sender_id != ? AND msg_type != 'system'`
    )
    .get(conversationId, lastReadId, viewerUserId);

  return {
    id: conv.id,
    type: conv.type,
    name: conv.type === 'dm' ? (otherUser ? otherUser.displayName : 'Tin nhắn riêng') : conv.name,
    createdBy: conv.created_by,
    createdAt: conv.created_at,
    updatedAt: conv.updated_at,
    members,
    otherUser,
    lastMessage: formatMessage(lastMsgRow),
    unreadCount: unreadRow ? unreadRow.cnt : 0,
    myMemberRole: viewerMembership ? viewerMembership.member_role : null,
  };
}

function getUserConversations(userId) {
  const rows = db
    .prepare(
      `SELECT c.id FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE cm.user_id = ?
       ORDER BY c.updated_at DESC, c.id DESC`
    )
    .all(userId);
  return rows.map((r) => getConversationDetail(r.id, userId)).filter(Boolean);
}

function createSystemMessage(conversationId, senderId, content, msgType = 'system') {
  const res = db
    .prepare('INSERT INTO messages (conversation_id, sender_id, content, msg_type) VALUES (?, ?, ?, ?)')
    .run(conversationId, senderId, content, msgType);
  db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(conversationId);
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(res.lastInsertRowid));
  return formatMessage(row);
}

module.exports = {
  db,
  DB_PATH,
  sanitizeUser,
  getUserById,
  ensureGeneralGroup,
  isConversationMember,
  getConversationMemberIds,
  formatMessage,
  getMessageReactions,
  getConversationDetail,
  getUserConversations,
  createSystemMessage,
};
