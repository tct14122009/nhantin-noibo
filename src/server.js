const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const bcrypt = require('bcryptjs');
const express = require('express');
const multer = require('multer');
const selfsigned = require('selfsigned');
const { Server } = require('socket.io');

const {
  db,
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
} = require('./db');
const { signToken, verifyToken, pickAvatarColor, requireAuth, requireAdmin } = require('./auth');
const { CallManager } = require('./callManager');
const { ActivityManager } = require('./activityManager');

const ROOT_DIR = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(ROOT_DIR, 'uploads');
const CERTS_DIR = path.join(ROOT_DIR, 'data', 'certs');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const USE_HTTPS = process.argv.includes('--https') || String(process.env.HTTPS).toLowerCase() === 'true';
const PORT = Number(process.env.PORT || (USE_HTTPS ? 3443 : 3000));

function getLocalIPv4Addresses() {
  const ips = [];
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  return Array.from(new Set(ips));
}

async function getOrCreateTlsCredentials() {
  fs.mkdirSync(CERTS_DIR, { recursive: true });
  const keyPath = path.join(CERTS_DIR, 'server.key');
  const certPath = path.join(CERTS_DIR, 'server.crt');

  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath),
    };
  }

  const lanIps = getLocalIPv4Addresses();
  const altNames = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' },
    ...lanIps.map((ip) => ({ type: 7, ip })),
  ];

  const attrs = [{ name: 'commonName', value: 'Tu Hop Local Chat' }];
  const generated = await selfsigned.generate(attrs, {
    days: 365,
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [
      {
        name: 'subjectAltName',
        altNames,
      },
    ],
  });

  const key = generated.private;
  const cert = generated.cert;
  fs.writeFileSync(keyPath, key);
  fs.writeFileSync(certPath, cert);
  return { key, cert };
}

// ---------- App Setup ----------
const app = express();
app.use(express.json({ limit: '2mb' }));

// Security headers for static & API responses
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Serve uploads safely (prevent stored XSS for html/svg/js/etc.)
const SAFE_INLINE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.avif']);
const SAFE_INLINE_AUDIO_EXTS = new Set(['.webm', '.ogg', '.mp3', '.m4a', '.wav', '.opus']);
app.use(
  '/uploads',
  (req, res, next) => {
    const ext = path.extname(req.path || '').toLowerCase();
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!SAFE_INLINE_IMAGE_EXTS.has(ext) && !SAFE_INLINE_AUDIO_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', 'attachment');
    }
    next();
  },
  express.static(UPLOADS_DIR)
);

app.use(express.static(PUBLIC_DIR));

// Multer config
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 12);
    const id = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
    cb(null, `${id}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});

function fixUtf8Filename(name) {
  const raw = String(name || 'tep-dinh-kem');
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    // Only use decoded if it doesn't introduce replacement chars
    if (decoded && !decoded.includes('\uFFFD') && raw.match(/[\u0080-\u00FF]/)) {
      return decoded;
    }
  } catch {
    // ignore
  }
  return raw;
}

// ---------- In-memory State & Feature Whitelists ----------
const ALLOWED_THEMES = {
  default: 'Ngọc Bích',
  terracotta: 'Hoàng Hôn',
  ocean: 'Biển Xanh',
  matcha: 'Trà Xanh',
  rose: 'Hoa Anh Đào',
  night: 'Đêm Cà Phê',
};
const ALLOWED_PATTERNS = new Set(['pattern:dots', 'pattern:grid', 'pattern:waves', 'pattern:cafe']);
const ALLOWED_TTL_SECONDS = new Set([10, 30, 60, 300]);

const onlineUsers = new Map(); // userId -> Set<socketId>
const captureAlertCooldowns = new Map(); // "userId:convId" -> timestampMs
const CAPTURE_COOLDOWN_MS = Number(process.env.CAPTURE_COOLDOWN_MS || 5000);
const callManager = new CallManager();
const activityManager = new ActivityManager();
let io = null;
let expireSweeperTimer = null;

function isValidWallpaperUrl(val) {
  if (typeof val !== 'string') return false;
  if (val === '') return true;
  if (ALLOWED_PATTERNS.has(val)) return true;
  return (
    val.startsWith('/uploads/') &&
    !val.includes('..') &&
    !val.includes('"') &&
    !val.includes("'") &&
    !val.includes('(') &&
    !val.includes(')')
  );
}

function sweepExpiredMessages() {
  try {
    const expired = purgeExpiredMessages();
    if (expired.length === 0) return;
    const touchedConvs = new Set();
    for (const item of expired) {
      touchedConvs.add(item.conversationId);
      if (io) {
        io.to(`conv:${item.conversationId}`).emit('message:expired', {
          conversationId: item.conversationId,
          messageId: item.id,
        });
      }
    }
    for (const cid of touchedConvs) {
      emitConversationUpdate(cid, 'conversation:updated');
    }
  } catch (err) {
    console.error('sweepExpiredMessages error:', err);
  }
}

function isUserOnline(userId) {
  const set = onlineUsers.get(Number(userId));
  return Boolean(set && set.size > 0);
}

function getOnlineUserIds() {
  return Array.from(onlineUsers.keys());
}

function enrichConversationForViewer(conv) {
  if (!conv) return null;
  const members = (conv.members || []).map((m) => ({
    ...m,
    online: isUserOnline(m.id),
  }));
  const otherUser = conv.otherUser
    ? { ...conv.otherUser, online: isUserOnline(conv.otherUser.id) }
    : null;
  return {
    ...conv,
    members,
    otherUser,
    activeCall: callManager.getCallSummary(conv.id),
    activities: activityManager.getRoomActivities(conv.id),
  };
}

function joinUserSocketsToRoom(userId, roomName) {
  if (!io) return;
  const sids = onlineUsers.get(Number(userId));
  if (!sids) return;
  for (const sid of sids) {
    const sock = io.sockets.sockets.get(sid);
    if (sock) sock.join(roomName);
  }
}

function removeUserSocketsFromRoom(userId, roomName) {
  if (!io) return;
  const sids = onlineUsers.get(Number(userId));
  if (!sids) return;
  for (const sid of sids) {
    const sock = io.sockets.sockets.get(sid);
    if (sock) sock.leave(roomName);
  }
}

function emitConversationUpdate(conversationId, eventName = 'conversation:updated') {
  if (!io) return;
  const memberIds = getConversationMemberIds(conversationId);
  for (const uid of memberIds) {
    const detail = enrichConversationForViewer(getConversationDetail(conversationId, uid));
    if (detail) {
      io.to(`user:${uid}`).emit(eventName, detail);
    }
  }
}

function broadcastPresence() {
  if (!io) return;
  io.emit('presence:update', { onlineUserIds: getOnlineUserIds() });
}

// ---------- REST API ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), https: USE_HTTPS });
});

// Auth: Register
app.post('/api/auth/register', (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const displayName = String(req.body?.displayName || '').trim();
    const password = String(req.body?.password || '');

    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
      return res.status(400).json({
        error: 'Tên đăng nhập phải từ 3–24 ký tự, chỉ gồm chữ, số, dấu . _ -',
      });
    }
    if (displayName.length < 1 || displayName.length > 40) {
      return res.status(400).json({
        error: 'Tên hiển thị phải từ 1–40 ký tự.',
      });
    }
    if (password.length < 6) {
      return res.status(400).json({
        error: 'Mật khẩu phải có ít nhất 6 ký tự.',
      });
    }

    const exists = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
      .get(username);
    if (exists) {
      return res.status(409).json({ error: 'Tên đăng nhập này đã được sử dụng.' });
    }

    const totalUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
    const role = totalUsers === 0 ? 'admin' : 'member';
    const passwordHash = bcrypt.hashSync(password, 10);
    const avatarColor = pickAvatarColor(totalUsers + username.length);

    const insertRes = db
      .prepare(
        'INSERT INTO users (username, display_name, password_hash, role, avatar_color) VALUES (?, ?, ?, ?, ?)'
      )
      .run(username, displayName, passwordHash, role, avatarColor);

    const userId = Number(insertRes.lastInsertRowid);
    const generalId = ensureGeneralGroup(userId);
    db.prepare(
      'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, member_role) VALUES (?, ?, ?)'
    ).run(generalId, userId, role === 'admin' ? 'owner' : 'member');

    const sysMsg = createSystemMessage(
      generalId,
      userId,
      `${displayName} đã tham gia Tụ Họp`,
      'system'
    );

    const userRow = getUserById(userId);
    const user = sanitizeUser(userRow);
    const token = signToken(user);

    if (io) {
      io.emit('user:registered', { ...user, online: false });
      io.to(`conv:${generalId}`).emit('message:new', sysMsg);
      emitConversationUpdate(generalId, 'conversation:updated');
    }

    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Không thể đăng ký tài khoản. Vui lòng thử lại.' });
  }
});

// Auth: Login
app.post('/api/auth/login', (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
    }

    const userRow = db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
      .get(username);
    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }
    if (userRow.is_active !== 1) {
      return res.status(403).json({ error: 'Tài khoản đã bị khóa bởi quản trị viên.' });
    }

    const user = sanitizeUser(userRow);
    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Không thể đăng nhập. Vui lòng thử lại.' });
  }
});

// Auth: Current user
app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Auth: Update profile
app.patch('/api/auth/profile', requireAuth, (req, res) => {
  try {
    const displayName =
      typeof req.body?.displayName === 'string'
        ? req.body.displayName.trim()
        : req.user.displayName;
    const statusText =
      typeof req.body?.statusText === 'string'
        ? req.body.statusText.trim().slice(0, 80)
        : req.user.statusText;
    const avatarColor =
      typeof req.body?.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.avatarColor)
        ? req.body.avatarColor
        : req.user.avatarColor;
    const avatarUrl =
      typeof req.body?.avatarUrl === 'string'
        ? req.body.avatarUrl === '' || req.body.avatarUrl.startsWith('/uploads/')
          ? req.body.avatarUrl
          : req.user.avatarUrl
        : req.user.avatarUrl;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (displayName.length < 1 || displayName.length > 40) {
      return res.status(400).json({ error: 'Tên hiển thị phải từ 1–40 ký tự.' });
    }

    if (newPassword) {
      if (!currentPassword || !bcrypt.compareSync(currentPassword, req.userRow.password_hash)) {
        return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
      }
      const newHash = bcrypt.hashSync(newPassword, 10);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user.id);
    }

    db.prepare(
      'UPDATE users SET display_name = ?, status_text = ?, avatar_color = ?, avatar_url = ? WHERE id = ?'
    ).run(displayName, statusText, avatarColor, avatarUrl, req.user.id);

    const updated = sanitizeUser(getUserById(req.user.id));
    if (io) {
      io.emit('user:updated', { ...updated, online: isUserOnline(updated.id) });
      const convIds = db
        .prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?')
        .all(updated.id)
        .map((r) => r.conversation_id);
      for (const cid of convIds) {
        emitConversationUpdate(cid, 'conversation:updated');
      }
    }

    res.json({ user: updated });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ.' });
  }
});

// Admin: List all users
app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*,
              (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id AND m.is_deleted = 0 AND m.msg_type != 'system') AS message_count,
              (SELECT COUNT(*) FROM conversation_members cm WHERE cm.user_id = u.id) AS conversation_count
       FROM users u
       ORDER BY CASE u.role WHEN 'admin' THEN 0 ELSE 1 END, u.created_at ASC`
    )
    .all();

  const users = rows.map((r) => ({
    ...sanitizeUser(r),
    online: isUserOnline(r.id),
    messageCount: r.message_count,
    conversationCount: r.conversation_count,
  }));
  res.json({ users });
});

