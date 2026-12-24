const CARO_SIZE = 15;
const MAX_BOARD_STROKES = 3000;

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
    this.watchRooms = new Map(); // convId -> { videoId, isPlaying, currentTime, updatedAtMs, updatedBy }
    this.caroGames = new Map();  // convId -> game state
    this.boards = new Map();     // convId -> { active, strokes, updatedBy }
    this.liveStreams = new Map(); // convId -> { conversationId, hostSocketId, hostUser, title, startedAt, viewers: Map<socketId, user> }
  }

  // ---------- Watch Together ----------
  setWatchVideo(conversationId, urlOrId, user) {
    const videoId = parseYouTubeId(urlOrId);
    if (!videoId) return null;
    const convId = Number(conversationId);
    const state = {
      videoId,
      isPlaying: true,
      currentTime: 0,
      updatedAtMs: Date.now(),
      updatedBy: pickUser(user),
    };
    this.watchRooms.set(convId, state);
    return this.getWatchState(convId);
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
      isPlaying: s.isPlaying,
      currentTime: Math.round((s.currentTime + elapsedSec) * 100) / 100,
      updatedAtMs: Date.now(),
      updatedBy: s.updatedBy,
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

  getRoomActivities(conversationId) {
    const convId = Number(conversationId);
    return {
      watch: this.getWatchState(convId),
      caro: this.getCaroState(convId),
      boardActive: Boolean(this.boards.get(convId)?.active),
      stream: this.getStreamSummary(convId),
    };
  }
}

module.exports = { ActivityManager, parseYouTubeId, CARO_SIZE };
