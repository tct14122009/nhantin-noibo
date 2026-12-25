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
  isPostgres,
  nowUtc,
  initDb,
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
} = require('./db');
const { signToken, verifyToken, pickAvatarColor, requireAuth, requireAdmin } = require('./auth');
const { CallManager } = require('./callManager');
const { ActivityManager, parseYouTubeId } = require('./activityManager');

const ROOT_DIR = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(ROOT_DIR, 'uploads');
const CERTS_DIR = path.join(ROOT_DIR, 'data', 'certs');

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

// Never cache authenticated API responses across users/proxies
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Vary', 'Authorization');
  next();
});

const SAFE_INLINE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.avif']);
const SAFE_INLINE_AUDIO_EXTS = new Set(['.webm', '.ogg', '.mp3', '.m4a', '.wav', '.opus']);
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.opus': 'audio/opus',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
};

// Serve uploaded files from DB (persistent on Postgres/Render!) with Range support
app.get('/uploads/:filename', async (req, res) => {
  try {
    const filename = String(req.params.filename || '');
    if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
      return res.status(400).end();
    }

    const ext = path.extname(filename).toLowerCase();
    let file = await getStoredFile(filename);

    // Optional fallback for legacy local disk uploads
    if (!file) {
      const diskPath = path.join(UPLOADS_DIR, filename);
      if (fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
        const data = fs.readFileSync(diskPath);
        file = {
          filename,
          originalName: filename,
          mimeType: MIME_BY_EXT[ext] || 'application/octet-stream',
          size: data.length,
          data,
        };
      }
    }

    if (!file) {
      return res.status(404).json({ error: 'Không tìm thấy tệp.' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', file.mimeType || MIME_BY_EXT[ext] || 'application/octet-stream');
    if (!SAFE_INLINE_IMAGE_EXTS.has(ext) && !SAFE_INLINE_AUDIO_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', 'attachment');
    }

    const total = file.data.length;
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (match) {
        const start = match[1] ? Number(match[1]) : 0;
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
          const chunk = file.data.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', chunk.length);
          return res.send(chunk);
        }
      }
      res.status(416);
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.end();
    }

    res.setHeader('Content-Length', total);
    return res.send(file.data);
  } catch (err) {
    console.error('Serve upload error:', err);
    return res.status(500).end();
  }
});

app.use(express.static(PUBLIC_DIR));

// Multer memory storage (saved into PostgreSQL / SQLite stored_files table)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function fixUtf8Filename(name) {
  const raw = String(name || 'tep-dinh-kem');
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (decoded && !decoded.includes('\uFFFD') && raw.match(/[\u0080-\u00FF]/)) {
      return decoded;
    }
  } catch {
    // ignore
  }
  return raw;
}

function isSafeImageUploadUrl(val) {
  if (typeof val !== 'string' || !val.startsWith('/uploads/') || val.includes('..')) return false;
  const ext = path.extname(val).toLowerCase();
  return SAFE_INLINE_IMAGE_EXTS.has(ext);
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
const ALLOWED_BG_EFFECTS = {
  none: 'Không hiệu ứng',
  aurora: 'Cực quang dịu',
  snow: 'Tuyết rơi',
  sakura: 'Hoa anh đào',
  fireflies: 'Đom đóm lung linh',
  bubbles: 'Bong bóng bay',
  stars: 'Sao băng đêm',
};
const ALLOWED_AVATAR_FRAMES = new Set(['none', 'fire', 'sakura', 'neon', 'gold', 'ice', 'galaxy']);
const MAX_GROUP_ROLES = 15;
const ALLOWED_TTL_SECONDS = new Set([10, 30, 60, 300]);

const onlineUsers = new Map(); // userId -> Set<socketId>
const captureAlertCooldowns = new Map(); // "userId:convId" -> timestampMs
const CAPTURE_COOLDOWN_MS = Number(process.env.CAPTURE_COOLDOWN_MS || 5000);
const callManager = new CallManager();
const activityManager = new ActivityManager();
const ytTitleCache = new Map(); // videoId -> title
const MAX_YT_TITLE_CACHE = 200;

async function fetchYouTubeTitle(videoId) {
  if (!videoId || process.env.SKIP_OEMBED === '1') return '';
  if (ytTitleCache.has(videoId)) return ytTitleCache.get(videoId);
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(1200) });
    if (!res.ok) return '';
    const data = await res.json();
    const title = String(data?.title || '').trim().slice(0, 100);
    if (title) {
      if (ytTitleCache.size >= MAX_YT_TITLE_CACHE) {
        const firstKey = ytTitleCache.keys().next().value;
        if (firstKey) ytTitleCache.delete(firstKey);
      }
      ytTitleCache.set(videoId, title);
    }
    return title;
  } catch {
    return '';
  }
}