// Admin: Update user
app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const targetId = Number(req.params.id);
  const targetRow = getUserById(targetId);
  if (!targetRow) {
    return res.status(404).json({ error: 'Không tìm thấy người dùng.' });
  }

  const nextRole =
    req.body?.role === 'admin' || req.body?.role === 'member' ? req.body.role : targetRow.role;
  const nextActive =
    typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : targetRow.is_active;
  const newPassword =
    typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0
      ? req.body.newPassword
      : null;

  // Prevent locking or demoting the last active admin
  if (targetRow.role === 'admin' && targetRow.is_active === 1 && (nextRole !== 'admin' || nextActive !== 1)) {
    const activeAdmins = db
      .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1")
      .get().cnt;
    if (activeAdmins <= 1) {
      return res.status(400).json({
        error: 'Không thể khóa hoặc hạ quyền quản trị viên hoạt động cuối cùng.',
      });
    }
  }

  if (newPassword && newPassword.length < 6) {
    return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
  }

  db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(
    nextRole,
    nextActive,
    targetId
  );

  if (newPassword) {
    const hash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, targetId);
  }

  const updated = sanitizeUser(getUserById(targetId));

  // If locked, kick all active sockets immediately
  if (nextActive === 0 && io) {
    const sids = onlineUsers.get(targetId);
    if (sids) {
      for (const sid of Array.from(sids)) {
        const sock = io.sockets.sockets.get(sid);
        if (sock) {
          sock.emit('auth:kicked', { reason: 'Tài khoản của bạn đã bị khóa bởi quản trị viên.' });
          sock.disconnect(true);
        }
      }
    }
  }

  if (io) {
    io.emit('user:updated', { ...updated, online: isUserOnline(targetId) });
  }

  res.json({ user: { ...updated, online: isUserOnline(targetId) } });
});

// Admin: Delete a conversation/group
app.delete('/api/admin/conversations/:id', requireAuth, requireAdmin, (req, res) => {
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  if (!conv) {
    return res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện.' });
  }

  const memberIds = getConversationMemberIds(convId);
  db.prepare('DELETE FROM conversations WHERE id = ?').run(convId);

  if (io) {
    for (const uid of memberIds) {
      removeUserSocketsFromRoom(uid, `conv:${convId}`);
      io.to(`user:${uid}`).emit('conversation:deleted', { conversationId: convId });
    }
  }

  res.json({ ok: true });
});

// Users list (active users)
app.get('/api/users', requireAuth, (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM users WHERE is_active = 1 ORDER BY display_name COLLATE NOCASE ASC')
    .all();
  const users = rows.map((r) => ({
    ...sanitizeUser(r),
    online: isUserOnline(r.id),
  }));
  res.json({ users });
});

// Conversations list
app.get('/api/conversations', requireAuth, (req, res) => {
  const list = getUserConversations(req.user.id).map(enrichConversationForViewer);
  res.json({ conversations: list });
});

// Create or get 1-1 DM
app.post('/api/conversations/dm', requireAuth, (req, res) => {
  const targetUserId = Number(req.body?.targetUserId);
  if (!targetUserId || targetUserId === req.user.id) {
    return res.status(400).json({ error: 'Người nhận không hợp lệ.' });
  }

  const targetUser = getUserById(targetUserId);
  if (!targetUser || targetUser.is_active !== 1) {
    return res.status(404).json({ error: 'Không tìm thấy người dùng này.' });
  }

  const existing = db
    .prepare(
      `SELECT c.id FROM conversations c
       JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
       JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
       WHERE c.type = 'dm'
       LIMIT 1`
    )
    .get(req.user.id, targetUserId);

  if (existing) {
    const conv = enrichConversationForViewer(getConversationDetail(existing.id, req.user.id));
    return res.json({ conversation: conv, existed: true });
  }

  const insertRes = db
    .prepare("INSERT INTO conversations (type, name, created_by) VALUES ('dm', NULL, ?)")
    .run(req.user.id);
  const convId = Number(insertRes.lastInsertRowid);

  db.prepare(
    "INSERT INTO conversation_members (conversation_id, user_id, member_role) VALUES (?, ?, 'member'), (?, ?, 'member')"
  ).run(convId, req.user.id, convId, targetUserId);

  joinUserSocketsToRoom(req.user.id, `conv:${convId}`);
  joinUserSocketsToRoom(targetUserId, `conv:${convId}`);
  emitConversationUpdate(convId, 'conversation:created');

  const conv = enrichConversationForViewer(getConversationDetail(convId, req.user.id));
  res.status(201).json({ conversation: conv, existed: false });
});

