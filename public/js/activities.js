/* Group 3 Activities Manager: Watch Together, Cờ Caro 15x15, Shared Whiteboard */
(() => {
  const BOARD_COLORS = ['#1C1917', '#DC4C3E', '#0F766E', '#1D4ED8', '#D97706', '#DB2777', '#16A34A'];
  const EMBED_PRESETS = [
    {
      label: '📖 Wikipedia VN',
      url: 'https://vi.m.wikipedia.org/wiki/Trang_Ch%C3%ADnh',
      title: 'Wikipedia Tiếng Việt',
    },
    {
      label: '🌧️ Thời tiết Windy',
      url: 'https://embed.windy.com/embed2.html?lat=16.0&lon=106.0&zoom=5&level=surface&overlay=rain',
      title: 'Bản đồ Thời tiết Windy',
    },
    {
      label: '✏️ Excalidraw',
      url: 'https://excalidraw.com/',
      title: 'Excalidraw',
    },
    {
      label: '🧮 Desmos',
      url: 'https://www.desmos.com/calculator',
      title: 'Máy tính đồ thị Desmos',
    },
    {
      label: '🎨 Photopea',
      url: 'https://www.photopea.com/',
      title: 'Photopea',
    },
  ];
  const CHESS_PIECE_NAMES_VI = { p: 'Tốt', r: 'Xe', n: 'Mã', b: 'Tượng', q: 'Hậu', k: 'Vua' };

  function createChessPieceSvg(type, color, size = 34) {
    const isWhite = color === 'w';
    const fill = isWhite ? '#FFFDF7' : '#1F2421';
    const stroke = isWhite ? '#292524' : '#E7E5E4';
    const detail = isWhite ? '#292524' : '#D6D3D1';
    const paths = {
      p: `<circle cx="22.5" cy="14" r="5" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>
          <path d="M16 32c0-6 2.8-10 6.5-10s6.5 4 6.5 10z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M12.5 36.5c0-2.5 4.2-4.5 10-4.5s10 2 10 4.5v1.5h-20z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`,
      r: `<path d="M13 11h4v3.5h3.5V11h4v3.5H28V11h4v6.5l-3 2.5v11.5l3 2.5V38H13v-4l3-2.5V20l-3-2.5z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
          <line x1="16" y1="20" x2="29" y2="20" stroke="${detail}" stroke-width="1.8"/>
          <line x1="16" y1="31.5" x2="29" y2="31.5" stroke="${detail}" stroke-width="1.8"/>`,
      n: `<path d="M13 38v-3l3-2.5c1-4.5 3-7 3-10.5-2.5 0-4.5 2-6 3l-2-2.5c1.5-5 4.5-10.5 9.5-12l1.5-3 3.5 2c4.8 1.5 7.5 6.5 7.5 14 0 4.5-1.2 7-2.5 9l1.5 2.5v3z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
          <circle cx="20.5" cy="17.5" r="1.4" fill="${detail}"/>
          <path d="M13.5 34.5h18" stroke="${detail}" stroke-width="1.6"/>`,
      b: `<circle cx="22.5" cy="9.5" r="2.6" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
          <path d="M15.5 32.5c-2.5-6.5 0.5-16.5 7-20.5 6.5 4 9.5 14 7 20.5z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M22.5 18v6M19.5 21h6" stroke="${detail}" stroke-width="2" stroke-linecap="round"/>
          <path d="M12.5 37c2.5-2 6-3 10-3s7.5 1 10 3v1h-20z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`,
      q: `<path d="M10 15l4.5 15h16L35 15l-6.5 6L22.5 10l-6 11z" fill="${fill}" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round"/>
          <circle cx="9.5" cy="13.5" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <circle cx="22.5" cy="8.5" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <circle cx="35.5" cy="13.5" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
          <path d="M13 33.5c3-2 6-2.5 9.5-2.5s6.5.5 9.5 2.5l1 4.5H12z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`,
      k: `<path d="M22.5 6.5v6.5M19 9.5h7" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
          <path d="M14.5 31c-4-4.5-6-11-1.5-14.5 3.5-2.8 7.8-.2 9.5 3 1.7-3.2 6-5.8 9.5-3 4.5 3.5 2.5 10-1.5 14.5z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M12.5 33.5c3-2 6.5-2.8 10-2.8s7 .8 10 2.8l1 4.5H11.5z" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M22.5 19.5v9" stroke="${detail}" stroke-width="1.6"/>`,
    };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 45 45');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('chess-piece-svg');
    svg.innerHTML = paths[type] || '';
    return svg;
  }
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

      this.currentTab = 'watch'; // 'stream' | 'embed' | 'watch' | 'caro' | 'chess' | 'games' | 'draw'
      this.gameMode = 'wordchain'; // 'wordchain' | 'quiz'
      this.isOpen = false;
      this.roomStates = new Map(); // convId -> { watch, caro, chess, boardActive, stream, embed, wordChain, quiz }
      this.currentEmbedUrl = '';
      this.chessSelectedSquare = null;
      this.chessPendingPromo = null;
      this.chessFlipped = false;
      this.chessAutoFlippedKey = '';
      this.serverOffsetMs = 0; // serverNowMs - Date.now()
      this.gameTicker = null;
      this.myQuizSelectedOption = null;
      this.lastQuizQuestionId = null;

      // Watch Together
      this.ytPlayer = null;
      this.ytVideoId = null;
      this.isRemoteSyncing = false;
      this.watchConvId = null;
      this.lastWatchEndedVideoId = null;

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
        embed: document.getElementById('act-view-embed'),
        watch: document.getElementById('act-view-watch'),
        caro: document.getElementById('act-view-caro'),
        chess: document.getElementById('act-view-chess'),
        games: document.getElementById('act-view-games'),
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

      // Web Embed
      this.elEmbedInput = document.getElementById('embed-url-input');
      this.elEmbedPresets = document.getElementById('embed-presets');
      this.elEmbedLiveBar = document.getElementById('embed-live-bar');
      this.elEmbedMeta = document.getElementById('embed-meta');
      this.elEmbedReloadBtn = document.getElementById('embed-reload-btn');
      this.elEmbedFullscreenBtn = document.getElementById('embed-fullscreen-btn');
      this.elEmbedOpenTabLink = document.getElementById('embed-open-tab-link');
      this.elEmbedStopBtn = document.getElementById('embed-stop-btn');
      this.elEmbedIframe = document.getElementById('embed-iframe');
      this.elEmbedEmpty = document.getElementById('embed-empty');
      this.elEmbedStage = document.getElementById('embed-stage');
      this.elEmbedHistoryWrap = document.getElementById('embed-history-wrap');
      this.elEmbedHistoryList = document.getElementById('embed-history-list');

      this.elWatchInput = document.getElementById('watch-url-input');
      this.elWatchMeta = document.getElementById('watch-meta');
      this.elWatchHost = document.getElementById('watch-player-host');
      this.elWatchQueueAddBtn = document.getElementById('watch-queue-add-btn');
      this.elWatchNextBtn = document.getElementById('watch-next-btn');
      this.elWatchLoopBtn = document.getElementById('watch-loop-btn');
      this.elWatchStopBtn = document.getElementById('watch-stop-btn');
      this.elWatchQueueCount = document.getElementById('watch-queue-count');
      this.elWatchQueueClearBtn = document.getElementById('watch-queue-clear-btn');
      this.elWatchQueueList = document.getElementById('watch-queue-list');

      // Games (Word Chain & Quick Quiz)
      this.elGameModeTabs = document.querySelectorAll('.game-mode-tab');
      this.elSubviewWc = document.getElementById('subview-wordchain');
      this.elSubviewQuiz = document.getElementById('subview-quiz');

      this.elWcSetupForm = document.getElementById('wc-setup-form');
      this.elWcTurnSelect = document.getElementById('wc-turn-select');
      this.elWcStartWord = document.getElementById('wc-start-word');
      this.elWcSoloCb = document.getElementById('wc-solo-cb');
      this.elWcSetupError = document.getElementById('wc-setup-error');
      this.elWcActiveArea = document.getElementById('wc-active-area');
      this.elWcRoundBadge = document.getElementById('wc-round-badge');
      this.elWcTimerBadge = document.getElementById('wc-timer-badge');
      this.elWcTimerBar = document.getElementById('wc-timer-bar');
      this.elWcRerollBtn = document.getElementById('wc-reroll-btn');
      this.elWcCurrentWord = document.getElementById('wc-current-word');
      this.elWcNextHint = document.getElementById('wc-next-hint');
      this.elWcTargetSyllable = document.getElementById('wc-target-syllable');
      this.elWcFinishedBanner = document.getElementById('wc-finished-banner');
      this.elWcSubmitForm = document.getElementById('wc-submit-form');
      this.elWcInput = document.getElementById('wc-input');
      this.elWcSubmitError = document.getElementById('wc-submit-error');
      this.elWcNewRow = document.getElementById('wc-new-row');
      this.elWcHistory = document.getElementById('wc-history');
      this.elWcLeaderboard = document.getElementById('wc-leaderboard');

      this.elQuizSetupForm = document.getElementById('quiz-setup-form');
      this.elQuizCatSelect = document.getElementById('quiz-category-select');
      this.elQuizCountSelect = document.getElementById('quiz-count-select');
      this.elQuizTurnSelect = document.getElementById('quiz-turn-select');
      this.elQuizSetupError = document.getElementById('quiz-setup-error');
      this.elQuizActiveArea = document.getElementById('quiz-active-area');
      this.elQuizProgressBadge = document.getElementById('quiz-progress-badge');
      this.elQuizCatBadge = document.getElementById('quiz-cat-badge');
      this.elQuizTimerBadge = document.getElementById('quiz-timer-badge');
      this.elQuizTimerBar = document.getElementById('quiz-timer-bar');
      this.elQuizNextBtn = document.getElementById('quiz-next-btn');
      this.elQuizQuestionCard = document.getElementById('quiz-question-card');
      this.elQuizQuestionText = document.getElementById('quiz-question-text');
      this.elQuizOptionsGrid = document.getElementById('quiz-options-grid');
      this.elQuizAnsweredMeta = document.getElementById('quiz-answered-meta');
      this.elQuizExplanation = document.getElementById('quiz-explanation');
      this.elQuizFinishedCard = document.getElementById('quiz-finished-card');
      this.elQuizPodium = document.getElementById('quiz-podium');
      this.elQuizLiveBoardBox = document.getElementById('quiz-live-board-box');
      this.elQuizLeaderboard = document.getElementById('quiz-leaderboard');

      this.elCaroStatus = document.getElementById('caro-status');
      this.elCaroPlayers = document.getElementById('caro-players');
      this.elCaroBoard = document.getElementById('caro-board');
      this.elCaroJoinBtn = document.getElementById('caro-join-btn');
      this.elCaroResetBtn = document.getElementById('caro-reset-btn');
      this.elCaroStartBtn = document.getElementById('caro-start-btn');

      // Chess
      this.elChessStatus = document.getElementById('chess-status');
      this.elChessPlayers = document.getElementById('chess-players');
      this.elChessBoard = document.getElementById('chess-board');
      this.elChessHistory = document.getElementById('chess-history');
      this.elChessStartBtn = document.getElementById('chess-start-btn');
      this.elChessSoloBtn = document.getElementById('chess-solo-btn');
      this.elChessJoinBtn = document.getElementById('chess-join-btn');
      this.elChessFlipBtn = document.getElementById('chess-flip-btn');
      this.elChessResignBtn = document.getElementById('chess-resign-btn');
      this.elChessResetBtn = document.getElementById('chess-reset-btn');
      this.elChessPromoBar = document.getElementById('chess-promo-bar');
      this.elChessPromoChoices = document.getElementById('chess-promo-choices');

      this.canvas = document.getElementById('draw-canvas');
      this.ctx = this.canvas.getContext('2d');

      this.elTabs.forEach((tab) => {
        tab.addEventListener('click', () => this.openTab(tab.dataset.actTab));
      });
      document.getElementById('activity-min-btn').addEventListener('click', () => this.hidePanel());

      // Web Embed controls
      EMBED_PRESETS.forEach((preset) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'embed-preset-btn';
        btn.textContent = preset.label;
        btn.addEventListener('click', () => this.openWithEmbed(preset.url, preset.title));
        this.elEmbedPresets.appendChild(btn);
      });
      document.getElementById('embed-load-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const convId = this.getActiveConvId();
        const raw = this.elEmbedInput.value.trim();
        if (!convId || !raw) return;
        this.getSocket()?.emit('embed:set', { conversationId: convId, url: raw }, (res) => {
          if (!res?.ok) {
            this.showToast(res?.error || 'Đường link không hợp lệ.', true);
          } else {
            this.elEmbedInput.value = '';
          }
        });
      });
      this.elEmbedReloadBtn.addEventListener('click', () => {
        if (this.currentEmbedUrl) {
          this.elEmbedIframe.src = this.currentEmbedUrl;
        }
      });
      this.elEmbedFullscreenBtn.addEventListener('click', () => {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        } else {
          this.elEmbedStage?.requestFullscreen?.().catch(() => {
            this.elEmbedIframe?.requestFullscreen?.().catch(() => {});
          });
        }
      });
      this.elEmbedStopBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('embed:stop', { conversationId: convId });
      });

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
      this.elWatchQueueAddBtn.addEventListener('click', () => {
        const url = this.elWatchInput.value.trim();
        if (!url) {
          this.showToast('Hãy dán link YouTube trước khi thêm vào hàng đợi.', true);
          this.elWatchInput.focus();
          return;
        }
        this.addVideoToQueue(url, () => {
          this.elWatchInput.value = '';
        });
      });
      this.elWatchNextBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('watch:next', { conversationId: convId, fromEnded: false }, (res) => {
          if (res && !res.ok && res.error) this.showToast(res.error, true);
        });
      });
      this.elWatchLoopBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        const cur = this.getSummary(convId).watch?.loopMode || 'off';
        const nextMode = cur === 'off' ? 'queue' : cur === 'queue' ? 'one' : 'off';
        this.getSocket()?.emit('watch:loop', { conversationId: convId, loopMode: nextMode }, (res) => {
          if (res && !res.ok && res.error) this.showToast(res.error, true);
        });
      });
      this.elWatchQueueClearBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('watch:queue-clear', { conversationId: convId });
      });
      this.elWatchStopBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('watch:stop', { conversationId: convId });
      });

      // Game Mode Switcher (Word Chain / Quick Quiz)
      this.elGameModeTabs.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setGameMode(btn.dataset.gameMode);
        });
      });

      // Word Chain Controls
      this.elWcSetupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.elWcSetupError.classList.add('hidden');
        this.getSocket()?.emit(
          'wordchain:start',
          {
            conversationId: convId,
            turnSeconds: Number(this.elWcTurnSelect.value) || 20,
            startWord: this.elWcStartWord.value.trim(),
            soloPractice: this.elWcSoloCb.checked,
          },
          (res) => {
            if (!res?.ok) {
              this.elWcSetupError.textContent = res?.error || 'Không thể bắt đầu ván Nối Từ.';
              this.elWcSetupError.classList.remove('hidden');
            } else {
              this.elWcStartWord.value = '';
              this.elWcSubmitError.classList.add('hidden');
              setTimeout(() => this.elWcInput.focus(), 60);
            }
          }
        );
      });
      this.elWcRerollBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('wordchain:reroll', { conversationId: convId }, (res) => {
          if (res && !res.ok && res.error) this.showToast(res.error, true);
        });
      });
      document.getElementById('wc-close-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('wordchain:close', { conversationId: convId });
      });
      document.getElementById('wc-restart-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit(
          'wordchain:start',
          {
            conversationId: convId,
            turnSeconds: Number(this.elWcTurnSelect.value) || 20,
            soloPractice: this.elWcSoloCb.checked,
          },
          (res) => {
            if (res?.ok) {
              this.elWcSubmitError.classList.add('hidden');
              setTimeout(() => this.elWcInput.focus(), 60);
            }
          }
        );
      });
      this.elWcSubmitForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const convId = this.getActiveConvId();
        const word = this.elWcInput.value.trim();
        if (!convId || !word) return;
        this.elWcSubmitError.classList.add('hidden');
        this.getSocket()?.emit('wordchain:submit', { conversationId: convId, word }, (res) => {
          if (!res?.ok) {
            this.elWcSubmitError.textContent = res?.error || 'Từ chưa hợp lệ.';
            this.elWcSubmitError.classList.remove('hidden');
          } else {
            this.elWcInput.value = '';
            this.elWcInput.focus();
          }
        });
      });

      // Quick Quiz Controls
      this.elQuizSetupForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.elQuizSetupError.classList.add('hidden');
        this.myQuizSelectedOption = null;
        this.getSocket()?.emit(
          'quiz:start',
          {
            conversationId: convId,
            category: this.elQuizCatSelect.value || 'all',
            totalQuestions: Number(this.elQuizCountSelect.value) || 5,
            questionSeconds: Number(this.elQuizTurnSelect.value) || 15,
          },
          (res) => {
            if (!res?.ok) {
              this.elQuizSetupError.textContent = res?.error || 'Không thể bắt đầu Đố Vui.';
              this.elQuizSetupError.classList.remove('hidden');
            }
          }
        );
      });
      this.elQuizNextBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('quiz:next', { conversationId: convId }, (res) => {
          if (res && !res.ok && res.error) this.showToast(res.error, true);
        });
      });
      document.getElementById('quiz-close-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) this.getSocket()?.emit('quiz:close', { conversationId: convId });
      });
      document.getElementById('quiz-restart-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.myQuizSelectedOption = null;
        this.getSocket()?.emit('quiz:start', {
          conversationId: convId,
          category: this.elQuizCatSelect.value || 'all',
          totalQuestions: Number(this.elQuizCountSelect.value) || 5,
          questionSeconds: Number(this.elQuizTurnSelect.value) || 15,
        });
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

      // Chess controls
      this.elChessStartBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) {
          this.chessSelectedSquare = null;
          this.chessPendingPromo = null;
          this.chessAutoFlippedKey = '';
          this.getSocket()?.emit('chess:start', { conversationId: convId, solo: false });
        }
      });
      this.elChessSoloBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) {
          this.chessSelectedSquare = null;
          this.chessPendingPromo = null;
          this.chessFlipped = false;
          this.chessAutoFlippedKey = `${convId}:solo`;
          this.getSocket()?.emit('chess:start', { conversationId: convId, solo: true });
        }
      });
      this.elChessJoinBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) {
          this.getSocket()?.emit('chess:join', { conversationId: convId }, (res) => {
            if (!res?.ok) this.showToast(res?.error || 'Không thể tham gia bàn Cờ Vua.', true);
          });
        }
      });
      this.elChessFlipBtn.addEventListener('click', () => {
        this.chessFlipped = !this.chessFlipped;
        const convId = this.getActiveConvId();
        if (convId) this.renderChess(this.getSummary(convId).chess);
      });
      this.elChessResignBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (!convId) return;
        this.getSocket()?.emit('chess:resign', { conversationId: convId }, (res) => {
          if (res && !res.ok && res.error) this.showToast(res.error, true);
        });
      });
      this.elChessResetBtn.addEventListener('click', () => {
        const convId = this.getActiveConvId();
        if (convId) {
          this.chessSelectedSquare = null;
          this.chessPendingPromo = null;
          this.chessAutoFlippedKey = '';
          this.getSocket()?.emit('chess:reset', { conversationId: convId });
        }
      });
      document.getElementById('chess-close-btn').addEventListener('click', () => {
        const convId = this.getActiveConvId();
        this.chessSelectedSquare = null;
        this.chessPendingPromo = null;
        if (convId) this.getSocket()?.emit('chess:close', { conversationId: convId });
      });
      document.getElementById('chess-promo-cancel').addEventListener('click', () => {
        this.chessPendingPromo = null;
        this.elChessPromoBar.classList.add('hidden');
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
        chess: summary.chess || null,
        boardActive: Boolean(summary.boardActive),
        stream: summary.stream || null,
        embed: summary.embed || null,
        wordChain: summary.wordChain || null,
        quiz: summary.quiz || null,
      });
    }

    getSummary(convId) {
      return (
        this.roomStates.get(Number(convId)) || {
          watch: null,
          caro: null,
          chess: null,
          boardActive: false,
          stream: null,
          embed: null,
          wordChain: null,
          quiz: null,
        }
      );
    }

    openWithEmbed(url, title = '') {
      const convId = this.getActiveConvId();
      if (!convId || !url) return;
      this.openTab('embed');
      this.getSocket()?.emit('embed:set', { conversationId: convId, url, title }, (res) => {
        if (!res?.ok) {
          this.showToast(res?.error || 'Đường link không hợp lệ.', true);
        }
      });
    }

    openWithVideo(url) {
      const convId = this.getActiveConvId();
      if (!convId) return;
      this.openTab('watch');
      this.getSocket()?.emit('watch:set-video', { conversationId: convId, url }, (res) => {
        if (!res?.ok) this.showToast(res?.error || 'Link YouTube không hợp lệ.', true);
      });
    }

    addVideoToQueue(url, onSuccess) {
      const convId = this.getActiveConvId();
      if (!convId || !url) return;
      this.getSocket()?.emit('watch:queue-add', { conversationId: convId, url }, (res) => {
        if (!res?.ok) {
          this.showToast(res?.error || 'Link YouTube không hợp lệ.', true);
          return;
        }
        onSuccess?.(res);
        if (res.autoStarted) {
          this.showToast(`🎵 Đang phát: ${res.watch?.title || 'Video YouTube'}`);
          if (!this.isOpen) this.openTab('watch');
        } else {
          this.showToast(`➕ Đã thêm vào hàng đợi: ${res.item?.title || 'Video YouTube'}`);
        }
      });
    }

    openGameMode(mode = 'wordchain') {
      this.gameMode = mode === 'quiz' ? 'quiz' : 'wordchain';
      this.openTab('games', { keepGameMode: true });
    }

    setGameMode(mode) {
      this.gameMode = mode === 'quiz' ? 'quiz' : 'wordchain';
      this.elGameModeTabs.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.gameMode === this.gameMode);
      });
      this.elSubviewWc.classList.toggle('hidden', this.gameMode !== 'wordchain');
      this.elSubviewQuiz.classList.toggle('hidden', this.gameMode !== 'quiz');
      const convId = this.getActiveConvId();
      if (convId) {
        const sum = this.getSummary(convId);
        if (this.gameMode === 'wordchain') this.renderWordChain(sum.wordChain);
        else this.renderQuiz(sum.quiz);
      }
      this.updateGameTimerBars();
    }

    startGameTicker() {
      if (this.gameTicker) return;
      this.gameTicker = setInterval(() => this.updateGameTimerBars(), 200);
    }

    stopGameTicker() {
      if (this.gameTicker) {
        clearInterval(this.gameTicker);
        this.gameTicker = null;
      }
    }

    syncServerClock(serverNowMs) {
      if (Number.isFinite(Number(serverNowMs)) && Number(serverNowMs) > 0) {
        this.serverOffsetMs = Number(serverNowMs) - Date.now();
      }
    }

    updateGameTimerBars() {
      if (!this.isOpen || this.currentTab !== 'games') return;
      const convId = this.getActiveConvId();
      if (!convId) return;
      const sum = this.getSummary(convId);
      const nowServer = Date.now() + this.serverOffsetMs;

      if (this.gameMode === 'wordchain' && sum.wordChain) {
        const wc = sum.wordChain;
        if (wc.status === 'playing' && wc.deadlineMs) {
          const remainMs = Math.max(0, wc.deadlineMs - nowServer);
          const totalMs = Math.max(1000, (wc.turnSeconds || 20) * 1000);
          const ratio = Math.min(1, remainMs / totalMs);
          const secs = Math.ceil(remainMs / 1000);
          this.elWcTimerBadge.textContent = `${secs}s`;
          this.elWcTimerBadge.classList.toggle('urgent', secs <= 5);
          this.elWcTimerBar.style.width = `${Math.round(ratio * 100)}%`;
          this.elWcTimerBar.classList.toggle('urgent', secs <= 5);
        } else {
          this.elWcTimerBadge.textContent = '0s';
          this.elWcTimerBadge.classList.remove('urgent');
          this.elWcTimerBar.style.width = '0%';
          this.elWcTimerBar.classList.remove('urgent');
        }
      }

      if (this.gameMode === 'quiz' && sum.quiz) {
        const qz = sum.quiz;
        if (qz.status === 'question' || qz.status === 'reveal') {
          const remainMs = Math.max(0, (qz.deadlineMs || 0) - nowServer);
          const totalMs = Math.max(
            1000,
            (qz.status === 'question' ? qz.questionSeconds : qz.revealSeconds || 4.5) * 1000
          );
          const ratio = Math.min(1, remainMs / totalMs);
          const secs = Math.ceil(remainMs / 1000);
          this.elQuizTimerBadge.textContent = qz.status === 'reveal' ? `Tiếp ${secs}s` : `${secs}s`;
          const urgent = qz.status === 'question' && secs <= 4;
          this.elQuizTimerBadge.classList.toggle('urgent', urgent);
          this.elQuizTimerBar.style.width = `${Math.round(ratio * 100)}%`;
          this.elQuizTimerBar.classList.toggle('urgent', urgent);
        } else {
          this.elQuizTimerBadge.textContent = 'Xong';
          this.elQuizTimerBadge.classList.remove('urgent');
          this.elQuizTimerBar.style.width = '0%';
          this.elQuizTimerBar.classList.remove('urgent');
        }
      }
    }

    openTab(tab = 'watch', { keepGameMode = false } = {}) {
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

      if (tab === 'games') this.startGameTicker();
      else this.stopGameTicker();

      this.getSocket()?.emit('activity:get', { conversationId: convId }, (res) => {
        if (!res?.ok) return;
        this.roomStates.set(convId, {
          watch: res.watch || null,
          caro: res.caro || null,
          chess: res.chess || null,
          boardActive: Boolean(res.board?.active),
          stream: res.stream || null,
          embed: res.embed || null,
          wordChain: res.wordChain || null,
          quiz: res.quiz || null,
        });
        if (tab === 'stream') this.renderStreamView(res.stream);
        if (tab === 'embed') this.renderEmbedView(res.embed);
        if (tab === 'watch') this.applyWatchState(res.watch);
        if (tab === 'caro') this.renderCaro(res.caro);
        if (tab === 'chess') this.renderChess(res.chess);
        if (tab === 'games') {
          if (!keepGameMode) {
            if (res.quiz && res.quiz.status !== 'finished') this.gameMode = 'quiz';
            else if (res.wordChain && res.wordChain.status === 'playing') this.gameMode = 'wordchain';
          }
          this.setGameMode(this.gameMode);
          this.renderWordChain(res.wordChain);
          this.renderQuiz(res.quiz);
          this.updateGameTimerBars();
        }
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
      this.stopGameTicker();
      this.elPanel.classList.add('hidden');
    }

    handleConversationChange() {
      if (this.isOpen) {
        this.openTab(this.currentTab);
      } else {
        this.destroyWatchPlayer();
      }
    }

    // ---------- Web Embed (Nhúng trang web chung) ----------
    handleEmbedState({ conversationId, embed }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.embed = embed || null;
      this.roomStates.set(cid, cur);
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'embed') {
        this.renderEmbedView(embed);
      }
      this.onStateChange?.();
    }

    renderEmbedView(embed) {
      if (!embed || !embed.url) {
        this.elEmbedLiveBar.classList.add('hidden');
        this.elEmbedIframe.classList.add('hidden');
        this.elEmbedEmpty.classList.remove('hidden');
        if (this.currentEmbedUrl) {
          this.currentEmbedUrl = '';
          this.elEmbedIframe.removeAttribute('src');
        }
        this.elEmbedHistoryWrap.classList.add('hidden');
        this.elEmbedHistoryList.innerHTML = '';
        return;
      }

      this.elEmbedLiveBar.classList.remove('hidden');
      this.elEmbedMeta.textContent = `${embed.title || embed.host} · mở bởi ${embed.updatedBy?.displayName || 'Thành viên'}`;
      this.elEmbedOpenTabLink.href = embed.url;
      this.elEmbedEmpty.classList.add('hidden');
      this.elEmbedIframe.classList.remove('hidden');

      if (this.currentEmbedUrl !== embed.url) {
        this.currentEmbedUrl = embed.url;
        this.elEmbedIframe.src = embed.url;
      }

      const history = Array.isArray(embed.history) ? embed.history : [];
      this.elEmbedHistoryWrap.classList.toggle('hidden', history.length === 0);
      this.elEmbedHistoryList.innerHTML = '';
      for (const item of history) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `embed-history-chip${item.url === embed.url ? ' active' : ''}`;
        chip.textContent = item.title || item.host;
        chip.title = item.url;
        chip.addEventListener('click', () => this.openWithEmbed(item.url, item.title));
        this.elEmbedHistoryList.appendChild(chip);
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

    handleChessState({ conversationId, game }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.chess = game || null;
      this.roomStates.set(cid, cur);
      if (cid === this.getActiveConvId()) {
        this.chessSelectedSquare = null;
        this.chessPendingPromo = null;
        if (this.isOpen && this.currentTab === 'chess') {
          this.renderChess(game);
        }
      }
      this.onStateChange?.();
    }

    handleWordChainState({ conversationId, game }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.wordChain = game || null;
      this.roomStates.set(cid, cur);
      if (game?.serverNowMs) this.syncServerClock(game.serverNowMs);
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'games') {
        this.renderWordChain(game);
        this.updateGameTimerBars();
      }
      this.onStateChange?.();
    }

    handleQuizState({ conversationId, game }) {
      const cid = Number(conversationId);
      const cur = this.getSummary(cid);
      cur.quiz = game || null;
      this.roomStates.set(cid, cur);
      if (game?.serverNowMs) this.syncServerClock(game.serverNowMs);
      if (cid === this.getActiveConvId() && this.isOpen && this.currentTab === 'games') {
        this.renderQuiz(game);
        this.updateGameTimerBars();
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

    // ---------- Watch Together Player & Playlist Queue ----------
    destroyWatchPlayer() {
      if (this.ytPlayer && typeof this.ytPlayer.destroy === 'function') {
        try { this.ytPlayer.destroy(); } catch { /* ignore */ }
      }
      this.ytPlayer = null;
      this.ytVideoId = null;
      this.watchConvId = null;
      this.lastWatchEndedVideoId = null;
      this.elWatchHost.innerHTML =
        '<div class="watch-empty">Dán link YouTube phía trên để cả nhóm cùng xem &amp; nghe nhạc đồng bộ!</div>';
      this.elWatchMeta.textContent = '';
      this.renderWatchQueue(null);
    }

    renderWatchQueue(watch) {
      const loopMode = watch?.loopMode || 'off';
      const loopLabel = loopMode === 'queue' ? '🔁 Lặp hàng đợi' : loopMode === 'one' ? '🔂 Lặp 1 bài' : '🔁 Tắt';
      this.elWatchLoopBtn.textContent = loopLabel;
      this.elWatchLoopBtn.classList.toggle('is-active', loopMode !== 'off');
      this.elWatchLoopBtn.disabled = !watch;
      this.elWatchNextBtn.disabled = !watch || ((watch.queue?.length || 0) === 0 && loopMode !== 'queue');
      this.elWatchStopBtn.disabled = !watch;

      const queue = Array.isArray(watch?.queue) ? watch.queue : [];
      this.elWatchQueueCount.textContent = `(${queue.length})`;
      this.elWatchQueueClearBtn.classList.toggle('hidden', queue.length === 0);
      this.elWatchQueueList.innerHTML = '';

      if (queue.length === 0) {
        this.elWatchQueueList.innerHTML =
          '<div class="watch-queue-empty">Chưa có bài chờ. Dán link rồi bấm <strong>+ Hàng đợi</strong> để nghe nối tiếp nhau!</div>';
        return;
      }

      const convId = this.getActiveConvId();
      queue.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'watch-queue-item';

        const num = document.createElement('span');
        num.className = 'watch-queue-idx';
        num.textContent = String(idx + 1);

        const thumb = document.createElement('img');
        thumb.className = 'watch-queue-thumb';
        thumb.src = `https://img.youtube.com/vi/${encodeURIComponent(item.videoId)}/default.jpg`;
        thumb.alt = '';
        thumb.loading = 'lazy';

        const info = document.createElement('div');
        info.className = 'watch-queue-info';
        const title = document.createElement('div');
        title.className = 'watch-queue-title';
        title.textContent = item.title || `YouTube · ${item.videoId}`;
        const meta = document.createElement('div');
        meta.className = 'watch-queue-meta';
        meta.textContent = `Thêm bởi ${item.addedBy?.displayName || 'Thành viên'}`;
        info.appendChild(title);
        info.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'watch-queue-actions';
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn btn-soft btn-sm';
        playBtn.textContent = '▶';
        playBtn.title = 'Phát bài này ngay';
        playBtn.addEventListener('click', () => {
          this.getSocket()?.emit('watch:queue-play', { conversationId: convId, itemId: item.id });
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-outline btn-sm';
        delBtn.textContent = '×';
        delBtn.title = 'Xóa khỏi hàng đợi';
        delBtn.addEventListener('click', () => {
          this.getSocket()?.emit('watch:queue-remove', { conversationId: convId, itemId: item.id });
        });
        actions.appendChild(playBtn);
        actions.appendChild(delBtn);

        row.appendChild(num);
        row.appendChild(thumb);
        row.appendChild(info);
        row.appendChild(actions);
        this.elWatchQueueList.appendChild(row);
      });
    }

    async applyWatchState(watch) {
      const convId = this.getActiveConvId();
      if (!watch || !watch.videoId) {
        this.destroyWatchPlayer();
        return;
      }

      this.renderWatchQueue(watch);
      const trackTitle = watch.title || `YouTube · ${watch.videoId}`;
      this.elWatchMeta.textContent = `${trackTitle} · ${watch.updatedBy?.displayName || 'Thành viên'} · ${watch.isPlaying ? 'Đang phát' : 'Tạm dừng'}`;

      if (this.ytVideoId === watch.videoId && this.watchConvId === convId && this.ytPlayer) {
        this.syncPlayerToState(watch);
        return;
      }

      this.ytVideoId = watch.videoId;
      this.watchConvId = convId;
      this.lastWatchEndedVideoId = null;
      this.elWatchHost.innerHTML = '<div id="yt-player-mount"></div>';

      const apiOk = await loadYouTubeIframeApi();
      if (!apiOk || !window.YT?.Player) {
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
              this.lastWatchEndedVideoId = null;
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
            } else if (ev.data === window.YT.PlayerState.ENDED) {
              const endedId = this.ytVideoId;
              if (endedId && this.lastWatchEndedVideoId !== endedId) {
                this.lastWatchEndedVideoId = endedId;
                this.getSocket()?.emit('watch:next', {
                  conversationId: curConv,
                  expectedVideoId: endedId,
                  fromEnded: true,
                });
              }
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

    // ---------- Word Chain (Nối Từ) Rendering ----------
    renderWordChain(game) {
      if (!game) {
        this.elWcSetupForm.classList.remove('hidden');
        this.elWcActiveArea.classList.add('hidden');
        return;
      }

      if (game.serverNowMs) this.syncServerClock(game.serverNowMs);
      this.elWcSetupForm.classList.add('hidden');
      this.elWcActiveArea.classList.remove('hidden');

      const me = this.getCurrentUser();
      const isPlaying = game.status === 'playing';
      const isMyPrevTurn = Boolean(!game.soloPractice && game.lastUser && me && game.lastUser.id === me.id);

      this.elWcRoundBadge.textContent = game.soloPractice
        ? `${game.wordCount} lượt nối · Tập luyện`
        : `${game.wordCount} lượt nối`;
      this.elWcRerollBtn.classList.toggle('hidden', !(isPlaying && (game.wordCount || 0) === 0));
      this.elWcCurrentWord.textContent = game.currentWord;
      this.elWcTargetSyllable.textContent = game.nextSyllable;
      this.elWcNextHint.classList.toggle('hidden', !isPlaying);
      this.elWcSubmitForm.classList.toggle('hidden', !isPlaying);
      this.elWcFinishedBanner.classList.toggle('hidden', isPlaying);
      this.elWcNewRow.classList.toggle('hidden', isPlaying);

      if (isPlaying) {
        this.elWcInput.disabled = isMyPrevTurn;
        this.elWcInput.placeholder = isMyPrevTurn
          ? 'Bạn vừa nối rồi — chờ bạn khác nối tiếp nhé!'
          : `Nhập 2 tiếng bắt đầu bằng "${game.nextSyllable}"...`;
      } else {
        this.elWcSubmitError.classList.add('hidden');
        if (game.endReason === 'deadend' && game.winner) {
          this.elWcFinishedBanner.textContent = `🏆 Tuyệt đỉnh! ${game.winner.displayName} tung từ "${game.currentWord}" khiến đối thủ hết đường nối (+3 điểm thưởng)!`;
        } else if (game.winner) {
          this.elWcFinishedBanner.textContent = `🏆 Hết giờ! ${game.winner.displayName} giữ từ "${game.currentWord}" và nhận +3 điểm thưởng!`;
        } else {
          this.elWcFinishedBanner.textContent = `⏰ Hết giờ! Chưa ai nối tiếp từ "${game.currentWord}".`;
        }
      }

      // History chips
      this.elWcHistory.innerHTML = '';
      const words = Array.isArray(game.words) ? [...game.words].reverse() : [];
      for (const item of words) {
        const chip = document.createElement('div');
        chip.className = `wc-chip${item.isStarter ? ' is-starter' : ''}`;
        const w = document.createElement('strong');
        w.textContent = item.word;
        const who = document.createElement('span');
        who.textContent = item.isStarter ? 'Khởi đầu' : item.user?.displayName || 'Bạn';
        chip.appendChild(w);
        chip.appendChild(who);
        this.elWcHistory.appendChild(chip);
      }

      // Leaderboard
      this.elWcLeaderboard.innerHTML = '';
      const lb = Array.isArray(game.leaderboard) ? game.leaderboard : [];
      if (lb.length === 0) {
        this.elWcLeaderboard.innerHTML = '<div class="game-lb-empty">Chưa có ai ghi điểm</div>';
      } else {
        lb.forEach((entry, idx) => {
          const row = document.createElement('div');
          row.className = 'game-lb-row';
          const rank = document.createElement('span');
          rank.className = 'game-lb-rank';
          rank.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
          const name = document.createElement('span');
          name.className = 'game-lb-name';
          name.textContent = entry.user?.displayName || 'Bạn';
          const sc = document.createElement('span');
          sc.className = 'game-lb-score';
          sc.textContent = `${entry.score}đ`;
          row.appendChild(rank);
          row.appendChild(name);
          row.appendChild(sc);
          this.elWcLeaderboard.appendChild(row);
        });
      }
      this.updateGameTimerBars();
    }

    // ---------- Quick Trivia Quiz (Đố Vui Nhanh) Rendering ----------
    renderQuiz(game) {
      if (!game) {
        this.elQuizSetupForm.classList.remove('hidden');
        this.elQuizActiveArea.classList.add('hidden');
        this.lastQuizQuestionId = null;
        this.myQuizSelectedOption = null;
        return;
      }

      if (game.serverNowMs) this.syncServerClock(game.serverNowMs);
      this.elQuizSetupForm.classList.add('hidden');
      this.elQuizActiveArea.classList.remove('hidden');

      const me = this.getCurrentUser();
      const catLabel = (game.categories || []).find((c) => c.id === game.category)?.label || 'Tất cả';
      this.elQuizCatBadge.textContent = catLabel;

      const q = game.currentQuestion;
      if (q && q.id !== this.lastQuizQuestionId) {
        this.lastQuizQuestionId = q.id;
        this.myQuizSelectedOption = null;
      }

      const isFinished = game.status === 'finished';
      const isReveal = game.status === 'reveal';
      this.elQuizQuestionCard.classList.toggle('hidden', isFinished);
      this.elQuizFinishedCard.classList.toggle('hidden', !isFinished);
      this.elQuizLiveBoardBox.classList.toggle('hidden', isFinished);
      this.elQuizNextBtn.classList.toggle('hidden', isFinished);

      if (isFinished) {
        this.elQuizProgressBadge.textContent = 'Hoàn thành';
        this.elQuizPodium.innerHTML = '';
        const lb = Array.isArray(game.leaderboard) ? game.leaderboard : [];
        if (lb.length === 0) {
          this.elQuizPodium.innerHTML = '<div class="game-lb-empty">Chưa có ai trả lời trong ván này.</div>';
        } else {
          lb.forEach((entry, idx) => {
            const row = document.createElement('div');
            row.className = `quiz-podium-row${idx === 0 ? ' rank-1' : ''}`;
            const rank = document.createElement('span');
            rank.className = 'game-lb-rank';
            rank.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
            const name = document.createElement('span');
            name.className = 'game-lb-name';
            name.textContent = entry.user?.displayName || 'Bạn';
            const detail = document.createElement('span');
            detail.className = 'quiz-podium-detail';
            detail.textContent = `${entry.correctCount}/${game.totalQuestions} đúng`;
            const sc = document.createElement('span');
            sc.className = 'game-lb-score';
            sc.textContent = `${entry.score}đ`;
            row.appendChild(rank);
            row.appendChild(name);
            row.appendChild(detail);
            row.appendChild(sc);
            this.elQuizPodium.appendChild(row);
          });
        }
        this.updateGameTimerBars();
        return;
      }

      this.elQuizProgressBadge.textContent = `Câu ${game.currentIndex + 1}/${game.totalQuestions}`;
      this.elQuizNextBtn.textContent = isReveal
        ? game.currentIndex + 1 >= game.totalQuestions
          ? 'Xem kết quả'
          : 'Câu tiếp theo'
        : 'Mở đáp án';

      this.elQuizQuestionText.textContent = q?.question || '';
      const hasAnswered = Boolean(me && (game.answeredUserIds || []).includes(me.id));
      const myRoundResult = isReveal
        ? (game.lastRoundResults || []).find((r) => r.user?.id === me?.id)
        : null;
      const effectiveSelected =
        myRoundResult !== undefined && myRoundResult !== null
          ? myRoundResult.optionIndex
          : this.myQuizSelectedOption;

      this.elQuizOptionsGrid.innerHTML = '';
      const letters = ['A', 'B', 'C', 'D'];
      (q?.options || []).forEach((optText, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quiz-option-btn';
        if (effectiveSelected === idx) btn.classList.add('selected');
        if (isReveal) {
          if (idx === q.correctIndex) btn.classList.add('correct');
          else if (effectiveSelected === idx) btn.classList.add('wrong');
        }
        btn.disabled = hasAnswered || isReveal;

        const key = document.createElement('span');
        key.className = 'quiz-opt-key';
        key.textContent = letters[idx] || String(idx + 1);
        const text = document.createElement('span');
        text.className = 'quiz-opt-text';
        text.textContent = optText;
        btn.appendChild(key);
        btn.appendChild(text);

        btn.addEventListener('click', () => {
          const convId = this.getActiveConvId();
          if (!convId || hasAnswered || isReveal) return;
          this.myQuizSelectedOption = idx;
          this.getSocket()?.emit('quiz:answer', { conversationId: convId, optionIndex: idx }, (res) => {
            if (res && !res.ok && res.error) {
              this.showToast(res.error, true);
            }
          });
        });
        this.elQuizOptionsGrid.appendChild(btn);
      });

      this.elQuizAnsweredMeta.textContent = isReveal
        ? `${game.answeredCount || 0} người đã trả lời câu này`
        : hasAnswered
          ? `✅ Bạn đã chọn đáp án · Chờ hết giờ hoặc bấm "Mở đáp án" (${game.answeredCount || 0} người đã chọn)`
          : `${game.answeredCount || 0} người đã chọn đáp án`;

      if (isReveal && q?.explanation) {
        this.elQuizExplanation.textContent = `💡 ${q.explanation}`;
        this.elQuizExplanation.classList.remove('hidden');
      } else {
        this.elQuizExplanation.classList.add('hidden');
      }

      // Live leaderboard
      this.elQuizLeaderboard.innerHTML = '';
      const lb = Array.isArray(game.leaderboard) ? game.leaderboard : [];
      if (lb.length === 0) {
        this.elQuizLeaderboard.innerHTML = '<div class="game-lb-empty">Chọn đáp án đúng thật nhanh để ghi điểm!</div>';
      } else {
        lb.forEach((entry, idx) => {
          const row = document.createElement('div');
          row.className = 'game-lb-row';
          const rank = document.createElement('span');
          rank.className = 'game-lb-rank';
          rank.textContent = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
          const name = document.createElement('span');
          name.className = 'game-lb-name';
          name.textContent = entry.user?.displayName || 'Bạn';
          const sc = document.createElement('span');
          sc.className = 'game-lb-score';
          sc.textContent = `${entry.score}đ`;
          row.appendChild(rank);
          row.appendChild(name);
          row.appendChild(sc);
          this.elQuizLeaderboard.appendChild(row);
        });
      }
      this.updateGameTimerBars();
    }

    // ---------- Cờ Vua (Chess) Rendering ----------
    openChessPromoPicker(game, from, to) {
      this.chessPendingPromo = { from, to };
      this.elChessPromoChoices.innerHTML = '';
      const color = game.turn;
      for (const pieceType of ['q', 'r', 'b', 'n']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-soft btn-sm chess-promo-btn';
        btn.appendChild(createChessPieceSvg(pieceType, color, 24));
        const span = document.createElement('span');
        span.textContent = CHESS_PIECE_NAMES_VI[pieceType];
        btn.appendChild(span);
        btn.addEventListener('click', () => {
          const convId = this.getActiveConvId();
          this.elChessPromoBar.classList.add('hidden');
          this.chessPendingPromo = null;
          this.chessSelectedSquare = null;
          if (!convId) return;
          this.getSocket()?.emit(
            'chess:move',
            { conversationId: convId, from, to, promotion: pieceType },
            (res) => {
              if (res && !res.ok && res.error) this.showToast(res.error, true);
            }
          );
        });
        this.elChessPromoChoices.appendChild(btn);
      }
      this.elChessPromoBar.classList.remove('hidden');
    }

    renderChess(game) {
      const me = this.getCurrentUser();
      const convId = this.getActiveConvId();
      this.elChessBoard.innerHTML = '';
      this.elChessPlayers.innerHTML = '';
      this.elChessHistory.innerHTML = '';
      this.elChessPromoBar.classList.add('hidden');

      if (!game) {
        this.elChessStatus.textContent = 'Chưa có bàn Cờ Vua nào trong phòng này.';
        this.elChessStartBtn.classList.remove('hidden');
        this.elChessSoloBtn.classList.remove('hidden');
        this.elChessJoinBtn.classList.add('hidden');
        this.elChessFlipBtn.classList.add('hidden');
        this.elChessResignBtn.classList.add('hidden');
        this.elChessResetBtn.classList.add('hidden');
        this.elChessHistory.innerHTML = '<div class="game-lb-empty">Tạo ván mới để bắt đầu</div>';
        return;
      }

      const isWhite = Boolean(me && game.white?.id === me.id);
      const isBlack = Boolean(me && game.black?.id === me.id);
      const isMyTurn =
        game.status === 'playing' &&
        (game.solo ? isWhite : (game.turn === 'w' && isWhite) || (game.turn === 'b' && isBlack));

      // Auto-flip once if player joins as Black in a 2-player game
      const autoKey = `${convId}:${game.white?.id}:${game.black?.id}`;
      if (!game.solo && isBlack && !isWhite && this.chessAutoFlippedKey !== autoKey) {
        this.chessFlipped = true;
        this.chessAutoFlippedKey = autoKey;
      }

      this.elChessStartBtn.classList.add('hidden');
      this.elChessSoloBtn.classList.add('hidden');
      this.elChessJoinBtn.classList.toggle('hidden', !(game.status === 'waiting' && !isWhite && !game.black));
      this.elChessFlipBtn.classList.remove('hidden');
      this.elChessResignBtn.classList.toggle('hidden', !(game.status === 'playing' && (isWhite || isBlack)));
      this.elChessResetBtn.classList.toggle('hidden', game.status !== 'finished');

      // Status text
      if (game.status === 'waiting') {
        this.elChessStatus.textContent = isWhite
          ? 'Đang chờ một bạn bấm "Tham gia (Đen)"...'
          : 'Có người mời đấu Cờ Vua! Bấm "Tham gia (Đen)" để bắt đầu.';
      } else if (game.status === 'playing') {
        const turnName = game.turn === 'w' ? game.white?.displayName || 'Trắng' : game.black?.displayName || 'Đen';
        const turnLabel = game.turn === 'w' ? 'Trắng' : 'Đen';
        const checkNote = game.inCheck ? ' · ⚠️ CHIẾU!' : '';
        this.elChessStatus.textContent = isMyTurn
          ? `Tới lượt BẠN (${turnLabel})${checkNote}`
          : `Đang chờ ${turnName} (${turnLabel}) đi...${checkNote}`;
      } else if (game.status === 'finished') {
        if (game.winner === 'draw') {
          this.elChessStatus.textContent = 'Ván Cờ Vua kết thúc hòa!';
        } else {
          const wUser = game.winner === 'w' ? game.white : game.black;
          const wColor = game.winner === 'w' ? 'Trắng' : 'Đen';
          const reason = game.endReason === 'resign' ? 'Đối thủ đầu hàng' : 'Chiếu hết';
          this.elChessStatus.textContent = `🏆 ${reason}! ${wUser?.displayName || wColor} (${wColor}) thắng!`;
        }
      }

      // Player cards with captured pieces
      const mkPlayerCard = (color, player, score, active) => {
        const card = document.createElement('div');
        card.className = `chess-player${active ? ' active' : ''}`;
        const top = document.createElement('div');
        top.className = 'chess-player-top';
        const badge = document.createElement('span');
        badge.className = `chess-color-badge ${color === 'w' ? 'is-white' : 'is-black'}`;
        badge.textContent = color === 'w' ? 'Trắng' : 'Đen';
        const name = document.createElement('strong');
        name.textContent = player ? player.displayName : 'Chờ đối thủ...';
        const sc = document.createElement('span');
        sc.className = 'caro-score';
        sc.textContent = `${score} điểm`;
        top.appendChild(badge);
        top.appendChild(name);
        top.appendChild(sc);
        card.appendChild(top);

        const capWrap = document.createElement('div');
        capWrap.className = 'chess-captured';
        const capColor = color === 'w' ? 'b' : 'w';
        const capList = game.captured?.[color] || [];
        if (capList.length === 0) {
          const empty = document.createElement('span');
          empty.className = 'chess-cap-empty';
          empty.textContent = 'Chưa bắt quân';
          capWrap.appendChild(empty);
        } else {
          for (const pType of capList) {
            capWrap.appendChild(createChessPieceSvg(pType, capColor, 18));
          }
        }
        card.appendChild(capWrap);
        return card;
      };

      this.elChessPlayers.appendChild(
        mkPlayerCard('w', game.white, game.scores?.w || 0, game.status === 'playing' && game.turn === 'w')
      );
      this.elChessPlayers.appendChild(
        mkPlayerCard('b', game.black, game.scores?.b || 0, game.status === 'playing' && game.turn === 'b')
      );

      // Legal destinations map for selected square
      const selectedMoves =
        this.chessSelectedSquare && isMyTurn ? game.legalMoves?.[this.chessSelectedSquare] || [] : [];
      const legalMap = new Map(selectedMoves.map((m) => [m.to, m]));

      const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      const rowOrder = this.chessFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
      const colOrder = this.chessFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

      rowOrder.forEach((rIdx, visRow) => {
        colOrder.forEach((cIdx, visCol) => {
          const sq = `${files[cIdx]}${8 - rIdx}`;
          const cell = game.board?.[rIdx]?.[cIdx] || null;
          const isLight = (rIdx + cIdx) % 2 === 0;

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `chess-sq ${isLight ? 'light' : 'dark'}`;
          if (this.chessSelectedSquare === sq) btn.classList.add('selected');
          if (game.lastMove && (game.lastMove.from === sq || game.lastMove.to === sq)) {
            btn.classList.add('last-move');
          }
          if (game.checkSquare && game.checkSquare === sq) {
            btn.classList.add('in-check');
          }

          const legalTarget = legalMap.get(sq);
          if (legalTarget) {
            btn.classList.add(legalTarget.isCapture || cell ? 'legal-capture' : 'legal-dot');
          }

          if (cell) {
            btn.appendChild(createChessPieceSvg(cell.type, cell.color, 36));
          }

          if (visCol === 0) {
            const rankLbl = document.createElement('span');
            rankLbl.className = 'chess-coord-rank';
            rankLbl.textContent = String(8 - rIdx);
            btn.appendChild(rankLbl);
          }
          if (visRow === 7) {
            const fileLbl = document.createElement('span');
            fileLbl.className = 'chess-coord-file';
            fileLbl.textContent = files[cIdx];
            btn.appendChild(fileLbl);
          }

          btn.setAttribute('aria-label', cell ? `${sq} ${CHESS_PIECE_NAMES_VI[cell.type] || ''}` : sq);
          btn.addEventListener('click', () => {
            if (game.status !== 'playing' || !isMyTurn) return;
            if (this.chessSelectedSquare === sq) {
              this.chessSelectedSquare = null;
              this.renderChess(game);
              return;
            }
            if (legalTarget) {
              if (legalTarget.isPromotion) {
                this.openChessPromoPicker(game, this.chessSelectedSquare, sq);
                return;
              }
              const fromSq = this.chessSelectedSquare;
              this.chessSelectedSquare = null;
              this.getSocket()?.emit('chess:move', { conversationId: convId, from: fromSq, to: sq }, (res) => {
                if (res && !res.ok && res.error) this.showToast(res.error, true);
              });
              return;
            }
            if (cell && cell.color === game.turn) {
              this.chessSelectedSquare = sq;
              this.renderChess(game);
            } else {
              this.chessSelectedSquare = null;
              this.renderChess(game);
            }
          });
          this.elChessBoard.appendChild(btn);
        });
      });

      // Move history formatted in pairs (1. e4 e5)
      const hist = game.moveHistory || [];
      if (hist.length === 0) {
        this.elChessHistory.innerHTML = '<div class="game-lb-empty">Chưa có nước đi nào</div>';
      } else {
        for (let i = 0; i < hist.length; i += 2) {
          const row = document.createElement('div');
          row.className = 'chess-hist-row';
          const num = document.createElement('span');
          num.className = 'chess-hist-num';
          num.textContent = `${Math.floor(i / 2) + 1}.`;
          const wMove = document.createElement('span');
          wMove.className = 'chess-hist-move';
          wMove.textContent = hist[i] || '';
          const bMove = document.createElement('span');
          bMove.className = 'chess-hist-move';
          bMove.textContent = hist[i + 1] || '';
          row.appendChild(num);
          row.appendChild(wMove);
          row.appendChild(bMove);
          this.elChessHistory.appendChild(row);
        }
        this.elChessHistory.scrollTop = this.elChessHistory.scrollHeight;
      }
    }
  }

  window.parseYouTubeIdClient = parseYouTubeIdClient;
  window.ActivityManager = ActivityManager;
})();