activityManager.setHooks({
  async onWordChainTimeout(convId, game) {
    try {
      if (!io) return;
      io.to(`conv:${convId}`).emit('wordchain:state', { conversationId: convId, game });
      const actorId = game.winner?.id || game.hostUser?.id;
      if (actorId) {
        const text = game.winner
          ? `🏆 Nối Từ kết thúc! ${game.winner.displayName} giữ từ cuối cùng "${game.currentWord}" (+3 điểm thưởng, ${game.wordCount} lượt nối).`
          : `🔤 Ván Nối Từ đã hết giờ (từ "${game.currentWord}" chưa có ai nối).`;
        const sysMsg = await createSystemMessage(convId, actorId, text, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        await emitConversationUpdate(convId, 'conversation:updated');
      }
    } catch (err) {
      console.error('onWordChainTimeout error:', err);
    }
  },
  async onQuizUpdate(convId, game, { justFinished } = {}) {
    try {
      if (!io) return;
      io.to(`conv:${convId}`).emit('quiz:state', { conversationId: convId, game });
      if (justFinished) {
        const top3 = (game.leaderboard || []).slice(0, 3);
        const actorId = top3[0]?.user?.id || game.hostUser?.id;
        if (actorId) {
          const summary =
            top3.length > 0
              ? `⚡ Đố Vui kết thúc! Bảng vàng: ${top3
                  .map((e, i) => `#${i + 1} ${e.user.displayName} (${e.score}đ)`)
                  .join(' · ')}`
              : '⚡ Ván Đố Vui đã kết thúc (chưa có ai trả lời).';
          const sysMsg = await createSystemMessage(convId, actorId, summary, 'system');
          io.to(`conv:${convId}`).emit('message:new', sysMsg);
          await emitConversationUpdate(convId, 'conversation:updated');
        }
      }
    } catch (err) {
      console.error('onQuizUpdate error:', err);
    }
  },
});

let io = null;
let expireSweeperTimer = null;
let isSweeping = false;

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

async function sweepExpiredMessages() {
  if (isSweeping) return;
  isSweeping = true;
  try {
    const expired = await purgeExpiredMessages();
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
      await emitConversationUpdate(cid, 'conversation:updated');
    }
  } catch (err) {
    console.error('sweepExpiredMessages error:', err);
  } finally {
    isSweeping = false;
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

async function emitConversationUpdate(conversationId, eventName = 'conversation:updated') {
  if (!io) return;
  const memberIds = await getConversationMemberIds(conversationId);
  for (const uid of memberIds) {
    const detail = enrichConversationForViewer(await getConversationDetail(conversationId, uid));
    if (detail) {
      io.to(`user:${uid}`).emit(eventName, detail);
    }
  }
}

function broadcastPresence() {
  if (!io) return;
  io.emit('presence:update', { onlineUserIds: getOnlineUserIds() });
}

async function getMemberEffectiveName(convId, userId, fallback) {
  const memberMeta = await queryGet(
    `SELECT cm.nickname, u.display_name
     FROM conversation_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE cm.conversation_id = ? AND cm.user_id = ?`,
    [Number(convId), Number(userId)]
  );
  return memberMeta?.nickname || memberMeta?.display_name || fallback;
}

// ---------- REST API ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    time: new Date().toISOString(),
    https: USE_HTTPS,
    db: isPostgres ? 'postgres' : 'sqlite',
  });
});

// Auth: Register
app.post('/api/auth/register', async (req, res) => {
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

    const exists = await queryGet(
      'SELECT id FROM users WHERE LOWER(username) = LOWER(?)',
      [username]
    );
    if (exists) {
      return res.status(409).json({ error: 'Tên đăng nhập này đã được sử dụng.' });
    }

    const totalUsersRow = await queryGet('SELECT COUNT(*) AS cnt FROM users');
    const totalUsers = Number(totalUsersRow?.cnt || 0);
    const role = totalUsers === 0 ? 'admin' : 'member';
    const passwordHash = bcrypt.hashSync(password, 10);
    const avatarColor = pickAvatarColor(totalUsers + username.length);
    const ts = nowUtc();

    const userId = await insertReturningId(
      'INSERT INTO users (username, display_name, password_hash, role, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [username, displayName, passwordHash, role, avatarColor, ts]
    );

    const userRow = await getUserById(userId);
    const user = sanitizeUser(userRow);
    const token = signToken(user);

    if (io) {
      io.emit('user:registered', { ...user, online: false });
    }

    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Không thể đăng ký tài khoản. Vui lòng thử lại.' });
  }
});

// Auth: Login
app.post('/api/auth/login', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
    }

    const userRow = await queryGet(
      'SELECT * FROM users WHERE LOWER(username) = LOWER(?)',
      [username]
    );
    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }
    if (Number(userRow.is_active) !== 1) {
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
app.patch('/api/auth/profile', requireAuth, async (req, res) => {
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
      await queryRun('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);
    }

    let avatarFrame = req.user.avatarFrame || 'none';
    if (typeof req.body?.avatarFrame === 'string') {
      if (!ALLOWED_AVATAR_FRAMES.has(req.body.avatarFrame)) {
        return res.status(400).json({ error: 'Khung viền avatar không hợp lệ.' });
      }
      avatarFrame = req.body.avatarFrame;
    }

    await queryRun(
      'UPDATE users SET display_name = ?, status_text = ?, avatar_color = ?, avatar_url = ?, avatar_frame = ? WHERE id = ?',
      [displayName, statusText, avatarColor, avatarUrl, avatarFrame, req.user.id]
    );

    const updated = sanitizeUser(await getUserById(req.user.id));
    if (io) {
      io.emit('user:updated', { ...updated, online: isUserOnline(updated.id) });
      const convRows = await queryAll(
        'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
        [updated.id]
      );
      for (const r of convRows) {
        await emitConversationUpdate(r.conversation_id, 'conversation:updated');
      }
    }

    res.json({ user: updated });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ.' });
  }
});

// Admin: List all users
app.get('/api/admin/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await queryAll(
      `SELECT u.*,
              (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id AND m.is_deleted = 0 AND m.msg_type != 'system') AS message_count,
              (SELECT COUNT(*) FROM conversation_members cm WHERE cm.user_id = u.id) AS conversation_count
       FROM users u
       ORDER BY CASE u.role WHEN 'admin' THEN 0 ELSE 1 END, u.created_at ASC`
    );

    const users = rows.map((r) => ({
      ...sanitizeUser(r),
      online: isUserOnline(r.id),
      messageCount: Number(r.message_count || 0),
      conversationCount: Number(r.conversation_count || 0),
    }));
    res.json({ users });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách người dùng.' });
  }
});

// Admin: Update user
app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const targetRow = await getUserById(targetId);
    if (!targetRow) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng.' });
    }

    const nextRole =
      req.body?.role === 'admin' || req.body?.role === 'member' ? req.body.role : targetRow.role;
    const nextActive =
      typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : Number(targetRow.is_active);
    const newPassword =
      typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0
        ? req.body.newPassword
        : null;

    if (
      targetRow.role === 'admin' &&
      Number(targetRow.is_active) === 1 &&
      (nextRole !== 'admin' || nextActive !== 1)
    ) {
      const adminCntRow = await queryGet(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1"
      );
      if (Number(adminCntRow?.cnt || 0) <= 1) {
        return res.status(400).json({
          error: 'Không thể khóa hoặc hạ quyền quản trị viên hoạt động cuối cùng.',
        });
      }
    }

    let nextDisplayName = targetRow.display_name;
    let nextUsername = targetRow.username;
    if (typeof req.body?.displayName === 'string') {
      nextDisplayName = req.body.displayName.trim();
      if (nextDisplayName.length < 1 || nextDisplayName.length > 40) {
        return res.status(400).json({ error: 'Tên hiển thị phải từ 1–40 ký tự.' });
      }
    }
    if (typeof req.body?.username === 'string') {
      nextUsername = req.body.username.trim();
      if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(nextUsername)) {
        return res.status(400).json({
          error: 'Tên đăng nhập phải từ 3–24 ký tự, chỉ gồm chữ, số, dấu . _ -',
        });
      }
      if (nextUsername.toLowerCase() !== targetRow.username.toLowerCase()) {
        const dup = await queryGet(
          'SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?',
          [nextUsername, targetId]
        );
        if (dup) {
          return res.status(409).json({ error: 'Tên đăng nhập này đã được sử dụng.' });
        }
      }
    }

    if (newPassword && newPassword.length < 6) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
    }

    const identityChanged =
      nextDisplayName !== targetRow.display_name ||
      nextUsername !== targetRow.username ||
      nextRole !== targetRow.role;

    await queryRun(
      'UPDATE users SET role = ?, is_active = ?, display_name = ?, username = ? WHERE id = ?',
      [nextRole, nextActive, nextDisplayName, nextUsername, targetId]
    );

    if (newPassword) {
      const hash = bcrypt.hashSync(newPassword, 10);
      await queryRun('UPDATE users SET password_hash = ? WHERE id = ?', [hash, targetId]);
    }

    const updated = sanitizeUser(await getUserById(targetId));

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
      if (identityChanged) {
        const convRows = await queryAll(
          'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
          [targetId]
        );
        for (const r of convRows) {
          await emitConversationUpdate(r.conversation_id, 'conversation:updated');
        }
      }
    }

    res.json({ user: { ...updated, online: isUserOnline(targetId) } });
  } catch (err) {
    console.error('Admin update user error:', err);
    res.status(500).json({ error: 'Không thể cập nhật tài khoản.' });
  }
});

async function deleteGroupConversation(conv, actorUser, options = {}) {
  const convId = Number(conv.id);
  const memberIds = await getConversationMemberIds(convId);

  const msgFiles = await queryAll(
    'SELECT DISTINCT file_url FROM messages WHERE conversation_id = ? AND file_url IS NOT NULL',
    [convId]
  );
  const urlsToCheck = msgFiles.map((r) => r.file_url);
  if (conv.avatar_url) urlsToCheck.push(conv.avatar_url);
  if (conv.wallpaper_url) urlsToCheck.push(conv.wallpaper_url);

  const callEnd = callManager.forceEndCall(convId);
  const streamEnd = activityManager.clearConversation(convId);

  if (io) {
    if (callEnd.ended) {
      for (const sid of callEnd.participantSocketIds) {
        const s = io.sockets.sockets.get(sid);
        if (s) s.leave(`call:${convId}`);
      }
      io.to(`conv:${convId}`).emit('call:ended', { conversationId: convId, reason: 'ended' });
      io.to(`conv:${convId}`).emit('call:state', { conversationId: convId, callSummary: null });
    }
    if (streamEnd.hadStream) {
      io.to(`conv:${convId}`).emit('stream:ended', { conversationId: convId, reason: 'group-deleted' });
      io.to(`conv:${convId}`).emit('stream:state', { conversationId: convId, stream: null });
    }
  }

  await queryRun('DELETE FROM conversations WHERE id = ?', [convId]);

  for (const url of urlsToCheck) {
    await cleanupOrphanStoredFile(url);
  }

  if (io) {
    for (const uid of memberIds) {
      removeUserSocketsFromRoom(uid, `conv:${convId}`);
      io.to(`user:${uid}`).emit('conversation:deleted', {
        conversationId: convId,
        name: conv.name || '',
        deletedBy: actorUser.displayName,
        deletedById: actorUser.id,
        ...(options.reason ? { reason: options.reason } : {}),
      });
    }
  }
}

// Admin: Delete a user account
app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'ID tài khoản không hợp lệ.' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'Không thể tự xóa tài khoản quản trị đang đăng nhập.' });
    }
    const target = await getUserById(targetId);
    if (!target) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    }

    // Kick active sockets first
    if (io) {
      const sids = onlineUsers.get(targetId);
      if (sids) {
        for (const sid of Array.from(sids)) {
          const sock = io.sockets.sockets.get(sid);
          if (sock) {
            sock.emit('auth:kicked', { reason: 'Tài khoản của bạn đã bị xóa bởi quản trị viên.' });
            sock.disconnect(true);
          }
        }
      }
    }

    // Delete 1-1 DMs involving this user so orphan DMs aren't left behind
    const dmConvs = await queryAll(
      `SELECT c.* FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE c.type = 'dm' AND cm.user_id = ?`,
      [targetId]
    );
    for (const dmConv of dmConvs) {
      await deleteGroupConversation(dmConv, req.user, { reason: 'user-deleted' });
    }

    // Collect file URLs referenced by this user's messages and avatar
    const msgFiles = await queryAll(
      'SELECT DISTINCT file_url FROM messages WHERE sender_id = ? AND file_url IS NOT NULL',
      [targetId]
    );
    const urlsToCheck = msgFiles.map((r) => r.file_url);
    if (target.avatar_url) urlsToCheck.push(target.avatar_url);

    // Nullify non-cascading references before deleting the user (SQLite FK compatibility)
    await queryRun('UPDATE conversations SET created_by = NULL WHERE created_by = ?', [targetId]);
    await queryRun('UPDATE messages SET pinned_by = NULL WHERE pinned_by = ?', [targetId]);
    await queryRun('UPDATE group_roles SET created_by = NULL WHERE created_by = ?', [targetId]);
    await queryRun('DELETE FROM polls WHERE created_by = ?', [targetId]);
    await queryRun('DELETE FROM messages WHERE sender_id = ?', [targetId]);
    await queryRun('DELETE FROM users WHERE id = ?', [targetId]);

    for (const url of urlsToCheck) {
      await cleanupOrphanStoredFile(url);
    }

    if (io) {
      io.emit('user:updated', { id: targetId, deleted: true });
    }

    res.json({ ok: true, userId: targetId });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ error: 'Không thể xóa tài khoản.' });
  }
});

// Admin: Delete a conversation/group
app.delete('/api/admin/conversations/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
    if (!conv) {
      return res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện.' });
    }

    await deleteGroupConversation(conv, req.user);
    res.json({ ok: true, conversationId: convId });
  } catch (err) {
    console.error('Admin delete conv error:', err);
    res.status(500).json({ error: 'Không thể xóa nhóm chat.' });
  }
});

// Admin: List all groups & storage cleanup stats
app.get('/api/admin/groups', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await queryAll(
      `SELECT c.id, c.name, c.avatar_url, c.created_at, c.updated_at,
              u.display_name AS creator_name,
              (SELECT COUNT(*) FROM conversation_members cm WHERE cm.conversation_id = c.id) AS member_count,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0 AND m.msg_type != 'system') AS message_count,
              (SELECT COALESCE(SUM(COALESCE(m.file_size, 0)), 0) FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0) AS media_bytes
       FROM conversations c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE c.type = 'group'
       ORDER BY c.updated_at DESC, c.id DESC`
    );

    const groups = rows.map((r) => {
      const memberCount = Number(r.member_count || 0);
      const messageCount = Number(r.message_count || 0);
      const isRedundant = memberCount <= 1 || messageCount === 0;
      return {
        id: Number(r.id),
        name: r.name || 'Nhóm không tên',
        avatarUrl: r.avatar_url || '',
        creatorName: r.creator_name || '',
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        memberCount,
        messageCount,
        mediaBytes: Number(r.media_bytes || 0),
        isDefault: false,
        isRedundant,
      };
    });

    const storage = await cleanupAllOrphanStoredFiles({ dryRun: true });
    const redundantGroupCount = groups.filter((g) => g.isRedundant).length;

    res.json({
      groups,
      stats: {
        totalGroups: groups.length,
        redundantGroupCount,
        ...storage,
      },
    });
  } catch (err) {
    console.error('Admin list groups error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách nhóm chat.' });
  }
});

// Admin: Cleanup redundant/selected/extra groups and orphan stored files
app.post('/api/admin/cleanup', requireAuth, requireAdmin, async (req, res) => {
  try {
    const mode = String(req.body?.mode || '');
    const allowedModes = new Set(['orphan-files', 'redundant-groups', 'selected-groups', 'all-extra-groups']);
    if (!allowedModes.has(mode)) {
      return res.status(400).json({ error: 'Chế độ dọn dẹp không hợp lệ.' });
    }

    let targets = [];
    if (mode === 'redundant-groups') {
      const rows = await queryAll(
        `SELECT c.*,
                (SELECT COUNT(*) FROM conversation_members cm WHERE cm.conversation_id = c.id) AS member_count,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.is_deleted = 0 AND m.msg_type != 'system') AS message_count
         FROM conversations c
         WHERE c.type = 'group'`
      );
      targets = rows.filter(
        (r) => Number(r.member_count || 0) <= 1 || Number(r.message_count || 0) === 0
      );
    } else if (mode === 'selected-groups') {
      const rawIds = Array.isArray(req.body?.groupIds) ? req.body.groupIds : [];
      const ids = Array.from(new Set(rawIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)));
      if (ids.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 nhóm để xóa.' });
      }
      const placeholders = ids.map(() => '?').join(', ');
      targets = await queryAll(
        `SELECT * FROM conversations WHERE type = 'group' AND id IN (${placeholders})`,
        ids
      );
    } else if (mode === 'all-extra-groups') {
      targets = await queryAll("SELECT * FROM conversations WHERE type = 'group'");
    }

    const deletedGroupNames = [];
    for (const conv of targets) {
      deletedGroupNames.push(conv.name || `#${conv.id}`);
      await deleteGroupConversation(conv, req.user);
    }

    const storage = await cleanupAllOrphanStoredFiles({ dryRun: false });

    res.json({
      ok: true,
      mode,
      deletedGroups: deletedGroupNames.length,
      deletedGroupNames,
      removedFiles: storage.removedCount,
      freedBytes: storage.freedBytes,
      storage,
    });
  } catch (err) {
    console.error('Admin cleanup error:', err);
    res.status(500).json({ error: 'Không thể dọn dẹp dữ liệu.' });
  }
});

// Users list (active users, split into visible friends and hidden/removed friends)
app.get('/api/users', requireAuth, async (req, res) => {
  try {
    const rows = await queryAll(
      'SELECT * FROM users WHERE is_active = 1 ORDER BY LOWER(display_name) ASC'
    );
    const hiddenRows = await queryAll(
      'SELECT target_user_id FROM hidden_friends WHERE user_id = ?',
      [req.user.id]
    );
    const hiddenSet = new Set(hiddenRows.map((r) => Number(r.target_user_id)));

    const users = [];
    const hiddenUsers = [];
    for (const r of rows) {
      const item = {
        ...sanitizeUser(r),
        online: isUserOnline(r.id),
      };
      if (hiddenSet.has(Number(r.id)) && Number(r.id) !== req.user.id) {
        hiddenUsers.push(item);
      } else {
        users.push(item);
      }
    }
    res.json({ users, hiddenUsers });
  } catch (err) {
    console.error('Users list error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách bạn bè.' });
  }
});