// Create Group
app.post('/api/conversations/group', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const rawMemberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];

  if (name.length < 1 || name.length > 60) {
    return res.status(400).json({ error: 'Tên nhóm phải từ 1–60 ký tự.' });
  }

  const validMemberIds = new Set();
  for (const id of rawMemberIds) {
    const uid = Number(id);
    if (!uid || uid === req.user.id) continue;
    const u = getUserById(uid);
    if (u && u.is_active === 1) validMemberIds.add(uid);
  }

  const insertRes = db
    .prepare("INSERT INTO conversations (type, name, created_by) VALUES ('group', ?, ?)")
    .run(name, req.user.id);
  const convId = Number(insertRes.lastInsertRowid);

  const insertMember = db.prepare(
    'INSERT INTO conversation_members (conversation_id, user_id, member_role) VALUES (?, ?, ?)'
  );
  insertMember.run(convId, req.user.id, 'owner');
  joinUserSocketsToRoom(req.user.id, `conv:${convId}`);

  for (const uid of validMemberIds) {
    insertMember.run(convId, uid, 'member');
    joinUserSocketsToRoom(uid, `conv:${convId}`);
  }

  createSystemMessage(convId, req.user.id, `${req.user.displayName} đã tạo nhóm "${name}"`, 'system');
  emitConversationUpdate(convId, 'conversation:created');

  const conv = enrichConversationForViewer(getConversationDetail(convId, req.user.id));
  res.status(201).json({ conversation: conv });
});

// Rename Group
app.patch('/api/conversations/:id', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  if (!conv || conv.type !== 'group') {
    return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
  }
  const membership = db
    .prepare('SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, req.user.id);
  const canEdit = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
  if (!canEdit) {
    return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới có thể đổi tên nhóm.' });
  }

  const name = String(req.body?.name || '').trim();
  if (name.length < 1 || name.length > 60) {
    return res.status(400).json({ error: 'Tên nhóm phải từ 1–60 ký tự.' });
  }

  db.prepare("UPDATE conversations SET name = ?, updated_at = datetime('now') WHERE id = ?").run(
    name,
    convId
  );
  const sysMsg = createSystemMessage(
    convId,
    req.user.id,
    `${req.user.displayName} đã đổi tên nhóm thành "${name}"`,
    'system'
  );
  if (io) {
    io.to(`conv:${convId}`).emit('message:new', sysMsg);
  }
  emitConversationUpdate(convId, 'conversation:updated');

  res.json({ conversation: enrichConversationForViewer(getConversationDetail(convId, req.user.id)) });
});

// Add members to Group
app.post('/api/conversations/:id/members', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  if (!conv || conv.type !== 'group') {
    return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
  }
  const membership = db
    .prepare('SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, req.user.id);
  const canManage = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
  if (!canManage) {
    return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới được thêm thành viên.' });
  }

  const ids = Array.isArray(req.body?.memberIds)
    ? req.body.memberIds
    : req.body?.userId
      ? [req.body.userId]
      : [];

  const addedNames = [];
  const insertMember = db.prepare(
    "INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, member_role) VALUES (?, ?, 'member')"
  );

  for (const rawId of ids) {
    const uid = Number(rawId);
    const u = getUserById(uid);
    if (!u || u.is_active !== 1) continue;
    const result = insertMember.run(convId, uid);
    if (result.changes > 0) {
      addedNames.push(u.display_name);
      joinUserSocketsToRoom(uid, `conv:${convId}`);
    }
  }

  if (addedNames.length > 0) {
    const sysMsg = createSystemMessage(
      convId,
      req.user.id,
      `${req.user.displayName} đã thêm ${addedNames.join(', ')} vào nhóm`,
      'system'
    );
    if (io) {
      io.to(`conv:${convId}`).emit('message:new', sysMsg);
    }
    emitConversationUpdate(convId, 'conversation:updated');
  }

  res.json({ conversation: enrichConversationForViewer(getConversationDetail(convId, req.user.id)) });
});

// Remove member / leave group
app.delete('/api/conversations/:id/members/:userId', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  const targetUserId = Number(req.params.userId);
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  if (!conv || conv.type !== 'group') {
    return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
  }

  const myMembership = db
    .prepare('SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, req.user.id);
  const targetMembership = db
    .prepare('SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
    .get(convId, targetUserId);

  if (!targetMembership) {
    return res.status(404).json({ error: 'Người dùng không thuộc nhóm này.' });
  }

  const isSelf = targetUserId === req.user.id;
  const canKick = req.user.role === 'admin' || (myMembership && myMembership.member_role === 'owner');
  if (!isSelf && !canKick) {
    return res.status(403).json({ error: 'Bạn không có quyền mời thành viên này ra khỏi nhóm.' });
  }

  const targetUser = getUserById(targetUserId);
  db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').run(
    convId,
    targetUserId
  );

  removeUserSocketsFromRoom(targetUserId, `conv:${convId}`);
  if (io) {
    io.to(`user:${targetUserId}`).emit('conversation:removed', { conversationId: convId });
  }

  // Promote someone if owner left
  const remaining = db
    .prepare(
      'SELECT user_id, member_role FROM conversation_members WHERE conversation_id = ? ORDER BY joined_at ASC'
    )
    .all(convId);
  if (remaining.length > 0 && !remaining.some((m) => m.member_role === 'owner')) {
    db.prepare(
      "UPDATE conversation_members SET member_role = 'owner' WHERE conversation_id = ? AND user_id = ?"
    ).run(convId, remaining[0].user_id);
  }

  if (remaining.length > 0 && targetUser) {
    const text = isSelf
      ? `${targetUser.display_name} đã rời nhóm`
      : `${req.user.displayName} đã mời ${targetUser.display_name} ra khỏi nhóm`;
    const sysMsg = createSystemMessage(convId, req.user.id, text, 'system');
    if (io) {
      io.to(`conv:${convId}`).emit('message:new', sysMsg);
    }
    emitConversationUpdate(convId, 'conversation:updated');
  }

  res.json({ ok: true });
});

// Set nickname for a member in a conversation
app.patch('/api/conversations/:id/nicknames', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  const targetUserId = Number(req.body?.targetUserId);
  const nickname = String(req.body?.nickname || '').trim().slice(0, 40);

  if (!convId || !isConversationMember(convId, req.user.id)) {
    return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
  }
  if (!targetUserId || !isConversationMember(convId, targetUserId)) {
    return res.status(404).json({ error: 'Người dùng không thuộc cuộc trò chuyện này.' });
  }

  db.prepare('UPDATE conversation_members SET nickname = ? WHERE conversation_id = ? AND user_id = ?').run(
    nickname,
    convId,
    targetUserId
  );

  const targetUser = getUserById(targetUserId);
  const targetLabel = targetUser ? targetUser.display_name : 'thành viên';
  const sysText = nickname
    ? `${req.user.displayName} đã đặt biệt danh cho ${targetLabel} là "${nickname}"`
    : `${req.user.displayName} đã xóa biệt danh của ${targetLabel}`;
  const sysMsg = createSystemMessage(convId, req.user.id, sysText, 'system');

  if (io) {
    io.to(`conv:${convId}`).emit('message:new', sysMsg);
  }
  emitConversationUpdate(convId, 'conversation:updated');

  res.json({
    ok: true,
    conversation: enrichConversationForViewer(getConversationDetail(convId, req.user.id)),
  });
});

