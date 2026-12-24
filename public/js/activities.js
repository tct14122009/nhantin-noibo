/* Group 3 Activities Manager: Watch Together, Cờ Caro 15x15, Shared Whiteboard */
(() => {
  const BOARD_COLORS = ['#1C1917', '#DC4C3E', '#0F766E', '#1D4ED8', '#D97706', '#DB2777', '#16A34A'];
const STREAM_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

  function parseYouTubeIdClient(input) {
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
        const idx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live');
        if (idx >= 0 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
          return parts[idx + 1];
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  let ytApiReadyPromise = null;
  function loadYouTubeIframeApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(true);
    if (ytApiReadyPromise) return ytApiReadyPromise;

    ytApiReadyPromise = new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(false), 6000);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        prev?.();
        resolve(true);
      };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => {
        clearTimeout(timeout);
        resolve(false);
      };
      document.head.appendChild(s);
    });
    return ytApiReadyPromise;
  }

  class ActivityManager {
    constructor({ getSocket, getCurrentUser, getActiveConvId, uploadImageBlob, showToast, onStateChange }) {
      this.getSocket = getSocket;
      this.getCurrentUser = getCurrentUser;
      this.getActiveConvId = getActiveConvId;
      this.uploadImageBlob = uploadImageBlob;
      this.showToast = showToast;
      this.onStateChange = onStateChange;

      this.currentTab = 'watch'; // 'watch' | 'caro' | 'draw'
      this.isOpen = false;
      this.roomStates = new Map(); // convId -> { watch, caro, boardActive }

      // Watch Together
      this.ytPlayer = null;
      this.ytVideoId = null;
      this.isRemoteSyncing = false;
      this.watchConvId = null;

      // Whiteboard
      this.canvas = null;
      this.ctx = null;
      this.drawing = false;
      this.lastPt = null;
      this.strokeBuffer = [];
      this.flushTimer = null;
      this.brushColor = BOARD_COLORS[0];
      this.brushSize = 4;
      this.isEraser = false;
      this.cachedStrokes = [];

      // Go Live Screen / Browser Broadcast
      this.streamConvId = null;
      this.streamRole = null; // 'host' | 'viewer' | null
      this.localBroadcastStream = null;
      this.hostPeerMap = new Map(); // viewerSocketId -> { pc, pendingCandidates: [] }
      this.viewerPc = null;
      this.viewerHostSocketId = null;
      this.viewerPendingCandidates = [];
      this.viewerNeedsUnmute = false;

      this.bindUI();
    }

    bindUI() {
      this.elPanel = document.getElementById('activity-panel');
      this.elTabs = document.querySelectorAll('.act-tab');
      this.elViews = {
        stream: document.getElementById('act-view-stream'),
        watch: document.getElementById('act-view-watch'),
        caro: document.getElementById('act-view-caro'),
        draw: document.getElementById('act-view-draw'),
      };

      this.elStreamStartForm = document.getElementById('stream-start-form');
      this.elStreamTitleInput = document.getElementById('stream-title-input');
      this.elStreamTip = document.getElementById('stream-tip');
      this.elStreamLiveBar = document.getElementById('stream-live-bar');
      this.elStreamMeta = document.getElementById('stream-meta');
      this.elStreamJoinBtn = document.getElementById('stream-join-btn');
      this.elStreamUnmuteBtn = document.getElementById('stream-unmute-btn');
      this.elStreamFullscreenBtn = document.getElementById('stream-fullscreen-btn');
      this.elStreamSwitchBtn = document.getElementById('stream-switch-btn');
      this.elStreamLeaveBtn = document.getElementById('stream-leave-btn');
      this.elStreamStopBtn = document.getElementById('stream-stop-btn');
      this.elStreamVideo = document.getElementById('stream-video');
      this.elStreamEmpty = document.getElementById('stream-empty');

      this.elWatchInput = document.getElementById('watch-url-input');
      this.elWatchMeta = document.getElementById('watch-meta');
      this.elWatchHost = document.getElementById('watch-player-host');

      this.elCaroStatus = document.getElementById('caro-status');
      this.elCaroPlayers = document.getElementById('caro-players');
      this.elCaroBoard = document.getElementById('caro-board');
      this.elCaroJoinBtn = document.getElementById('caro-join-btn');
      this.elCaroResetBtn = document.getElementById('caro-reset-btn');
      this.elCaroStartBtn = document.getElementById('caro-start-btn');

      this.canvas = document.getElementById('draw-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.elTabs.forEach((tab) => {
        tab.addEventListener('click', () => this.openTab(tab.dataset.actTab));
      });
      document.getElementById('activity-min-btn').addEventListener('click', () => this.hidePanel());

      // Watch controls
      document.getElementById('watch-load-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const convId = this.getActiveConvId();
        const url = this.elWatchInput.value.trim();
        if (!convId || !url) return;
        this.getSocket()?.emit('watch:set-video', { conversationId: convId, url }, (res) => {
          if (!res?.ok) {
            this.showToast(res?.error || 'Link YouTube không hợp lệ.', true);
          } else {
            this.elWatchInput.value = '';
          }
        });
      });
      document.getElementById('watch-stop-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('watch:stop', { conversationId: convId });
      });

      // Caro controls
      this.elCaroStartBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('caro:start', { conversationId: convId });
      });
      this.elCaroJoinBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) {
          this.getSocket()?.emit('caro:join', { conversationId: convId }, (res) => {
            if (!res?.ok) this.showToast(res?.error || 'Không thể tham gia ván cờ.', true);
          });
        }
      });
      this.elCaroResetBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('caro:reset', { conversationId: convId });
      });
      document.getElementById('caro-close-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('caro:close', { conversationId: convId });
      });

      // Whiteboard palette
      const paletteEl = document.getElementById('draw-colors');
      BOARD_COLORS.forEach((color, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `draw-swatch${idx === 0 ? ' selected' : ''}`;
        btn.style.background = color;
        btn.setAttribute('aria-label', `Màu ${color}`);
        btn.addEventListener('click', () => {
          this.brushColor = color;
          this.isEraser = false;
          document.querySelectorAll('.draw-swatch').forEach((x) => x.classList.remove('selected'));
          btn.classList.add('selected');
          document.getElementById('draw-eraser-btn').classList.remove('active');
        });
        paletteEl.appendChild(btn);
      });

      document.getElementById('draw-eraser-btn').addEventListener('click', (e) => {
        this.isEraser = !this.isEraser;
        e.currentTarget.classList.toggle('active', this.isEraser);
      });
      document.getElementById('draw-size-select').addEventListener('change', (e) => {
        this.brushSize = Number(e.target.value) || 4;
      });
      document.getElementById('draw-clear-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('draw:clear', { conversationId: convId });
      });
      document.getElementById('draw-close-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('draw:close', { conversationId: convId });
        this.hidePanel();
      });
      document.getElementById('draw-send-btn').addEventListener('click', () => this.sendCanvasToChat());

      // Go Live Screen Broadcast controls
      this.elStreamStartForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.startBroadcast(this.elStreamTitleInput.value.trim());
      });
      this.elStreamJoinBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.joinBroadcast(convId);
      });
      this.elStreamSwitchBtn.addEventListener('click', () => this.switchBroadcastSource());
      this.elStreamStopBtn.addEventListener('click', () => this.stopBroadcast());
      this.elStreamLeaveBtn.addEventListener('click', () => this.leaveBroadcast());
      this.elStreamUnmuteBtn.addEventListener('click', () => {
        this.elStreamVideo.muted = false;
        this.viewerNeedsUnmute = false;
        this.elStreamVideo.play().catch(() => {});
        this.elStreamUnmuteBtn.classList.add('hidden');
      });
      this.elStreamFullscreenBtn.addEventListener('click', () => {
        const stage = document.getElementById('stream-stage');
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          stage?.requestFullscreen?.().catch(() => {
            this.elStreamVideo.requestFullscreen?.().catch(() => {});
          });
        }
      });

      this.bindCanvasEvents();
    }

    bindCanvasEvents() {
      const getNormPos = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        return {
          x: Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1),
          y: Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1),
        };
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        this.canvas.setPointerCapture(e.pointerId);
        this.drawing = true;
        this.lastPt = getNormPos(e);
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.drawing || !this.lastPt) return;
        const pt = getNormPos(e);
        const seg = {
          x0: this.lastPt.x,
          y0: this.lastPt.y,
          x1: pt.x,
          y1: pt.y,
          color: this.brushColor,
          size: this.isEraser ? Math.max(this.brushSize * 3, 14) : this.brushSize,
          eraser: this.isEraser,
        };
        this.lastPt = pt;
        this.renderStroke(seg);
        this.cachedStrokes.push(seg);
        this.strokeBuffer.push(seg);
        this.scheduleFlushStrokes();
      });

      const stopDraw = () => {
        this.drawing = false;
        this.lastPt = null;
        this.flushStrokes();
      };
      this.canvas.addEventListener('pointerup', stopDraw);
      this.canvas.addEventListener('pointercancel', stopDraw);
      this.canvas.addEventListener('pointerleave', stopDraw);
    }

    scheduleFlushStrokes() {
      if (this.flushTimer) return;
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        this.flushStrokes();
      }, 45);
    }

    flushStrokes() {
      const convId = this.getActiveConvId();
      if (!convId || this.strokeBuffer.length === 0) return;
      const batch = this.strokeBuffer.splice(0, this.strokeBuffer.length);
      this.getSocket()?.emit('draw:stroke', { conversationId: convId, strokes: batch });
    }

    clearCanvasSurface() {
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.fillStyle = '#FFFFFF';
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.restore();
    }

    renderStroke(s) {
      const w = this.canvas.width;
      const h = this.canvas.height;
      this.ctx.save();
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.lineWidth = s.size || 4;
      this.ctx.strokeStyle = s.eraser ? '#FFFFFF' : s.color || '#1C1917';
      this.ctx.beginPath();
      this.ctx.moveTo(s.x0 * w, s.y0 * h);
      this.ctx.lineTo(s.x1 * w, s.y1 * h);
      this.ctx.stroke();
      this.ctx.restore();
    }

    async sendCanvasToChat() {
      if (!this.getActiveConvId()) return;
      try {
        const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/png'));
        if (!blob) return;
        await this.uploadImageBlob(blob, `bang-ve-${Date.now()}.png`, 'Bức vẽ chung từ bảng vẽ 🎨');
        this.showToast('Đã gửi bức vẽ vào phòng chat!');
      } catch (err) {
        this.showToast(err.message || 'Không thể gửi bức vẽ.', true);
      }
    }

    // ---------- Room State Sync ----------
    setSummary(convId, summary) {
      if (!convId || !summary) return;
      this.roomStates.set(Number(convId), {
        watch: summary.watch || null,
        caro: summary.caro || null,
        boardActive: Boolean(summary.boardActive),
        stream: summary.stream || null,
      });
    }

    getSummary(convId) {
      return (
        this.roomStates.get(Number(convId)) || {
          watch: null,
          caro: null,
          boardActive: false,
          stream: null,
        }
      );
    }

    openWithVideo(url) {
      const convId = this.getActiveConvId();
      if (!convId) return;
      this.openTab('watch');
      this.getSocket()?.emit('watch:set-video', { conversationId: convId, url }, (res) => {
        if (!res?.ok) this.showToast(res?.error || 'Link YouTube không hợp lệ.', true);
      });
    }

    openTab(tab = 'watch') {
      const convId = this.getActiveConvId();
      if (!convId) {
        this.showToast('Hãy chọn một cuộc trò chuyện trước.', true);
        return;
      }
      this.currentTab = tab;
      this.isOpen = true;
      this.elPanel.classList.remove('hidden');

      this.elTabs.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.actTab === tab);
      });
      Object.entries(this.elViews).forEach(([key, el]) => {
        el.classList.toggle('hidden', key !== tab);
      });

      this.getSocket()?.emit('activity:get', { conversationId: convId }, (res) => {
        if (!res?.ok) return;
        this.roomStates.set(convId, {
          watch: res.watch || null,
          caro: res.caro || null,
          boardActive: Boolean(res.board?.active),
          stream: res.stream || null,
        });
        if (tab === 'stream') this.renderStreamView(res.stream);
        if (tab === 'watch') this.applyWatchState(res.watch);
        if (tab === 'caro') this.renderCaro(res.caro);
        if (tab === 'draw') {
          this.cachedStrokes = res.board?.strokes || [];
          this.clearCanvasSurface();
          for (const s of this.cachedStrokes) this.renderStroke(s);
          if (!res.board?.active) {
            this.getSocket()?.emit('draw:open', { conversationId: convId });
          }
        }
        this.onStateChange?.();
      });
    }

    hidePanel() {
      this.isOpen = false;
      this.elPanel.classList.add('hidden');
    }

    handleConversationChange() {
      if (this.isOpen) {
        this.openTab(this.currentTab);
      } else {
        this.destroyWatchPlayer();
      }
    }

    // ---------- Incoming Socket Events ----------
    handleWatchState({ conversationId, watch }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.watch = watch || null;
      this.roomStates.set(cid, cur);
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'watch') {
        this.applyWatchState(watch);
      }
      this.onStateChange?.();
    }

    handleCaroState({ conversationId, game }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.caro = game || null;
      this.roomStates.set(cid, cur);
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'caro') {
        this.renderCaro(game);
      }
      this.onStateChange?.();
    }

    handleDrawState({ conversationId, active }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.boardActive = Boolean(active);
      this.roomStates.set(cid, cur);
      if (!active && cid === this.getActiveConvId()) {
        this.cachedStrokes = [];
        this.clearCanvasSurface();
      }
      this.onStateChange?.();
    }

    handleDrawStrokes({ conversationId, strokes }) {
      if (Number(conversationId) !== this.getActiveConvId()) return;
      for (const s of strokes || []) {
        this.cachedStrokes.push(s);
        this.renderStroke(s);
      }
    }

    handleDrawCleared({ conversationId }) {
      if (Number(conversationId) !== this.getActiveConvId()) return;
      this.cachedStrokes = [];
      this.clearCanvasSurface();
    }

    // ---------- Go Live Screen / Browser Broadcast ----------
    openStreamAndAutoJoin() {
      const convId = this.getActiveConvId();
      if (!convId) return;
      this.openTab('stream');
      const sum = this.getSummary(convId);
      if (sum.stream && this.streamRole === null) {
        this.joinBroadcast(convId);
      }
    }

    async startBroadcast(title = '') {
      const convId = this.getActiveConvId();
      const socket = this.getSocket();
      if (!convId || !socket) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        this.showToast(
          'Thiết bị hoặc trình duyệt này không hỗ trợ chiếu màn hình (cần Chrome/Edge máy tính qua HTTPS hoặc localhost).',
          true
        );
        return;
      }

      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30, max: 60 } },
          audio: true,
        });

        this.cleanupStreamLocal();
        this.localBroadcastStream = displayStream;
        this.streamConvId = convId;
        this.streamRole = 'host';

        const videoTrack = displayStream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            if (this.streamRole === 'host' && this.streamConvId === convId) {
              this.stopBroadcast();
            }
          };
        }

        this.elStreamVideo.srcObject = displayStream;
        this.elStreamVideo.muted = true; // Host mutes local preview to prevent echo
        this.elStreamVideo.classList.add('visible');
        this.elStreamEmpty.classList.add('hidden');
        this.elStreamVideo.play().catch(() => {});

        socket.emit('stream:start', { conversationId: convId, title }, (res) => {
          if (!res?.ok) {
            this.showToast(res?.error || 'Không thể bắt đầu chiếu.', true);
            this.cleanupStreamLocal();
            this.renderStreamView(this.getSummary(convId).stream);
            return;
          }
          const cur = this.getSummary(convId);
          cur.stream = res.stream;
          this.roomStates.set(convId, cur);
          this.elStreamTitleInput.value = '';
          this.renderStreamView(res.stream);
          this.onStateChange?.();
        });
      } catch {
        // User cancelled screen picker
      }
    }

    async switchBroadcastSource() {
      if (this.streamRole !== 'host' || !this.streamConvId) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;
      try {
        const nextStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30, max: 60 } },
          audio: true,
        });
        const oldStream = this.localBroadcastStream;
        this.localBroadcastStream = nextStream;

        const nextVideo = nextStream.getVideoTracks()[0] || null;
        const nextAudio = nextStream.getAudioTracks()[0] || null;
        if (nextVideo) {
          nextVideo.onended = () => {
            if (this.streamRole === 'host') this.stopBroadcast();
          };
        }

        for (const entry of this.hostPeerMap.values()) {
          const senders = entry.pc.getSenders();
          const vSender = senders.find((s) => s.track && s.track.kind === 'video');
          if (vSender && nextVideo) await vSender.replaceTrack(nextVideo).catch(() => {});
          const aSender = senders.find((s) => s.track && s.track.kind === 'audio');
          if (aSender) {
            await aSender.replaceTrack(nextAudio).catch(() => {});
          } else if (nextAudio) {
            entry.pc.addTrack(nextAudio, nextStream);
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            this.getSocket()?.emit('stream:offer', {
              conversationId: this.streamConvId,
              targetSocketId: entry.viewerSocketId,
              offer,
            });
          }
        }

        if (oldStream) oldStream.getTracks().forEach((t) => t.stop());
        this.elStreamVideo.srcObject = nextStream;
        this.elStreamVideo.play().catch(() => {});
      } catch {
        // User cancelled
      }
    }

    stopBroadcast() {
      const convId = this.streamConvId;
      if (convId !== null) {
        this.getSocket()?.emit('stream:leave', { conversationId: convId });
      }
      this.cleanupStreamLocal();
      const active = this.getActiveConvId();
      if (active) this.renderStreamView(this.getSummary(active).stream);
      this.onStateChange?.();
    }

    joinBroadcast(convId) {
      const socket = this.getSocket();
      if (!socket) return;
      if (this.streamRole === 'host' && this.streamConvId === Number(convId)) return;

      this.cleanupStreamLocal();
      this.streamConvId = Number(convId);
      this.streamRole = 'viewer';

      socket.emit('stream:join', { conversationId: this.streamConvId }, (res) => {
        if (!res?.ok) {
          this.showToast(res?.error || 'Không thể xem buổi chiếu.', true);
          this.cleanupStreamLocal();
          this.renderStreamView(null);
          return;
        }
        const cur = this.getSummary(this.streamConvId);
        cur.stream = res.stream;
        this.roomStates.set(this.streamConvId, cur);
        this.renderStreamView(res.stream);
        this.onStateChange?.();
      });
    }

    leaveBroadcast() {
      const convId = this.streamConvId;
      if (convId !== null) {
        this.getSocket()?.emit('stream:leave', { conversationId: convId });
      }
      this.cleanupStreamLocal();
      const active = this.getActiveConvId();
      if (active) this.renderStreamView(this.getSummary(active).stream);
      this.onStateChange?.();
    }

    cleanupStreamLocal() {
      for (const entry of this.hostPeerMap.values()) {
        try { entry.pc.close(); } catch { /* ignore */ }
      }
      this.hostPeerMap.clear();

      if (this.viewerPc) {
        try { this.viewerPc.close(); } catch { /* ignore */ }
        this.viewerPc = null;
      }
      this.viewerHostSocketId = null;
      this.viewerPendingCandidates = [];
      this.viewerNeedsUnmute = false;

      if (this.localBroadcastStream) {
        this.localBroadcastStream.getTracks().forEach((t) => t.stop());
        this.localBroadcastStream = null;
      }

      this.elStreamVideo.srcObject = null;
      this.elStreamVideo.classList.remove('visible');
      this.elStreamEmpty.classList.remove('hidden');
      this.elStreamUnmuteBtn.classList.add('hidden');
      this.streamRole = null;
      this.streamConvId = null;
    }

    handleStreamState({ conversationId, stream }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.stream = stream || null;
      this.roomStates.set(cid, cur);
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'stream') {
        this.renderStreamView(stream);
      }
      this.onStateChange?.();
    }

    async handleStreamViewerJoined({ conversationId, viewerSocketId }) {
      if (this.streamRole !== 'host' || this.streamConvId !== Number(conversationId)) return;
      if (!this.localBroadcastStream) return;

      const pc = new RTCPeerConnection(STREAM_ICE_CONFIG);
      const entry = { pc, viewerSocketId, pendingCandidates: [] };
      this.hostPeerMap.set(viewerSocketId, entry);

      for (const track of this.localBroadcastStream.getTracks()) {
        pc.addTrack(track, this.localBroadcastStream);
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          this.getSocket()?.emit('stream:ice-candidate', {
            conversationId: this.streamConvId,
            targetSocketId: viewerSocketId,
            candidate: e.candidate,
          });
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.getSocket()?.emit('stream:offer', {
          conversationId: this.streamConvId,
          targetSocketId: viewerSocketId,
          offer,
        });
      } catch (err) {
        console.error('Stream host offer error:', err);
      }
    }

    async handleStreamOffer({ conversationId, fromSocketId, offer }) {
      if (this.streamRole !== 'viewer' || this.streamConvId !== Number(conversationId) || !offer) return;
      if (this.viewerPc) {
        try { this.viewerPc.close(); } catch { /* ignore */ }
      }

      this.viewerHostSocketId = fromSocketId;
      const pc = new RTCPeerConnection(STREAM_ICE_CONFIG);
      this.viewerPc = pc;
      const remoteStream = new MediaStream();

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          this.getSocket()?.emit('stream:ice-candidate', {
            conversationId: this.streamConvId,
            targetSocketId: fromSocketId,
            candidate: e.candidate,
          });
        }
      };

      pc.ontrack = (e) => {
        if (e.streams && e.streams[0]) {
          this.elStreamVideo.srcObject = e.streams[0];
        } else if (e.track) {
          remoteStream.addTrack(e.track);
          this.elStreamVideo.srcObject = remoteStream;
        }
        this.elStreamVideo.classList.add('visible');
        this.elStreamEmpty.classList.add('hidden');
        this.elStreamVideo.muted = false;
        const playP = this.elStreamVideo.play();
        if (playP && typeof playP.catch === 'function') {
          playP.catch(() => {
            // Autoplay blocked with audio -> mute and show obvious unmute button
            this.elStreamVideo.muted = true;
            this.viewerNeedsUnmute = true;
            this.elStreamUnmuteBtn.classList.remove('hidden');
            this.elStreamVideo.play().catch(() => {});
          });
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        while (this.viewerPendingCandidates.length > 0) {
          const c = this.viewerPendingCandidates.shift();
          await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.getSocket()?.emit('stream:answer', {
          conversationId: this.streamConvId,
          targetSocketId: fromSocketId,
          answer,
        });
      } catch (err) {
        console.error('Stream viewer offer handling error:', err);
      }
    }

    async handleStreamAnswer({ conversationId, fromSocketId, answer }) {
      if (this.streamRole !== 'host' || this.streamConvId !== Number(conversationId) || !answer) return;
      const entry = this.hostPeerMap.get(fromSocketId);
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(answer));
        while (entry.pendingCandidates.length > 0) {
          const c = entry.pendingCandidates.shift();
          await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
        }
      } catch (err) {
        console.error('Stream host answer error:', err);
      }
    }

    async handleStreamIceCandidate({ conversationId, fromSocketId, candidate }) {
      if (this.streamConvId !== Number(conversationId) || !candidate) return;
      if (this.streamRole === 'host') {
        const entry = this.hostPeerMap.get(fromSocketId);
        if (!entry) return;
        if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        } else {
          entry.pendingCandidates.push(candidate);
        }
      } else if (this.streamRole === 'viewer' && this.viewerPc) {
        if (this.viewerPc.remoteDescription && this.viewerPc.remoteDescription.type) {
          await this.viewerPc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        } else {
          this.viewerPendingCandidates.push(candidate);
        }
      }
    }

    handleStreamViewerLeft({ conversationId, viewerSocketId }) {
      if (this.streamRole !== 'host' || this.streamConvId !== Number(conversationId)) return;
      const entry = this.hostPeerMap.get(viewerSocketId);
      if (entry) {
        try { entry.pc.close(); } catch { /* ignore */ }
        this.hostPeerMap.delete(viewerSocketId);
      }
    }

    handleStreamEnded({ conversationId, reason }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.stream = null;
      this.roomStates.set(cid, cur);
      if (this.streamConvId === cid) {
        this.cleanupStreamLocal();
        if (reason === 'replaced') {
          this.showToast('Một thành viên khác đã bắt đầu buổi chiếu mới.');
        } else {
          this.showToast('Buổi chiếu màn hình đã kết thúc.');
        }
      }
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'stream') {
        this.renderStreamView(null);
      }
      this.onStateChange?.();
    }

    renderStreamView(stream) {
      const isHostHere = this.streamRole === 'host' && this.streamConvId === this.getActiveConvId();
      const isViewerHere = this.streamRole === 'viewer' && this.streamConvId === this.getActiveConvId();

      if (!stream && !isHostHere) {
        this.elStreamStartForm.classList.remove('hidden');
        this.elStreamTip.classList.remove('hidden');
        this.elStreamLiveBar.classList.add('hidden');
        this.elStreamVideo.classList.remove('visible');
        this.elStreamEmpty.classList.remove('hidden');
        this.elStreamEmpty.innerHTML =
          'Chưa có ai đang chiếu màn hình. Nhập tiêu đề và bấm <strong>Bắt đầu chiếu</strong> để cả phòng cùng xem bất kỳ trang web nào!';
        return;
      }

      this.elStreamStartForm.classList.add('hidden');
      this.elStreamTip.classList.add('hidden');
      this.elStreamLiveBar.classList.remove('hidden');

      const hostName = stream?.hostUser?.displayName || 'Bạn';
      const title = stream?.title ? ` · "${stream.title}"` : '';
      const count = stream?.viewerCount || 0;
      this.elStreamMeta.textContent = `${hostName}${title} (${count} người xem)`;

      this.elStreamJoinBtn.classList.toggle('hidden', isHostHere || isViewerHere);
      this.elStreamSwitchBtn.classList.toggle('hidden', !isHostHere);
      this.elStreamStopBtn.classList.toggle('hidden', !isHostHere);
      this.elStreamLeaveBtn.classList.toggle('hidden', !isViewerHere);
      this.elStreamFullscreenBtn.classList.toggle('hidden', !isHostHere && !isViewerHere);
      this.elStreamUnmuteBtn.classList.toggle('hidden', !isViewerHere || !this.viewerNeedsUnmute);

      if (!isHostHere && !isViewerHere) {
        this.elStreamVideo.classList.remove('visible');
        this.elStreamEmpty.classList.remove('hidden');
        this.elStreamEmpty.textContent = `${hostName} đang chiếu màn hình. Bấm "Xem ngay" phía trên để vào xem!`;
      }
    }

    // ---------- Watch Together Player ----------
    destroyWatchPlayer() {
      if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') {
        try { this.ytPlayer.destroy(); } catch { /* ignore */ }
      }
      this.ytPlayer = null;
      this.ytVideoId = null;
      this.watchConvId = null;
      this.elWatchHost.innerHTML = '<div class="watch-empty">Dán link YouTube phía trên để cả nhóm cùng xem đồng bộ!</div>';
      this.elWatchMeta.textContent = '';
    }

    async applyWatchState(watch) {
      const convId = this.getActiveConvId();
      if (!watch || !watch.videoId) {
        this.destroyWatchPlayer();
        return;
      }

      this.elWatchMeta.textContent = `Đang xem bởi ${watch.updatedBy?.displayName || 'một thành viên'} · ${watch.isPlaying ? 'Đang phát' : 'Tạm dừng'}`;

      if (this.ytVideoId === watch.videoId && this.watchConvId === convId && this.ytPlayer) {
        this.syncPlayerToState(watch);
        return;
      }

      this.ytVideoId = watch.videoId;
      this.watchConvId = convId;
      this.elWatchHost.innerHTML = '<div id="yt-player-mount"></div>';

      const apiOk = await loadYouTubeIframeApi();
      if (!apiOk || !window.YT?.Player) {
        // Fallback plain iframe embed
        const iframe = document.createElement('iframe');
        iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(watch.videoId)}?autoplay=1&start=${Math.floor(watch.currentTime || 0)}`;
        iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
        iframe.allowFullscreen = true;
        iframe.className = 'watch-iframe';
        this.elWatchHost.innerHTML = '';
        this.elWatchHost.appendChild(iframe);
        return;
      }

      this.isRemoteSyncing = true;
      this.ytPlayer = new window.YT.Player('yt-player-mount', {
        width: '100%',
        height: '100%',
        videoId: watch.videoId,
        playerVars: {
          autoplay: watch.isPlaying ? 1 : 0,
          start: Math.floor(watch.currentTime || 0),
          rel: 0,
        },
        events: {
          onReady: () => {
            this.syncPlayerToState(watch);
            setTimeout(() => { this.isRemoteSyncing = false; }, 700);
          },
          onStateChange: (ev) => {
            if (this.isRemoteSyncing) return;
            const curConv = this.getActiveConvId();
            if (!curConv) return;
            if (ev.data === window.YT.PlayerState.PLAYING) {
              this.getSocket()?.emit('watch:sync', {
                conversationId: curConv,
                isPlaying: true,
                currentTime: this.ytPlayer.getCurrentTime?.() || 0,
              });
            } else if (ev.data === window.YT.PlayerState.PAUSED) {
              this.getSocket()?.emit('watch:sync', {
                conversationId: curConv,
                isPlaying: false,
                currentTime: this.ytPlayer.getCurrentTime?.() || 0,
              });
            }
          },
        },
      });
    }

    syncPlayerToState(watch) {
      if (!this.ytPlayer || typeof this.ytPlayer.getCurrentTime !== 'function') return;
      this.isRemoteSyncing = true;
      try {
        const cur = this.ytPlayer.getCurrentTime() || 0;
        if (Math.abs(cur - (watch.currentTime || 0)) > 1.8) {
          this.ytPlayer.seekTo(watch.currentTime || 0, true);
        }
        if (watch.isPlaying) {
          this.ytPlayer.playVideo?.();
        } else {
          this.ytPlayer.pauseVideo?.();
        }
      } catch {
        // ignore player transition races
      }
      setTimeout(() => { this.isRemoteSyncing = false; }, 650);
    }

    // ---------- Cờ Caro Rendering ----------
    renderCaro(game) {
      const me = this.getCurrentUser();
      this.elCaroBoard.innerHTML = '';
      this.elCaroPlayers.innerHTML = '';

      if (!game) {
        this.elCaroStatus.textContent = 'Chưa có ván Cờ Caro nào trong phòng này.';
        this.elCaroStartBtn.classList.remove('hidden');
        this.elCaroJoinBtn.classList.add('hidden');
        this.elCaroResetBtn.classList.add('hidden');
        return;
      }

      this.elCaroStartBtn.classList.add('hidden');
      const isX = game.playerX?.id === me?.id;
      const isO = game.playerO?.id === me?.id;
      const canJoin = game.status === 'waiting' && !isX && !game.playerO;
      this.elCaroJoinBtn.classList.toggle('hidden', !canJoin);
      this.elCaroResetBtn.classList.toggle('hidden', game.status !== 'finished');

      // Player badges
      const mkCard = (label, player, score, active) => {
        const div = document.createElement('div');
        div.className = `caro-player${active ? ' active' : ''}`;
        const mark = document.createElement('span');
        mark.className = `caro-mark ${label === 'X' ? 'mark-x' : 'mark-o'}`;
        mark.textContent = label;
        const name = document.createElement('strong');
        name.textContent = player ? player.displayName : 'Chờ người chơi...';
        const sc = document.createElement('span');
        sc.className = 'caro-score';
        sc.textContent = `${score} điểm`;
        div.appendChild(mark);
        div.appendChild(name);
        div.appendChild(sc);
        return div;
      };

      this.elCaroPlayers.appendChild(mkCard('X', game.playerX, game.scores?.X || 0, game.status === 'playing' && game.turn === 'X'));
      this.elCaroPlayers.appendChild(mkCard('O', game.playerO, game.scores?.O || 0, game.status === 'playing' && game.turn === 'O'));

      if (game.status === 'waiting') {
        this.elCaroStatus.textContent = isX
          ? 'Đang chờ một bạn trong phòng bấm "Tham gia" (quân O)...'
          : 'Có người mời đấu Cờ Caro! Bấm "Tham gia" để bắt đầu.';
      } else if (game.status === 'playing') {
        const curPlayer = game.turn === 'X' ? game.playerX : game.playerO;
        const myTurn = (game.turn === 'X' && isX) || (game.turn === 'O' && isO);
        this.elCaroStatus.textContent = myTurn
          ? `Tới lượt BẠN (${game.turn})`
          : `Đang chờ ${curPlayer?.displayName || game.turn} đánh...`;
      } else if (game.status === 'finished') {
        if (game.winner === 'draw') {
          this.elCaroStatus.textContent = 'Ván đấu hòa!';
        } else {
          const w = game.winner === 'X' ? game.playerX : game.playerO;
          this.elCaroStatus.textContent = `🏆 ${w?.displayName || game.winner} thắng ván này!`;
        }
      }

      const winSet = new Set(game.winCells || []);
      const lastIdx = game.lastMove ? game.lastMove.row * game.size + game.lastMove.col : -1;

      for (let r = 0; r < game.size; r += 1) {
        for (let c = 0; c < game.size; c += 1) {
          const idx = r * game.size + c;
          const val = game.cells[idx];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'caro-cell';
          if (val === 'X') btn.classList.add('cell-x');
          if (val === 'O') btn.classList.add('cell-o');
          if (winSet.has(idx)) btn.classList.add('win');
          if (idx === lastIdx) btn.classList.add('last');
          btn.textContent = val || '';
          btn.setAttribute('aria-label', `Hàng ${r + 1} Cột ${c + 1}`);
          btn.addEventListener('click', () => {
            const convId = this.getActiveConvId();
            if (!convId || game.status !== 'playing' || val) return;
            this.getSocket()?.emit('caro:move', { conversationId: convId, row: r, col: c }, (res) => {
              if (res && !res.ok && res.error) {
                this.showToast(res.error, true);
              }
            });
          });
          this.elCaroBoard.appendChild(btn);
        }
      }
    }
  }

  window.parseYouTubeIdClient = parseYouTubeIdClient;
  window.ActivityManager = ActivityManager;
})();