// Remove friend: hide user from friend picker and delete existing 1-1 DM
app.delete('/api/friends/:targetUserId', requireAuth, async (req, res) => {
  try {
    const targetUserId = Number(req.params.targetUserId);
    if (!targetUserId || targetUserId === req.user.id) {
      return res.status(400).json({ error: 'Không thể xóa bạn bè với chính mình.' });
    }
    const targetUser = await getUserById(targetUserId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng này.' });
    }

    await queryRun(
      'INSERT INTO hidden_friends (user_id, target_user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      [req.user.id, targetUserId, nowUtc()]
    );

    const dmConv = await queryGet(
      `SELECT c.* FROM conversations c
       JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
       JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
       WHERE c.type = 'dm'
       LIMIT 1`,
      [req.user.id, targetUserId]
    );

    let removedConversationId = null;
    if (dmConv) {
      removedConversationId = Number(dmConv.id);
      const msgFiles = await queryAll(
        'SELECT DISTINCT file_url FROM messages WHERE conversation_id = ? AND file_url IS NOT NULL',
        [removedConversationId]
      );
      await deleteGroupConversation(dmConv, req.user, { reason: 'unfriended' });
      for (const f of msgFiles) {
        await cleanupOrphanStoredFile(f.file_url);
      }
    }

    res.json({ ok: true, targetUserId, removedConversationId });
  } catch (err) {
    console.error('Remove friend error:', err);
    res.status(500).json({ error: 'Không thể xóa bạn bè.' });
  }
});

// Restore removed friend
app.delete('/api/friends/:targetUserId/hidden', requireAuth, async (req, res) => {
  try {
    const targetUserId = Number(req.params.targetUserId);
    if (!targetUserId) {
      return res.status(400).json({ error: 'Người dùng không hợp lệ.' });
    }
    await queryRun(
      'DELETE FROM hidden_friends WHERE user_id = ? AND target_user_id = ?',
      [req.user.id, targetUserId]
    );
    res.json({ ok: true, targetUserId });
  } catch (err) {
    console.error('Restore friend error:', err);
    res.status(500).json({ error: 'Không thể kết bạn lại.' });
  }
});

// Conversations list
app.get('/api/conversations', requireAuth, async (req, res) => {
  try {
    const list = (await getUserConversations(req.user.id)).map(enrichConversationForViewer);
    res.json({ conversations: list });
  } catch (err) {
    console.error('Conversations list error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách cuộc trò chuyện.' });
  }
});

// Create or get 1-1 DM
app.post('/api/conversations/dm', requireAuth, async (req, res) => {
  try {
    const targetUserId = Number(req.body?.targetUserId);
    if (!targetUserId || targetUserId === req.user.id) {
      return res.status(400).json({ error: 'Người nhận không hợp lệ.' });
    }

    const targetUser = await getUserById(targetUserId);
    if (!targetUser || Number(targetUser.is_active) !== 1) {
      return res.status(404).json({ error: 'Không tìm thấy người dùng này.' });
    }

    const existing = await queryGet(
      `SELECT c.id FROM conversations c
       JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
       JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
       WHERE c.type = 'dm'
       LIMIT 1`,
      [req.user.id, targetUserId]
    );

    if (existing) {
      const conv = enrichConversationForViewer(await getConversationDetail(existing.id, req.user.id));
      return res.json({ conversation: conv, existed: true });
    }

    const ts = nowUtc();
    const convId = await insertReturningId(
      "INSERT INTO conversations (type, name, created_by, created_at, updated_at) VALUES ('dm', NULL, ?, ?, ?)",
      [req.user.id, ts, ts]
    );

    await queryRun(
      "INSERT INTO conversation_members (conversation_id, user_id, member_role, joined_at) VALUES (?, ?, 'member', ?), (?, ?, 'member', ?)",
      [convId, req.user.id, ts, convId, targetUserId, ts]
    );

    joinUserSocketsToRoom(req.user.id, `conv:${convId}`);
    joinUserSocketsToRoom(targetUserId, `conv:${convId}`);
    await emitConversationUpdate(convId, 'conversation:created');

    const conv = enrichConversationForViewer(await getConversationDetail(convId, req.user.id));
    res.status(201).json({ conversation: conv, existed: false });
  } catch (err) {
    console.error('Create DM error:', err);
    res.status(500).json({ error: 'Không thể tạo cuộc trò chuyện riêng.' });
  }
});

// Create Group
app.post('/api/conversations/group', requireAuth, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const rawMemberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];

    if (name.length < 1 || name.length > 60) {
      return res.status(400).json({ error: 'Tên nhóm phải từ 1–60 ký tự.' });
    }

    const validMemberIds = new Set();
    for (const id of rawMemberIds) {
      const uid = Number(id);
      if (!uid || uid === req.user.id) continue;
      const u = await getUserById(uid);
      if (u && Number(u.is_active) === 1) validMemberIds.add(uid);
    }

    const ts = nowUtc();
    const convId = await insertReturningId(
      "INSERT INTO conversations (type, name, created_by, created_at, updated_at) VALUES ('group', ?, ?, ?, ?)",
      [name, req.user.id, ts, ts]
    );

    await queryRun(
      'INSERT INTO conversation_members (conversation_id, user_id, member_role, joined_at) VALUES (?, ?, ?, ?)',
      [convId, req.user.id, 'owner', ts]
    );
    joinUserSocketsToRoom(req.user.id, `conv:${convId}`);

    for (const uid of validMemberIds) {
      await queryRun(
        'INSERT INTO conversation_members (conversation_id, user_id, member_role, joined_at) VALUES (?, ?, ?, ?)',
        [convId, uid, 'member', ts]
      );
      joinUserSocketsToRoom(uid, `conv:${convId}`);
    }

    await createSystemMessage(convId, req.user.id, `${req.user.displayName} đã tạo nhóm "${name}"`, 'system');
    await emitConversationUpdate(convId, 'conversation:created');

    const conv = enrichConversationForViewer(await getConversationDetail(convId, req.user.id));
    res.status(201).json({ conversation: conv });
  } catch (err) {
    console.error('Create group error:', err);
    res.status(500).json({ error: 'Không thể tạo nhóm chat.' });
  }
});

// Rename Group
app.patch('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }
    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const canEdit = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
    if (!canEdit) {
      return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới có thể đổi tên nhóm.' });
    }

    const name = String(req.body?.name || '').trim();
    if (name.length < 1 || name.length > 60) {
      return res.status(400).json({ error: 'Tên nhóm phải từ 1–60 ký tự.' });
    }

    await queryRun('UPDATE conversations SET name = ?, updated_at = ? WHERE id = ?', [
      name,
      nowUtc(),
      convId,
    ]);
    const sysMsg = await createSystemMessage(
      convId,
      req.user.id,
      `${req.user.displayName} đã đổi tên nhóm thành "${name}"`,
      'system'
    );
    if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);
    await emitConversationUpdate(convId, 'conversation:updated');

    res.json({ conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)) });
  } catch (err) {
    console.error('Rename group error:', err);
    res.status(500).json({ error: 'Không thể đổi tên nhóm.' });
  }
});

// Delete Group (Group Owner or Admin)
app.delete('/api/conversations/:id', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
    if (!conv) {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }
    if (conv.type !== 'group') {
      return res.status(400).json({ error: 'Chỉ hỗ trợ xóa nhóm chat.' });
    }

    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const canDelete = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
    if (!canDelete) {
      return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới có quyền xóa nhóm.' });
    }

    await deleteGroupConversation(conv, req.user);
    res.json({ ok: true, conversationId: convId });
  } catch (err) {
    console.error('Delete group error:', err);
    res.status(500).json({ error: 'Không thể xóa nhóm chat.' });
  }
});

// Add members to Group
app.post('/api/conversations/:id/members', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }
    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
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
    const ts = nowUtc();

    for (const rawId of ids) {
      const uid = Number(rawId);
      const u = await getUserById(uid);
      if (!u || Number(u.is_active) !== 1) continue;
      const result = await queryRun(
        "INSERT INTO conversation_members (conversation_id, user_id, member_role, joined_at) VALUES (?, ?, 'member', ?) ON CONFLICT DO NOTHING",
        [convId, uid, ts]
      );
      if (result.changes > 0) {
        addedNames.push(u.display_name);
        joinUserSocketsToRoom(uid, `conv:${convId}`);
      }
    }

    if (addedNames.length > 0) {
      const sysMsg = await createSystemMessage(
        convId,
        req.user.id,
        `${req.user.displayName} đã thêm ${addedNames.join(', ')} vào nhóm`,
        'system'
      );
      if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);
      await emitConversationUpdate(convId, 'conversation:updated');
    }

    res.json({ conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)) });
  } catch (err) {
    console.error('Add members error:', err);
    res.status(500).json({ error: 'Không thể thêm thành viên.' });
  }
});

// Remove member / leave group
app.delete('/api/conversations/:id/members/:userId', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }

    const myMembership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const targetMembership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, targetUserId]
    );

    if (!targetMembership) {
      return res.status(404).json({ error: 'Người dùng không thuộc nhóm này.' });
    }

    const isSelf = targetUserId === req.user.id;
    const canKick = req.user.role === 'admin' || (myMembership && myMembership.member_role === 'owner');
    if (!isSelf && !canKick) {
      return res.status(403).json({ error: 'Bạn không có quyền mời thành viên này ra khỏi nhóm.' });
    }

    const targetUser = await getUserById(targetUserId);
    await queryRun(
      'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, targetUserId]
    );

    removeUserSocketsFromRoom(targetUserId, `conv:${convId}`);
    if (io) {
      io.to(`user:${targetUserId}`).emit('conversation:removed', { conversationId: convId });
    }

    const remaining = await queryAll(
      'SELECT user_id, member_role FROM conversation_members WHERE conversation_id = ? ORDER BY joined_at ASC',
      [convId]
    );
    if (remaining.length > 0 && !remaining.some((m) => m.member_role === 'owner')) {
      await queryRun(
        "UPDATE conversation_members SET member_role = 'owner' WHERE conversation_id = ? AND user_id = ?",
        [convId, remaining[0].user_id]
      );
    }

    if (remaining.length > 0 && targetUser) {
      const text = isSelf
        ? `${targetUser.display_name} đã rời nhóm`
        : `${req.user.displayName} đã mời ${targetUser.display_name} ra khỏi nhóm`;
      const sysMsg = await createSystemMessage(convId, req.user.id, text, 'system');
      if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);
      await emitConversationUpdate(convId, 'conversation:updated');
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('Remove member error:', err);
    res.status(500).json({ error: 'Không thể cập nhật thành viên nhóm.' });
  }
});

// Group Roles: Create custom role (Owner or Admin)
app.post('/api/conversations/:id/roles', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const conv = await queryGet('SELECT id, type FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }
    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const canManage = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
    if (!canManage) {
      return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới có quyền quản lý Role.' });
    }

    const name = String(req.body?.name || '').trim().slice(0, 24);
    const color = String(req.body?.color || '').trim();
    const icon = String(req.body?.icon || '🏷️').trim().slice(0, 8) || '🏷️';
    if (name.length < 1) {
      return res.status(400).json({ error: 'Vui lòng nhập tên Role (1–24 ký tự).' });
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
      return res.status(400).json({ error: 'Màu sắc Role không hợp lệ.' });
    }

    const existingRoles = await getGroupRoles(convId);
    if (existingRoles.length >= MAX_GROUP_ROLES) {
      return res.status(400).json({ error: `Mỗi nhóm tối đa ${MAX_GROUP_ROLES} Role.` });
    }

    const roleId = await insertReturningId(
      'INSERT INTO group_roles (conversation_id, name, color, icon, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [convId, name, color, icon, req.user.id, nowUtc()]
    );
    const roles = await getGroupRoles(convId);
    const role = roles.find((r) => r.id === roleId) || null;

    await emitConversationUpdate(convId, 'conversation:updated');
    res.status(201).json({
      ok: true,
      role,
      roles,
      conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)),
    });
  } catch (err) {
    console.error('Create group role error:', err);
    res.status(500).json({ error: 'Không thể tạo Role mới.' });
  }
});

