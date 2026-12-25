const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'chat.db');
const isPostgres = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());

let pgPool = null;
let sqliteDb = null;
let initPromise = null;

function nowUtc() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function toPgSql(sql) {
  let out = '';
  let paramIdx = 0;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      paramIdx += 1;
      out += `$${paramIdx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function shouldUsePgSsl(connStr) {
  if (/sslmode=disable/i.test(connStr)) return false;
  if (/localhost|127\.0\.0\.1/i.test(connStr)) return false;
  return true;
}

async function initPostgres() {
  const connStr = process.env.DATABASE_URL.trim();
  pgPool = new Pool({
    connectionString: connStr,
    ssl: shouldUsePgSsl(connStr) ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 15000,
    keepAlive: true,
  });
  pgPool.on('error', (err) => {
    console.error('PostgreSQL pool error:', err.message);
  });

  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin','member')),
      avatar_color TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      avatar_frame TEXT NOT NULL DEFAULT 'none',
      status_text TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id SERIAL PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('dm','group')),
      name TEXT,
      avatar_url TEXT NOT NULL DEFAULT '',
      theme_id TEXT NOT NULL DEFAULT 'default',
      wallpaper_url TEXT NOT NULL DEFAULT '',
      bg_effect TEXT NOT NULL DEFAULT 'none',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      updated_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE TABLE IF NOT EXISTS group_roles (
      id SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🏷️',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      member_role TEXT NOT NULL DEFAULT 'member' CHECK(member_role IN ('owner','member')),
      role_id INTEGER REFERENCES group_roles(id) ON DELETE SET NULL,
      nickname TEXT NOT NULL DEFAULT '',
      last_read_message_id INTEGER NOT NULL DEFAULT 0,
      cleared_before_message_id INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS hidden_friends (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      PRIMARY KEY (user_id, target_user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id SERIAL PRIMARY KEY,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE TABLE IF NOT EXISTS message_reactions (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      PRIMARY KEY (message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS polls (
      id SERIAL PRIMARY KEY,
      message_id INTEGER UNIQUE NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      allow_multiple INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE TABLE IF NOT EXISTS poll_votes (
      poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
      option_index INTEGER NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')),
      PRIMARY KEY (poll_id, option_index, user_id)
    );

    CREATE TABLE IF NOT EXISTS custom_stickers (
      id SERIAL PRIMARY KEY,
      label TEXT NOT NULL,
      image_url TEXT NOT NULL,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE TABLE IF NOT EXISTS stored_files (
      filename TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      data BYTEA NOT NULL,
      created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id, id);
    CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_polls_conv_id ON polls(conversation_id);
    CREATE INDEX IF NOT EXISTS idx_messages_expires ON messages(is_deleted, expires_at);
    CREATE INDEX IF NOT EXISTS idx_group_roles_conv ON group_roles(conversation_id);
  `);

  // Idempotent column migrations for existing PostgreSQL databases
  await pgPool.query(`
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE conversations ADD COLUMN IF NOT EXISTS bg_effect TEXT NOT NULL DEFAULT 'none';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_frame TEXT NOT NULL DEFAULT 'none';
    ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS role_id INTEGER REFERENCES group_roles(id) ON DELETE SET NULL;
    ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS cleared_before_message_id INTEGER NOT NULL DEFAULT 0;
  `);

  // Remove previously soft-deleted recalled messages so they leave no trace
  await pgPool.query(`
    UPDATE messages SET reply_to_id = NULL
    WHERE reply_to_id IN (SELECT id FROM messages WHERE is_deleted = 1 AND is_expired = 0);
    DELETE FROM messages WHERE is_deleted = 1 AND is_expired = 0;
  `);
}

function getSqliteTableColumns(tableName) {
  return new Set(sqliteDb.prepare(`PRAGMA table_info(${tableName})`).all().map((c) => c.name));
}