// Update room theme & wallpaper
app.patch('/api/conversations/:id/theme', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  if (!convId || !isConversationMember(convId, req.user.id)) {
    return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
  }
  const conv = db.prepare('SELECT id, theme_id, wallpaper_url FROM conversations WHERE id = ?').get(convId);
  if (!conv) {
    return res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện.' });
  }

  let nextTheme = conv.theme_id || 'default';
  let nextWallpaper = conv.wallpaper_url || '';
  const themeChanged = typeof req.body?.themeId === 'string' && req.body.themeId !== nextTheme;
  const wallpaperChanged = typeof req.body?.wallpaperUrl === 'string' && req.body.wallpaperUrl !== nextWallpaper;

  if (typeof req.body?.themeId === 'string') {
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_THEMES, req.body.themeId)) {
      return res.status(400).json({ error: 'Chủ đề màu sắc không hợp lệ.' });
    }
    nextTheme = req.body.themeId;
  }

  if (typeof req.body?.wallpaperUrl === 'string') {
    if (!isValidWallpaperUrl(req.body.wallpaperUrl)) {
      return res.status(400).json({ error: 'Hình nền không hợp lệ.' });
    }
    nextWallpaper = req.body.wallpaperUrl;
  }

  db.prepare(
    "UPDATE conversations SET theme_id = ?, wallpaper_url = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(nextTheme, nextWallpaper, convId);

  if (themeChanged || wallpaperChanged) {
    const memberMeta = db
      .prepare(
        `SELECT cm.nickname, u.display_name
         FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ? AND cm.user_id = ?`
      )
      .get(convId, req.user.id);
    const actor = memberMeta?.nickname || memberMeta?.display_name || req.user.displayName;
    const text = themeChanged
      ? `🎨 ${actor} đã đổi chủ đề phòng chat thành "${ALLOWED_THEMES[nextTheme]}"`
      : `🖼️ ${actor} đã cập nhật hình nền phòng chat`;
    const sysMsg = createSystemMessage(convId, req.user.id, text, 'system');
    if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);
  }

  emitConversationUpdate(convId, 'conversation:updated');
  res.json({
    ok: true,
    conversation: enrichConversationForViewer(getConversationDetail(convId, req.user.id)),
  });
});

// Media Gallery: Images, Files/Audio, Links (excluding deleted/expired)
app.get('/api/conversations/:id/media', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  if (!isConversationMember(convId, req.user.id)) {
    return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
  }
  sweepExpiredMessages();

  const baseSelect = `
    SELECT m.id, m.msg_type, m.content, m.file_url, m.file_name, m.file_size, m.created_at,
           COALESCE(NULLIF(cm.nickname, ''), u.display_name) AS sender_name
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = m.sender_id
    WHERE m.conversation_id = ? AND m.is_deleted = 0
  `;

  const imageRows = db
    .prepare(`${baseSelect} AND m.msg_type = 'image' AND m.file_url IS NOT NULL ORDER BY m.id DESC LIMIT 60`)
    .all(convId);
  const images = imageRows.map((r) => ({
    messageId: r.id,
    url: r.file_url,
    fileName: r.file_name || 'Hình ảnh',
    fileSize: r.file_size || 0,
    senderName: r.sender_name,
    createdAt: r.created_at,
  }));

  const fileRows = db
    .prepare(`${baseSelect} AND m.msg_type IN ('file', 'audio') AND m.file_url IS NOT NULL ORDER BY m.id DESC LIMIT 60`)
    .all(convId);
  const files = fileRows.map((r) => ({
    messageId: r.id,
    url: r.file_url,
    fileName: r.file_name || (r.msg_type === 'audio' ? 'Tin nhắn thoại' : 'Tệp đính kèm'),
    fileSize: r.file_size || 0,
    msgType: r.msg_type,
    senderName: r.sender_name,
    createdAt: r.created_at,
  }));

  const linkRows = db
    .prepare(`${baseSelect} AND m.msg_type IN ('text', 'image', 'file') AND (m.content LIKE '%http://%' OR m.content LIKE '%https://%') ORDER BY m.id DESC LIMIT 100`)
    .all(convId);
  const links = [];
  const seen = new Set();
  const urlRe = /https?:\/\/[^\s<>]+/g;
  for (const r of linkRows) {
    const matches = String(r.content || '').match(urlRe) || [];
    for (const rawUrl of matches) {
      const cleaned = rawUrl.replace(/[.,;!?)]+$/, '');
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
        const key = `${r.id}:${parsed.href}`;
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({
          messageId: r.id,
          url: parsed.href,
          host: parsed.hostname.replace(/^www\./, ''),
          snippet: String(r.content || '').slice(0, 120),
          senderName: r.sender_name,
          createdAt: r.created_at,
        });
        if (links.length >= 60) break;
      } catch {
        // skip invalid URLs
      }
    }
    if (links.length >= 60) break;
  }

  res.json({ images, files, links });
});