// Group Roles: Delete custom role (Owner or Admin)
app.delete('/api/conversations/:id/roles/:roleId', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const roleId = Number(req.params.roleId);
    const conv = await queryGet('SELECT id, type FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }
    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const canManage = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
    if (!canManage) {
      return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới có quyền xóa Role.' });
    }

    const existing = await queryGet(
      'SELECT id FROM group_roles WHERE id = ? AND conversation_id = ?',
      [roleId, convId]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy Role này.' });
    }

    await queryRun(
      'UPDATE conversation_members SET role_id = NULL WHERE conversation_id = ? AND role_id = ?',
      [convId, roleId]
    );
    await queryRun('DELETE FROM group_roles WHERE id = ? AND conversation_id = ?', [roleId, convId]);

    const roles = await getGroupRoles(convId);
    await emitConversationUpdate(convId, 'conversation:updated');
    res.json({
      ok: true,
      roles,
      conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)),
    });
  } catch (err) {
    console.error('Delete group role error:', err);
    res.status(500).json({ error: 'Không thể xóa Role.' });
  }
});

// Group Roles: Assign or clear role for a member (Owner or Admin)
app.patch('/api/conversations/:id/members/:userId/role', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const conv = await queryGet('SELECT id, type FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(404).json({ error: 'Không tìm thấy nhóm chat.' });
    }
    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const canManage = req.user.role === 'admin' || (membership && membership.member_role === 'owner');
    if (!canManage) {
      return res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới có quyền gắn Role.' });
    }
    if (!targetUserId || !(await isConversationMember(convId, targetUserId))) {
      return res.status(404).json({ error: 'Thành viên không thuộc nhóm này.' });
    }

    const rawRoleId = req.body?.roleId;
    let nextRole = null;
    if (rawRoleId === null || rawRoleId === '' || rawRoleId === 0 || rawRoleId === undefined) {
      await queryRun(
        'UPDATE conversation_members SET role_id = NULL WHERE conversation_id = ? AND user_id = ?',
        [convId, targetUserId]
      );
    } else {
      const roleId = Number(rawRoleId);
      const roleRow = await queryGet(
        'SELECT id, name, color, icon FROM group_roles WHERE id = ? AND conversation_id = ?',
        [roleId, convId]
      );
      if (!roleRow) {
        return res.status(400).json({ error: 'Role không tồn tại trong nhóm này.' });
      }
      nextRole = roleRow;
      await queryRun(
        'UPDATE conversation_members SET role_id = ? WHERE conversation_id = ? AND user_id = ?',
        [roleId, convId, targetUserId]
      );
    }

    const targetUser = await getUserById(targetUserId);
    const targetName = targetUser ? targetUser.display_name : 'thành viên';
    const actorName = await getMemberEffectiveName(convId, req.user.id, req.user.displayName);
    const sysText = nextRole
      ? `🏷️ ${actorName} đã gắn role "${nextRole.icon} ${nextRole.name}" cho ${targetName}`
      : `🏷️ ${actorName} đã gỡ role của ${targetName}`;
    const sysMsg = await createSystemMessage(convId, req.user.id, sysText, 'system');
    if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);

    await emitConversationUpdate(convId, 'conversation:updated');
    res.json({
      ok: true,
      conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)),
    });
  } catch (err) {
    console.error('Assign group role error:', err);
    res.status(500).json({ error: 'Không thể cập nhật Role thành viên.' });
  }
});

// Set nickname for a member in a conversation
app.patch('/api/conversations/:id/nicknames', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const targetUserId = Number(req.body?.targetUserId);
    const nickname = String(req.body?.nickname || '').trim().slice(0, 40);

    if (!convId || !(await isConversationMember(convId, req.user.id))) {
      return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
    }
    if (!targetUserId || !(await isConversationMember(convId, targetUserId))) {
      return res.status(404).json({ error: 'Người dùng không thuộc cuộc trò chuyện này.' });
    }

    await queryRun(
      'UPDATE conversation_members SET nickname = ? WHERE conversation_id = ? AND user_id = ?',
      [nickname, convId, targetUserId]
    );

    const targetUser = await getUserById(targetUserId);
    const targetLabel = targetUser ? targetUser.display_name : 'thành viên';
    const sysText = nickname
      ? `${req.user.displayName} đã đặt biệt danh cho ${targetLabel} là "${nickname}"`
      : `${req.user.displayName} đã xóa biệt danh của ${targetLabel}`;
    const sysMsg = await createSystemMessage(convId, req.user.id, sysText, 'system');

    if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);
    await emitConversationUpdate(convId, 'conversation:updated');

    res.json({
      ok: true,
      conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)),
    });
  } catch (err) {
    console.error('Set nickname error:', err);
    res.status(500).json({ error: 'Không thể đặt biệt danh.' });
  }
});

// Update group avatar
app.patch('/api/conversations/:id/avatar', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    if (!convId || !(await isConversationMember(convId, req.user.id))) {
      return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
    }
    const conv = await queryGet('SELECT id, type FROM conversations WHERE id = ?', [convId]);
    if (!conv || conv.type !== 'group') {
      return res.status(400).json({ error: 'Chỉ có thể đặt ảnh đại diện cho nhóm chat.' });
    }

    const avatarUrl = String(req.body?.avatarUrl || '').trim();
    if (avatarUrl !== '' && !isSafeImageUploadUrl(avatarUrl)) {
      return res.status(400).json({ error: 'Đường dẫn ảnh đại diện nhóm không hợp lệ.' });
    }

    await queryRun('UPDATE conversations SET avatar_url = ?, updated_at = ? WHERE id = ?', [
      avatarUrl,
      nowUtc(),
      convId,
    ]);

    const actor = await getMemberEffectiveName(convId, req.user.id, req.user.displayName);
    const text = avatarUrl
      ? `🖼️ ${actor} đã đổi ảnh đại diện nhóm`
      : `🖼️ ${actor} đã gỡ ảnh đại diện nhóm`;
    const sysMsg = await createSystemMessage(convId, req.user.id, text, 'system');
    if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);

    await emitConversationUpdate(convId, 'conversation:updated');
    res.json({
      ok: true,
      conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)),
    });
  } catch (err) {
    console.error('Update group avatar error:', err);
    res.status(500).json({ error: 'Không thể cập nhật ảnh đại diện nhóm.' });
  }
});

// Update room theme, wallpaper & background effect
app.patch('/api/conversations/:id/theme', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    if (!convId || !(await isConversationMember(convId, req.user.id))) {
      return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
    }
    const conv = await queryGet(
      'SELECT id, theme_id, wallpaper_url, bg_effect FROM conversations WHERE id = ?',
      [convId]
    );
    if (!conv) {
      return res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện.' });
    }

    let nextTheme = conv.theme_id || 'default';
    let nextWallpaper = conv.wallpaper_url || '';
    let nextEffect = conv.bg_effect || 'none';
    const themeChanged = typeof req.body?.themeId === 'string' && req.body.themeId !== nextTheme;
    const wallpaperChanged =
      typeof req.body?.wallpaperUrl === 'string' && req.body.wallpaperUrl !== nextWallpaper;
    const effectChanged = typeof req.body?.bgEffect === 'string' && req.body.bgEffect !== nextEffect;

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

    if (typeof req.body?.bgEffect === 'string') {
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_BG_EFFECTS, req.body.bgEffect)) {
        return res.status(400).json({ error: 'Hiệu ứng nền không hợp lệ.' });
      }
      nextEffect = req.body.bgEffect;
    }

    await queryRun(
      'UPDATE conversations SET theme_id = ?, wallpaper_url = ?, bg_effect = ?, updated_at = ? WHERE id = ?',
      [nextTheme, nextWallpaper, nextEffect, nowUtc(), convId]
    );

    if (themeChanged || wallpaperChanged || effectChanged) {
      const actor = await getMemberEffectiveName(convId, req.user.id, req.user.displayName);
      let text = '';
      if (themeChanged) {
        text = `🎨 ${actor} đã đổi chủ đề phòng chat thành "${ALLOWED_THEMES[nextTheme]}"`;
      } else if (effectChanged) {
        text =
          nextEffect === 'none'
            ? `✨ ${actor} đã tắt hiệu ứng nền phòng chat`
            : `✨ ${actor} đã chọn hiệu ứng nền "${ALLOWED_BG_EFFECTS[nextEffect]}"`;
      } else {
        text = `🖼️ ${actor} đã cập nhật hình nền phòng chat`;
      }
      const sysMsg = await createSystemMessage(convId, req.user.id, text, 'system');
      if (io) io.to(`conv:${convId}`).emit('message:new', sysMsg);
    }

    await emitConversationUpdate(convId, 'conversation:updated');
    res.json({
      ok: true,
      conversation: enrichConversationForViewer(await getConversationDetail(convId, req.user.id)),
    });
  } catch (err) {
    console.error('Update theme error:', err);
    res.status(500).json({ error: 'Không thể cập nhật chủ đề phòng chat.' });
  }
});

// Media Gallery: Images, Files/Audio, Links (excluding deleted/expired)
app.get('/api/conversations/:id/media', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    if (!(await isConversationMember(convId, req.user.id))) {
      return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
    }
    await sweepExpiredMessages();
    const clearedBeforeId = await getMemberClearedBeforeId(convId, req.user.id);

    const baseSelect = `
      SELECT m.id, m.msg_type, m.content, m.file_url, m.file_name, m.file_size, m.created_at,
             COALESCE(NULLIF(cm.nickname, ''), u.display_name) AS sender_name
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      LEFT JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = m.sender_id
      WHERE m.conversation_id = ? AND m.id > ? AND m.is_deleted = 0
    `;

    const imageRows = await queryAll(
      `${baseSelect} AND m.msg_type = 'image' AND m.file_url IS NOT NULL ORDER BY m.id DESC LIMIT 60`,
      [convId, clearedBeforeId]
    );
    const images = imageRows.map((r) => ({
      messageId: Number(r.id),
      url: r.file_url,
      fileName: r.file_name || 'Hình ảnh',
      fileSize: Number(r.file_size || 0),
      senderName: r.sender_name,
      createdAt: r.created_at,
    }));

    const fileRows = await queryAll(
      `${baseSelect} AND m.msg_type IN ('file', 'audio') AND m.file_url IS NOT NULL ORDER BY m.id DESC LIMIT 60`,
      [convId, clearedBeforeId]
    );
    const files = fileRows.map((r) => ({
      messageId: Number(r.id),
      url: r.file_url,
      fileName: r.file_name || (r.msg_type === 'audio' ? 'Tin nhắn thoại' : 'Tệp đính kèm'),
      fileSize: Number(r.file_size || 0),
      msgType: r.msg_type,
      senderName: r.sender_name,
      createdAt: r.created_at,
    }));

    const linkRows = await queryAll(
      `${baseSelect} AND m.msg_type IN ('text', 'image', 'file') AND (LOWER(m.content) LIKE '%http://%' OR LOWER(m.content) LIKE '%https://%') ORDER BY m.id DESC LIMIT 100`,
      [convId, clearedBeforeId]
    );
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
            messageId: Number(r.id),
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
  } catch (err) {
    console.error('Media gallery error:', err);
    res.status(500).json({ error: 'Không thể tải kho ảnh/tệp/link.' });
  }
});