function runSqliteMigrations() {
  const userCols = getSqliteTableColumns('users');
  if (!userCols.has('avatar_url')) {
    sqliteDb.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''");
  }
  if (!userCols.has('avatar_frame')) {
    sqliteDb.exec("ALTER TABLE users ADD COLUMN avatar_frame TEXT NOT NULL DEFAULT 'none'");
  }

  const memberCols = getSqliteTableColumns('conversation_members');
  if (!memberCols.has('nickname')) {
    sqliteDb.exec("ALTER TABLE conversation_members ADD COLUMN nickname TEXT NOT NULL DEFAULT ''");
  }
  if (!memberCols.has('role_id')) {
    sqliteDb.exec('ALTER TABLE conversation_members ADD COLUMN role_id INTEGER');
  }
  if (!memberCols.has('cleared_before_message_id')) {
    sqliteDb.exec('ALTER TABLE conversation_members ADD COLUMN cleared_before_message_id INTEGER NOT NULL DEFAULT 0');
  }

  const convCols = getSqliteTableColumns('conversations');
  if (!convCols.has('avatar_url')) {
    sqliteDb.exec("ALTER TABLE conversations ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''");
  }
  if (!convCols.has('theme_id')) {
    sqliteDb.exec("ALTER TABLE conversations ADD COLUMN theme_id TEXT NOT NULL DEFAULT 'default'");
  }
  if (!convCols.has('wallpaper_url')) {
    sqliteDb.exec("ALTER TABLE conversations ADD COLUMN wallpaper_url TEXT NOT NULL DEFAULT ''");
  }
  if (!convCols.has('bg_effect')) {
    sqliteDb.exec("ALTER TABLE conversations ADD COLUMN bg_effect TEXT NOT NULL DEFAULT 'none'");
  }

  const reactCols = getSqliteTableColumns('message_reactions');
  if (reactCols.size > 0 && !reactCols.has('created_at')) {
    sqliteDb.exec("ALTER TABLE message_reactions ADD COLUMN created_at TEXT NOT NULL DEFAULT ''");
  }

  const msgMeta = sqliteDb
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'messages'")
    .get();
  const msgSql = msgMeta?.sql || '';
  if (msgSql && (!msgSql.includes("'audio'") || !msgSql.includes("'sticker'") || !msgSql.includes("'poll'"))) {
    const existingCols = getSqliteTableColumns('messages');
    const editedExpr = existingCols.has('edited_at') ? 'edited_at' : 'NULL';
    const isPinnedExpr = existingCols.has('is_pinned') ? 'is_pinned' : '0';
    const pinnedByExpr = existingCols.has('pinned_by') ? 'pinned_by' : 'NULL';
    const pinnedAtExpr = existingCols.has('pinned_at') ? 'pinned_at' : 'NULL';
    const ttlExpr = existingCols.has('ttl_seconds') ? 'ttl_seconds' : 'NULL';
    const expiresExpr = existingCols.has('expires_at') ? 'expires_at' : 'NULL';
    const isExpiredExpr = existingCols.has('is_expired') ? 'is_expired' : '0';

    sqliteDb.exec('PRAGMA foreign_keys = OFF;');
    sqliteDb.exec('BEGIN;');
    try {
      sqliteDb.exec(`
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
      sqliteDb.exec('COMMIT;');
    } catch (err) {
      sqliteDb.exec('ROLLBACK;');
      throw err;
    } finally {
      sqliteDb.exec('PRAGMA foreign_keys = ON;');
    }
  } else {
    const msgCols = getSqliteTableColumns('messages');
    if (!msgCols.has('edited_at')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN edited_at TEXT');
    }
    if (!msgCols.has('is_pinned')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0');
    }
    if (!msgCols.has('pinned_by')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN pinned_by INTEGER REFERENCES users(id) ON DELETE SET NULL');
    }
    if (!msgCols.has('pinned_at')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN pinned_at TEXT');
    }
    if (!msgCols.has('ttl_seconds')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN ttl_seconds INTEGER');
    }
    if (!msgCols.has('expires_at')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN expires_at TEXT');
    }
    if (!msgCols.has('is_expired')) {
      sqliteDb.exec('ALTER TABLE messages ADD COLUMN is_expired INTEGER NOT NULL DEFAULT 0');
    }
  }

  sqliteDb.exec('CREATE INDEX IF NOT EXISTS idx_messages_expires ON messages(is_deleted, expires_at)');
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS group_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🏷️',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_group_roles_conv ON group_roles(conversation_id);
    CREATE TABLE IF NOT EXISTS hidden_friends (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, target_user_id)
    );
  `);

  // Remove previously soft-deleted recalled messages so they leave no trace
  sqliteDb.exec(`
    UPDATE messages SET reply_to_id = NULL
    WHERE reply_to_id IN (SELECT id FROM messages WHERE is_deleted = 1 AND is_expired = 0);
    DELETE FROM messages WHERE is_deleted = 1 AND is_expired = 0;
  `);
}

function initSqlite() {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  sqliteDb = new DatabaseSync(DB_PATH);

  sqliteDb.exec(`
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
      avatar_frame TEXT NOT NULL DEFAULT 'none',
      status_text TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('dm','group')),
      name TEXT,
      avatar_url TEXT NOT NULL DEFAULT '',
      theme_id TEXT NOT NULL DEFAULT 'default',
      wallpaper_url TEXT NOT NULL DEFAULT '',
      bg_effect TEXT NOT NULL DEFAULT 'none',
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS group_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🏷️',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      member_role TEXT NOT NULL DEFAULT 'member' CHECK(member_role IN ('owner','member')),
      role_id INTEGER REFERENCES group_roles(id) ON DELETE SET NULL,
      nickname TEXT NOT NULL DEFAULT '',
      last_read_message_id INTEGER NOT NULL DEFAULT 0,
      cleared_before_message_id INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS hidden_friends (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, target_user_id)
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
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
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

    CREATE TABLE IF NOT EXISTS stored_files (
      filename TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id, id);
    CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_polls_conv_id ON polls(conversation_id);
  `);

  runSqliteMigrations();
}

async function initDb() {
  if (!initPromise) {
    initPromise = (async () => {
      if (isPostgres) {
        await initPostgres();
      } else {
        initSqlite();
      }
    })();
  }
  return initPromise;
}

async function closeDb() {
  initPromise = null;
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

function isTransientPgError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08006' ||
    code === '08003' ||
    /Connection terminated|ECONNRESET|socket hang up/i.test(msg)
  );
}

async function pgQueryWithRetry(sql, params = []) {
  try {
    return await pgPool.query(sql, params);
  } catch (err) {
    if (!isTransientPgError(err)) throw err;
    console.warn('Retrying transient PostgreSQL query error:', err.code || err.message);
    return pgPool.query(sql, params);
  }
}

async function queryGet(sql, params = []) {
  if (isPostgres) {
    const res = await pgQueryWithRetry(toPgSql(sql), params);
    return res.rows[0] || undefined;
  }
  return sqliteDb.prepare(sql).get(...params);
}

async function queryAll(sql, params = []) {
  if (isPostgres) {
    const res = await pgQueryWithRetry(toPgSql(sql), params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

async function queryRun(sql, params = []) {
  if (isPostgres) {
    const res = await pgQueryWithRetry(toPgSql(sql), params);
    return { changes: Number(res.rowCount || 0), lastInsertRowid: null };
  }
  const res = sqliteDb.prepare(sql).run(...params);
  return { changes: Number(res.changes || 0), lastInsertRowid: Number(res.lastInsertRowid) };
}

async function insertReturningId(sql, params = []) {
  if (isPostgres) {
    const pgSql = `${toPgSql(sql)} RETURNING id`;
    const res = await pgQueryWithRetry(pgSql, params);
    return Number(res.rows[0].id);
  }
  const res = sqliteDb.prepare(sql).run(...params);
  return Number(res.lastInsertRowid);
}

// ---------- File Storage ----------
async function saveStoredFile({ filename, originalName, mimeType, size, data }) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  await queryRun(
    'INSERT INTO stored_files (filename, original_name, mime_type, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [filename, originalName, mimeType, Number(size), buf, nowUtc()]
  );
}

async function getStoredFile(filename) {
  const row = await queryGet('SELECT * FROM stored_files WHERE filename = ?', [filename]);
  if (!row) return null;
  return {
    filename: row.filename,
    originalName: row.original_name,
    mimeType: row.mime_type,
    size: Number(row.size),
    data: Buffer.from(row.data),
    createdAt: row.created_at,
  };
}

// ---------- Domain Helpers ----------
function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url || '',
    avatarFrame: row.avatar_frame || 'none',
    statusText: row.status_text || '',
    isActive: Number(row.is_active) === 1,
    createdAt: row.created_at,
  };
}

async function getUserById(id) {
  return queryGet('SELECT * FROM users WHERE id = ?', [Number(id)]);
}

async function isConversationMember(conversationId, userId) {
  const row = await queryGet(
    'SELECT 1 AS ok FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    [Number(conversationId), Number(userId)]
  );
  return Boolean(row);
}

async function getConversationMemberIds(conversationId) {
  const rows = await queryAll(
    'SELECT user_id FROM conversation_members WHERE conversation_id = ?',
    [Number(conversationId)]
  );
  return rows.map((r) => Number(r.user_id));
}

async function getGroupRoles(conversationId) {
  const rows = await queryAll(
    `SELECT id, conversation_id, name, color, icon, created_by, created_at
     FROM group_roles
     WHERE conversation_id = ?
     ORDER BY id ASC`,
    [Number(conversationId)]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    conversationId: Number(r.conversation_id),
    name: r.name,
    color: r.color,
    icon: r.icon || '🏷️',
    createdBy: r.created_by !== null && r.created_by !== undefined ? Number(r.created_by) : null,
    createdAt: r.created_at,
  }));
}