// Messages list (with pagination & search)
app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
  const convId = Number(req.params.id);
  if (!isConversationMember(convId, req.user.id)) {
    return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
  }
  sweepExpiredMessages();

  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const before = Number(req.query.before) || 0;
  const q = String(req.query.q || '').trim();

  let rows;
  if (q) {
    rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND is_deleted = 0 AND content LIKE ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(convId, `%${q}%`, limit);
  } else if (before > 0) {
    rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND id < ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(convId, before, limit);
  } else {
    rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE conversation_id = ?
         ORDER BY id DESC LIMIT ?`
      )
      .all(convId, limit);
  }

  const hasMore = rows.length === limit && !q;
  const messages = rows.reverse().map(formatMessage);
  res.json({ messages, hasMore });
});

function isSafeImageUploadUrl(val) {
  if (typeof val !== 'string' || !val.startsWith('/uploads/') || val.includes('..')) return false;
  const ext = path.extname(val).toLowerCase();
  return SAFE_INLINE_IMAGE_EXTS.has(ext);
}

// Custom Stickers CRUD
app.get('/api/stickers', requireAuth, (_req, res) => {
  res.json({ stickers: getCustomStickers() });
});

app.post('/api/stickers', requireAuth, (req, res) => {
  const label = String(req.body?.label || '').trim().slice(0, 30);
  const imageUrl = String(req.body?.imageUrl || '').trim();

  if (label.length < 1) {
    return res.status(400).json({ error: 'Vui lòng nhập tên ngắn cho sticker.' });
  }
  if (!isSafeImageUploadUrl(imageUrl)) {
    return res.status(400).json({ error: 'Đường dẫn ảnh sticker không hợp lệ.' });
  }

  const insertRes = db
    .prepare('INSERT INTO custom_stickers (label, image_url, created_by) VALUES (?, ?, ?)')
    .run(label, imageUrl, req.user.id);
  const stickers = getCustomStickers();
  const created = stickers.find((s) => s.id === Number(insertRes.lastInsertRowid)) || null;

  if (io) {
    io.emit('stickers:updated', { stickers });
  }
  res.status(201).json({ sticker: created, stickers });
});

app.delete('/api/stickers/:id', requireAuth, (req, res) => {
  const stickerId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM custom_stickers WHERE id = ?').get(stickerId);
  if (!existing) {
    return res.status(404).json({ error: 'Không tìm thấy sticker.' });
  }
  if (existing.created_by !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Chỉ người tạo hoặc Admin mới được xóa sticker này.' });
  }

  db.prepare('DELETE FROM custom_stickers WHERE id = ?').run(stickerId);
  const stickers = getCustomStickers();
  if (io) {
    io.emit('stickers:updated', { stickers });
  }
  res.json({ ok: true, stickers });
});

// File upload
app.post('/api/upload', requireAuth, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Tệp quá lớn (tối đa 15MB).' });
      }
      return res.status(400).json({ error: 'Không thể tải tệp lên.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Vui lòng chọn tệp để gửi.' });
    }

    const fileName = fixUtf8Filename(req.file.originalname);
    const ext = path.extname(req.file.filename).toLowerCase();
    const mime = req.file.mimetype || '';
    const isSafeImage = SAFE_INLINE_IMAGE_EXTS.has(ext) && mime.startsWith('image/');
    const isSafeAudio = SAFE_INLINE_AUDIO_EXTS.has(ext) && (mime.startsWith('audio/') || mime === 'video/webm');
    const msgType = isSafeImage ? 'image' : isSafeAudio ? 'audio' : 'file';

    res.status(201).json({
      url: `/uploads/${req.file.filename}`,
      fileName,
      fileSize: req.file.size,
      msgType,
    });
  });
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'Đã xảy ra lỗi máy chủ.' });
});

// Fallback to SPA
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// ---------- Socket.IO Setup ----------
function attachSocketIO(server) {
  io = new Server(server, {
    cors: { origin: false },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Chưa xác thực.'));
      const payload = verifyToken(token);
      const userRow = getUserById(payload.sub);
      if (!userRow || userRow.is_active !== 1) {
        return next(new Error('Tài khoản không hợp lệ hoặc đã bị khóa.'));
      }
      socket.user = sanitizeUser(userRow);
      next();
    } catch {
      next(new Error('Phiên đăng nhập hết hạn.'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user.id;
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    socket.join(`user:${userId}`);
    const userConvRows = db
      .prepare('SELECT conversation_id FROM conversation_members WHERE user_id = ?')
      .all(userId);
    for (const row of userConvRows) {
      socket.join(`conv:${row.conversation_id}`);
    }

    broadcastPresence();

    // Sync any ongoing calls in user's conversations
    socket.emit('call:active-list', {
      calls: userConvRows
        .map((r) => callManager.getCallSummary(r.conversation_id))
        .filter(Boolean),
    });

    // ----- Messaging Events -----
    socket.on('message:send', (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !isConversationMember(convId, userId)) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }

        const msgType = ['text', 'image', 'file', 'audio', 'sticker'].includes(payload?.msgType)
          ? payload.msgType
          : 'text';
        const content = String(payload?.content || '').trim().slice(0, 4000);
        const fileUrl = typeof payload?.fileUrl === 'string' && payload.fileUrl.startsWith('/uploads/') ? payload.fileUrl : null;
        const fileName = payload?.fileName ? String(payload.fileName).slice(0, 200) : null;
        const fileSize = Number.isFinite(Number(payload?.fileSize)) ? Number(payload.fileSize) : null;
        let replyToId = payload?.replyToId ? Number(payload.replyToId) : null;
        const rawTtl = Number(payload?.ttlSeconds) || 0;
        const allowFastTtl = process.env.ALLOW_FAST_TTL === '1' && (rawTtl === 1 || rawTtl === 2);
        const ttlSeconds =
          rawTtl > 0 && (ALLOWED_TTL_SECONDS.has(rawTtl) || allowFastTtl) ? rawTtl : null;
        const expiresAt = ttlSeconds
          ? new Date(Date.now() + ttlSeconds * 1000).toISOString().replace('T', ' ').slice(0, 19)
          : null;

        if ((msgType === 'text' || msgType === 'sticker') && !content) {
          return cb?.({ ok: false, error: 'Nội dung tin nhắn trống.' });
        }
        if ((msgType === 'image' || msgType === 'file' || msgType === 'audio') && !fileUrl) {
          return cb?.({ ok: false, error: 'Thiếu đường dẫn tệp đính kèm.' });
        }

        if (replyToId) {
          const validReply = db
            .prepare('SELECT id FROM messages WHERE id = ? AND conversation_id = ?')
            .get(replyToId, convId);
          if (!validReply) replyToId = null;
        }

        const res = db
          .prepare(
            `INSERT INTO messages (conversation_id, sender_id, content, msg_type, file_url, file_name, file_size, reply_to_id, ttl_seconds, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(convId, userId, content, msgType, fileUrl, fileName, fileSize, replyToId, ttlSeconds, expiresAt);

        const messageId = Number(res.lastInsertRowid);
        db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(convId);
        db.prepare(
          'UPDATE conversation_members SET last_read_message_id = MAX(last_read_message_id, ?) WHERE conversation_id = ? AND user_id = ?'
        ).run(messageId, convId, userId);

        const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
        const formatted = formatMessage(row);

        io.to(`conv:${convId}`).emit('message:new', formatted);
        emitConversationUpdate(convId, 'conversation:updated');

        cb?.({ ok: true, message: formatted });
      } catch (err) {
        console.error('message:send error:', err);
        cb?.({ ok: false, error: 'Không thể gửi tin nhắn.' });
      }
    });

    socket.on('message:delete', (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
        if (!msg) return cb?.({ ok: false, error: 'Không tìm thấy tin nhắn.' });
        if (!isConversationMember(msg.conversation_id, userId)) {
          return cb?.({ ok: false, error: 'Không có quyền truy cập.' });
        }

        const freshUser = getUserById(userId);
        const canDelete = msg.sender_id === userId || (freshUser && freshUser.role === 'admin');
        if (!canDelete) {
          return cb?.({ ok: false, error: 'Bạn chỉ có thể thu hồi tin nhắn của chính mình.' });
        }

        db.prepare("UPDATE messages SET is_deleted = 1, is_pinned = 0, pinned_at = NULL, content = '', file_url = NULL, file_name = NULL, file_size = NULL WHERE id = ?").run(
          messageId
        );
        db.prepare('DELETE FROM message_reactions WHERE message_id = ?').run(messageId);

        io.to(`conv:${msg.conversation_id}`).emit('message:deleted', {
          messageId,
          conversationId: msg.conversation_id,
          pinnedMessages: getPinnedMessages(msg.conversation_id),
        });
        emitConversationUpdate(msg.conversation_id, 'conversation:updated');
        cb?.({ ok: true });
      } catch (err) {
        console.error('message:delete error:', err);
        cb?.({ ok: false, error: 'Không thể thu hồi tin nhắn.' });
      }
    });

    socket.on('message:edit', (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const content = String(payload?.content || '').trim().slice(0, 4000);
        if (!messageId || !content) {
          return cb?.({ ok: false, error: 'Nội dung chỉnh sửa không được để trống.' });
        }

        const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
        if (!msg || msg.is_deleted === 1) {
          return cb?.({ ok: false, error: 'Không tìm thấy tin nhắn.' });
        }
        if (!isConversationMember(msg.conversation_id, userId) || msg.sender_id !== userId) {
          return cb?.({ ok: false, error: 'Bạn chỉ có thể sửa tin nhắn của chính mình.' });
        }
        if (msg.msg_type !== 'text') {
          return cb?.({ ok: false, error: 'Chỉ sửa được tin nhắn văn bản.' });
        }

        db.prepare("UPDATE messages SET content = ?, edited_at = datetime('now') WHERE id = ?").run(
          content,
          messageId
        );
        const updated = formatMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId));
        io.to(`conv:${msg.conversation_id}`).emit('message:edited', {
          conversationId: msg.conversation_id,
          message: updated,
        });
        emitConversationUpdate(msg.conversation_id, 'conversation:updated');
        cb?.({ ok: true, message: updated });
      } catch (err) {
        console.error('message:edit error:', err);
        cb?.({ ok: false, error: 'Không thể sửa tin nhắn.' });
      }
    });

    socket.on('message:pin', (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
        if (!msg || msg.is_deleted === 1 || !isConversationMember(msg.conversation_id, userId)) {
          return cb?.({ ok: false, error: 'Không thể ghim tin nhắn này.' });
        }
        if (msg.msg_type === 'system' || msg.msg_type === 'call') {
          return cb?.({ ok: false, error: 'Không thể ghim tin nhắn hệ thống.' });
        }
        if (msg.expires_at) {
          return cb?.({ ok: false, error: 'Không thể ghim tin nhắn tự hủy.' });
        }

        const nextPinned = msg.is_pinned === 1 ? 0 : 1;
        if (nextPinned === 1) {
          db.prepare("UPDATE messages SET is_pinned = 1, pinned_by = ?, pinned_at = datetime('now') WHERE id = ?").run(
            userId,
            messageId
          );
          const freshUser = getUserById(userId);
          const sysMsg = createSystemMessage(
            msg.conversation_id,
            userId,
            `${freshUser?.display_name || 'Một thành viên'} đã ghim một tin nhắn`,
            'system'
          );
          io.to(`conv:${msg.conversation_id}`).emit('message:new', sysMsg);
        } else {
          db.prepare('UPDATE messages SET is_pinned = 0, pinned_by = NULL, pinned_at = NULL WHERE id = ?').run(
            messageId
          );
        }

        const pinnedMessages = getPinnedMessages(msg.conversation_id);
        io.to(`conv:${msg.conversation_id}`).emit('message:pinned', {
          conversationId: msg.conversation_id,
          messageId,
          isPinned: nextPinned === 1,
          pinnedMessages,
        });
        emitConversationUpdate(msg.conversation_id, 'conversation:updated');
        cb?.({ ok: true, isPinned: nextPinned === 1, pinnedMessages });
      } catch (err) {
        console.error('message:pin error:', err);
        cb?.({ ok: false, error: 'Không thể ghim/bỏ ghim tin nhắn.' });
      }
    });

    socket.on('poll:create', (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !isConversationMember(convId, userId)) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const question = String(payload?.question || '').trim().slice(0, 200);
        const allowMultiple = Boolean(payload?.allowMultiple);
        const rawOptions = Array.isArray(payload?.options) ? payload.options : [];
        const options = [];
        const seen = new Set();
        for (const o of rawOptions) {
          const text = String(o || '').trim().slice(0, 80);
          if (!text) continue;
          const key = text.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          options.push(text);
        }
        if (!question) {
          return cb?.({ ok: false, error: 'Vui lòng nhập câu hỏi bình chọn.' });
        }
        if (options.length < 2 || options.length > 8) {
          return cb?.({ ok: false, error: 'Bình chọn cần từ 2 đến 8 lựa chọn khác nhau.' });
        }

        const msgRes = db
          .prepare(
            "INSERT INTO messages (conversation_id, sender_id, content, msg_type) VALUES (?, ?, ?, 'poll')"
          )
          .run(convId, userId, question);
        const messageId = Number(msgRes.lastInsertRowid);

        db.prepare(
          'INSERT INTO polls (message_id, conversation_id, question, options_json, allow_multiple, created_by) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(messageId, convId, question, JSON.stringify(options), allowMultiple ? 1 : 0, userId);

        db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(convId);
        db.prepare(
          'UPDATE conversation_members SET last_read_message_id = MAX(last_read_message_id, ?) WHERE conversation_id = ? AND user_id = ?'
        ).run(messageId, convId, userId);

        const formatted = formatMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId));
        io.to(`conv:${convId}`).emit('message:new', formatted);
        emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, message: formatted });
      } catch (err) {
        console.error('poll:create error:', err);
        cb?.({ ok: false, error: 'Không thể tạo bình chọn.' });
      }
    });

    socket.on('poll:vote', (payload, cb) => {
      try {
        const pollId = Number(payload?.pollId);
        const optionIndex = Number(payload?.optionIndex);
        const poll = db.prepare('SELECT * FROM polls WHERE id = ?').get(pollId);
        if (!poll || !isConversationMember(poll.conversation_id, userId)) {
          return cb?.({ ok: false, error: 'Không tìm thấy bình chọn.' });
        }
        const optionTexts = JSON.parse(poll.options_json || '[]');
        if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= optionTexts.length) {
          return cb?.({ ok: false, error: 'Lựa chọn không hợp lệ.' });
        }

        const existing = db
          .prepare('SELECT 1 FROM poll_votes WHERE poll_id = ? AND option_index = ? AND user_id = ?')
          .get(pollId, optionIndex, userId);

        if (poll.allow_multiple === 0) {
          db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').run(pollId, userId);
          if (!existing) {
            db.prepare('INSERT INTO poll_votes (poll_id, option_index, user_id) VALUES (?, ?, ?)').run(
              pollId,
              optionIndex,
              userId
            );
          }
        } else {
          if (existing) {
            db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND option_index = ? AND user_id = ?').run(
              pollId,
              optionIndex,
              userId
            );
          } else {
            db.prepare('INSERT INTO poll_votes (poll_id, option_index, user_id) VALUES (?, ?, ?)').run(
              pollId,
              optionIndex,
              userId
            );
          }
        }

        const updatedPoll = getPollByMessageId(poll.message_id);
        io.to(`conv:${poll.conversation_id}`).emit('poll:updated', {
          conversationId: poll.conversation_id,
          messageId: poll.message_id,
          poll: updatedPoll,
        });
        cb?.({ ok: true, poll: updatedPoll });
      } catch (err) {
        console.error('poll:vote error:', err);
        cb?.({ ok: false, error: 'Không thể bình chọn.' });
      }
    });

    socket.on('message:react', (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const emoji = String(payload?.emoji || '').trim().slice(0, 8);
        if (!messageId || !emoji) return cb?.({ ok: false });

        const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
        if (!msg || msg.is_deleted === 1 || !isConversationMember(msg.conversation_id, userId)) {
          return cb?.({ ok: false });
        }

        const existing = db
          .prepare('SELECT 1 FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
          .get(messageId, userId, emoji);

        if (existing) {
          db.prepare('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(
            messageId,
            userId,
            emoji
          );
        } else {
          db.prepare('INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)').run(
            messageId,
            userId,
            emoji
          );
        }

        const reactions = getMessageReactions(messageId);
        io.to(`conv:${msg.conversation_id}`).emit('message:reactions', {
          conversationId: msg.conversation_id,
          messageId,
          reactions,
        });
        cb?.({ ok: true, reactions });
      } catch {
        cb?.({ ok: false });
      }
    });

    socket.on('conversation:read', (payload) => {
      const convId = Number(payload?.conversationId);
      const lastMessageId = Number(payload?.lastMessageId);
      if (!convId || !lastMessageId || !isConversationMember(convId, userId)) return;

      db.prepare(
        'UPDATE conversation_members SET last_read_message_id = MAX(last_read_message_id, ?) WHERE conversation_id = ? AND user_id = ?'
      ).run(lastMessageId, convId, userId);

      const memberRow = db
        .prepare('SELECT last_read_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
        .get(convId, userId);
      io.to(`conv:${convId}`).emit('conversation:seen', {
        conversationId: convId,
        userId,
        lastReadMessageId: memberRow ? memberRow.last_read_message_id : lastMessageId,
      });

      const detail = enrichConversationForViewer(getConversationDetail(convId, userId));
      if (detail) {
        io.to(`user:${userId}`).emit('conversation:updated', detail);
      }
    });

    // ----- Group 3: Interactive Activities (Watch Together, Cờ Caro, Whiteboard) -----
    socket.on('activity:get', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      cb?.({
        ok: true,
        watch: activityManager.getWatchState(convId),
        caro: activityManager.getCaroState(convId),
        board: activityManager.getBoardState(convId),
      });
    });

    // Watch Together
    socket.on('watch:set-video', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(getUserById(userId));
      const watch = activityManager.setWatchVideo(convId, payload?.url, freshUser);
      if (!watch) {
        return cb?.({ ok: false, error: 'Đường link YouTube không hợp lệ.' });
      }
      const sysMsg = createSystemMessage(
        convId,
        userId,
        `${freshUser.displayName} đã mở Xem YouTube chung`,
        'system'
      );
      io.to(`conv:${convId}`).emit('message:new', sysMsg);
      io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch });
      emitConversationUpdate(convId, 'conversation:updated');
      cb?.({ ok: true, watch });
    });

    socket.on('watch:sync', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      const freshUser = sanitizeUser(getUserById(userId));
      const watch = activityManager.syncWatch(
        convId,
        { isPlaying: payload?.isPlaying, currentTime: payload?.currentTime },
        freshUser
      );
      if (watch) {
        socket.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch });
      }
    });

    socket.on('watch:stop', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      activityManager.stopWatch(convId);
      io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: null });
      emitConversationUpdate(convId, 'conversation:updated');
    });

    // Cờ Caro
    socket.on('caro:start', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(getUserById(userId));
      const game = activityManager.startCaro(convId, freshUser);
      const sysMsg = createSystemMessage(
        convId,
        userId,
        `${freshUser.displayName} đã mở bàn Cờ Caro (chờ đối thủ)`,
        'system'
      );
      io.to(`conv:${convId}`).emit('message:new', sysMsg);
      io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game });
      emitConversationUpdate(convId, 'conversation:updated');
      cb?.({ ok: true, game });
    });

    socket.on('caro:join', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(getUserById(userId));
      const res = activityManager.joinCaro(convId, freshUser);
      if (!res.ok) return cb?.(res);
      if (res.started) {
        const sysMsg = createSystemMessage(
          convId,
          userId,
          `${freshUser.displayName} đã tham gia ván Cờ Caro`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
      }
      io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game: res.game });
      emitConversationUpdate(convId, 'conversation:updated');
      cb?.(res);
    });

    socket.on('caro:move', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.makeMove(convId, userId, payload?.row, payload?.col);
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game: res.game });
      if (res.finished) {
        const text = res.draw
          ? 'Ván Cờ Caro kết thúc hòa!'
          : `🏆 ${res.winnerUser.displayName} đã thắng ván Cờ Caro!`;
        const sysMsg = createSystemMessage(convId, userId, text, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        emitConversationUpdate(convId, 'conversation:updated');
      }
      cb?.(res);
    });

    socket.on('caro:reset', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const game = activityManager.resetCaro(convId);
      if (game) {
        io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game });
      }
      cb?.({ ok: Boolean(game), game });
    });

    socket.on('caro:close', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      activityManager.closeCaro(convId);
      io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game: null });
      emitConversationUpdate(convId, 'conversation:updated');
    });

    // Whiteboard
    socket.on('draw:open', (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(getUserById(userId));
      const board = activityManager.openBoard(convId, freshUser);
      io.to(`conv:${convId}`).emit('draw:state', { conversationId: convId, active: true });
      emitConversationUpdate(convId, 'conversation:updated');
      cb?.({ ok: true, board });
    });

    socket.on('draw:stroke', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      const freshUser = sanitizeUser(getUserById(userId));
      const safeStrokes = activityManager.addStrokes(convId, payload?.strokes, freshUser);
      if (safeStrokes.length > 0) {
        socket.to(`conv:${convId}`).emit('draw:strokes', { conversationId: convId, strokes: safeStrokes });
      }
    });

    socket.on('draw:clear', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      const freshUser = sanitizeUser(getUserById(userId));
      activityManager.clearBoard(convId, freshUser);
      io.to(`conv:${convId}`).emit('draw:cleared', { conversationId: convId });
    });

    socket.on('draw:close', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      activityManager.closeBoard(convId);
      io.to(`conv:${convId}`).emit('draw:state', { conversationId: convId, active: false });
      emitConversationUpdate(convId, 'conversation:updated');
    });

    // ----- Security: Screenshot / Save / Print Alert -----
    let lastFloatMs = 0;
    socket.on('sticker:float', (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !isConversationMember(convId, userId)) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const now = Date.now();
        if (now - lastFloatMs < 250) {
          return cb?.({ ok: true, throttled: true });
        }
        lastFloatMs = now;

        const stickerId = typeof payload?.stickerId === 'string' && /^[a-zA-Z0-9_:-]{1,40}$/.test(payload.stickerId)
          ? payload.stickerId
          : '';
        const imageUrl = isSafeImageUploadUrl(payload?.imageUrl) ? payload.imageUrl : '';
        const label = String(payload?.label || '').trim().slice(0, 30);

        if (!stickerId && !imageUrl) {
          return cb?.({ ok: false, error: 'Sticker không hợp lệ.' });
        }

        const memberMeta = db
          .prepare(
            `SELECT cm.nickname, u.display_name
             FROM conversation_members cm
             JOIN users u ON u.id = cm.user_id
             WHERE cm.conversation_id = ? AND cm.user_id = ?`
          )
          .get(convId, userId);
        const senderName = memberMeta?.nickname || memberMeta?.display_name || socket.user.displayName;

        io.to(`conv:${convId}`).emit('sticker:float', {
          conversationId: convId,
          stickerId,
          imageUrl,
          label,
          senderId: userId,
          senderName,
        });
        cb?.({ ok: true });
      } catch (err) {
        console.error('sticker:float error:', err);
        cb?.({ ok: false, error: 'Không thể thả sticker.' });
      }
    });

    socket.on('security:capture-alert', (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !isConversationMember(convId, userId)) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }

        const key = `${userId}:${convId}`;
        const now = Date.now();
        const prev = captureAlertCooldowns.get(key) || 0;
        if (now - prev < CAPTURE_COOLDOWN_MS) {
          return cb?.({ ok: true, throttled: true });
        }
        captureAlertCooldowns.set(key, now);

        const memberMeta = db
          .prepare(
            `SELECT cm.nickname, u.display_name
             FROM conversation_members cm
             JOIN users u ON u.id = cm.user_id
             WHERE cm.conversation_id = ? AND cm.user_id = ?`
          )
          .get(convId, userId);
        const name = memberMeta?.nickname || memberMeta?.display_name || socket.user.displayName;

        const action = ['screenshot', 'snip', 'print', 'save'].includes(payload?.action)
          ? payload.action
          : 'screenshot';
        const textMap = {
          screenshot: `📸 ${name} vừa nhấn phím chụp màn hình`,
          snip: `📸 ${name} vừa dùng phím tắt cắt màn hình`,
          print: `🖨️ ${name} vừa mở thao tác in trang`,
          save: `💾 ${name} vừa nhấn phím lưu trang`,
        };
        const text = textMap[action];

        const sysMsg = createSystemMessage(convId, userId, text, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        emitConversationUpdate(convId, 'conversation:updated');
        io.to(`conv:${convId}`).emit('security:alert', {
          conversationId: convId,
          userId,
          displayName: name,
          action,
          text,
        });

        cb?.({ ok: true, throttled: false, message: sysMsg });
      } catch (err) {
        console.error('security:capture-alert error:', err);
        cb?.({ ok: false, error: 'Không thể gửi cảnh báo.' });
      }
    });

    socket.on('typing:start', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      socket.to(`conv:${convId}`).emit('typing:update', {
        conversationId: convId,
        userId,
        displayName: socket.user.displayName,
        isTyping: true,
      });
    });

    socket.on('typing:stop', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      socket.to(`conv:${convId}`).emit('typing:update', {
        conversationId: convId,
        userId,
        displayName: socket.user.displayName,
        isTyping: false,
      });
    });

    // ----- WebRTC Call Signaling -----
    socket.on('call:start', (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        const callType = payload?.callType === 'video' ? 'video' : 'audio';
        if (!convId || !isConversationMember(convId, userId)) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
        if (!conv) return cb?.({ ok: false, error: 'Không tìm thấy cuộc trò chuyện.' });

        const freshUser = sanitizeUser(getUserById(userId));
        const result = callManager.startOrJoinCall({
          conversationId: convId,
          convType: conv.type,
          callType,
          socketId: socket.id,
          user: freshUser,
          audioEnabled: payload?.audioEnabled !== false,
          videoEnabled: typeof payload?.videoEnabled === 'boolean' ? payload.videoEnabled : callType === 'video',
        });

        for (const oldSid of result.replacedSocketIds) {
          const oldSock = io.sockets.sockets.get(oldSid);
          if (oldSock) oldSock.leave(`call:${convId}`);
          io.to(`call:${convId}`).emit('call:peer-left', { conversationId: convId, socketId: oldSid });
        }

        socket.join(`call:${convId}`);

        if (result.isNew) {
          const label = callType === 'video' ? 'cuộc gọi video' : 'cuộc gọi thoại';
          const callMsg = createSystemMessage(
            convId,
            userId,
            `${freshUser.displayName} đã bắt đầu ${label}`,
            'call'
          );
          io.to(`conv:${convId}`).emit('message:new', callMsg);
          emitConversationUpdate(convId, 'conversation:updated');

          const convName = conv.type === 'dm' ? freshUser.displayName : conv.name;
          const memberIds = getConversationMemberIds(convId);
          for (const mid of memberIds) {
            if (mid === userId) continue;
            io.to(`user:${mid}`).emit('call:incoming', {
              conversationId: convId,
              convType: conv.type,
              convName,
              callType,
              caller: freshUser,
              startedAt: result.callSummary.startedAt,
            });
          }
        } else {
          socket.to(`call:${convId}`).emit('call:peer-joined', {
            conversationId: convId,
            peer: result.participant,
          });
        }

        io.to(`conv:${convId}`).emit('call:state', {
          conversationId: convId,
          callSummary: result.callSummary,
        });

        cb?.({
          ok: true,
          isNew: result.isNew,
          existingPeers: result.existingPeers,
          callSummary: result.callSummary,
        });
      } catch (err) {
        console.error('call:start error:', err);
        cb?.({ ok: false, error: 'Không thể bắt đầu cuộc gọi.' });
      }
    });

    socket.on('call:join', (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !isConversationMember(convId, userId)) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const activeCall = callManager.getCall(convId);
        if (!activeCall) {
          return cb?.({ ok: false, error: 'Cuộc gọi đã kết thúc.' });
        }

        const freshUser = sanitizeUser(getUserById(userId));
        const result = callManager.startOrJoinCall({
          conversationId: convId,
          convType: activeCall.convType,
          callType: activeCall.callType,
          socketId: socket.id,
          user: freshUser,
          audioEnabled: payload?.audioEnabled !== false,
          videoEnabled: typeof payload?.videoEnabled === 'boolean' ? payload.videoEnabled : activeCall.callType === 'video',
        });

        for (const oldSid of result.replacedSocketIds) {
          const oldSock = io.sockets.sockets.get(oldSid);
          if (oldSock) oldSock.leave(`call:${convId}`);
          io.to(`call:${convId}`).emit('call:peer-left', { conversationId: convId, socketId: oldSid });
        }

        socket.join(`call:${convId}`);
        socket.to(`call:${convId}`).emit('call:peer-joined', {
          conversationId: convId,
          peer: result.participant,
        });
        io.to(`conv:${convId}`).emit('call:state', {
          conversationId: convId,
          callSummary: result.callSummary,
        });

        cb?.({
          ok: true,
          existingPeers: result.existingPeers,
          callSummary: result.callSummary,
        });
      } catch (err) {
        console.error('call:join error:', err);
        cb?.({ ok: false, error: 'Không thể tham gia cuộc gọi.' });
      }
    });

    socket.on('call:decline', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !isConversationMember(convId, userId)) return;
      const room = callManager.getCall(convId);
      if (!room) return;

      // For 1-1 DM calls where only the caller is waiting, declining ends the call
      if (room.convType === 'dm' && room.participants.size === 1) {
        const callerSocketId = Array.from(room.participants.keys())[0];
        callManager.leaveCall(convId, callerSocketId);
        const callerSock = io.sockets.sockets.get(callerSocketId);
        if (callerSock) callerSock.leave(`call:${convId}`);

        io.to(callerSocketId).emit('call:declined', {
          conversationId: convId,
          byUser: socket.user,
        });
        io.to(`conv:${convId}`).emit('call:ended', { conversationId: convId, reason: 'declined' });
        io.to(`conv:${convId}`).emit('call:state', { conversationId: convId, callSummary: null });
      }
    });

    socket.on('call:offer', (payload) => {
      const convId = Number(payload?.conversationId);
      const targetSocketId = String(payload?.targetSocketId || '');
      if (!convId || !targetSocketId) return;
      if (!callManager.hasParticipant(convId, socket.id) || !callManager.hasParticipant(convId, targetSocketId)) {
        return;
      }
      const room = callManager.getCall(convId);
      const fromPeer = room.participants.get(socket.id);
      io.to(targetSocketId).emit('call:offer', {
        conversationId: convId,
        fromSocketId: socket.id,
        fromPeer,
        offer: payload.offer,
      });
    });

    socket.on('call:answer', (payload) => {
      const convId = Number(payload?.conversationId);
      const targetSocketId = String(payload?.targetSocketId || '');
      if (!convId || !targetSocketId) return;
      if (!callManager.hasParticipant(convId, socket.id) || !callManager.hasParticipant(convId, targetSocketId)) {
        return;
      }
      const room = callManager.getCall(convId);
      const fromPeer = room.participants.get(socket.id);
      io.to(targetSocketId).emit('call:answer', {
        conversationId: convId,
        fromSocketId: socket.id,
        fromPeer,
        answer: payload.answer,
      });
    });

    socket.on('call:ice-candidate', (payload) => {
      const convId = Number(payload?.conversationId);
      const targetSocketId = String(payload?.targetSocketId || '');
      if (!convId || !targetSocketId) return;
      if (!callManager.hasParticipant(convId, socket.id) || !callManager.hasParticipant(convId, targetSocketId)) {
        return;
      }
      io.to(targetSocketId).emit('call:ice-candidate', {
        conversationId: convId,
        fromSocketId: socket.id,
        candidate: payload.candidate,
      });
    });

    socket.on('call:media-state', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !callManager.hasParticipant(convId, socket.id)) return;
      const updatedPeer = callManager.updateMediaState(convId, socket.id, {
        audioEnabled: payload?.audioEnabled,
        videoEnabled: payload?.videoEnabled,
        screenSharing: payload?.screenSharing,
      });
      if (updatedPeer) {
        io.to(`call:${convId}`).emit('call:peer-media', {
          conversationId: convId,
          socketId: socket.id,
          peer: updatedPeer,
        });
        io.to(`conv:${convId}`).emit('call:state', {
          conversationId: convId,
          callSummary: callManager.getCallSummary(convId),
        });
      }
    });

    socket.on('call:leave', (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId) return;
      handleLeaveCall(socket, convId);
    });

    socket.on('disconnect', () => {
      const sids = onlineUsers.get(userId);
      if (sids) {
        sids.delete(socket.id);
        if (sids.size === 0) onlineUsers.delete(userId);
      }

      const leaveResults = callManager.leaveAllCallsForSocket(socket.id);
      for (const res of leaveResults) {
        emitCallLeaveResult(res);
      }

      broadcastPresence();
    });
  });
}