// Messages list (with pagination & search)
app.get('/api/conversations/:id/messages', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    if (!(await isConversationMember(convId, req.user.id))) {
      return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
    }
    await sweepExpiredMessages();
    const clearedBeforeId = await getMemberClearedBeforeId(convId, req.user.id);

    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const before = Number(req.query.before) || 0;
    const q = String(req.query.q || '').trim();

    let rows;
    if (q) {
      rows = await queryAll(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND id > ? AND is_deleted = 0 AND LOWER(content) LIKE LOWER(?)
         ORDER BY id DESC LIMIT ?`,
        [convId, clearedBeforeId, `%${q}%`, limit]
      );
    } else if (before > 0) {
      rows = await queryAll(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND id > ? AND id < ? AND (is_deleted = 0 OR is_expired = 1)
         ORDER BY id DESC LIMIT ?`,
        [convId, clearedBeforeId, before, limit]
      );
    } else {
      rows = await queryAll(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND id > ? AND (is_deleted = 0 OR is_expired = 1)
         ORDER BY id DESC LIMIT ?`,
        [convId, clearedBeforeId, limit]
      );
    }

    const hasMore = rows.length === limit && !q;
    const messages = await Promise.all(rows.reverse().map(formatMessage));
    res.json({ messages, hasMore });
  } catch (err) {
    console.error('Messages list error:', err);
    res.status(500).json({ error: 'Không thể tải tin nhắn.' });
  }
});

// Clear conversation message history ('me' watermark or 'all' hard wipe)
app.delete('/api/conversations/:id/messages', requireAuth, async (req, res) => {
  try {
    const convId = Number(req.params.id);
    if (!convId || !(await isConversationMember(convId, req.user.id))) {
      return res.status(403).json({ error: 'Bạn không thuộc cuộc trò chuyện này.' });
    }
    const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
    if (!conv) {
      return res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện.' });
    }

    const scope = req.body?.scope === 'all' ? 'all' : 'me';

    if (scope === 'me') {
      const maxRow = await queryGet(
        'SELECT MAX(id) AS max_id FROM messages WHERE conversation_id = ?',
        [convId]
      );
      const maxId = Number(maxRow?.max_id || 0);
      await queryRun(
        `UPDATE conversation_members
         SET cleared_before_message_id = CASE WHEN cleared_before_message_id > ? THEN cleared_before_message_id ELSE ? END,
             last_read_message_id = CASE WHEN last_read_message_id > ? THEN last_read_message_id ELSE ? END
         WHERE conversation_id = ? AND user_id = ?`,
        [maxId, maxId, maxId, maxId, convId, req.user.id]
      );
      if (io) {
        const updatedConv = enrichConversationForViewer(await getConversationDetail(convId, req.user.id));
        io.to(`user:${req.user.id}`).emit('conversation:cleared', {
          conversationId: convId,
          scope: 'me',
        });
        io.to(`user:${req.user.id}`).emit('conversation:updated', updatedConv);
      }
      return res.json({ ok: true, conversationId: convId, scope: 'me', clearedBeforeMessageId: maxId });
    }

    // scope === 'all'
    const membership = await queryGet(
      'SELECT member_role FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [convId, req.user.id]
    );
    const canClearAll =
      conv.type === 'dm' ||
      req.user.role === 'admin' ||
      (membership && membership.member_role === 'owner');
    if (!canClearAll) {
      return res.status(403).json({ error: 'Trong nhóm, chỉ trưởng nhóm hoặc quản trị viên mới có thể xóa lịch sử cho mọi người.' });
    }

    const fileRows = await queryAll(
      'SELECT DISTINCT file_url FROM messages WHERE conversation_id = ? AND file_url IS NOT NULL',
      [convId]
    );
    await queryRun('DELETE FROM messages WHERE conversation_id = ?', [convId]);
    await queryRun(
      'UPDATE conversation_members SET cleared_before_message_id = 0, last_read_message_id = 0 WHERE conversation_id = ?',
      [convId]
    );

    for (const f of fileRows) {
      await cleanupOrphanStoredFile(f.file_url);
    }

    if (io) {
      io.to(`conv:${convId}`).emit('conversation:cleared', {
        conversationId: convId,
        scope: 'all',
        clearedBy: req.user.displayName,
        clearedById: req.user.id,
      });
    }
    await emitConversationUpdate(convId, 'conversation:updated');

    res.json({ ok: true, conversationId: convId, scope: 'all' });
  } catch (err) {
    console.error('Clear history error:', err);
    res.status(500).json({ error: 'Không thể xóa lịch sử tin nhắn.' });
  }
});

// Custom Stickers CRUD
app.get('/api/stickers', requireAuth, async (_req, res) => {
  try {
    res.json({ stickers: await getCustomStickers() });
  } catch (err) {
    console.error('List stickers error:', err);
    res.status(500).json({ error: 'Không thể tải sticker.' });
  }
});

app.post('/api/stickers', requireAuth, async (req, res) => {
  try {
    const label = String(req.body?.label || '').trim().slice(0, 30);
    const imageUrl = String(req.body?.imageUrl || '').trim();

    if (label.length < 1) {
      return res.status(400).json({ error: 'Vui lòng nhập tên ngắn cho sticker.' });
    }
    if (!isSafeImageUploadUrl(imageUrl)) {
      return res.status(400).json({ error: 'Đường dẫn ảnh sticker không hợp lệ.' });
    }

    const stickerId = await insertReturningId(
      'INSERT INTO custom_stickers (label, image_url, created_by, created_at) VALUES (?, ?, ?, ?)',
      [label, imageUrl, req.user.id, nowUtc()]
    );
    const stickers = await getCustomStickers();
    const created = stickers.find((s) => s.id === stickerId) || null;

    if (io) io.emit('stickers:updated', { stickers });
    res.status(201).json({ sticker: created, stickers });
  } catch (err) {
    console.error('Create sticker error:', err);
    res.status(500).json({ error: 'Không thể tạo sticker.' });
  }
});

app.delete('/api/stickers/:id', requireAuth, async (req, res) => {
  try {
    const stickerId = Number(req.params.id);
    const existing = await queryGet('SELECT * FROM custom_stickers WHERE id = ?', [stickerId]);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy sticker.' });
    }
    if (Number(existing.created_by) !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Chỉ người tạo hoặc Admin mới được xóa sticker này.' });
    }

    await queryRun('DELETE FROM custom_stickers WHERE id = ?', [stickerId]);
    const stickers = await getCustomStickers();
    if (io) io.emit('stickers:updated', { stickers });
    res.json({ ok: true, stickers });
  } catch (err) {
    console.error('Delete sticker error:', err);
    res.status(500).json({ error: 'Không thể xóa sticker.' });
  }
});

// File upload (stored in DB for 100% persistence on Render/PostgreSQL)
app.post('/api/upload', requireAuth, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Tệp quá lớn (tối đa 15MB).' });
      }
      return res.status(400).json({ error: 'Không thể tải tệp lên.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Vui lòng chọn tệp để gửi.' });
    }

    try {
      const ext = path
        .extname(req.file.originalname || '')
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, '')
        .slice(0, 12);
      const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
      const fileName = fixUtf8Filename(req.file.originalname);
      const mime = req.file.mimetype || MIME_BY_EXT[ext] || 'application/octet-stream';
      const isSafeImage = SAFE_INLINE_IMAGE_EXTS.has(ext) && mime.startsWith('image/');
      const isSafeAudio =
        SAFE_INLINE_AUDIO_EXTS.has(ext) && (mime.startsWith('audio/') || mime === 'video/webm');
      const msgType = isSafeImage ? 'image' : isSafeAudio ? 'audio' : 'file';

      await saveStoredFile({
        filename,
        originalName: fileName,
        mimeType: mime,
        size: req.file.size,
        data: req.file.buffer,
      });

      res.status(201).json({
        url: `/uploads/${filename}`,
        fileName,
        fileSize: req.file.size,
        msgType,
      });
    } catch (saveErr) {
      console.error('Upload save error:', saveErr);
      res.status(500).json({ error: 'Không thể lưu tệp tải lên.' });
    }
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

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Chưa xác thực.'));
      const payload = verifyToken(token);
      const userRow = await getUserById(payload.sub);
      if (!userRow || Number(userRow.is_active) !== 1) {
        return next(new Error('Tài khoản không hợp lệ hoặc đã bị khóa.'));
      }
      socket.user = sanitizeUser(userRow);
      next();
    } catch {
      next(new Error('Phiên đăng nhập hết hạn.'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = socket.user.id;
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    socket.join(`user:${userId}`);
    try {
      const userConvRows = await queryAll(
        'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
        [userId]
      );
      for (const row of userConvRows) {
        socket.join(`conv:${row.conversation_id}`);
      }
      socket.emit('call:active-list', {
        calls: userConvRows
          .map((r) => callManager.getCallSummary(r.conversation_id))
          .filter(Boolean),
      });
    } catch (err) {
      console.error('Socket init rooms error:', err);
    }

    broadcastPresence();

    // ----- Messaging Events -----
    socket.on('message:send', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }

        const msgType = ['text', 'image', 'file', 'audio', 'sticker'].includes(payload?.msgType)
          ? payload.msgType
          : 'text';
        const content = String(payload?.content || '').trim().slice(0, 4000);
        const fileUrl =
          typeof payload?.fileUrl === 'string' && payload.fileUrl.startsWith('/uploads/')
            ? payload.fileUrl
            : null;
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
          const validReply = await queryGet(
            'SELECT id FROM messages WHERE id = ? AND conversation_id = ?',
            [replyToId, convId]
          );
          if (!validReply) replyToId = null;
        }

        const ts = nowUtc();
        const messageId = await insertReturningId(
          `INSERT INTO messages (conversation_id, sender_id, content, msg_type, file_url, file_name, file_size, reply_to_id, ttl_seconds, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [convId, userId, content, msgType, fileUrl, fileName, fileSize, replyToId, ttlSeconds, expiresAt, ts]
        );

        await queryRun('UPDATE conversations SET updated_at = ? WHERE id = ?', [ts, convId]);
        await queryRun(
          `UPDATE conversation_members
           SET last_read_message_id = CASE WHEN last_read_message_id > ? THEN last_read_message_id ELSE ? END
           WHERE conversation_id = ? AND user_id = ?`,
          [messageId, messageId, convId, userId]
        );

        const row = await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]);
        const formatted = await formatMessage(row);

        io.to(`conv:${convId}`).emit('message:new', formatted);
        await emitConversationUpdate(convId, 'conversation:updated');

        cb?.({ ok: true, message: formatted });
      } catch (err) {
        console.error('message:send error:', err);
        cb?.({ ok: false, error: 'Không thể gửi tin nhắn.' });
      }
    });

    socket.on('message:delete', async (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const msg = await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]);
        if (!msg) return cb?.({ ok: false, error: 'Không tìm thấy tin nhắn.' });
        const convId = Number(msg.conversation_id);
        if (!(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Không có quyền truy cập.' });
        }

        const freshUser = await getUserById(userId);
        const canDelete = Number(msg.sender_id) === userId || (freshUser && freshUser.role === 'admin');
        if (!canDelete) {
          return cb?.({ ok: false, error: 'Bạn chỉ có thể thu hồi tin nhắn của chính mình.' });
        }

        const oldFileUrl = msg.file_url;
        await queryRun('UPDATE messages SET reply_to_id = NULL WHERE reply_to_id = ?', [messageId]);
        await queryRun('DELETE FROM message_reactions WHERE message_id = ?', [messageId]);
        await queryRun('DELETE FROM polls WHERE message_id = ?', [messageId]);
        await queryRun('DELETE FROM messages WHERE id = ?', [messageId]);
        if (oldFileUrl) {
          await cleanupOrphanStoredFile(oldFileUrl);
        }

        io.to(`conv:${convId}`).emit('message:deleted', {
          messageId,
          conversationId: convId,
          pinnedMessages: await getPinnedMessages(convId),
        });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true });
      } catch (err) {
        console.error('message:delete error:', err);
        cb?.({ ok: false, error: 'Không thể thu hồi tin nhắn.' });
      }
    });

    socket.on('message:edit', async (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const content = String(payload?.content || '').trim().slice(0, 4000);
        if (!messageId || !content) {
          return cb?.({ ok: false, error: 'Nội dung chỉnh sửa không được để trống.' });
        }

        const msg = await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]);
        if (!msg || Number(msg.is_deleted) === 1) {
          return cb?.({ ok: false, error: 'Không tìm thấy tin nhắn.' });
        }
        const convId = Number(msg.conversation_id);
        if (!(await isConversationMember(convId, userId)) || Number(msg.sender_id) !== userId) {
          return cb?.({ ok: false, error: 'Bạn chỉ có thể sửa tin nhắn của chính mình.' });
        }
        if (msg.msg_type !== 'text') {
          return cb?.({ ok: false, error: 'Chỉ sửa được tin nhắn văn bản.' });
        }

        await queryRun('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?', [
          content,
          nowUtc(),
          messageId,
        ]);
        const updated = await formatMessage(await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]));
        io.to(`conv:${convId}`).emit('message:edited', {
          conversationId: convId,
          message: updated,
        });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, message: updated });
      } catch (err) {
        console.error('message:edit error:', err);
        cb?.({ ok: false, error: 'Không thể sửa tin nhắn.' });
      }
    });

    socket.on('message:pin', async (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const msg = await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]);
        const convId = Number(msg?.conversation_id);
        if (!msg || Number(msg.is_deleted) === 1 || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Không thể ghim tin nhắn này.' });
        }
        if (msg.msg_type === 'system' || msg.msg_type === 'call') {
          return cb?.({ ok: false, error: 'Không thể ghim tin nhắn hệ thống.' });
        }
        if (msg.expires_at) {
          return cb?.({ ok: false, error: 'Không thể ghim tin nhắn tự hủy.' });
        }

        const nextPinned = Number(msg.is_pinned) === 1 ? 0 : 1;
        if (nextPinned === 1) {
          await queryRun('UPDATE messages SET is_pinned = 1, pinned_by = ?, pinned_at = ? WHERE id = ?', [
            userId,
            nowUtc(),
            messageId,
          ]);
          const freshUser = await getUserById(userId);
          const sysMsg = await createSystemMessage(
            convId,
            userId,
            `${freshUser?.display_name || 'Một thành viên'} đã ghim một tin nhắn`,
            'system'
          );
          io.to(`conv:${convId}`).emit('message:new', sysMsg);
        } else {
          await queryRun(
            'UPDATE messages SET is_pinned = 0, pinned_by = NULL, pinned_at = NULL WHERE id = ?',
            [messageId]
          );
        }

        const pinnedMessages = await getPinnedMessages(convId);
        io.to(`conv:${convId}`).emit('message:pinned', {
          conversationId: convId,
          messageId,
          isPinned: nextPinned === 1,
          pinnedMessages,
        });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, isPinned: nextPinned === 1, pinnedMessages });
      } catch (err) {
        console.error('message:pin error:', err);
        cb?.({ ok: false, error: 'Không thể ghim/bỏ ghim tin nhắn.' });
      }
    });

    socket.on('poll:create', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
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

        const ts = nowUtc();
        const messageId = await insertReturningId(
          "INSERT INTO messages (conversation_id, sender_id, content, msg_type, created_at) VALUES (?, ?, ?, 'poll', ?)",
          [convId, userId, question, ts]
        );

        await queryRun(
          'INSERT INTO polls (message_id, conversation_id, question, options_json, allow_multiple, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [messageId, convId, question, JSON.stringify(options), allowMultiple ? 1 : 0, userId, ts]
        );

        await queryRun('UPDATE conversations SET updated_at = ? WHERE id = ?', [ts, convId]);
        await queryRun(
          `UPDATE conversation_members
           SET last_read_message_id = CASE WHEN last_read_message_id > ? THEN last_read_message_id ELSE ? END
           WHERE conversation_id = ? AND user_id = ?`,
          [messageId, messageId, convId, userId]
        );

        const formatted = await formatMessage(await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]));
        io.to(`conv:${convId}`).emit('message:new', formatted);
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, message: formatted });
      } catch (err) {
        console.error('poll:create error:', err);
        cb?.({ ok: false, error: 'Không thể tạo bình chọn.' });
      }
    });

    socket.on('poll:vote', async (payload, cb) => {
      try {
        const pollId = Number(payload?.pollId);
        const optionIndex = Number(payload?.optionIndex);
        const poll = await queryGet('SELECT * FROM polls WHERE id = ?', [pollId]);
        const convId = Number(poll?.conversation_id);
        if (!poll || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Không tìm thấy bình chọn.' });
        }
        const optionTexts = JSON.parse(poll.options_json || '[]');
        if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= optionTexts.length) {
          return cb?.({ ok: false, error: 'Lựa chọn không hợp lệ.' });
        }

        const existing = await queryGet(
          'SELECT 1 AS ok FROM poll_votes WHERE poll_id = ? AND option_index = ? AND user_id = ?',
          [pollId, optionIndex, userId]
        );

        if (Number(poll.allow_multiple) === 0) {
          await queryRun('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?', [pollId, userId]);
          if (!existing) {
            await queryRun(
              'INSERT INTO poll_votes (poll_id, option_index, user_id, created_at) VALUES (?, ?, ?, ?)',
              [pollId, optionIndex, userId, nowUtc()]
            );
          }
        } else if (existing) {
          await queryRun(
            'DELETE FROM poll_votes WHERE poll_id = ? AND option_index = ? AND user_id = ?',
            [pollId, optionIndex, userId]
          );
        } else {
          await queryRun(
            'INSERT INTO poll_votes (poll_id, option_index, user_id, created_at) VALUES (?, ?, ?, ?)',
            [pollId, optionIndex, userId, nowUtc()]
          );
        }

        const updatedPoll = await getPollByMessageId(poll.message_id);
        io.to(`conv:${convId}`).emit('poll:updated', {
          conversationId: convId,
          messageId: Number(poll.message_id),
          poll: updatedPoll,
        });
        cb?.({ ok: true, poll: updatedPoll });
      } catch (err) {
        console.error('poll:vote error:', err);
        cb?.({ ok: false, error: 'Không thể bình chọn.' });
      }
    });

    socket.on('message:react', async (payload, cb) => {
      try {
        const messageId = Number(payload?.messageId);
        const emoji = String(payload?.emoji || '').trim().slice(0, 8);
        if (!messageId || !emoji) return cb?.({ ok: false });

        const msg = await queryGet('SELECT * FROM messages WHERE id = ?', [messageId]);
        const convId = Number(msg?.conversation_id);
        if (!msg || Number(msg.is_deleted) === 1 || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false });
        }

        const existing = await queryGet(
          'SELECT 1 AS ok FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?',
          [messageId, userId, emoji]
        );

        if (existing) {
          await queryRun(
            'DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?',
            [messageId, userId, emoji]
          );
        } else {
          await queryRun(
            'INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)',
            [messageId, userId, emoji, nowUtc()]
          );
        }

        const reactions = await getMessageReactions(messageId);
        io.to(`conv:${convId}`).emit('message:reactions', {
          conversationId: convId,
          messageId,
          reactions,
        });
        cb?.({ ok: true, reactions });
      } catch {
        cb?.({ ok: false });
      }
    });

    socket.on('conversation:read', async (payload) => {
      try {
        const convId = Number(payload?.conversationId);
        const lastMessageId = Number(payload?.lastMessageId);
        if (!convId || !lastMessageId || !(await isConversationMember(convId, userId))) return;

        await queryRun(
          `UPDATE conversation_members
           SET last_read_message_id = CASE WHEN last_read_message_id > ? THEN last_read_message_id ELSE ? END
           WHERE conversation_id = ? AND user_id = ?`,
          [lastMessageId, lastMessageId, convId, userId]
        );

        const memberRow = await queryGet(
          'SELECT last_read_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
          [convId, userId]
        );
        io.to(`conv:${convId}`).emit('conversation:seen', {
          conversationId: convId,
          userId,
          lastReadMessageId: memberRow ? Number(memberRow.last_read_message_id) : lastMessageId,
        });

        const detail = enrichConversationForViewer(await getConversationDetail(convId, userId));
        if (detail) {
          io.to(`user:${userId}`).emit('conversation:updated', detail);
        }
      } catch (err) {
        console.error('conversation:read error:', err);
      }
    });

    // ----- Group 3: Interactive Activities -----
    socket.on('activity:get', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      cb?.({
        ok: true,
        watch: activityManager.getWatchState(convId),
        caro: activityManager.getCaroState(convId),
        chess: activityManager.getChessState(convId),
        board: activityManager.getBoardState(convId),
        stream: activityManager.getStreamSummary(convId),
        embed: activityManager.getWebEmbedState(convId),
        wordChain: activityManager.getWordChainState(convId),
        quiz: activityManager.getQuizState(convId),
      });
    });

    socket.on('watch:set-video', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const videoId = parseYouTubeId(payload?.url);
        if (!videoId) {
          return cb?.({ ok: false, error: 'Đường link YouTube không hợp lệ.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const resolvedTitle =
          String(payload?.title || '').trim().slice(0, 100) || (await fetchYouTubeTitle(videoId));
        const watch = activityManager.setWatchVideo(convId, videoId, freshUser, resolvedTitle);
        if (!watch) {
          return cb?.({ ok: false, error: 'Đường link YouTube không hợp lệ.' });
        }
        const sysMsg = await createSystemMessage(
          convId,
          userId,
          `${freshUser.displayName} đã mở Xem & Nghe chung: ${watch.title}`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, watch });
      } catch (err) {
        console.error('watch:set-video error:', err);
        cb?.({ ok: false, error: 'Không thể mở video.' });
      }
    });

    socket.on('watch:queue-add', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const videoId = parseYouTubeId(payload?.url);
        if (!videoId) {
          return cb?.({ ok: false, error: 'Đường link YouTube không hợp lệ.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const resolvedTitle =
          String(payload?.title || '').trim().slice(0, 100) || (await fetchYouTubeTitle(videoId));
        const res = activityManager.addToWatchQueue(convId, videoId, freshUser, resolvedTitle);
        if (!res.ok) return cb?.(res);

        const text = res.autoStarted
          ? `🎵 ${freshUser.displayName} đã mở phòng nghe nhạc chung: ${res.watch.title}`
          : `➕ ${freshUser.displayName} đã thêm vào hàng đợi: ${res.item.title}`;
        const sysMsg = await createSystemMessage(convId, userId, text, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: res.watch });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('watch:queue-add error:', err);
        cb?.({ ok: false, error: 'Không thể thêm vào hàng đợi.' });
      }
    });

    socket.on('watch:queue-play', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.playQueueItem(convId, String(payload?.itemId || ''), freshUser);
        if (!res.ok) return cb?.(res);
        io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: res.watch });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('watch:queue-play error:', err);
        cb?.({ ok: false, error: 'Không thể chuyển bài.' });
      }
    });

    socket.on('watch:queue-remove', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.removeFromWatchQueue(convId, String(payload?.itemId || ''));
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: res.watch });
      await emitConversationUpdate(convId, 'conversation:updated');
      cb?.(res);
    });

    socket.on('watch:queue-clear', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.clearWatchQueue(convId);
      io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: res.watch });
      await emitConversationUpdate(convId, 'conversation:updated');
      cb?.(res);
    });

    socket.on('watch:next', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(await getUserById(userId));
      const res = activityManager.advanceWatchQueue(convId, freshUser, {
        expectedVideoId: payload?.expectedVideoId ? String(payload.expectedVideoId) : null,
        fromEnded: Boolean(payload?.fromEnded),
      });
      if (!res.ok) return cb?.(res);
      if (!res.ignored) {
        io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: res.watch });
        await emitConversationUpdate(convId, 'conversation:updated');
      }
      cb?.(res);
    });

    socket.on('watch:loop', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.setWatchLoopMode(convId, String(payload?.loopMode || 'off'));
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: res.watch });
      cb?.(res);
    });

    socket.on('watch:sync', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      const freshUser = sanitizeUser(await getUserById(userId));
      const watch = activityManager.syncWatch(
        convId,
        { isPlaying: payload?.isPlaying, currentTime: payload?.currentTime },
        freshUser
      );
      if (watch) {
        socket.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch });
      }
    });

    socket.on('watch:stop', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.stopWatch(convId);
      io.to(`conv:${convId}`).emit('watch:state', { conversationId: convId, watch: null });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    // ----- Word Chain (Nối Từ) -----
    socket.on('wordchain:start', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.startWordChain(convId, freshUser, {
          turnSeconds: payload?.turnSeconds,
          startWord: payload?.startWord,
          soloPractice: payload?.soloPractice,
        });
        if (!res.ok) return cb?.(res);
        const sysMsg = await createSystemMessage(
          convId,
          userId,
          `🔤 ${freshUser.displayName} đã mở ván Nối Từ! Từ mở đầu: "${res.game.currentWord}" (${res.game.turnSeconds}s/lượt)`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('wordchain:state', { conversationId: convId, game: res.game });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('wordchain:start error:', err);
        cb?.({ ok: false, error: 'Không thể bắt đầu ván Nối Từ.' });
      }
    });

    socket.on('wordchain:reroll', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.rerollWordChain(convId);
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('wordchain:state', { conversationId: convId, game: res.game });
      cb?.(res);
    });

    socket.on('wordchain:submit', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(await getUserById(userId));
      const res = activityManager.submitWordChain(convId, freshUser, payload?.word);
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('wordchain:state', { conversationId: convId, game: res.game });
      if (res.finished && res.deadEnd) {
        const sysMsg = await createSystemMessage(
          convId,
          userId,
          `🏆 ${freshUser.displayName} tung từ khóa chết "${res.game.currentWord}" — hết đường nối và thắng ngay (+3 điểm thưởng)!`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        await emitConversationUpdate(convId, 'conversation:updated');
      }
      cb?.(res);
    });

    socket.on('wordchain:close', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.closeWordChain(convId);
      io.to(`conv:${convId}`).emit('wordchain:state', { conversationId: convId, game: null });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    // ----- Quick Trivia Quiz (Đố Vui Nhanh) -----
    socket.on('quiz:start', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.startQuiz(convId, freshUser, {
          category: payload?.category,
          totalQuestions: payload?.totalQuestions,
          questionSeconds: payload?.questionSeconds,
        });
        if (!res.ok) return cb?.(res);
        const catObj = res.game.categories.find((c) => c.id === res.game.category);
        const sysMsg = await createSystemMessage(
          convId,
          userId,
          `⚡ ${freshUser.displayName} đã mở ván Đố Vui Nhanh (${res.game.totalQuestions} câu · ${catObj?.label || 'Tất cả'})`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('quiz:state', { conversationId: convId, game: res.game });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('quiz:start error:', err);
        cb?.({ ok: false, error: 'Không thể bắt đầu Đố Vui.' });
      }
    });

    socket.on('quiz:answer', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(await getUserById(userId));
      const res = activityManager.answerQuiz(convId, freshUser, payload?.optionIndex);
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('quiz:state', { conversationId: convId, game: res.game });
      cb?.(res);
    });

    socket.on('quiz:next', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.advanceQuiz(convId);
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('quiz:state', { conversationId: convId, game: res.game });
      if (res.justFinished) {
        const top3 = (res.game.leaderboard || []).slice(0, 3);
        const summary =
          top3.length > 0
            ? `⚡ Đố Vui kết thúc! Bảng vàng: ${top3
                .map((e, i) => `#${i + 1} ${e.user.displayName} (${e.score}đ)`)
                .join(' · ')}`
            : '⚡ Ván Đố Vui đã kết thúc (chưa có ai trả lời).';
        const sysMsg = await createSystemMessage(convId, userId, summary, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        await emitConversationUpdate(convId, 'conversation:updated');
      }
      cb?.(res);
    });

    socket.on('quiz:close', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.closeQuiz(convId);
      io.to(`conv:${convId}`).emit('quiz:state', { conversationId: convId, game: null });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    socket.on('caro:start', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const game = activityManager.startCaro(convId, freshUser);
        const sysMsg = await createSystemMessage(
          convId,
          userId,
          `${freshUser.displayName} đã mở bàn Cờ Caro (chờ đối thủ)`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, game });
      } catch (err) {
        console.error('caro:start error:', err);
        cb?.({ ok: false, error: 'Không thể mở ván cờ.' });
      }
    });

    socket.on('caro:join', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.joinCaro(convId, freshUser);
        if (!res.ok) return cb?.(res);
        if (res.started) {
          const sysMsg = await createSystemMessage(
            convId,
            userId,
            `${freshUser.displayName} đã tham gia ván Cờ Caro`,
            'system'
          );
          io.to(`conv:${convId}`).emit('message:new', sysMsg);
        }
        io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game: res.game });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('caro:join error:', err);
        cb?.({ ok: false, error: 'Không thể tham gia ván cờ.' });
      }
    });

    socket.on('caro:move', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const res = activityManager.makeMove(convId, userId, payload?.row, payload?.col);
        if (!res.ok) return cb?.(res);
        io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game: res.game });
        if (res.finished) {
          const text = res.draw
            ? 'Ván Cờ Caro kết thúc hòa!'
            : `🏆 ${res.winnerUser.displayName} đã thắng ván Cờ Caro!`;
          const sysMsg = await createSystemMessage(convId, userId, text, 'system');
          io.to(`conv:${convId}`).emit('message:new', sysMsg);
          await emitConversationUpdate(convId, 'conversation:updated');
        }
        cb?.(res);
      } catch (err) {
        console.error('caro:move error:', err);
        cb?.({ ok: false, error: 'Không thể đánh nước cờ.' });
      }
    });

    socket.on('caro:reset', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const game = activityManager.resetCaro(convId);
      if (game) {
        io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game });
      }
      cb?.({ ok: Boolean(game), game });
    });

    socket.on('caro:close', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.closeCaro(convId);
      io.to(`conv:${convId}`).emit('caro:state', { conversationId: convId, game: null });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    // ----- Cờ Vua (Chess) -----
    socket.on('chess:start', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const solo = Boolean(payload?.solo);
        const game = activityManager.startChess(convId, freshUser, { solo });
        const sysMsg = await createSystemMessage(
          convId,
          userId,
          solo
            ? `♟️ ${freshUser.displayName} đã mở bàn Cờ Vua (tự đánh / tập luyện)`
            : `♟️ ${freshUser.displayName} đã mở bàn Cờ Vua (chờ đối thủ cầm quân Đen)`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('chess:state', { conversationId: convId, game });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.({ ok: true, game });
      } catch (err) {
        console.error('chess:start error:', err);
        cb?.({ ok: false, error: 'Không thể mở bàn Cờ Vua.' });
      }
    });

    socket.on('chess:join', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.joinChess(convId, freshUser);
        if (!res.ok) return cb?.(res);
        if (res.started) {
          const sysMsg = await createSystemMessage(
            convId,
            userId,
            `♟️ ${freshUser.displayName} đã tham gia ván Cờ Vua (cầm quân Đen)`,
            'system'
          );
          io.to(`conv:${convId}`).emit('message:new', sysMsg);
        }
        io.to(`conv:${convId}`).emit('chess:state', { conversationId: convId, game: res.game });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('chess:join error:', err);
        cb?.({ ok: false, error: 'Không thể tham gia bàn Cờ Vua.' });
      }
    });

    socket.on('chess:move', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const res = activityManager.moveChess(convId, userId, {
          from: payload?.from,
          to: payload?.to,
          promotion: payload?.promotion,
        });
        if (!res.ok) return cb?.(res);
        io.to(`conv:${convId}`).emit('chess:state', { conversationId: convId, game: res.game });
        if (res.finished) {
          const reasonLabel =
            res.game.endReason === 'stalemate'
              ? 'hết nước đi (Stalemate)'
              : res.game.endReason === 'threefold'
                ? 'lặp lại thế cờ 3 lần'
                : res.game.endReason === 'insufficient'
                  ? 'không đủ lực lượng chiếu hết'
                  : 'hòa';
          const text = res.draw
            ? `♟️ Ván Cờ Vua kết thúc hòa (${reasonLabel})!`
            : `🏆 Chiếu hết! ${res.winnerUser?.displayName || (res.game.winner === 'w' ? 'Trắng' : 'Đen')} đã thắng ván Cờ Vua!`;
          const sysMsg = await createSystemMessage(convId, userId, text, 'system');
          io.to(`conv:${convId}`).emit('message:new', sysMsg);
          await emitConversationUpdate(convId, 'conversation:updated');
        }
        cb?.(res);
      } catch (err) {
        console.error('chess:move error:', err);
        cb?.({ ok: false, error: 'Không thể thực hiện nước đi.' });
      }
    });

    socket.on('chess:resign', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const res = activityManager.resignChess(convId, userId);
      if (!res.ok) return cb?.(res);
      io.to(`conv:${convId}`).emit('chess:state', { conversationId: convId, game: res.game });
      const text = `♟️ ${res.loserUser?.displayName || 'Một người chơi'} đã đầu hàng. 🏆 ${res.winnerUser?.displayName || (res.winnerColor === 'w' ? 'Trắng' : 'Đen')} thắng ván Cờ Vua!`;
      const sysMsg = await createSystemMessage(convId, userId, text, 'system');
      io.to(`conv:${convId}`).emit('message:new', sysMsg);
      await emitConversationUpdate(convId, 'conversation:updated');
      cb?.(res);
    });

    socket.on('chess:reset', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const game = activityManager.resetChess(convId);
      if (game) {
        io.to(`conv:${convId}`).emit('chess:state', { conversationId: convId, game });
      }
      cb?.({ ok: Boolean(game), game });
    });

    socket.on('chess:close', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.closeChess(convId);
      io.to(`conv:${convId}`).emit('chess:state', { conversationId: convId, game: null });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    socket.on('draw:open', async (payload, cb) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) {
        return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
      }
      const freshUser = sanitizeUser(await getUserById(userId));
      const board = activityManager.openBoard(convId, freshUser);
      io.to(`conv:${convId}`).emit('draw:state', { conversationId: convId, active: true });
      await emitConversationUpdate(convId, 'conversation:updated');
      cb?.({ ok: true, board });
    });

    socket.on('draw:stroke', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      const freshUser = sanitizeUser(await getUserById(userId));
      const safeStrokes = activityManager.addStrokes(convId, payload?.strokes, freshUser);
      if (safeStrokes.length > 0) {
        socket.to(`conv:${convId}`).emit('draw:strokes', { conversationId: convId, strokes: safeStrokes });
      }
    });

    socket.on('draw:clear', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      const freshUser = sanitizeUser(await getUserById(userId));
      activityManager.clearBoard(convId, freshUser);
      io.to(`conv:${convId}`).emit('draw:cleared', { conversationId: convId });
    });

    socket.on('draw:close', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.closeBoard(convId);
      io.to(`conv:${convId}`).emit('draw:state', { conversationId: convId, active: false });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    // ----- Go Live: Browser / Screen Broadcast -----
    socket.on('stream:start', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const cleanTitle = String(payload?.title || '').trim().slice(0, 80);
        const { previousHostSocketId, stream } = activityManager.startStream(
          convId,
          socket.id,
          freshUser,
          cleanTitle
        );

        if (previousHostSocketId && previousHostSocketId !== socket.id) {
          io.to(previousHostSocketId).emit('stream:ended', {
            conversationId: convId,
            reason: 'replaced',
          });
        }

        const actor = await getMemberEffectiveName(convId, userId, freshUser.displayName);
        const text = cleanTitle
          ? `🖥️ ${actor} đã bắt đầu chiếu màn hình: "${cleanTitle}"`
          : `🖥️ ${actor} đã bắt đầu chiếu màn hình`;
        const sysMsg = await createSystemMessage(convId, userId, text, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('stream:state', { conversationId: convId, stream });
        await emitConversationUpdate(convId, 'conversation:updated');

        cb?.({ ok: true, stream });
      } catch (err) {
        console.error('stream:start error:', err);
        cb?.({ ok: false, error: 'Không thể bắt đầu chiếu màn hình.' });
      }
    });

    socket.on('stream:join', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.joinStream(convId, socket.id, freshUser);
        if (!res.ok) return cb?.(res);

        if (!res.isHost) {
          io.to(res.hostSocketId).emit('stream:viewer-joined', {
            conversationId: convId,
            viewerSocketId: socket.id,
            viewer: res.viewer,
          });
        }
        io.to(`conv:${convId}`).emit('stream:state', { conversationId: convId, stream: res.stream });
        cb?.({ ok: true, isHost: res.isHost, stream: res.stream });
      } catch (err) {
        console.error('stream:join error:', err);
        cb?.({ ok: false, error: 'Không thể xem buổi chiếu.' });
      }
    });

    socket.on('stream:offer', (payload) => {
      const convId = Number(payload?.conversationId);
      const targetSocketId = String(payload?.targetSocketId || '');
      const s = activityManager.getStream(convId);
      if (!s || s.hostSocketId !== socket.id || !s.viewers.has(targetSocketId)) return;
      io.to(targetSocketId).emit('stream:offer', {
        conversationId: convId,
        fromSocketId: socket.id,
        offer: payload.offer,
      });
    });

    socket.on('stream:answer', (payload) => {
      const convId = Number(payload?.conversationId);
      const targetSocketId = String(payload?.targetSocketId || '');
      const s = activityManager.getStream(convId);
      if (!s || !s.viewers.has(socket.id) || targetSocketId !== s.hostSocketId) return;
      io.to(targetSocketId).emit('stream:answer', {
        conversationId: convId,
        fromSocketId: socket.id,
        answer: payload.answer,
      });
    });

    socket.on('stream:ice-candidate', (payload) => {
      const convId = Number(payload?.conversationId);
      const targetSocketId = String(payload?.targetSocketId || '');
      const s = activityManager.getStream(convId);
      if (!s) return;
      const fromInStream = s.hostSocketId === socket.id || s.viewers.has(socket.id);
      const toInStream = s.hostSocketId === targetSocketId || s.viewers.has(targetSocketId);
      if (!fromInStream || !toInStream) return;
      io.to(targetSocketId).emit('stream:ice-candidate', {
        conversationId: convId,
        fromSocketId: socket.id,
        candidate: payload.candidate,
      });
    });

    socket.on('stream:leave', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId) return;
      const res = activityManager.leaveStream(convId, socket.id);
      if (res.removed) await emitStreamLeaveResult(res);
    });

    // ----- Web Embed (Nhúng trang web chung) -----
    socket.on('embed:set', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const freshUser = sanitizeUser(await getUserById(userId));
        const res = activityManager.setWebEmbed(convId, payload?.url, freshUser, payload?.title);
        if (!res.ok) return cb?.(res);

        const sysMsg = await createSystemMessage(
          convId,
          userId,
          `🌐 ${freshUser.displayName} đã nhúng trang web: ${res.embed.title}`,
          'system'
        );
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        io.to(`conv:${convId}`).emit('embed:state', { conversationId: convId, embed: res.embed });
        await emitConversationUpdate(convId, 'conversation:updated');
        cb?.(res);
      } catch (err) {
        console.error('embed:set error:', err);
        cb?.({ ok: false, error: 'Không thể nhúng trang web này.' });
      }
    });

    socket.on('embed:stop', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      activityManager.stopWebEmbed(convId);
      io.to(`conv:${convId}`).emit('embed:state', { conversationId: convId, embed: null });
      await emitConversationUpdate(convId, 'conversation:updated');
    });

    // ----- Floating Sticker Toss -----
    let lastFloatMs = 0;
    socket.on('sticker:float', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const now = Date.now();
        if (now - lastFloatMs < 250) {
          return cb?.({ ok: true, throttled: true });
        }
        lastFloatMs = now;

        const stickerId =
          typeof payload?.stickerId === 'string' && /^[a-zA-Z0-9_:-]{1,40}$/.test(payload.stickerId)
            ? payload.stickerId
            : '';
        const imageUrl = isSafeImageUploadUrl(payload?.imageUrl) ? payload.imageUrl : '';
        const label = String(payload?.label || '').trim().slice(0, 30);

        if (!stickerId && !imageUrl) {
          return cb?.({ ok: false, error: 'Sticker không hợp lệ.' });
        }

        const senderName = await getMemberEffectiveName(convId, userId, socket.user.displayName);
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

    // ----- Security: Screenshot / Save / Print Alert -----
    socket.on('security:capture-alert', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }

        const key = `${userId}:${convId}`;
        const now = Date.now();
        const prev = captureAlertCooldowns.get(key) || 0;
        if (now - prev < CAPTURE_COOLDOWN_MS) {
          return cb?.({ ok: true, throttled: true });
        }
        captureAlertCooldowns.set(key, now);

        const name = await getMemberEffectiveName(convId, userId, socket.user.displayName);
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

        const sysMsg = await createSystemMessage(convId, userId, text, 'system');
        io.to(`conv:${convId}`).emit('message:new', sysMsg);
        await emitConversationUpdate(convId, 'conversation:updated');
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

    socket.on('typing:start', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      socket.to(`conv:${convId}`).emit('typing:update', {
        conversationId: convId,
        userId,
        displayName: socket.user.displayName,
        isTyping: true,
      });
    });

    socket.on('typing:stop', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      socket.to(`conv:${convId}`).emit('typing:update', {
        conversationId: convId,
        userId,
        displayName: socket.user.displayName,
        isTyping: false,
      });
    });

    // ----- WebRTC Call Signaling -----
    socket.on('call:start', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        const callType = payload?.callType === 'video' ? 'video' : 'audio';
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const conv = await queryGet('SELECT * FROM conversations WHERE id = ?', [convId]);
        if (!conv) return cb?.({ ok: false, error: 'Không tìm thấy cuộc trò chuyện.' });

        const freshUser = sanitizeUser(await getUserById(userId));
        const result = callManager.startOrJoinCall({
          conversationId: convId,
          convType: conv.type,
          callType,
          socketId: socket.id,
          user: freshUser,
          audioEnabled: payload?.audioEnabled !== false,
          videoEnabled:
            typeof payload?.videoEnabled === 'boolean' ? payload.videoEnabled : callType === 'video',
        });

        for (const oldSid of result.replacedSocketIds) {
          const oldSock = io.sockets.sockets.get(oldSid);
          if (oldSock) oldSock.leave(`call:${convId}`);
          io.to(`call:${convId}`).emit('call:peer-left', { conversationId: convId, socketId: oldSid });
        }

        socket.join(`call:${convId}`);

        if (result.isNew) {
          const label = callType === 'video' ? 'cuộc gọi video' : 'cuộc gọi thoại';
          const callMsg = await createSystemMessage(
            convId,
            userId,
            `${freshUser.displayName} đã bắt đầu ${label}`,
            'call'
          );
          io.to(`conv:${convId}`).emit('message:new', callMsg);
          await emitConversationUpdate(convId, 'conversation:updated');

          const convName = conv.type === 'dm' ? freshUser.displayName : conv.name;
          const memberIds = await getConversationMemberIds(convId);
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

    socket.on('call:join', async (payload, cb) => {
      try {
        const convId = Number(payload?.conversationId);
        if (!convId || !(await isConversationMember(convId, userId))) {
          return cb?.({ ok: false, error: 'Bạn không thuộc cuộc trò chuyện này.' });
        }
        const activeCall = callManager.getCall(convId);
        if (!activeCall) {
          return cb?.({ ok: false, error: 'Cuộc gọi đã kết thúc.' });
        }

        const freshUser = sanitizeUser(await getUserById(userId));
        const result = callManager.startOrJoinCall({
          conversationId: convId,
          convType: activeCall.convType,
          callType: activeCall.callType,
          socketId: socket.id,
          user: freshUser,
          audioEnabled: payload?.audioEnabled !== false,
          videoEnabled:
            typeof payload?.videoEnabled === 'boolean'
              ? payload.videoEnabled
              : activeCall.callType === 'video',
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

    socket.on('call:decline', async (payload) => {
      const convId = Number(payload?.conversationId);
      if (!convId || !(await isConversationMember(convId, userId))) return;
      const room = callManager.getCall(convId);
      if (!room) return;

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

    socket.on('disconnect', async () => {
      const sids = onlineUsers.get(userId);
      if (sids) {
        sids.delete(socket.id);
        if (sids.size === 0) onlineUsers.delete(userId);
      }

      const leaveResults = callManager.leaveAllCallsForSocket(socket.id);
      for (const res of leaveResults) {
        emitCallLeaveResult(res);
      }

      const streamResults = activityManager.leaveAllStreamsForSocket(socket.id);
      for (const res of streamResults) {
        if (res.removed) await emitStreamLeaveResult(res);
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

async function emitStreamLeaveResult(result) {
  const { conversationId, ended, hostSocketId, viewerSocketId, stream } = result;
  if (ended) {
    io.to(`conv:${conversationId}`).emit('stream:ended', {
      conversationId,
      reason: 'host-left',
    });
    io.to(`conv:${conversationId}`).emit('stream:state', {
      conversationId,
      stream: null,
    });
    await emitConversationUpdate(conversationId, 'conversation:updated');
  } else if (hostSocketId) {
    io.to(hostSocketId).emit('stream:viewer-left', {
      conversationId,
      viewerSocketId,
    });
    io.to(`conv:${conversationId}`).emit('stream:state', {
      conversationId,
      stream,
    });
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
  await initDb();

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
    activityManager.clearAllTimers();
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '0.0.0.0', () => {
      server.off('error', reject);
      const proto = USE_HTTPS ? 'https' : 'http';
      const actualPort = server.address()?.port || PORT;
      const lanIps = getLocalIPv4Addresses();
      console.log('');
      console.log('===============================================');
      console.log('   TỤ HỌP - Nhắn tin & Gọi thoại/video nội bộ');
      console.log('===============================================');
      console.log(`   Máy này:     ${proto}://localhost:${actualPort}`);
      console.log(`   Database:    ${isPostgres ? 'PostgreSQL (bền vững)' : 'SQLite cục bộ'}`);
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
      resolve();
    });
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