async function getMemberContext(conversationId, userId) {
  const row = await queryGet(
    `SELECT cm.nickname, cm.role_id,
            gr.name AS role_name, gr.color AS role_color, gr.icon AS role_icon
     FROM conversation_members cm
     LEFT JOIN group_roles gr ON gr.id = cm.role_id
     WHERE cm.conversation_id = ? AND cm.user_id = ?`,
    [Number(conversationId), Number(userId)]
  );
  const groupRole =
    row && row.role_id && row.role_name
      ? {
          id: Number(row.role_id),
          name: row.role_name,
          color: row.role_color || '#0F766E',
          icon: row.role_icon || '🏷️',
        }
      : null;
  return {
    nickname: row?.nickname || '',
    groupRole,
  };
}

async function getMemberNickname(conversationId, userId) {
  const row = await queryGet(
    'SELECT nickname FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    [Number(conversationId), Number(userId)]
  );
  return row?.nickname || '';
}

async function getMessageReactions(messageId) {
  const rows = await queryAll(
    'SELECT emoji, user_id FROM message_reactions WHERE message_id = ? ORDER BY created_at ASC, emoji ASC',
    [Number(messageId)]
  );
  const grouped = new Map();
  for (const r of rows) {
    if (!grouped.has(r.emoji)) grouped.set(r.emoji, []);
    grouped.get(r.emoji).push(Number(r.user_id));
  }
  return Array.from(grouped.entries()).map(([emoji, userIds]) => ({
    emoji,
    count: userIds.length,
    userIds,
  }));
}