function handleLeaveCall(socket, convId) {
  socket.leave(`call:${convId}`);
  const result = callManager.leaveCall(convId, socket.id);
  if (result.removed) {
    emitCallLeaveResult(result);
  }
}

function emitCallLeaveResult(result) {
  const { conversationId, ended, leftParticipant, remainingSocketIds, callSummary } = result;
  if (ended) {
    for (const sid of remainingSocketIds) {
      const s = io.sockets.sockets.get(sid);
      if (s) s.leave(`call:${conversationId}`);
    }
    io.to(`conv:${conversationId}`).emit('call:ended', {
      conversationId,
      reason: 'ended',
    });
    io.to(`conv:${conversationId}`).emit('call:state', {
      conversationId,
      callSummary: null,
    });
  } else {
    io.to(`call:${conversationId}`).emit('call:peer-left', {
      conversationId,
      socketId: leftParticipant.socketId,
      userId: leftParticipant.userId,
    });
    io.to(`conv:${conversationId}`).emit('call:state', {
      conversationId,
      callSummary,
    });
  }
}

// ---------- Start Server ----------
async function startServer() {
  let server;
  if (USE_HTTPS) {
    const creds = await getOrCreateTlsCredentials();
    server = https.createServer(creds, app);
  } else {
    server = http.createServer(app);
  }

  attachSocketIO(server);

  if (expireSweeperTimer) clearInterval(expireSweeperTimer);
  expireSweeperTimer = setInterval(sweepExpiredMessages, 1000);
  if (typeof expireSweeperTimer.unref === 'function') expireSweeperTimer.unref();
  server.on('close', () => {
    if (expireSweeperTimer) {
      clearInterval(expireSweeperTimer);
      expireSweeperTimer = null;
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    const proto = USE_HTTPS ? 'https' : 'http';
    const actualPort = server.address()?.port || PORT;
    const lanIps = getLocalIPv4Addresses();
    console.log('');
    console.log('===============================================');
    console.log('   TỤ HỌP - Nhắn tin & Gọi thoại/video nội bộ');
    console.log('===============================================');
    console.log(`   Máy này:     ${proto}://localhost:${actualPort}`);
    for (const ip of lanIps) {
      console.log(`   Mạng LAN:    ${proto}://${ip}:${actualPort}`);
    }
    if (!USE_HTTPS) {
      console.log('');
      console.log('   Lưu ý gọi điện qua Wi-Fi/LAN:');
      console.log('   Trình duyệt yêu cầu HTTPS để bật Mic/Camera trên IP LAN.');
      console.log('   Chạy "npm.cmd run start:https" nếu bạn bè gọi từ máy khác.');
    }
    console.log('===============================================');
    console.log('');
  });

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer };
