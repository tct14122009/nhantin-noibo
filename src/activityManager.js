const { Chess } = require('chess.js');
const { WORD_CHAIN_STARTERS, QUIZ_CATEGORIES, QUIZ_QUESTIONS } = require('./gameData');
const { hasVietnameseWord, countNextWords, pickValidStarter, getDictStats } = require('./vietnameseDict');

const CARO_SIZE = 15;
const MAX_BOARD_STROKES = 3000;
const MAX_EMBED_HISTORY = 8;

function parseEmbedUrl(input) {
  let raw = String(input || '').trim();
  if (!raw) return null;

  if (/<iframe/i.test(raw)) {
    const match = raw.match(/<iframe\b[^>]*\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    if (!match) return null;
    raw = (match[1] || match[2] || match[3] || '').trim();
  }

  raw = raw.replace(/&amp;/g, '&').trim();
  if (!raw) return null;

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:[/:?#]|$)/.test(raw)) {
      raw = `https://${raw}`;
    } else {
      return null;
    }
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  if (parsed.protocol !== 'https:' && !isLocalHttp) return null;

  let finalUrl = parsed.toString();
  const ytId = parseYouTubeId(finalUrl);
  if (ytId) {
    finalUrl = `https://www.youtube.com/embed/${ytId}`;
  }
  if (finalUrl.length > 2048) return null;

  let finalParsed;
  try {
    finalParsed = new URL(finalUrl);
  } catch {
    return null;
  }

  return {
    url: finalUrl,
    host: finalParsed.hostname.replace(/^www\./, ''),
  };
}
const MAX_WATCH_QUEUE = 40;
const ALLOWED_LOOP_MODES = new Set(['off', 'queue', 'one']);
const ALLOWED_WC_TURNS = new Set([15, 20, 30]);
const ALLOWED_QUIZ_COUNTS = new Set([5, 8, 10]);
const ALLOWED_QUIZ_TURNS = new Set([10, 15, 20]);

function normalizeVietnameseWord(raw) {
  return String(raw || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function validateTwoSyllableWord(norm) {
  if (!norm) return { ok: false, error: 'Vui lòng nhập một cụm 2 tiếng.' };
  const parts = norm.split(' ');
  if (parts.length !== 2) {
    return { ok: false, error: 'Chỉ nhập đúng 2 tiếng (vd: hoa hồng, cà phê).' };
  }
  const sylRe = /^[\p{L}]{1,12}$/u;
  if (!sylRe.test(parts[0]) || !sylRe.test(parts[1])) {
    return { ok: false, error: 'Từ chỉ được chứa chữ cái, không dùng số hoặc ký tự đặc biệt.' };
  }
  if (parts[0] === parts[1]) {
    return { ok: false, error: 'Không dùng 2 tiếng giống hệt nhau nhé!' };
  }
  return { ok: true, parts };
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isFastGameTimersAllowed() {
  return process.env.ALLOW_FAST_GAME_TIMERS === '1';
}

function parseYouTubeId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;

  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
      if (markerIdx >= 0 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function pickUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl || '',
  };
}

class ActivityManager {
  constructor() {
    this.watchRooms = new Map(); // convId -> { videoId, title, isPlaying, currentTime, updatedAtMs, updatedBy, loopMode, queue }
    this.caroGames = new Map();  // convId -> game state
    this.chessGames = new Map(); // convId -> chess game state
    this.boards = new Map();     // convId -> { active, strokes, updatedBy }
    this.liveStreams = new Map(); // convId -> { conversationId, hostSocketId, hostUser, title, startedAt, viewers: Map<socketId, user> }
    this.webEmbeds = new Map();  // convId -> { url, host, title, updatedAt, updatedBy, history }
    this.wordChains = new Map(); // convId -> word chain state
    this.wordChainTimers = new Map(); // convId -> Timeout
    this.quizzes = new Map();    // convId -> quiz state
    this.quizTimers = new Map(); // convId -> Timeout
    this.hooks = {};
  }

  setHooks(hooks = {}) {
    this.hooks = { ...this.hooks, ...hooks };
  }

  clearAllTimers() {
    for (const timer of this.wordChainTimers.values()) clearTimeout(timer);
    this.wordChainTimers.clear();
    for (const timer of this.quizTimers.values()) clearTimeout(timer);
    this.quizTimers.clear();
  }

  // ---------- Watch Together & Music Queue ----------
  createQueueItem(videoId, user, title = '') {
    const cleanTitle = String(title || '').trim().slice(0, 100);
    return {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      videoId,
      title: cleanTitle || `YouTube · ${videoId}`,
      addedBy: pickUser(user),
      addedAt: new Date().toISOString(),
    };
  }

  setWatchVideo(conversationId, urlOrId, user, title = '') {
    const videoId = parseYouTubeId(urlOrId);
    if (!videoId) return null;
    const convId = Number(conversationId);
    const existing = this.watchRooms.get(convId);
    const cleanTitle = String(title || '').trim().slice(0, 100);
    const state = {
      videoId,
      title: cleanTitle || `YouTube · ${videoId}`,
      isPlaying: true,
      currentTime: 0,
      updatedAtMs: Date.now(),
      updatedBy: pickUser(user),
      loopMode: existing?.loopMode || 'off',
      queue: Array.isArray(existing?.queue) ? existing.queue : [],
    };
    this.watchRooms.set(convId, state);
    return this.getWatchState(convId);
  }

  addToWatchQueue(conversationId, urlOrId, user, title = '') {
    const videoId = parseYouTubeId(urlOrId);
    if (!videoId) return { ok: false, error: 'Đường link YouTube không hợp lệ.' };
    const convId = Number(conversationId);
    const existing = this.watchRooms.get(convId);

    if (!existing || !existing.videoId) {
      const watch = this.setWatchVideo(convId, videoId, user, title);
      return {
        ok: true,
        autoStarted: true,
        watch,
        item: {
          videoId: watch.videoId,
          title: watch.title,
          addedBy: watch.updatedBy,
        },
      };
    }

    if (existing.queue.length >= MAX_WATCH_QUEUE) {
      return { ok: false, error: `Hàng đợi đã đầy (tối đa ${MAX_WATCH_QUEUE} bài).` };
    }

    const item = this.createQueueItem(videoId, user, title);
    existing.queue.push(item);
    return {
      ok: true,
      autoStarted: false,
      watch: this.getWatchState(convId),
      item: { ...item },
    };
  }

  playQueueItem(conversationId, itemId, user) {
    const convId = Number(conversationId);
    const room = this.watchRooms.get(convId);
    if (!room) return { ok: false, error: 'Chưa có phòng phát nhạc nào.' };
    const idx = room.queue.findIndex((q) => q.id === itemId);
    if (idx < 0) return { ok: false, error: 'Không tìm thấy bài này trong hàng đợi.' };
    const [picked] = room.queue.splice(idx, 1);
    room.videoId = picked.videoId;
    room.title = picked.title || `YouTube · ${picked.videoId}`;
    room.isPlaying = true;
    room.currentTime = 0;
    room.updatedAtMs = Date.now();
    room.updatedBy = pickUser(user);
    return { ok: true, watch: this.getWatchState(convId), item: picked };
  }

  removeFromWatchQueue(conversationId, itemId) {
    const convId = Number(conversationId);
    const room = this.watchRooms.get(convId);
    if (!room) return { ok: false, error: 'Chưa có phòng phát nhạc nào.' };
    const idx = room.queue.findIndex((q) => q.id === itemId);
    if (idx < 0) return { ok: false, error: 'Không tìm thấy bài cần xóa.' };
    room.queue.splice(idx, 1);
    return { ok: true, watch: this.getWatchState(convId) };
  }

  clearWatchQueue(conversationId) {
    const convId = Number(conversationId);
    const room = this.watchRooms.get(convId);
    if (!room) return { ok: true, watch: null };
    room.queue = [];
    return { ok: true, watch: this.getWatchState(convId) };
  }

  setWatchLoopMode(conversationId, loopMode) {
    const convId = Number(conversationId);
    const mode = ALLOWED_LOOP_MODES.has(loopMode) ? loopMode : 'off';
    const room = this.watchRooms.get(convId);
    if (!room) return { ok: false, error: 'Hãy mở một video trước khi đổi chế độ lặp.' };
    room.loopMode = mode;
    return { ok: true, watch: this.getWatchState(convId) };
  }

  advanceWatchQueue(conversationId, user, { expectedVideoId = null, fromEnded = false } = {}) {
    const convId = Number(conversationId);
    const room = this.watchRooms.get(convId);
    if (!room || !room.videoId) return { ok: false, error: 'Chưa có video nào đang phát.' };

    if (fromEnded && expectedVideoId && room.videoId !== expectedVideoId) {
      return { ok: true, ignored: true, watch: this.getWatchState(convId) };
    }

    const now = Date.now();
    if (fromEnded && room.loopMode === 'one') {
      if (now - room.updatedAtMs < 2000) {
        return { ok: true, ignored: true, watch: this.getWatchState(convId) };
      }
      room.currentTime = 0;
      room.isPlaying = true;
      room.updatedAtMs = now;
      return { ok: true, watch: this.getWatchState(convId), loopedOne: true };
    }

    if (room.loopMode === 'queue') {
      if (room.queue.length === 0) {
        if (fromEnded && now - room.updatedAtMs < 2000) {
          return { ok: true, ignored: true, watch: this.getWatchState(convId) };
        }
        room.currentTime = 0;
        room.isPlaying = true;
        room.updatedAtMs = now;
        return { ok: true, watch: this.getWatchState(convId), loopedOne: true };
      }
      const prevTrack = this.createQueueItem(room.videoId, room.updatedBy || user, room.title);
      const nextTrack = room.queue.shift();
      room.queue.push(prevTrack);
      room.videoId = nextTrack.videoId;
      room.title = nextTrack.title || `YouTube · ${nextTrack.videoId}`;
      room.isPlaying = true;
      room.currentTime = 0;
      room.updatedAtMs = now;
      room.updatedBy = pickUser(user);
      return { ok: true, watch: this.getWatchState(convId), nextTrack };
    }

    // loopMode === 'off'
    if (room.queue.length === 0) {
      if (fromEnded) {
        room.isPlaying = false;
        room.updatedAtMs = now;
        return { ok: true, endedQueue: true, watch: this.getWatchState(convId) };
      }
      return { ok: false, error: 'Hàng đợi đang trống.' };
    }

    const nextTrack = room.queue.shift();
    room.videoId = nextTrack.videoId;
    room.title = nextTrack.title || `YouTube · ${nextTrack.videoId}`;
    room.isPlaying = true;
    room.currentTime = 0;
    room.updatedAtMs = now;
    room.updatedBy = pickUser(user);
    return { ok: true, watch: this.getWatchState(convId), nextTrack };
  }

  syncWatch(conversationId, { isPlaying, currentTime }, user) {
    const convId = Number(conversationId);
    const existing = this.watchRooms.get(convId);
    if (!existing) return null;
    if (typeof isPlaying === 'boolean') existing.isPlaying = isPlaying;
    if (Number.isFinite(Number(currentTime)) && Number(currentTime) >= 0) {
      existing.currentTime = Number(currentTime);
    }
    existing.updatedAtMs = Date.now();
    existing.updatedBy = pickUser(user);
    return this.getWatchState(convId);
  }

  stopWatch(conversationId) {
    this.watchRooms.delete(Number(conversationId));
  }

  getWatchState(conversationId) {
    const s = this.watchRooms.get(Number(conversationId));
    if (!s) return null;
    const elapsedSec = s.isPlaying ? Math.max(0, (Date.now() - s.updatedAtMs) / 1000) : 0;
    return {
      videoId: s.videoId,
      title: s.title || `YouTube · ${s.videoId}`,
      isPlaying: s.isPlaying,
      currentTime: Math.round((s.currentTime + elapsedSec) * 100) / 100,
      updatedAtMs: Date.now(),
      updatedBy: s.updatedBy,
      loopMode: s.loopMode || 'off',
      queue: Array.isArray(s.queue) ? s.queue.map((q) => ({ ...q })) : [],
    };
  }

  // ---------- Cờ Caro 15x15 ----------
  startCaro(conversationId, user) {
    const convId = Number(conversationId);
    const game = {
      size: CARO_SIZE,
      cells: Array(CARO_SIZE * CARO_SIZE).fill(null),
      playerX: pickUser(user),
      playerO: null,
      turn: 'X',
      status: 'waiting',
      winner: null,
      winCells: [],
      lastMove: null,
      scores: { X: 0, O: 0 },
    };
    this.caroGames.set(convId, game);
    return this.getCaroState(convId);
  }

  joinCaro(conversationId, user) {
    const convId = Number(conversationId);
    const game = this.caroGames.get(convId);
    if (!game) return { ok: false, error: 'Chưa có ván Cờ Caro nào.' };
    if (game.playerX && game.playerX.id === user.id) {
      return { ok: true, game: this.getCaroState(convId) };
    }
    if (game.playerO && game.playerO.id === user.id) {
      return { ok: true, game: this.getCaroState(convId) };
    }
    if (game.status !== 'waiting' || game.playerO) {
      return { ok: false, error: 'Ván cờ đã đủ 2 người chơi.' };
    }
    game.playerO = pickUser(user);
    game.status = 'playing';
    return { ok: true, game: this.getCaroState(convId), started: true };
  }

  makeMove(conversationId, userId, row, col) {
    const convId = Number(conversationId);
    const game = this.caroGames.get(convId);
    if (!game) return { ok: false, error: 'Không tìm thấy ván cờ.' };
    if (game.status !== 'playing') return { ok: false, error: 'Ván cờ chưa bắt đầu hoặc đã kết thúc.' };

    const r = Number(row);
    const c = Number(col);
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= game.size || c < 0 || c >= game.size) {
      return { ok: false, error: 'Nước đi không hợp lệ.' };
    }

    const expectedPlayer = game.turn === 'X' ? game.playerX : game.playerO;
    if (!expectedPlayer || expectedPlayer.id !== userId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }

    const idx = r * game.size + c;
    if (game.cells[idx] !== null) {
      return { ok: false, error: 'Ô này đã được đánh.' };
    }

    const mark = game.turn;
    game.cells[idx] = mark;
    game.lastMove = { row: r, col: c, mark };

    const winCells = this.findCaroWin(game, r, c, mark);
    if (winCells) {
      game.status = 'finished';
      game.winner = mark;
      game.winCells = winCells;
      game.scores[mark] += 1;
      return {
        ok: true,
        game: this.getCaroState(convId),
        finished: true,
        winnerUser: expectedPlayer,
      };
    }

    if (game.cells.every((cell) => cell !== null)) {
      game.status = 'finished';
      game.winner = 'draw';
      game.winCells = [];
      return { ok: true, game: this.getCaroState(convId), finished: true, draw: true };
    }

    game.turn = mark === 'X' ? 'O' : 'X';
    return { ok: true, game: this.getCaroState(convId) };
  }

  findCaroWin(game, row, col, mark) {
    const dirs = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];
    for (const [dr, dc] of dirs) {
      const cells = [[row, col]];
      for (const sign of [-1, 1]) {
        let nr = row + dr * sign;
        let nc = col + dc * sign;
        while (
          nr >= 0 &&
          nr < game.size &&
          nc >= 0 &&
          nc < game.size &&
          game.cells[nr * game.size + nc] === mark
        ) {
          cells.push([nr, nc]);
          nr += dr * sign;
          nc += dc * sign;
        }
      }
      if (cells.length >= 5) {
        return cells.map(([r, c]) => r * game.size + c);
      }
    }
    return null;
  }

  resetCaro(conversationId) {
    const convId = Number(conversationId);
    const game = this.caroGames.get(convId);
    if (!game) return null;
    game.cells = Array(game.size * game.size).fill(null);
    game.turn = 'X';
    game.winner = null;
    game.winCells = [];
    game.lastMove = null;
    if (game.playerX && game.playerO) {
      // Swap X/O so each player gets a turn going first
      const prevX = game.playerX;
      game.playerX = game.playerO;
      game.playerO = prevX;
      const prevScoreX = game.scores.X;
      game.scores.X = game.scores.O;
      game.scores.O = prevScoreX;
      game.status = 'playing';
    } else {
      game.status = 'waiting';
    }
    return this.getCaroState(convId);
  }

  closeCaro(conversationId) {
    this.caroGames.delete(Number(conversationId));
  }

  getCaroState(conversationId) {
    const g = this.caroGames.get(Number(conversationId));
    if (!g) return null;
    return {
      size: g.size,
      cells: [...g.cells],
      playerX: g.playerX,
      playerO: g.playerO,
      turn: g.turn,
      status: g.status,
      winner: g.winner,
      winCells: [...g.winCells],
      lastMove: g.lastMove ? { ...g.lastMove } : null,
      scores: { ...g.scores },
    };
  }

  // ---------- Whiteboard ----------
  openBoard(conversationId, user) {
    const convId = Number(conversationId);
    if (!this.boards.has(convId)) {
      this.boards.set(convId, { active: true, strokes: [], updatedBy: pickUser(user) });
    } else {
      this.boards.get(convId).active = true;
    }
    return this.getBoardState(convId);
  }

  addStrokes(conversationId, strokes, user) {
    const convId = Number(conversationId);
    if (!this.boards.has(convId)) {
      this.boards.set(convId, { active: true, strokes: [], updatedBy: pickUser(user) });
    }
    const board = this.boards.get(convId);
    board.active = true;
    board.updatedBy = pickUser(user);

    const safeStrokes = [];
    for (const s of Array.isArray(strokes) ? strokes.slice(0, 120) : []) {
      const x0 = Number(s?.x0);
      const y0 = Number(s?.y0);
      const x1 = Number(s?.x1);
      const y1 = Number(s?.y1);
      const size = Math.min(Math.max(Number(s?.size) || 4, 1), 32);
      const color =
        typeof s?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : '#1C1917';
      const isEraser = Boolean(s?.eraser);
      if (
        !Number.isFinite(x0) || !Number.isFinite(y0) ||
        !Number.isFinite(x1) || !Number.isFinite(y1)
      ) {
        continue;
      }
      safeStrokes.push({
        x0: Math.min(Math.max(x0, 0), 1),
        y0: Math.min(Math.max(y0, 0), 1),
        x1: Math.min(Math.max(x1, 0), 1),
        y1: Math.min(Math.max(y1, 0), 1),
        size,
        color,
        eraser: isEraser,
      });
    }

    if (safeStrokes.length > 0) {
      board.strokes.push(...safeStrokes);
      if (board.strokes.length > MAX_BOARD_STROKES) {
        board.strokes.splice(0, board.strokes.length - MAX_BOARD_STROKES);
      }
    }
    return safeStrokes;
  }

  clearBoard(conversationId, user) {
    const convId = Number(conversationId);
    const board = this.boards.get(convId);
    if (board) {
      board.strokes = [];
      board.updatedBy = pickUser(user);
    }
  }

  closeBoard(conversationId) {
    this.boards.delete(Number(conversationId));
  }

  getBoardState(conversationId) {
    const b = this.boards.get(Number(conversationId));
    if (!b) return null;
    return {
      active: b.active,
      strokes: [...b.strokes],
      updatedBy: b.updatedBy,
    };
  }

  // ---------- Live Screen / Browser Broadcast (Go Live) ----------
  startStream(conversationId, hostSocketId, user, title = '') {
    const convId = Number(conversationId);
    const prev = this.liveStreams.get(convId);
    const previousHostSocketId = prev ? prev.hostSocketId : null;
    const previousViewerSocketIds = prev ? Array.from(prev.viewers.keys()) : [];

    const stream = {
      conversationId: convId,
      hostSocketId,
      hostUser: pickUser(user),
      title: String(title || '').trim().slice(0, 80),
      startedAt: new Date().toISOString(),
      viewers: new Map(),
    };
    this.liveStreams.set(convId, stream);
    return {
      previousHostSocketId,
      previousViewerSocketIds,
      stream: this.getStreamSummary(convId),
    };
  }

  getStream(conversationId) {
    return this.liveStreams.get(Number(conversationId)) || null;
  }

  getStreamSummary(conversationId) {
    const s = this.liveStreams.get(Number(conversationId));
    if (!s) return null;
    return {
      conversationId: s.conversationId,
      hostSocketId: s.hostSocketId,
      hostUser: s.hostUser,
      title: s.title,
      startedAt: s.startedAt,
      viewerCount: s.viewers.size,
      viewers: Array.from(s.viewers.values()),
    };
  }

  joinStream(conversationId, viewerSocketId, user) {
    const convId = Number(conversationId);
    const s = this.liveStreams.get(convId);
    if (!s) return { ok: false, error: 'Buổi chiếu đã kết thúc.' };
    if (viewerSocketId === s.hostSocketId) {
      return { ok: true, isHost: true, stream: this.getStreamSummary(convId) };
    }
    const viewer = pickUser(user);
    s.viewers.set(viewerSocketId, viewer);
    return {
      ok: true,
      isHost: false,
      hostSocketId: s.hostSocketId,
      viewer,
      stream: this.getStreamSummary(convId),
    };
  }

  leaveStream(conversationId, socketId) {
    const convId = Number(conversationId);
    const s = this.liveStreams.get(convId);
    if (!s) return { removed: false, ended: false, conversationId: convId };

    if (socketId === s.hostSocketId) {
      const viewerSocketIds = Array.from(s.viewers.keys());
      this.liveStreams.delete(convId);
      return {
        removed: true,
        ended: true,
        conversationId: convId,
        viewerSocketIds,
        stream: null,
      };
    }

    if (s.viewers.has(socketId)) {
      s.viewers.delete(socketId);
      return {
        removed: true,
        ended: false,
        conversationId: convId,
        hostSocketId: s.hostSocketId,
        viewerSocketId: socketId,
        stream: this.getStreamSummary(convId),
      };
    }

    return { removed: false, ended: false, conversationId: convId };
  }

  leaveAllStreamsForSocket(socketId) {
    const results = [];
    for (const convId of Array.from(this.liveStreams.keys())) {
      const s = this.liveStreams.get(convId);
      if (s && (s.hostSocketId === socketId || s.viewers.has(socketId))) {
        results.push(this.leaveStream(convId, socketId));
      }
    }
    return results;
  }

  // ---------- Word Chain (Nối Từ) ----------
  clearWordChainTimer(conversationId) {
    const convId = Number(conversationId);
    const t = this.wordChainTimers.get(convId);
    if (t) {
      clearTimeout(t);
      this.wordChainTimers.delete(convId);
    }
  }

  pickRandomStarter(excludeWord = '') {
    return pickValidStarter(WORD_CHAIN_STARTERS, excludeWord);
  }

  scheduleWordChainTimeout(conversationId) {
    const convId = Number(conversationId);
    this.clearWordChainTimer(convId);
    const game = this.wordChains.get(convId);
    if (!game || game.status !== 'playing') return;

    game.deadlineMs = Date.now() + game.turnSeconds * 1000;
    const timer = setTimeout(() => {
      this.wordChainTimers.delete(convId);
      const cur = this.wordChains.get(convId);
      if (!cur || cur.status !== 'playing') return;

      cur.status = 'finished';
      cur.endReason = 'timeout';
      cur.deadlineMs = Date.now();
      if (cur.lastUser) {
        cur.winner = cur.lastUser;
        const entry = cur.scores.get(cur.lastUser.id) || { user: cur.lastUser, score: 0 };
        entry.score += 3;
        cur.scores.set(cur.lastUser.id, entry);
      } else {
        cur.winner = null;
      }
      this.hooks.onWordChainTimeout?.(convId, this.getWordChainState(convId));
    }, game.turnSeconds * 1000);
    if (typeof timer.unref === 'function') timer.unref();
    this.wordChainTimers.set(convId, timer);
  }

  startWordChain(conversationId, user, { turnSeconds = 20, startWord = '', soloPractice = false } = {}) {
    const convId = Number(conversationId);
    const rawTurn = Number(turnSeconds);
    const allowFast = isFastGameTimersAllowed() && (rawTurn === 1 || rawTurn === 2);
    const safeTurn = allowFast ? rawTurn : ALLOWED_WC_TURNS.has(rawTurn) ? rawTurn : 20;

    let starter = '';
    if (startWord && String(startWord).trim()) {
      const norm = normalizeVietnameseWord(startWord);
      const valid = validateTwoSyllableWord(norm);
      if (!valid.ok) return { ok: false, error: valid.error };
      if (!hasVietnameseWord(valid.parts[0], valid.parts[1])) {
        return { ok: false, error: `Từ "${norm}" không có trong từ điển tiếng Việt!` };
      }
      if (countNextWords(valid.parts[1], new Set([norm])) === 0) {
        return { ok: false, error: `Từ "${norm}" là từ cụt (không có từ nối tiếp), hãy chọn từ khác!` };
      }
      starter = norm;
    } else {
      starter = this.pickRandomStarter();
    }

    const parts = starter.split(' ');
    const game = {
      status: 'playing',
      turnSeconds: safeTurn,
      soloPractice: Boolean(soloPractice),
      currentWord: starter,
      nextSyllable: parts[1],
      words: [{ word: starter, user: null, isStarter: true, at: new Date().toISOString() }],
      usedWords: new Set([starter]),
      lastUser: null,
      scores: new Map(),
      hostUser: pickUser(user),
      winner: null,
      endReason: null,
      deadlineMs: Date.now() + safeTurn * 1000,
    };

    this.wordChains.set(convId, game);
    this.scheduleWordChainTimeout(convId);
    return { ok: true, game: this.getWordChainState(convId) };
  }

  rerollWordChain(conversationId) {
    const convId = Number(conversationId);
    const game = this.wordChains.get(convId);
    if (!game || game.status !== 'playing') {
      return { ok: false, error: 'Chưa có ván Nối Từ nào đang chạy.' };
    }
    if (game.words.length > 1) {
      return { ok: false, error: 'Chỉ đổi được từ khởi đầu khi chưa ai nối.' };
    }
    const nextStarter = this.pickRandomStarter(game.currentWord);
    const parts = nextStarter.split(' ');
    game.currentWord = nextStarter;
    game.nextSyllable = parts[1];
    game.usedWords = new Set([nextStarter]);
    game.words = [{ word: nextStarter, user: null, isStarter: true, at: new Date().toISOString() }];
    this.scheduleWordChainTimeout(convId);
    return { ok: true, game: this.getWordChainState(convId) };
  }

  submitWordChain(conversationId, user, rawWord) {
    const convId = Number(conversationId);
    const game = this.wordChains.get(convId);
    if (!game) return { ok: false, error: 'Chưa có ván Nối Từ nào.' };
    if (game.status !== 'playing') return { ok: false, error: 'Ván Nối Từ đã kết thúc.' };

    const norm = normalizeVietnameseWord(rawWord);
    const valid = validateTwoSyllableWord(norm);
    if (!valid.ok) return valid;

    if (!game.soloPractice && game.lastUser && game.lastUser.id === user.id) {
      return { ok: false, error: 'Hãy chờ bạn khác nối lượt này nhé!' };
    }
    if (valid.parts[0] !== game.nextSyllable) {
      return { ok: false, error: `Từ phải bắt đầu bằng "${game.nextSyllable}"!` };
    }
    if (game.usedWords.has(norm)) {
      return { ok: false, error: `Từ "${norm}" đã được dùng trong ván này!` };
    }
    if (!hasVietnameseWord(valid.parts[0], valid.parts[1])) {
      return { ok: false, error: `Từ "${norm}" không có trong từ điển tiếng Việt!` };
    }

    const pickedUser = pickUser(user);
    game.usedWords.add(norm);
    game.currentWord = norm;
    game.nextSyllable = valid.parts[1];
    game.lastUser = pickedUser;
    game.words.push({
      word: norm,
      user: pickedUser,
      isStarter: false,
      at: new Date().toISOString(),
    });
    const entry = game.scores.get(pickedUser.id) || { user: pickedUser, score: 0 };
    entry.score += 1;
    entry.user = pickedUser;
    game.scores.set(pickedUser.id, entry);

    const remainingNext = countNextWords(game.nextSyllable, game.usedWords);
    if (remainingNext === 0) {
      this.clearWordChainTimer(convId);
      game.status = 'finished';
      game.endReason = 'deadend';
      game.winner = pickedUser;
      game.deadlineMs = Date.now();
      entry.score += 3;
      game.scores.set(pickedUser.id, entry);
      return {
        ok: true,
        finished: true,
        deadEnd: true,
        game: this.getWordChainState(convId),
      };
    }

    this.scheduleWordChainTimeout(convId);
    return { ok: true, game: this.getWordChainState(convId) };
  }

  closeWordChain(conversationId) {
    const convId = Number(conversationId);
    this.clearWordChainTimer(convId);
    this.wordChains.delete(convId);
  }

  getWordChainState(conversationId) {
    const g = this.wordChains.get(Number(conversationId));
    if (!g) return null;
    const leaderboard = Array.from(g.scores.values())
      .map((entry) => ({ user: entry.user, score: entry.score }))
      .sort((a, b) => b.score - a.score || (a.user?.displayName || '').localeCompare(b.user?.displayName || ''));
    return {
      status: g.status,
      turnSeconds: g.turnSeconds,
      soloPractice: g.soloPractice,
      currentWord: g.currentWord,
      nextSyllable: g.nextSyllable,
      words: g.words.slice(-60),
      wordCount: Math.max(0, g.words.length - 1),
      lastUser: g.lastUser,
      hostUser: g.hostUser,
      winner: g.winner,
      endReason: g.endReason,
      deadlineMs: g.deadlineMs,
      serverNowMs: Date.now(),
      dictWordCount: getDictStats().totalWords,
      availableNextCount: countNextWords(g.nextSyllable, g.usedWords),
      leaderboard,
    };
  }

  // ---------- Quick Trivia Quiz (Đố Vui Nhanh) ----------
  clearQuizTimer(conversationId) {
    const convId = Number(conversationId);
    const t = this.quizTimers.get(convId);
    if (t) {
      clearTimeout(t);
      this.quizTimers.delete(convId);
    }
  }

  scheduleQuizTimer(conversationId, delayMs, action) {
    const convId = Number(conversationId);
    this.clearQuizTimer(convId);
    const game = this.quizzes.get(convId);
    if (!game || game.status === 'finished') return;

    game.deadlineMs = Date.now() + delayMs;
    const timer = setTimeout(() => {
      this.quizTimers.delete(convId);
      const cur = this.quizzes.get(convId);
      if (!cur || cur.status === 'finished') return;

      if (action === 'reveal' && cur.status === 'question') {
        this.revealQuizQuestion(convId);
        this.hooks.onQuizUpdate?.(convId, this.getQuizState(convId), { justFinished: false });
      } else if (action === 'advance' && cur.status === 'reveal') {
        const res = this.advanceQuizInternal(convId);
        this.hooks.onQuizUpdate?.(convId, this.getQuizState(convId), {
          justFinished: Boolean(res.justFinished),
        });
      }
    }, delayMs);
    if (typeof timer.unref === 'function') timer.unref();
    this.quizTimers.set(convId, timer);
  }

  startQuiz(conversationId, user, { category = 'all', totalQuestions = 5, questionSeconds = 15 } = {}) {
    const convId = Number(conversationId);
    const validCat = QUIZ_CATEGORIES.some((c) => c.id === category) ? category : 'all';
    const pool = validCat === 'all' ? QUIZ_QUESTIONS : QUIZ_QUESTIONS.filter((q) => q.category === validCat);

    const rawCount = Number(totalQuestions);
    const allowFast = isFastGameTimersAllowed();
    const safeCount =
      allowFast && rawCount === 2 ? 2 : ALLOWED_QUIZ_COUNTS.has(rawCount) ? rawCount : 5;
    const count = Math.min(safeCount, pool.length);

    const rawTurn = Number(questionSeconds);
    const safeTurn =
      allowFast && (rawTurn === 1 || rawTurn === 2)
        ? rawTurn
        : ALLOWED_QUIZ_TURNS.has(rawTurn)
          ? rawTurn
          : 15;

    const selected = shuffleArray(pool).slice(0, count);
    const game = {
      status: 'question',
      category: validCat,
      questionSeconds: safeTurn,
      revealSeconds: allowFast ? 1 : 4.5,
      questions: selected,
      currentIndex: 0,
      hostUser: pickUser(user),
      answers: new Map(), // userId -> { user, optionIndex, answeredAtMs, remainingRatio }
      scores: new Map(),  // userId -> { user, score, correctCount }
      lastRoundResults: [],
      deadlineMs: Date.now() + safeTurn * 1000,
    };

    this.quizzes.set(convId, game);
    this.scheduleQuizTimer(convId, safeTurn * 1000, 'reveal');
    return { ok: true, game: this.getQuizState(convId) };
  }

  answerQuiz(conversationId, user, optionIndex) {
    const convId = Number(conversationId);
    const game = this.quizzes.get(convId);
    if (!game) return { ok: false, error: 'Chưa có ván Đố Vui nào.' };
    if (game.status !== 'question') return { ok: false, error: 'Đã hết thời gian trả lời câu này.' };

    const idx = Number(optionIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
      return { ok: false, error: 'Đáp án không hợp lệ.' };
    }
    if (game.answers.has(user.id)) {
      return { ok: false, error: 'Bạn đã chọn đáp án cho câu này rồi.' };
    }

    const pickedUser = pickUser(user);
    const remainingRatio = Math.max(
      0,
      Math.min(1, (game.deadlineMs - Date.now()) / (game.questionSeconds * 1000))
    );
    game.answers.set(pickedUser.id, {
      user: pickedUser,
      optionIndex: idx,
      answeredAtMs: Date.now(),
      remainingRatio,
    });
    if (!game.scores.has(pickedUser.id)) {
      game.scores.set(pickedUser.id, { user: pickedUser, score: 0, correctCount: 0 });
    }
    return { ok: true, game: this.getQuizState(convId) };
  }

  revealQuizQuestion(conversationId) {
    const convId = Number(conversationId);
    const game = this.quizzes.get(convId);
    if (!game || game.status !== 'question') return { ok: false, error: 'Không ở trạng thái chờ đáp án.' };

    const q = game.questions[game.currentIndex];
    const results = [];
    for (const ans of game.answers.values()) {
      const isCorrect = ans.optionIndex === q.correctIndex;
      const gained = isCorrect ? 100 + Math.round(ans.remainingRatio * 50) : 0;
      const entry = game.scores.get(ans.user.id) || { user: ans.user, score: 0, correctCount: 0 };
      entry.user = ans.user;
      entry.score += gained;
      if (isCorrect) entry.correctCount += 1;
      game.scores.set(ans.user.id, entry);
      results.push({
        user: ans.user,
        optionIndex: ans.optionIndex,
        isCorrect,
        gained,
      });
    }
    results.sort((a, b) => b.gained - a.gained);
    game.status = 'reveal';
    game.lastRoundResults = results;
    this.scheduleQuizTimer(convId, game.revealSeconds * 1000, 'advance');
    return { ok: true, game: this.getQuizState(convId), revealed: true };
  }

  advanceQuizInternal(conversationId) {
    const convId = Number(conversationId);
    const game = this.quizzes.get(convId);
    if (!game) return { ok: false, error: 'Không tìm thấy ván Đố Vui.' };

    if (game.status === 'question') {
      return this.revealQuizQuestion(convId);
    }
    if (game.status === 'reveal') {
      game.currentIndex += 1;
      if (game.currentIndex >= game.questions.length) {
        this.clearQuizTimer(convId);
        game.status = 'finished';
        game.deadlineMs = Date.now();
        return { ok: true, justFinished: true, game: this.getQuizState(convId) };
      }
      game.status = 'question';
      game.answers = new Map();
      game.lastRoundResults = [];
      this.scheduleQuizTimer(convId, game.questionSeconds * 1000, 'reveal');
      return { ok: true, justFinished: false, game: this.getQuizState(convId) };
    }
    return { ok: false, error: 'Ván Đố Vui đã kết thúc.' };
  }

  advanceQuiz(conversationId) {
    return this.advanceQuizInternal(conversationId);
  }

  closeQuiz(conversationId) {
    const convId = Number(conversationId);
    this.clearQuizTimer(convId);
    this.quizzes.delete(convId);
  }

  getQuizState(conversationId) {
    const g = this.quizzes.get(Number(conversationId));
    if (!g) return null;
    const leaderboard = Array.from(g.scores.values())
      .map((entry) => ({
        user: entry.user,
        score: entry.score,
        correctCount: entry.correctCount,
      }))
      .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount);

    let currentQuestion = null;
    if (g.status !== 'finished' && g.questions[g.currentIndex]) {
      const q = g.questions[g.currentIndex];
      currentQuestion = {
        id: q.id,
        category: q.category,
        question: q.question,
        options: [...q.options],
      };
      // Only expose answer & explanation during reveal state
      if (g.status === 'reveal') {
        currentQuestion.correctIndex = q.correctIndex;
        currentQuestion.explanation = q.explanation;
      }
    }

    return {
      status: g.status,
      category: g.category,
      questionSeconds: g.questionSeconds,
      revealSeconds: g.revealSeconds,
      currentIndex: g.currentIndex,
      totalQuestions: g.questions.length,
      currentQuestion,
      hostUser: g.hostUser,
      answeredUserIds: Array.from(g.answers.keys()),
      answeredCount: g.answers.size,
      lastRoundResults: g.status === 'reveal' ? g.lastRoundResults : [],
      leaderboard,
      deadlineMs: g.deadlineMs,
      serverNowMs: Date.now(),
      categories: QUIZ_CATEGORIES,
    };
  }

  // ---------- Cờ Vua (Chess) ----------
  startChess(conversationId, user, { solo = false } = {}) {
    const convId = Number(conversationId);
    const isSolo = Boolean(solo);
    const picked = pickUser(user);
    const game = {
      chess: new Chess(),
      white: picked,
      black: isSolo ? picked : null,
      solo: isSolo,
      status: isSolo ? 'playing' : 'waiting',
      winner: null,
      endReason: null,
      lastMove: null,
      scores: { w: 0, b: 0 },
      moveHistory: [],
      captured: { w: [], b: [] },
    };
    this.chessGames.set(convId, game);
    return this.getChessState(convId);
  }

  joinChess(conversationId, user) {
    const convId = Number(conversationId);
    const game = this.chessGames.get(convId);
    if (!game) return { ok: false, error: 'Chưa có bàn Cờ Vua nào.' };
    if (game.white && game.white.id === user.id) {
      return { ok: true, game: this.getChessState(convId) };
    }
    if (game.black && game.black.id === user.id) {
      return { ok: true, game: this.getChessState(convId) };
    }
    if (game.status !== 'waiting' || game.black) {
      return { ok: false, error: 'Bàn Cờ Vua đã đủ 2 người chơi.' };
    }
    game.black = pickUser(user);
    game.status = 'playing';
    return { ok: true, game: this.getChessState(convId), started: true };
  }

  moveChess(conversationId, userId, { from, to, promotion } = {}) {
    const convId = Number(conversationId);
    const game = this.chessGames.get(convId);
    if (!game) return { ok: false, error: 'Không tìm thấy bàn Cờ Vua.' };
    if (game.status !== 'playing') {
      return { ok: false, error: 'Ván cờ chưa bắt đầu hoặc đã kết thúc.' };
    }

    const turn = game.chess.turn(); // 'w' | 'b'
    const expectedPlayer = turn === 'w' ? game.white : game.black;
    if (!expectedPlayer || expectedPlayer.id !== userId) {
      return { ok: false, error: 'Chưa tới lượt của bạn.' };
    }

    const fromSq = String(from || '').trim().toLowerCase();
    const toSq = String(to || '').trim().toLowerCase();
    if (!/^[a-h][1-8]$/.test(fromSq) || !/^[a-h][1-8]$/.test(toSq)) {
      return { ok: false, error: 'Ô cờ không hợp lệ.' };
    }

    const safePromo = ['q', 'r', 'b', 'n'].includes(String(promotion || '').toLowerCase())
      ? String(promotion).toLowerCase()
      : 'q';

    let move = null;
    try {
      move = game.chess.move({ from: fromSq, to: toSq, promotion: safePromo });
    } catch {
      move = null;
    }
    if (!move) {
      return { ok: false, error: 'Nước đi không hợp lệ.' };
    }

    game.lastMove = {
      from: move.from,
      to: move.to,
      san: move.san,
      color: move.color,
      piece: move.piece,
    };
    game.moveHistory.push(move.san);
    if (move.captured) {
      game.captured[move.color].push(move.captured);
    }

    if (game.chess.isCheckmate()) {
      game.status = 'finished';
      game.winner = move.color;
      game.endReason = 'checkmate';
      game.scores[move.color] += 1;
    } else if (game.chess.isStalemate()) {
      game.status = 'finished';
      game.winner = 'draw';
      game.endReason = 'stalemate';
    } else if (game.chess.isThreefoldRepetition()) {
      game.status = 'finished';
      game.winner = 'draw';
      game.endReason = 'threefold';
    } else if (game.chess.isInsufficientMaterial()) {
      game.status = 'finished';
      game.winner = 'draw';
      game.endReason = 'insufficient';
    } else if (game.chess.isDraw()) {
      game.status = 'finished';
      game.winner = 'draw';
      game.endReason = 'draw';
    }

    return {
      ok: true,
      game: this.getChessState(convId),
      move,
      finished: game.status === 'finished',
      draw: game.winner === 'draw',
      winnerUser: game.winner === 'w' ? game.white : game.winner === 'b' ? game.black : null,
    };
  }

  resignChess(conversationId, userId) {
    const convId = Number(conversationId);
    const game = this.chessGames.get(convId);
    if (!game) return { ok: false, error: 'Không tìm thấy bàn Cờ Vua.' };
    if (game.status !== 'playing') return { ok: false, error: 'Ván cờ không đang diễn ra.' };

    let loserColor = null;
    if (game.solo && game.white?.id === userId) {
      loserColor = game.chess.turn();
    } else if (game.white?.id === userId) {
      loserColor = 'w';
    } else if (game.black?.id === userId) {
      loserColor = 'b';
    } else {
      return { ok: false, error: 'Bạn không phải người chơi trong ván này.' };
    }

    const winnerColor = loserColor === 'w' ? 'b' : 'w';
    game.status = 'finished';
    game.winner = winnerColor;
    game.endReason = 'resign';
    game.scores[winnerColor] += 1;

    return {
      ok: true,
      game: this.getChessState(convId),
      winnerColor,
      winnerUser: winnerColor === 'w' ? game.white : game.black,
      loserUser: loserColor === 'w' ? game.white : game.black,
    };
  }

  resetChess(conversationId) {
    const convId = Number(conversationId);
    const game = this.chessGames.get(convId);
    if (!game) return null;
    game.chess = new Chess();
    game.winner = null;
    game.endReason = null;
    game.lastMove = null;
    game.moveHistory = [];
    game.captured = { w: [], b: [] };

    if (game.white && game.black && !game.solo) {
      const prevWhite = game.white;
      game.white = game.black;
      game.black = prevWhite;
      const prevScoreW = game.scores.w;
      game.scores.w = game.scores.b;
      game.scores.b = prevScoreW;
      game.status = 'playing';
    } else if (game.white && game.black) {
      game.status = 'playing';
    } else {
      game.status = 'waiting';
    }
    return this.getChessState(convId);
  }

  closeChess(conversationId) {
    this.chessGames.delete(Number(conversationId));
  }

  getChessState(conversationId) {
    const g = this.chessGames.get(Number(conversationId));
    if (!g) return null;
    const rawBoard = g.chess.board();
    const board = rawBoard.map((row) =>
      row.map((cell) => (cell ? { type: cell.type, color: cell.color, square: cell.square } : null))
    );
    const turn = g.chess.turn();
    const inCheck = g.chess.isCheck();
    let checkSquare = null;
    if (inCheck) {
      for (const row of board) {
        for (const cell of row) {
          if (cell && cell.type === 'k' && cell.color === turn) {
            checkSquare = cell.square;
          }
        }
      }
    }

    const legalMoves = {};
    if (g.status === 'playing') {
      const seen = new Set();
      for (const m of g.chess.moves({ verbose: true })) {
        const key = `${m.from}:${m.to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!legalMoves[m.from]) legalMoves[m.from] = [];
        legalMoves[m.from].push({
          to: m.to,
          isPromotion: Boolean(m.promotion),
          isCapture: Boolean(m.captured || m.flags?.includes('e')),
        });
      }
    }

    return {
      fen: g.chess.fen(),
      board,
      white: g.white,
      black: g.black,
      solo: g.solo,
      turn,
      status: g.status,
      winner: g.winner,
      endReason: g.endReason,
      inCheck,
      checkSquare,
      lastMove: g.lastMove ? { ...g.lastMove } : null,
      scores: { ...g.scores },
      moveHistory: [...g.moveHistory],
      captured: { w: [...g.captured.w], b: [...g.captured.b] },
      legalMoves,
    };
  }

  // ---------- Web Embed (Nhúng trang web chung) ----------
  setWebEmbed(conversationId, rawInput, user, title = '') {
    const convId = Number(conversationId);
    const parsed = parseEmbedUrl(rawInput);
    if (!parsed) {
      return {
        ok: false,
        error: 'Đường link không hợp lệ (chỉ hỗ trợ link https:// hoặc mã nhúng <iframe>).',
      };
    }

    const existing = this.webEmbeds.get(convId);
    const cleanTitle = String(title || '').trim().slice(0, 80) || parsed.host;
    const picked = pickUser(user);
    const nowIso = new Date().toISOString();

    const prevHistory = Array.isArray(existing?.history) ? existing.history : [];
    const nextHistory = [
      { url: parsed.url, host: parsed.host, title: cleanTitle, addedBy: picked, at: nowIso },
      ...prevHistory.filter((item) => item.url !== parsed.url),
    ].slice(0, MAX_EMBED_HISTORY);

    this.webEmbeds.set(convId, {
      url: parsed.url,
      host: parsed.host,
      title: cleanTitle,
      updatedAt: nowIso,
      updatedBy: picked,
      history: nextHistory,
    });
    return { ok: true, embed: this.getWebEmbedState(convId) };
  }

  stopWebEmbed(conversationId) {
    this.webEmbeds.delete(Number(conversationId));
  }

  getWebEmbedState(conversationId) {
    const e = this.webEmbeds.get(Number(conversationId));
    if (!e) return null;
    return {
      url: e.url,
      host: e.host,
      title: e.title,
      updatedAt: e.updatedAt,
      updatedBy: e.updatedBy,
      history: Array.isArray(e.history) ? e.history.map((item) => ({ ...item })) : [],
    };
  }

  clearConversation(conversationId) {
    const convId = Number(conversationId);
    this.stopWatch(convId);
    this.closeCaro(convId);
    this.closeChess(convId);
    this.closeBoard(convId);
    this.stopWebEmbed(convId);
    this.closeWordChain(convId);
    this.closeQuiz(convId);
    const stream = this.liveStreams.get(convId);
    if (stream) {
      const hostSocketId = stream.hostSocketId;
      const viewerSocketIds = Array.from(stream.viewers.keys());
      this.liveStreams.delete(convId);
      return { hadStream: true, hostSocketId, viewerSocketIds };
    }
    return { hadStream: false, hostSocketId: null, viewerSocketIds: [] };
  }

  getRoomActivities(conversationId) {
    const convId = Number(conversationId);
    return {
      watch: this.getWatchState(convId),
      caro: this.getCaroState(convId),
      chess: this.getChessState(convId),
      boardActive: Boolean(this.boards.get(convId)?.active),
      stream: this.getStreamSummary(convId),
      embed: this.getWebEmbedState(convId),
      wordChain: this.getWordChainState(convId),
      quiz: this.getQuizState(convId),
    };
  }
}

module.exports = {
  ActivityManager,
  parseYouTubeId,
  parseEmbedUrl,
  CARO_SIZE,
  normalizeVietnameseWord,
};
