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
    avatar_url TEXT NOT NULL DEFAULT '',
    status_text TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('dm','group')),
    name TEXT,
    theme_id TEXT NOT NULL DEFAULT 'default',
    wallpaper_url TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    member_role TEXT NOT NULL DEFAULT 'member' CHECK(member_role IN ('owner','member')),
    nickname TEXT NOT NULL DEFAULT '',
    last_read_message_id INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (conversation_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id INTEGER NOT NULL REFERENCES users(id),
    content TEXT NOT NULL DEFAULT '',
    msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text','image','file','audio','sticker','poll','system','call')),
    file_url TEXT,
    file_name TEXT,
    file_size INTEGER,
    reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    edited_at TEXT,
    is_pinned INTEGER NOT NULL DEFAULT 0,
    pinned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    pinned_at TEXT,
    ttl_seconds INTEGER,
    expires_at TEXT,
    is_expired INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS message_reactions (
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id, emoji)
  );

  CREATE TABLE IF NOT EXISTS polls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER UNIQUE NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    options_json TEXT NOT NULL,
    allow_multiple INTEGER NOT NULL DEFAULT 0,
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    option_index INTEGER NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (poll_id, option_index, user_id)
  );

  CREATE TABLE IF NOT EXISTS custom_stickers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    image_url TEXT NOT NULL,
    created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id, id);
  CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members(user_id);
  CREATE INDEX IF NOT EXISTS idx_polls_conv_id ON polls(conversation_id);
`);

function getTableColumns(tableName) {
  return new Set(db.prepare(`PRAGMA table_info(${tableName})`).all().map((c) => c.name));
}

function runMigrations() {
  // users.avatar_url
  const userCols = getTableColumns('users');
  if (!userCols.has('avatar_url')) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''");
  }

  // conversation_members.nickname
  const memberCols = getTableColumns('conversation_members');
  if (!memberCols.has('nickname')) {
    db.exec("ALTER TABLE conversation_members ADD COLUMN nickname TEXT NOT NULL DEFAULT ''");
  }

  // conversations.theme_id & wallpaper_url
  const convCols = getTableColumns('conversations');
  if (!convCols.has('theme_id')) {
    db.exec("ALTER TABLE conversations ADD COLUMN theme_id TEXT NOT NULL DEFAULT 'default'");
  }
  if (!convCols.has('wallpaper_url')) {
    db.exec("ALTER TABLE conversations ADD COLUMN wallpaper_url TEXT NOT NULL DEFAULT ''");
  }

  // Rebuild messages table if legacy CHECK constraint lacks audio/sticker/poll
  const msgMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'messages'")
    .get();
  const msgSql = msgMeta?.sql || '';
  if (msgSql && (!msgSql.includes("'audio'") || !msgSql.includes("'sticker'") || !msgSql.includes("'poll'"))) {
    const existingCols = getTableColumns('messages');
    const editedExpr = existingCols.has('edited_at') ? 'edited_at' : 'NULL';
    const isPinnedExpr = existingCols.has('is_pinned') ? 'is_pinned' : '0';
    const pinnedByExpr = existingCols.has('pinned_by') ? 'pinned_by' : 'NULL';
    const pinnedAtExpr = existingCols.has('pinned_at') ? 'pinned_at' : 'NULL';
    const ttlExpr = existingCols.has('ttl_seconds') ? 'ttl_seconds' : 'NULL';
    const expiresExpr = existingCols.has('expires_at') ? 'expires_at' : 'NULL';
    const isExpiredExpr = existingCols.has('is_expired') ? 'is_expired' : '0';

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN;');
    try {
      db.exec(`
        DROP TABLE IF EXISTS messages_new;
        CREATE TABLE messages_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
          sender_id INTEGER NOT NULL REFERENCES users(id),
          content TEXT NOT NULL DEFAULT '',
          msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text','image','file','audio','sticker','poll','system','call')),
          file_url TEXT,
          file_name TEXT,
          file_size INTEGER,
          reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          edited_at TEXT,
          is_pinned INTEGER NOT NULL DEFAULT 0,
          pinned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          pinned_at TEXT,
          ttl_seconds INTEGER,
          expires_at TEXT,
          is_expired INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO messages_new (
          id, conversation_id, sender_id, content, msg_type,
          file_url, file_name, file_size, reply_to_id, is_deleted,
          edited_at, is_pinned, pinned_by, pinned_at,
          ttl_seconds, expires_at, is_expired, created_at
        )
        SELECT
          id, conversation_id, sender_id, content, msg_type,
          file_url, file_name, file_size, reply_to_id, is_deleted,
          ${editedExpr}, ${isPinnedExpr}, ${pinnedByExpr}, ${pinnedAtExpr},
          ${ttlExpr}, ${expiresExpr}, ${isExpiredExpr}, created_at
        FROM messages;
        DROP TABLE messages;
        ALTER TABLE messages_new RENAME TO messages;
        CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id, id);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } else {
    const msgCols = getTableColumns('messages');
    if (!msgCols.has('edited_at')) {
      db.exec('ALTER TABLE messages ADD COLUMN edited_at TEXT');
    }
    if (!msgCols.has('is_pinned')) {
      db.exec('ALTER TABLE messages ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0');
    }
    if (!msgCols.has('pinned_by')) {
      db.exec('ALTER TABLE messages ADD COLUMN pinned_by INTEGER REFERENCES users(id) ON DELETE SET NULL');
    }
    if (!msgCols.has('pinned_at')) {
      db.exec('ALTER TABLE messages ADD COLUMN pinned_at TEXT');
    }
    if (!msgCols.has('ttl_seconds')) {
      db.exec('ALTER TABLE messages ADD COLUMN ttl_seconds INTEGER');
    }
    if (!msgCols.has('expires_at')) {
      db.exec('ALTER TABLE messages ADD COLUMN expires_at TEXT');
    }
    if (!msgCols.has('is_expired')) {
      db.exec('ALTER TABLE messages ADD COLUMN is_expired INTEGER NOT NULL DEFAULT 0');
    }
  }

  db.exec('CREATE INDEX IF NOT EXISTS idx_messages_expires ON messages(is_deleted, expires_at)');
}