async function getPollByMessageId(messageId) {
  const poll = await queryGet('SELECT * FROM polls WHERE message_id = ?', [Number(messageId)]);
  if (!poll) return null;

  let optionTexts = [];
  try {
    optionTexts = JSON.parse(poll.options_json);
  } catch {
    optionTexts = [];
  }

  const votes = await queryAll(
    'SELECT option_index, user_id FROM poll_votes WHERE poll_id = ? ORDER BY created_at ASC',
    [Number(poll.id)]
  );

  const byOption = new Map();
  for (const v of votes) {
    const idx = Number(v.option_index);
    if (!byOption.has(idx)) byOption.set(idx, []);
    byOption.get(idx).push(Number(v.user_id));
  }

  const options = optionTexts.map((text, index) => {
    const userIds = byOption.get(index) || [];
    return { index, text, count: userIds.length, userIds };
  });

  const uniqueVoters = new Set(votes.map((v) => Number(v.user_id)));

  return {
    id: Number(poll.id),
    messageId: Number(poll.message_id),
    conversationId: Number(poll.conversation_id),
    question: poll.question,
    allowMultiple: Number(poll.allow_multiple) === 1,
    createdBy: Number(poll.created_by),
    options,
    totalVotes: votes.length,
    voterCount: uniqueVoters.size,
  };
}

async function formatMessage(msgRow) {
  if (!msgRow) return null;
  const sender = await getUserById(msgRow.sender_id);
  const memberCtx = await getMemberContext(msgRow.conversation_id, msgRow.sender_id);
  const nickname = memberCtx.nickname;

  let replyTo = null;
  if (msgRow.reply_to_id) {
    const replyRow = await queryGet(
      `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.msg_type, m.is_deleted, u.display_name
       FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
      [Number(msgRow.reply_to_id)]
    );
    if (replyRow) {
      const replyNick = await getMemberNickname(replyRow.conversation_id, replyRow.sender_id);
      replyTo = {
        id: Number(replyRow.id),
        senderName: replyNick || replyRow.display_name,
        content: Number(replyRow.is_deleted) === 1 ? 'Tin nhắn đã bị thu hồi' : replyRow.content,
        msgType: replyRow.msg_type,
        isDeleted: Number(replyRow.is_deleted) === 1,
      };
    }
  }

  const isDeleted = Number(msgRow.is_deleted) === 1;
  const effectiveName = sender ? nickname || sender.display_name : 'Người dùng';
  const msgId = Number(msgRow.id);

  return {
    id: msgId,
    conversationId: Number(msgRow.conversation_id),
    senderId: Number(msgRow.sender_id),
    sender: sender
      ? {
          id: Number(sender.id),
          username: sender.username,
          displayName: effectiveName,
          originalName: sender.display_name,
          nickname,
          avatarColor: sender.avatar_color,
          avatarUrl: sender.avatar_url || '',
          avatarFrame: sender.avatar_frame || 'none',
          groupRole: memberCtx.groupRole,
          role: sender.role,
        }
      : {
          id: Number(msgRow.sender_id),
          username: 'unknown',
          displayName: 'Người dùng',
          originalName: 'Người dùng',
          nickname: '',
          avatarColor: '#6E675F',
          avatarUrl: '',
          avatarFrame: 'none',
          groupRole: null,
          role: 'member',
        },
    content: isDeleted ? '' : msgRow.content,
    msgType: msgRow.msg_type,
    fileUrl: isDeleted ? null : msgRow.file_url,
    fileName: isDeleted ? null : msgRow.file_name,
    fileSize: isDeleted ? null : msgRow.file_size !== null ? Number(msgRow.file_size) : null,
    replyToId: msgRow.reply_to_id !== null && msgRow.reply_to_id !== undefined ? Number(msgRow.reply_to_id) : null,
    replyTo,
    isDeleted,
    editedAt: msgRow.edited_at || null,
    isPinned: !isDeleted && Number(msgRow.is_pinned) === 1,
    pinnedBy: msgRow.pinned_by !== null && msgRow.pinned_by !== undefined ? Number(msgRow.pinned_by) : null,
    pinnedAt: msgRow.pinned_at || null,
    ttlSeconds: msgRow.ttl_seconds !== null && msgRow.ttl_seconds !== undefined ? Number(msgRow.ttl_seconds) : null,
    expiresAt: isDeleted ? null : msgRow.expires_at || null,
    isExpired: Number(msgRow.is_expired) === 1,
    poll: !isDeleted && msgRow.msg_type === 'poll' ? await getPollByMessageId(msgId) : null,
    reactions: isDeleted ? [] : await getMessageReactions(msgId),
    createdAt: msgRow.created_at,
  };
}

async function getMemberClearedBeforeId(conversationId, userId) {
  const row = await queryGet(
    'SELECT cleared_before_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    [Number(conversationId), Number(userId)]
  );
  return Number(row?.cleared_before_message_id || 0);
}

async function cleanupOrphanStoredFile(fileUrl) {
  if (!fileUrl || !String(fileUrl).startsWith('/uploads/')) return false;
  const url = String(fileUrl);
  const inUseMsg = await queryGet('SELECT 1 AS ok FROM messages WHERE file_url = ? LIMIT 1', [url]);
  const inUseAvatar = await queryGet('SELECT 1 AS ok FROM users WHERE avatar_url = ? LIMIT 1', [url]);
  const inUseWallpaper = await queryGet('SELECT 1 AS ok FROM conversations WHERE wallpaper_url = ? LIMIT 1', [url]);
  const inUseGroupAvatar = await queryGet('SELECT 1 AS ok FROM conversations WHERE avatar_url = ? LIMIT 1', [url]);
  const inUseSticker = await queryGet('SELECT 1 AS ok FROM custom_stickers WHERE image_url = ? LIMIT 1', [url]);
  if (!inUseMsg && !inUseAvatar && !inUseWallpaper && !inUseGroupAvatar && !inUseSticker) {
    const fname = path.basename(url);
    await queryRun('DELETE FROM stored_files WHERE filename = ?', [fname]);
    return true;
  }
  return false;
}

async function cleanupAllOrphanStoredFiles({ dryRun = false } = {}) {
  const [msgRows, userRows, wpRows, avtRows, stickerRows, storedRows] = await Promise.all([
    queryAll("SELECT DISTINCT file_url AS url FROM messages WHERE file_url IS NOT NULL AND file_url != ''"),
    queryAll("SELECT DISTINCT avatar_url AS url FROM users WHERE avatar_url IS NOT NULL AND avatar_url != ''"),
    queryAll("SELECT DISTINCT wallpaper_url AS url FROM conversations WHERE wallpaper_url IS NOT NULL AND wallpaper_url != ''"),
    queryAll("SELECT DISTINCT avatar_url AS url FROM conversations WHERE avatar_url IS NOT NULL AND avatar_url != ''"),
    queryAll("SELECT DISTINCT image_url AS url FROM custom_stickers WHERE image_url IS NOT NULL AND image_url != ''"),
    queryAll('SELECT filename, size FROM stored_files'),
  ]);

  const referencedNames = new Set();
  for (const list of [msgRows, userRows, wpRows, avtRows, stickerRows]) {
    for (const r of list) {
      const url = String(r.url || '');
      if (url.startsWith('/uploads/')) {
        referencedNames.add(path.basename(url));
      }
    }
  }

  let totalBytes = 0;
  const orphans = [];
  let orphanBytes = 0;
  for (const f of storedRows) {
    const sz = Number(f.size || 0);
    totalBytes += sz;
    if (!referencedNames.has(f.filename)) {
      orphans.push(f.filename);
      orphanBytes += sz;
    }
  }

  if (!dryRun && orphans.length > 0) {
    for (const filename of orphans) {
      await queryRun('DELETE FROM stored_files WHERE filename = ?', [filename]);
    }
  }

  return {
    totalFiles: storedRows.length,
    totalBytes,
    orphanCount: orphans.length,
    orphanBytes,
    removedCount: dryRun ? 0 : orphans.length,
    freedBytes: dryRun ? 0 : orphanBytes,
  };
}

async function getPinnedMessages(conversationId, minMessageId = 0) {
  const rows = await queryAll(
    `SELECT * FROM messages
     WHERE conversation_id = ? AND id > ? AND is_pinned = 1 AND is_deleted = 0
     ORDER BY pinned_at DESC, id DESC
     LIMIT 20`,
    [Number(conversationId), Number(minMessageId || 0)]
  );
  return Promise.all(rows.map(formatMessage));
}

async function getConversationDetail(conversationId, viewerUserId) {
  const convId = Number(conversationId);
  const viewerId = Number(viewerUserId);
  const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
  if (!conv) return null;

  const roles = conv.type === 'group' ? await getGroupRoles(convId) : [];
  const roleMap = new Map(roles.map((r) => [r.id, { id: r.id, name: r.name, color: r.color, icon: r.icon }]));

  const memberRows = await queryAll(
    `SELECT u.id, u.username, u.display_name, u.role, u.avatar_color, u.avatar_url, u.avatar_frame, u.status_text, u.is_active,
            cm.member_role, cm.role_id, cm.nickname, cm.last_read_message_id, cm.cleared_before_message_id, cm.joined_at
     FROM conversation_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE cm.conversation_id = ?
     ORDER BY CASE cm.member_role WHEN 'owner' THEN 0 ELSE 1 END, LOWER(u.display_name) ASC`,
    [convId]
  );

  const members = memberRows.map((m) => ({
    id: Number(m.id),
    username: m.username,
    displayName: m.display_name,
    nickname: m.nickname || '',
    role: m.role,
    avatarColor: m.avatar_color,
    avatarUrl: m.avatar_url || '',
    avatarFrame: m.avatar_frame || 'none',
    groupRole: m.role_id ? roleMap.get(Number(m.role_id)) || null : null,
    statusText: m.status_text || '',
    isActive: Number(m.is_active) === 1,
    memberRole: m.member_role,
    lastReadMessageId: Number(m.last_read_message_id || 0),
    clearedBeforeMessageId: Number(m.cleared_before_message_id || 0),
    joinedAt: m.joined_at,
  }));

  const viewerMembership = members.find((m) => m.id === viewerId);
  const otherUser =
    conv.type === 'dm' ? members.find((m) => m.id !== viewerId) || members[0] || null : null;

  const clearedBeforeId = viewerMembership ? viewerMembership.clearedBeforeMessageId : 0;
  const lastMsgRow = await queryGet(
    'SELECT * FROM messages WHERE conversation_id = ? AND id > ? AND (is_deleted = 0 OR is_expired = 1) ORDER BY id DESC LIMIT 1',
    [convId, clearedBeforeId]
  );

  const lastReadId = viewerMembership ? viewerMembership.lastReadMessageId : 0;
  const unreadFloorId = Math.max(lastReadId, clearedBeforeId);
  const unreadRow = await queryGet(
    `SELECT COUNT(*) AS cnt FROM messages
     WHERE conversation_id = ? AND id > ? AND sender_id != ? AND msg_type != 'system' AND (is_deleted = 0 OR is_expired = 1)`,
    [convId, unreadFloorId, viewerId]
  );

  return {
    id: Number(conv.id),
    type: conv.type,
    name:
      conv.type === 'dm'
        ? otherUser
          ? otherUser.nickname || otherUser.displayName
          : 'Tin nhắn riêng'
        : conv.name,
    avatarUrl: conv.avatar_url || '',
    themeId: conv.theme_id || 'default',
    wallpaperUrl: conv.wallpaper_url || '',
    bgEffect: conv.bg_effect || 'none',
    createdBy: conv.created_by !== null && conv.created_by !== undefined ? Number(conv.created_by) : null,
    createdAt: conv.created_at,
    updatedAt: conv.updated_at,
    members,
    roles,
    otherUser,
    lastMessage: await formatMessage(lastMsgRow),
    pinnedMessages: await getPinnedMessages(convId, clearedBeforeId),
    unreadCount: Number(unreadRow?.cnt || 0),
    myMemberRole: viewerMembership ? viewerMembership.memberRole : null,
  };
}

async function getUserConversations(userId) {
  const rows = await queryAll(
    `SELECT c.id FROM conversations c
     JOIN conversation_members cm ON cm.conversation_id = c.id
     WHERE cm.user_id = ?
     ORDER BY c.updated_at DESC, c.id DESC`,
    [Number(userId)]
  );
  const details = await Promise.all(rows.map((r) => getConversationDetail(r.id, userId)));
  return details.filter(Boolean);
}

async function createSystemMessage(conversationId, senderId, content, msgType = 'system') {
  const convId = Number(conversationId);
  const ts = nowUtc();
  const messageId = await insertReturningId(
    'INSERT INTO messages (conversation_id, sender_id, content, msg_type, created_at) VALUES (?, ?, ?, ?, ?)',
    [convId, Number(senderId), content, msgType, ts]
  );
  await queryRun('UPDATE conversations SET updated_at = ? WHERE id = ?', [ts, convId]);
  const row = await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]);
  return formatMessage(row);
}

async function purgeExpiredMessages() {
  const now = nowUtc();
  const rows = await queryAll(
    `SELECT id, conversation_id, file_url FROM messages
     WHERE is_deleted = 0 AND expires_at IS NOT NULL AND expires_at <= ?`,
    [now]
  );
  if (rows.length === 0) return [];

  for (const r of rows) {
    const id = Number(r.id);
    await queryRun(
      `UPDATE messages
       SET is_deleted = 1, is_expired = 1, is_pinned = 0, pinned_at = NULL,
           content = '', file_url = NULL, file_name = NULL, file_size = NULL, expires_at = NULL
       WHERE id = ?`,
      [id]
    );
    await queryRun('DELETE FROM message_reactions WHERE message_id = ?', [id]);

    // Remove orphaned stored file if no avatar, wallpaper, sticker, or other message references it
    if (r.file_url) {
      await cleanupOrphanStoredFile(r.file_url);
    }
  }
  return rows.map((r) => ({ id: Number(r.id), conversationId: Number(r.conversation_id) }));
}

async function getCustomStickers() {
  const rows = await queryAll(
    `SELECT cs.id, cs.label, cs.image_url, cs.created_by, cs.created_at,
            u.display_name AS creator_name
     FROM custom_stickers cs
     JOIN users u ON u.id = cs.created_by
     ORDER BY cs.id DESC
     LIMIT 100`
  );
  return rows.map((r) => ({
    id: Number(r.id),
    label: r.label,
    imageUrl: r.image_url,
    createdBy: Number(r.created_by),
    creatorName: r.creator_name,
    createdAt: r.created_at,
  }));
}

module.exports = {
  DB_PATH,
  isPostgres,
  nowUtc,
  toPgSql,
  initDb,
  closeDb,
  queryGet,
  queryAll,
  queryRun,
  insertReturningId,
  saveStoredFile,
  getStoredFile,
  sanitizeUser,
  getUserById,
  isConversationMember,
  getConversationMemberIds,
  formatMessage,
  getMessageReactions,
  getPollByMessageId,
  getPinnedMessages,
  getMemberClearedBeforeId,
  cleanupOrphanStoredFile,
  cleanupAllOrphanStoredFiles,
  getConversationDetail,
  getUserConversations,
  createSystemMessage,
  purgeExpiredMessages,
  getCustomStickers,
  getGroupRoles,
};
