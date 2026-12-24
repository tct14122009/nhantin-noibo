const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { getUserById, sanitizeUser } = require('./db');

const AVATAR_COLORS = [
  '#0F766E',
  '#C2410C',
  '#1D4ED8',
  '#B45309',
  '#BE123C',
  '#15803D',
  '#0369A1',
  '#A16207',
];

function loadJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const secretPath = path.join(__dirname, '..', 'data', '.jwt_secret');
  fs.mkdirSync(path.dirname(secretPath), { recursive: true });
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

const JWT_SECRET = loadJwtSecret();

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: '14d' }
  );
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

function pickAvatarColor(seed) {
  if (typeof seed === 'number') {
    return AVATAR_COLORS[Math.abs(seed) % AVATAR_COLORS.length];
  }
  let hash = 0;
  const str = String(seed || '');
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  }
  try {
    const payload = verifyToken(match[1]);
    const userRow = await getUserById(payload.sub);
    if (!userRow) {
      return res.status(401).json({ error: 'Tài khoản không tồn tại.' });
    }
    if (Number(userRow.is_active) !== 1) {
      return res.status(403).json({ error: 'Tài khoản đã bị khóa bởi quản trị viên.' });
    }
    req.user = sanitizeUser(userRow);
    req.userRow = userRow;
    next();
  } catch {
    return res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Bạn không có quyền quản trị viên.' });
  }
  next();
}

module.exports = {
  AVATAR_COLORS,
  signToken,
  verifyToken,
  pickAvatarColor,
  requireAuth,
  requireAdmin,
};