runMigrations();

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url || '',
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

function getMemberNickname(conversationId, userId) {
  const row = db
    .prepare('SELECT nickname FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(conversationId, userId);
  return row?.nickname || '';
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

function getPollByMessageId(messageId) {
  const poll = db.prepare('SELECT * FROM polls WHERE message_id = ?').get(messageId);
  if (!poll) return null;

  let optionTexts = [];
  try {
    optionTexts = JSON.parse(poll.options_json);
  } catch {
    optionTexts = [];
  }

  const votes = db
    .prepare('SELECT option_index, user_id FROM poll_votes WHERE poll_id = ? ORDER BY created_at ASC')
    .all(poll.id);

  const byOption = new Map();
  for (const v of votes) {
    if (!byOption.has(v.option_index)) byOption.set(v.option_index, []);
    byOption.get(v.option_index).push(v.user_id);
  }

  const options = optionTexts.map((text, index) => {
    const userIds = byOption.get(index) || [];
    return { index, text, count: userIds.length, userIds };
  });

  const uniqueVoters = new Set(votes.map((v) => v.user_id));

  return {
    id: poll.id,
    messageId: poll.message_id,
    conversationId: poll.conversation_id,
    question: poll.question,
    allowMultiple: poll.allow_multiple === 1,
    createdBy: poll.created_by,
    options,
    totalVotes: votes.length,
    voterCount: uniqueVoters.size,
  };
}

function formatMessage(msgRow) {
  if (!msgRow) return null;
  const sender = getUserById(msgRow.sender_id);
  const nickname = getMemberNickname(msgRow.conversation_id, msgRow.sender_id);

  let replyTo = null;
  if (msgRow.reply_to_id) {
    const replyRow = db
      .prepare(
        `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.msg_type, m.is_deleted, u.display_name
         FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`
      )
      .get(msgRow.reply_to_id);
    if (replyRow) {
      const replyNick = getMemberNickname(replyRow.conversation_id, replyRow.sender_id);
      replyTo = {
        id: replyRow.id,
        senderName: replyNick || replyRow.display_name,
        content: replyRow.is_deleted ? 'Tin nhắn đã bị thu hồi' : replyRow.content,
        msgType: replyRow.msg_type,
        isDeleted: replyRow.is_deleted === 1,
      };
    }
  }

  const isDeleted = msgRow.is_deleted === 1;
  const effectiveName = sender ? nickname || sender.display_name : 'Người dùng';

  return {
    id: msgRow.id,
    conversationId: msgRow.conversation_id,
    senderId: msgRow.sender_id,
    sender: sender
      ? {
          id: sender.id,
          username: sender.username,
          displayName: effectiveName,
          originalName: sender.display_name,
          nickname,
          avatarColor: sender.avatar_color,
          avatarUrl: sender.avatar_url || '',
          role: sender.role,
        }
      : {
          id: msgRow.sender_id,
          username: 'unknown',
          displayName: 'Người dùng',
          originalName: 'Người dùng',
          nickname: '',
          avatarColor: '#6E675F',
          avatarUrl: '',
          role: 'member',
        },
    content: isDeleted ? '' : msgRow.content,
    msgType: msgRow.msg_type,
    fileUrl: isDeleted ? null : msgRow.file_url,
    fileName: isDeleted ? null : msgRow.file_name,
    fileSize: isDeleted ? null : msgRow.file_size,
    replyToId: msgRow.reply_to_id,
    replyTo,
    isDeleted,
    editedAt: msgRow.edited_at || null,
    isPinned: !isDeleted && msgRow.is_pinned === 1,
    pinnedBy: msgRow.pinned_by || null,
    pinnedAt: msgRow.pinned_at || null,
    ttlSeconds: msgRow.ttl_seconds || null,
    expiresAt: isDeleted ? null : msgRow.expires_at || null,
    isExpired: msgRow.is_expired === 1,
    poll: !isDeleted && msgRow.msg_type === 'poll' ? getPollByMessageId(msgRow.id) : null,
    reactions: isDeleted ? [] : getMessageReactions(msgRow.id),
    createdAt: msgRow.created_at,
  };
}

function getPinnedMessages(conversationId) {
  const rows = db
    .prepare(
      `SELECT * FROM messages
       WHERE conversation_id = ? AND is_pinned = 1 AND is_deleted = 0
       ORDER BY pinned_at DESC, id DESC
       LIMIT 20`
    )
    .all(conversationId);
  return rows.map(formatMessage);
}

function getConversationDetail(conversationId, viewerUserId) {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId);
  if (!conv) return null;

  const memberRows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.avatar_color, u.avatar_url, u.status_text, u.is_active,
              cm.member_role, cm.nickname, cm.last_read_message_id, cm.joined_at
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
    nickname: m.nickname || '',
    role: m.role,
    avatarColor: m.avatar_color,
    avatarUrl: m.avatar_url || '',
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
    name: conv.type === 'dm' ? (otherUser ? otherUser.nickname || otherUser.displayName : 'Tin nhắn riêng') : conv.name,
    themeId: conv.theme_id || 'default',
    wallpaperUrl: conv.wallpaper_url || '',
    createdBy: conv.created_by,
    createdAt: conv.created_at,
    updatedAt: conv.updated_at,
    members,
    otherUser,
    lastMessage: formatMessage(lastMsgRow),
    pinnedMessages: getPinnedMessages(conversationId),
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

function purgeExpiredMessages() {
  const rows = db
    .prepare(
      `SELECT id, conversation_id FROM messages
       WHERE is_deleted = 0 AND expires_at IS NOT NULL AND expires_at <= datetime('now')`
    )
    .all();
  if (rows.length === 0) return [];

  const wipeMsg = db.prepare(
    `UPDATE messages
     SET is_deleted = 1, is_expired = 1, is_pinned = 0, pinned_at = NULL,
         content = '', file_url = NULL, file_name = NULL, file_size = NULL, expires_at = NULL
     WHERE id = ?`
  );
  const delReactions = db.prepare('DELETE FROM message_reactions WHERE message_id = ?');

  for (const r of rows) {
    wipeMsg.run(r.id);
    delReactions.run(r.id);
  }
  return rows.map((r) => ({ id: r.id, conversationId: r.conversation_id }));
}

function getCustomStickers() {
  const rows = db
    .prepare(
      `SELECT cs.id, cs.label, cs.image_url, cs.created_by, cs.created_at,
              u.display_name AS creator_name
       FROM custom_stickers cs
       JOIN users u ON u.id = cs.created_by
       ORDER BY cs.id DESC
       LIMIT 100`
    )
    .all();
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    imageUrl: r.image_url,
    createdBy: r.created_by,
    creatorName: r.creator_name,
    createdAt: r.created_at,
  }));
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
  getPollByMessageId,
  getPinnedMessages,
  getConversationDetail,
  getUserConversations,
  createSystemMessage,
  purgeExpiredMessages,
  getCustomStickers,
};
