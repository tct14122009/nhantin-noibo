/* Tụ Họp - Main Frontend Application (Group 2 & 3 Upgraded) */
(() => {
  const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];
  const EMOJI_LIST = [
    '😀', '😄', '😁', '😂', '🤣', '😊', '😍',
    '🥰', '😘', '😎', '🤔', '😅', '😢', '😭',
    '😡', '🤯', '🥳', '😴', '🙏', '👍', '👎',
    '👏', '🤝', '❤️', '🧡', '💚', '🔥', '✨',
    '🎉', '💯', '☕', '🍻', '🍜', '🎮', '✅',
  ];
  const AVATAR_COLORS = [
    '#0F766E', '#C2410C', '#1D4ED8', '#B45309',
    '#BE123C', '#15803D', '#0369A1', '#A16207',
  ];
  const ROOM_THEMES = [
    { id: 'default', label: 'Ngọc Bích', color: '#0F766E' },
    { id: 'terracotta', label: 'Hoàng Hôn', color: '#C2410C' },
    { id: 'ocean', label: 'Biển Xanh', color: '#0369A1' },
    { id: 'matcha', label: 'Trà Xanh', color: '#3F7D20' },
    { id: 'rose', label: 'Hoa Anh Đào', color: '#BE185D' },
    { id: 'night', label: 'Đêm Cà Phê', color: '#6D4C41' },
  ];
  const ROOM_PATTERNS = [
    { id: '', label: 'Không' },
    { id: 'pattern:dots', label: 'Chấm bi' },
    { id: 'pattern:grid', label: 'Ô lưới' },
    { id: 'pattern:waves', label: 'Sóng dịu' },
    { id: 'pattern:cafe', label: 'Cà phê' },
  ];
  const ROOM_EFFECTS = [
    { id: 'none', label: 'Tắt', icon: '🚫' },
    { id: 'aurora', label: 'Cực quang', icon: '🌌' },
    { id: 'snow', label: 'Tuyết rơi', icon: '❄️' },
    { id: 'sakura', label: 'Hoa anh đào', icon: '🌸' },
    { id: 'fireflies', label: 'Đom đóm', icon: '✨' },
    { id: 'bubbles', label: 'Bong bóng', icon: '🫧' },
    { id: 'stars', label: 'Sao băng', icon: '🌠' },
  ];
  const AVATAR_FRAMES = [
    { id: 'none', label: 'Mặc định', icon: '⭕' },
    { id: 'fire', label: 'Vòng lửa', icon: '🔥' },
    { id: 'sakura', label: 'Anh đào', icon: '🌸' },
    { id: 'neon', label: 'Cầu vồng', icon: '🌈' },
    { id: 'gold', label: 'Hoàng gia', icon: '👑' },
    { id: 'ice', label: 'Tuyết băng', icon: '❄️' },
    { id: 'galaxy', label: 'Ngân hà', icon: '🌌' },
  ];
  const ROLE_COLORS = [
    '#0F766E',
    '#1D4ED8',
    '#7C3AED',
    '#DB2777',
    '#DC2626',
    '#D97706',
    '#16A34A',
    '#475569',
  ];
  const ROLE_ICONS = ['👑', '🎮', '🦉', '🔥', '🎵', '⭐', '🛡️', '🎨', '📸', '💎', '🤖', '🏷️'];
  const ROLE_PRESETS = [
    { icon: '👑', name: 'VIP', color: '#D97706' },
    { icon: '🎮', name: 'Game thủ', color: '#1D4ED8' },
    { icon: '🦉', name: 'Cú đêm', color: '#7C3AED' },
    { icon: '🔥', name: 'Gánh team', color: '#DC2626' },
    { icon: '🎵', name: 'DJ phòng', color: '#0F766E' },
  ];
  const MESSAGE_SOUNDS = [
    { id: 'pop', label: 'Bọt nước' },
    { id: 'ding', label: 'Chuông nhẹ' },
    { id: 'chime', label: 'Du dương' },
    { id: 'crisp', label: 'Tinh tinh' },
    { id: 'retro', label: '8-bit' },
  ];

  const SESSION_TOKEN_KEY = 'tuhop_session_token';
  const REMEMBER_TOKEN_KEY = 'tuhop_remember_token';

  // Clear legacy always-persisted token once so stale auto-logins reset cleanly
  try {
    localStorage.removeItem('tuhop_token');
  } catch {
    // ignore storage errors
  }

  function loadSavedToken() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('login') === '1') return '';
      return (
        sessionStorage.getItem(SESSION_TOKEN_KEY) ||
        localStorage.getItem(REMEMBER_TOKEN_KEY) ||
        ''
      );
    } catch {
      return '';
    }
  }

  function saveAuthToken(token, remember = false) {
    try {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      if (remember) localStorage.setItem(REMEMBER_TOKEN_KEY, token);
      else localStorage.removeItem(REMEMBER_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }

  function clearAuthToken() {
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      localStorage.removeItem(REMEMBER_TOKEN_KEY);
      localStorage.removeItem('tuhop_token');
    } catch {
      // ignore storage errors
    }
  }

  const state = {
    token: loadSavedToken(),
    user: null,
    users: [],
    hiddenUsers: [],
    conversations: [],
    activeConvId: null,
    messages: [],
    hasMoreMessages: false,
    loadingOlder: false,
    replyTo: null,
    editingMessageId: null,
    messageTtlSeconds: 0,
    draftRoomTheme: 'default',
    draftRoomWallpaper: '',
    draftRoomEffect: 'none',
    activeBgEffect: '',
    pendingDeleteGroupId: null,
    pendingClearConvId: null,
    pendingRemoveFriend: null,
    pendingRenameUserId: null,
    adminTab: 'users',
    adminSelectedGroupIds: new Set(),
    drawerMediaTab: 'images',
    drawerMediaData: null,
    drawerMediaReqSeq: 0,
    customStickers: [],
    stickerPackId: 'friends',
    stickerFloatMode: false,
    pendingAttachment: null, // { file, kind: 'image'|'audio'|'file', objectUrl, name, size }
    draftYouTubeDismissedId: '',
    isSendingDraft: false,
    notifEnabled: localStorage.getItem('tuhop_notif') !== 'off',
    soundEnabled: localStorage.getItem('tuhop_sound') !== 'off',
    soundInActive: localStorage.getItem('tuhop_sound_active') !== 'off',
    soundTone: MESSAGE_SOUNDS.some((s) => s.id === localStorage.getItem('tuhop_sound_tone'))
      ? localStorage.getItem('tuhop_sound_tone')
      : 'pop',
    soundVolume: Math.min(1, Math.max(0.1, Number(localStorage.getItem('tuhop_sound_volume')) || 0.75)),
    onlineUserIds: new Set(),
    typingByConv: new Map(), // convId -> Map<userId, displayName>
    searchQuery: '',
    msgSearchQuery: '',
    selectedAvatarColor: '#0F766E',
    selectedAvatarUrl: '',
    selectedAvatarFrame: 'none',
    draftRoleColor: '#1D4ED8',
    draftRoleIcon: '🎮',
    socket: null,
    baseTitle: 'Tụ Họp — Nhắn tin & Gọi nhóm bạn bè',
  };

  let typingTimeout = null;
  let isSendingTyping = false;
  let callManager = null;
  let activityManager = null;
  let deferredInstallPrompt = null;

  // Voice recording state
  let mediaRecorder = null;
  let recChunks = [];
  let recStream = null;
  let recTimer = null;
  let recStartMs = 0;

  // Mention autocomplete state
  let mentionMatches = [];
  let mentionIndex = 0;
  let mentionRange = null;

  // Screenshot/Save/Print alert cooldown
  let lastCaptureAlertMs = 0;
  function reportCaptureAttempt(action) {
    if (!state.activeConvId || !state.socket || !state.user) return;
    const now = Date.now();
    if (now - lastCaptureAlertMs < 4000) return;
    lastCaptureAlertMs = now;
    state.socket.emit('security:capture-alert', {
      conversationId: state.activeConvId,
      action,
    });
  }

  // ---------- Helpers ----------
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }

  function parseUtcDate(sqliteStr) {
    if (!sqliteStr) return new Date();
    if (sqliteStr.includes('T')) return new Date(sqliteStr);
    return new Date(sqliteStr.replace(' ', 'T') + 'Z');
  }

  function formatTime(sqliteStr) {
    const d = parseUtcDate(sqliteStr);
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function formatDateLabel(sqliteStr) {
    const d = parseUtcDate(sqliteStr);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const sameDay = (a, b) =>
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate();
    if (sameDay(d, today)) return 'Hôm nay';
    if (sameDay(d, yesterday)) return 'Hôm qua';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatFileSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function showToast(message, isError = false) {
    const container = $('toast-container');
    const el = document.createElement('div');
    el.className = `toast${isError ? ' error' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  let sharedAudioCtx = null;
  let lastMessageSoundAt = 0;

  function getMessageAudioContext() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!sharedAudioCtx) {
        sharedAudioCtx = new AudioCtx();
      }
      return sharedAudioCtx;
    } catch {
      return null;
    }
  }

  function unlockMessageAudio() {
    const ctx = getMessageAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function playNote(ctx, { type = 'sine', startFreq, endFreq, startAt, duration, peakGain }) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startAt);
    if (endFreq && endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startAt + duration * 0.65);
    }
    gain.gain.setValueAtTime(0.0008, startAt);
    gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.02);
  }

  function playMessageSound({ force = false, tone = state.soundTone, volume = state.soundVolume } = {}) {
    if (!force && !state.soundEnabled) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastMessageSoundAt < 180) return;
    lastMessageSoundAt = nowMs;

    try {
      const ctx = getMessageAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const vol = Math.min(1, Math.max(0.1, Number(volume) || 0.75));
      const peak = 0.32 * vol;
      const t = ctx.currentTime + 0.005;

      if (tone === 'ding') {
        playNote(ctx, { type: 'sine', startFreq: 880, endFreq: 880, startAt: t, duration: 0.28, peakGain: peak });
        playNote(ctx, { type: 'triangle', startFreq: 1760, endFreq: 1760, startAt: t, duration: 0.16, peakGain: peak * 0.28 });
      } else if (tone === 'chime') {
        playNote(ctx, { type: 'sine', startFreq: 523.25, startAt: t, duration: 0.18, peakGain: peak * 0.85 });
        playNote(ctx, { type: 'sine', startFreq: 659.25, startAt: t + 0.09, duration: 0.2, peakGain: peak * 0.9 });
        playNote(ctx, { type: 'sine', startFreq: 783.99, startAt: t + 0.18, duration: 0.28, peakGain: peak });
      } else if (tone === 'crisp') {
        playNote(ctx, { type: 'sine', startFreq: 1046.5, startAt: t, duration: 0.14, peakGain: peak * 0.9 });
        playNote(ctx, { type: 'sine', startFreq: 1318.5, startAt: t + 0.08, duration: 0.2, peakGain: peak });
      } else if (tone === 'retro') {
        playNote(ctx, { type: 'square', startFreq: 587.33, startAt: t, duration: 0.065, peakGain: peak * 0.28 });
        playNote(ctx, { type: 'square', startFreq: 880, startAt: t + 0.07, duration: 0.11, peakGain: peak * 0.3 });
      } else {
        // default: 'pop'
        playNote(ctx, { type: 'sine', startFreq: 520, endFreq: 860, startAt: t, duration: 0.12, peakGain: peak });
        playNote(ctx, { type: 'sine', startFreq: 980, endFreq: 1120, startAt: t + 0.06, duration: 0.13, peakGain: peak * 0.45 });
      }
    } catch {
      // ignore autoplay blocks
    }
  }

  function renderSoundToneGrid() {
    const grid = $('sound-tone-grid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const s of MESSAGE_SOUNDS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sound-tone-btn${state.soundTone === s.id ? ' active' : ''}`;
      btn.textContent = s.label;
      btn.addEventListener('click', () => {
        state.soundTone = s.id;
        localStorage.setItem('tuhop_sound_tone', s.id);
        renderSoundToneGrid();
        unlockMessageAudio();
        playMessageSound({ force: true, tone: s.id });
      });
      grid.appendChild(btn);
    }
  }

  function updateSoundUI() {
    const btn = $('sound-toggle');
    if (btn) {
      btn.classList.toggle('active', state.soundEnabled);
      btn.title = state.soundEnabled ? 'Âm thanh tin nhắn đang bật (bấm để chỉnh)' : 'Âm thanh tin nhắn đang tắt (bấm để bật)';
    }
    $('sound-icon-on')?.classList.toggle('hidden', !state.soundEnabled);
    $('sound-icon-off')?.classList.toggle('hidden', state.soundEnabled);
    const enabledCb = $('sound-enabled-cb');
    if (enabledCb) enabledCb.checked = state.soundEnabled;
    const activeCb = $('sound-active-cb');
    if (activeCb) {
      activeCb.checked = state.soundInActive;
      activeCb.disabled = !state.soundEnabled;
    }
    const pct = Math.round(state.soundVolume * 100);
    const slider = $('sound-volume-slider');
    if (slider) {
      slider.value = String(pct);
      slider.disabled = !state.soundEnabled;
    }
    const lbl = $('sound-volume-label');
    if (lbl) lbl.textContent = `${pct}%`;
    renderSoundToneGrid();
  }

  function updateDocumentTitle() {
    const totalUnread = state.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    document.title = totalUnread > 0 ? `(${totalUnread}) ${state.baseTitle}` : state.baseTitle;
  }

  function updateNotifToggleUI() {
    const btn = $('notif-toggle');
    if (!btn) return;
    const supported = 'Notification' in window;
    const granted = supported && Notification.permission === 'granted' && state.notifEnabled;
    btn.classList.toggle('active', granted);
    btn.title = granted
      ? 'Thông báo nổi đang bật (bấm để tắt)'
      : 'Bật thông báo nổi khi có tin mới / cuộc gọi';
  }

  function notifyBrowser({ title, body, conversationId, tag = 'tuhop-msg' }) {
    if (!state.notifEnabled || !('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }
    const opts = {
      body: String(body || '').slice(0, 140),
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag,
      renotify: true,
      data: { conversationId },
    };
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, opts))
        .catch(() => {});
      return;
    }
    try {
      const n = new Notification(title, opts);
      n.onclick = () => {
        window.focus();
        if (conversationId) selectConversation(conversationId);
        n.close();
      };
    } catch {
      // ignore notification errors
    }
  }

  function registerPWA() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
      navigator.serviceWorker.addEventListener('message', (ev) => {
        if (ev.data?.type === 'OPEN_CONVERSATION' && ev.data.conversationId && state.user) {
          selectConversation(ev.data.conversationId);
        }
      });
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $('pwa-install-btn')?.classList.remove('hidden');
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      $('pwa-install-btn')?.classList.add('hidden');
      showToast('Đã cài Tụ Họp vào thiết bị!');
    });
  }

  async function api(url, options = {}) {
    const { timeoutMs, ...rest } = options;
    const headers = { ...(rest.headers || {}) };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    const isFormData = rest.body instanceof FormData;
    if (rest.body && !isFormData) {
      headers['Content-Type'] = 'application/json';
      rest.body = JSON.stringify(rest.body);
    }

    const effectiveTimeout =
      timeoutMs !== undefined ? timeoutMs : !rest.signal && !isFormData ? 20000 : 0;
    const controller = effectiveTimeout > 0 && typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), effectiveTimeout) : null;

    let res;
    try {
      res = await fetch(url, {
        ...rest,
        headers,
        cache: 'no-store',
        signal: rest.signal || (controller ? controller.signal : undefined),
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Kết nối tới máy chủ quá lâu. Vui lòng thử lại.');
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }

    const contentType = String(res.headers.get('content-type') || '');
    let data = {};
    if (contentType.includes('application/json')) {
      try {
        data = await res.json();
      } catch {
        data = {};
      }
    } else if (res.ok) {
      throw new Error('Máy chủ đang khởi động lại, vui lòng thử lại sau vài giây.');
    } else {
      try {
        data = await res.json();
      } catch {
        data = {};
      }
    }
    if (!res.ok) {
      throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
    }
    return data;
  }

  function getActiveConversation() {
    return state.conversations.find((c) => c.id === state.activeConvId) || null;
  }

  function getConversationById(id) {
    return state.conversations.find((c) => c.id === Number(id)) || null;
  }

  function getConvDisplayColor(conv) {
    if (conv.type === 'dm' && conv.otherUser) return conv.otherUser.avatarColor;
    const palette = ['#0F766E', '#1D4ED8', '#B45309', '#C2410C', '#15803D', '#0369A1'];
    return palette[Math.abs(conv.id) % palette.length];
  }

  function fillAvatarContent(el, name, avatarUrl, isGroup = false) {
    el.innerHTML = '';
    if (avatarUrl) {
      const img = document.createElement('img');
      img.src = avatarUrl;
      img.alt = name || '';
      img.className = 'avatar-img';
      el.appendChild(img);
    } else {
      el.textContent = isGroup ? (name || '#').trim().slice(0, 1).toUpperCase() : getInitials(name);
    }
  }

  function applyAvatarFrame(el, frame) {
    if (!el) return;
    if (frame && frame !== 'none') el.setAttribute('data-avatar-frame', frame);
    else el.removeAttribute('data-avatar-frame');
  }

  function createAvatarEl(
    name,
    color,
    { size = 'md', isGroup = false, showDot = false, online = false, avatarUrl = '', avatarFrame = 'none' } = {}
  ) {
    const el = document.createElement('div');
    el.className = `avatar avatar-${size}${isGroup ? ' is-group' : ''}`;
    el.style.background = color || '#0F766E';
    applyAvatarFrame(el, isGroup ? 'none' : avatarFrame);
    fillAvatarContent(el, name, avatarUrl, isGroup);
    if (showDot) {
      const dot = document.createElement('span');
      dot.className = `status-dot${online ? ' online' : ''}`;
      el.appendChild(dot);
    }
    return el;
  }

  // ---------- Theme ----------
  function initTheme() {
    const saved = localStorage.getItem('tuhop_theme') || 'light';
    document.documentElement.setAttribute('data-theme', saved);
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('tuhop_theme', next);
  }

  // ---------- Modals ----------
  function openModal(modalId) {
    $('modal-overlay').classList.remove('hidden');
    document.querySelectorAll('#modal-overlay > .modal, #modal-overlay > .lightbox').forEach((m) => {
      m.classList.toggle('hidden', m.id !== modalId);
    });
  }

  function closeAllModals() {
    const themeWasOpen = !$('modal-theme')?.classList.contains('hidden');
    $('modal-overlay').classList.add('hidden');
    document.querySelectorAll('#modal-overlay > .modal, #modal-overlay > .lightbox').forEach((m) => {
      m.classList.add('hidden');
    });
    if (themeWasOpen) {
      const conv = getActiveConversation();
      renderRoomEffect(conv?.bgEffect || 'none');
    }
  }

  // ---------- Auth View ----------
  function setAuthTab(tab) {
    document.querySelectorAll('.auth-tab').forEach((btn) => {
      const active = btn.dataset.authTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $('login-form').classList.toggle('hidden', tab !== 'login');
    $('register-form').classList.toggle('hidden', tab !== 'register');
    $('auth-error').classList.add('hidden');
  }

  function showAuthError(msg) {
    const el = $('auth-error');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function showAuthView() {
    $('auth-view').classList.remove('hidden');
    $('app-view').classList.add('hidden');
    activityManager?.hidePanel();
    document.title = state.baseTitle;
  }

  function logout(message) {
    cancelVoiceRecording();
    clearPendingAttachment();
    if (callManager?.isInCall()) callManager.leaveCall();
    if (activityManager?.streamRole === 'host') activityManager.stopBroadcast();
    else activityManager?.cleanupStreamLocal();
    activityManager?.hidePanel();
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    state.token = '';
    state.user = null;
    state.users = [];
    state.conversations = [];
    state.activeConvId = null;
    state.messages = [];
    state.replyTo = null;
    state.editingMessageId = null;
    state.onlineUserIds.clear();
    clearAuthToken();
    showAuthView();
    if (message) showToast(message, true);
  }

  // ---------- App Bootstrap ----------
  async function enterApp() {
    $('auth-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
    renderMeHeader();
    await Promise.all([loadUsers(), loadConversations(), loadCustomStickers()]);
    connectSocket();

    if (!state.activeConvId && state.conversations.length > 0) {
      selectConversation(state.conversations[0].id);
    }
    renderConversations();
  }

  function renderMeHeader() {
    if (!state.user) return;
    const avatar = $('me-avatar');
    avatar.style.background = state.user.avatarColor;
    applyAvatarFrame(avatar, state.user.avatarFrame || 'none');
    fillAvatarContent(avatar, state.user.displayName, state.user.avatarUrl, false);
    $('me-name').textContent = state.user.displayName;
    $('me-status').textContent = state.user.statusText || `@${state.user.username}`;
    $('me-role-badge').classList.toggle('hidden', state.user.role !== 'admin');
    $('admin-btn').classList.toggle('hidden', state.user.role !== 'admin');
  }

  async function loadUsers() {
    const data = await api('/api/users');
    state.users = data.users || [];
    state.hiddenUsers = data.hiddenUsers || [];
    for (const u of state.users) {
      if (u.online) state.onlineUserIds.add(u.id);
    }
    updateOnlineSummary();
  }

  async function loadConversations() {
    const data = await api('/api/conversations');
    state.conversations = data.conversations || [];
    for (const c of state.conversations) {
      if (c.activeCall && callManager) {
        callManager.activeCallSummaries.set(c.id, c.activeCall);
      }
      if (c.activities && activityManager) {
        activityManager.setSummary(c.id, c.activities);
      }
    }
    renderConversations();
    updateDocumentTitle();
  }

  async function loadCustomStickers() {
    try {
      const data = await api('/api/stickers');
      state.customStickers = data.stickers || [];
      if (!$('sticker-popover').classList.contains('hidden') && state.stickerPackId === 'custom') {
        renderStickerDrawer();
      }
    } catch {
      // ignore
    }
  }

  function updateOnlineSummary() {
    const count = Array.from(state.onlineUserIds).filter((uid) => uid !== state.user?.id).length;
    $('online-count-label').textContent =
      count > 0 ? `${count} bạn bè đang online` : 'Chưa có bạn bè nào online';
  }

  // ---------- Socket.IO ----------
  function connectSocket() {
    if (state.socket) state.socket.disconnect();
    const socket = io({ auth: { token: state.token } });
    state.socket = socket;

    socket.on('connect_error', (err) => {
      console.error('Socket connect error:', err.message);
      if (/xác thực|hết hạn|khóa/i.test(err.message)) {
        logout(err.message);
      }
    });

    socket.on('presence:update', ({ onlineUserIds }) => {
      state.onlineUserIds = new Set(onlineUserIds || []);
      for (const u of state.users) u.online = state.onlineUserIds.has(u.id);
      for (const c of state.conversations) {
        for (const m of c.members || []) m.online = state.onlineUserIds.has(m.id);
        if (c.otherUser) c.otherUser.online = state.onlineUserIds.has(c.otherUser.id);
      }
      updateOnlineSummary();
      renderConversations();
      renderChatHeader();
      if (!$('info-drawer').classList.contains('hidden')) renderInfoDrawer();
    });

    socket.on('user:registered', (u) => {
      if (!state.users.some((x) => x.id === u.id)) state.users.push(u);
      updateOnlineSummary();
    });

    socket.on('user:updated', (u) => {
      if (u && u.deleted) {
        state.users = state.users.filter((x) => x.id !== u.id);
        state.hiddenUsers = state.hiddenUsers.filter((x) => x.id !== u.id);
        state.onlineUserIds.delete(u.id);
        updateOnlineSummary();
        renderConversations();
        renderChatHeader();
        if (!$('info-drawer').classList.contains('hidden')) renderInfoDrawer();
        return;
      }
      const idx = state.users.findIndex((x) => x.id === u.id);
      if (idx >= 0) state.users[idx] = { ...state.users[idx], ...u };
      const hIdx = state.hiddenUsers.findIndex((x) => x.id === u.id);
      if (hIdx >= 0) state.hiddenUsers[hIdx] = { ...state.hiddenUsers[hIdx], ...u };
      if (u.id === state.user?.id) {
        state.user = { ...state.user, ...u };
        renderMeHeader();
      }
      let msgChanged = false;
      for (const m of state.messages) {
        if (m.sender && m.sender.id === u.id) {
          if (u.username !== undefined) m.sender.username = u.username;
          if (u.displayName !== undefined) {
            m.sender.originalName = u.displayName;
            if (!m.sender.nickname) m.sender.displayName = u.displayName;
          }
          msgChanged = true;
        }
      }
      if (msgChanged) renderMessages();
      renderConversations();
      renderChatHeader();
      if (!$('info-drawer').classList.contains('hidden')) renderInfoDrawer();
    });

    socket.on('auth:kicked', ({ reason }) => {
      logout(reason || 'Phiên đăng nhập đã kết thúc.');
    });

    socket.on('conversation:created', (conv) => {
      upsertConversation(conv);
      renderConversations();
    });

    socket.on('conversation:updated', (conv) => {
      upsertConversation(conv);
      renderConversations();
      if (conv.id === state.activeConvId) {
        renderChatHeader();
        applyRoomTheme(conv);
        renderPinnedBar();
        renderActivityBanner();
        renderMessages();
        if (!$('info-drawer').classList.contains('hidden')) renderInfoDrawer();
        if (!$('modal-roles').classList.contains('hidden')) renderRolesModal();
      }
    });

    socket.on('conversation:seen', ({ conversationId, userId, lastReadMessageId }) => {
      const conv = getConversationById(conversationId);
      if (conv) {
        const m = conv.members.find((x) => x.id === userId);
        if (m) m.lastReadMessageId = Math.max(m.lastReadMessageId || 0, lastReadMessageId);
      }
      if (conversationId === state.activeConvId) {
        renderSeenIndicators();
      }
    });

    socket.on('conversation:removed', ({ conversationId }) => {
      state.conversations = state.conversations.filter((c) => c.id !== conversationId);
      if (state.activeConvId === conversationId) {
        state.activeConvId = null;
        $('chat-active').classList.add('hidden');
        $('empty-state').classList.remove('hidden');
        $('info-drawer').classList.add('hidden');
        activityManager?.hidePanel();
      }
      renderConversations();
      updateDocumentTitle();
    });

    socket.on('conversation:cleared', ({ conversationId, scope, clearedBy, clearedById }) => {
      if (conversationId === state.activeConvId) {
        state.messages = [];
        state.hasMoreMessages = false;
        state.replyTo = null;
        state.editingMessageId = null;
        state.drawerMediaReqSeq += 1;
        state.drawerMediaData = { images: [], files: [], links: [] };
        $('reply-preview')?.classList.add('hidden');
        renderMessages();
        renderPinnedBar();
        if (!$('info-drawer').classList.contains('hidden')) renderDrawerMediaBox();
      }
      if (scope === 'me') {
        showToast('Đã xóa lịch sử tin nhắn phía bạn.');
      } else if (clearedById && clearedById === state.user?.id) {
        showToast('Đã xóa toàn bộ lịch sử tin nhắn cho mọi người.');
      } else {
        showToast(`${clearedBy || 'Thành viên'} đã xóa lịch sử cuộc trò chuyện.`);
      }
    });

    socket.on('conversation:deleted', ({ conversationId, name, deletedBy, deletedById, reason }) => {
      const targetConv = getConversationById(conversationId);
      const groupName = name || targetConv?.name || '';
      state.conversations = state.conversations.filter((c) => c.id !== conversationId);
      if (state.activeConvId === conversationId) {
        if (callManager?.isInCall(conversationId)) callManager.leaveCall();
        state.activeConvId = null;
        $('chat-active').classList.add('hidden');
        $('empty-state').classList.remove('hidden');
        $('info-drawer').classList.add('hidden');
        activityManager?.hidePanel();
      }
      if (reason === 'unfriended') {
        if (deletedById && deletedById === state.user?.id) {
          showToast('Đã xóa bạn bè và đoạn chat riêng.');
        } else {
          showToast(`${deletedBy || 'Người dùng'} đã xóa bạn bè và đoạn chat riêng.`);
        }
        loadUsers().catch(() => {});
      } else if (reason === 'user-deleted') {
        showToast('Tài khoản người dùng đã bị quản trị viên xóa.');
        loadUsers().catch(() => {});
      } else if (deletedById && deletedById === state.user?.id) {
        showToast(groupName ? `Đã xóa vĩnh viễn nhóm "${groupName}".` : 'Đã xóa vĩnh viễn nhóm chat.');
      } else {
        const who = deletedBy || 'trưởng nhóm';
        showToast(groupName ? `Nhóm "${groupName}" đã bị ${who} xóa.` : `Nhóm chat này đã bị ${who} xóa.`);
      }
      renderConversations();
      updateDocumentTitle();
    });

    socket.on('message:new', (msg) => {
      const isCurrent = msg.conversationId === state.activeConvId;
      if (isCurrent && !state.msgSearchQuery) {
        if (!state.messages.some((m) => m.id === msg.id)) {
          state.messages.push(msg);
          appendMessageEl(msg);
          renderSeenIndicators();
          scrollToBottom();
        }
        if (msg.senderId !== state.user.id) {
          socket.emit('conversation:read', {
            conversationId: msg.conversationId,
            lastMessageId: msg.id,
          });
        }
        if (msg.msgType === 'image' || msg.msgType === 'file' || msg.msgType === 'audio' || /https?:\/\//.test(msg.content || '')) {
          if (!$('info-drawer').classList.contains('hidden')) {
            loadDrawerMedia(state.activeConvId);
          } else {
            state.drawerMediaReqSeq += 1;
            state.drawerMediaData = null;
          }
        }
      }

      if (msg.senderId !== state.user.id && msg.msgType !== 'system') {
        if (!isCurrent || document.hidden || state.soundInActive) {
          playMessageSound();
        }
        if (document.hidden || !isCurrent) {
          const conv = getConversationById(msg.conversationId);
          const bodyText =
            msg.msgType === 'image'
              ? '[Hình ảnh]'
              : msg.msgType === 'audio'
                ? '[Tin nhắn thoại]'
                : msg.msgType === 'sticker'
                  ? '[Sticker]'
                  : msg.msgType === 'file'
                    ? `[Tệp] ${msg.fileName || ''}`
                    : msg.msgType === 'poll'
                      ? `📊 ${msg.content}`
                      : msg.content;
          notifyBrowser({
            title: conv?.type === 'group' ? `${msg.sender?.displayName || 'Bạn'} · ${conv.name}` : msg.sender?.displayName || 'Tin nhắn mới',
            body: bodyText,
            conversationId: msg.conversationId,
            tag: `msg-${msg.conversationId}`,
          });
        }
      }
    });

    socket.on('message:edited', ({ conversationId, message }) => {
      if (conversationId === state.activeConvId && message) {
        const idx = state.messages.findIndex((m) => m.id === message.id);
        if (idx >= 0) {
          state.messages[idx] = message;
          renderMessages();
          if (!$('info-drawer').classList.contains('hidden')) {
            loadDrawerMedia(conversationId);
          }
        }
      }
    });

    socket.on('message:pinned', ({ conversationId, messageId, isPinned, pinnedMessages }) => {
      const conv = getConversationById(conversationId);
      if (conv && Array.isArray(pinnedMessages)) {
        conv.pinnedMessages = pinnedMessages;
      }
      if (conversationId === state.activeConvId) {
        const target = state.messages.find((m) => m.id === messageId);
        if (target) target.isPinned = isPinned;
        renderMessages();
        renderPinnedBar();
      }
    });

    socket.on('message:deleted', ({ messageId, conversationId, pinnedMessages }) => {
      const conv = getConversationById(conversationId);
      if (conv && Array.isArray(pinnedMessages)) {
        conv.pinnedMessages = pinnedMessages;
      }
      if (conversationId === state.activeConvId) {
        state.messages = state.messages.filter((m) => m.id !== messageId);
        for (const m of state.messages) {
          if (m.replyToId === messageId || m.replyTo?.id === messageId) {
            m.replyToId = null;
            m.replyTo = null;
          }
        }
        if (state.replyTo?.id === messageId) {
          state.replyTo = null;
          $('reply-preview')?.classList.add('hidden');
        }
        if (state.editingMessageId === messageId) {
          state.editingMessageId = null;
        }
        renderMessages();
        renderPinnedBar();
        pruneDrawerMediaByMessageId(messageId);
        if (!$('info-drawer').classList.contains('hidden')) {
          renderDrawerMediaBox();
          loadDrawerMedia(conversationId);
        }
      }
    });

    socket.on('message:expired', ({ messageId, conversationId }) => {
      if (conversationId === state.activeConvId) {
        const target = state.messages.find((m) => m.id === messageId);
        if (target) {
          target.isDeleted = true;
          target.isExpired = true;
          target.isPinned = false;
          target.expiresAt = null;
          target.content = '';
          target.fileUrl = null;
          target.reactions = [];
          renderMessages();
        }
        pruneDrawerMediaByMessageId(messageId);
        if (!$('info-drawer').classList.contains('hidden')) {
          renderDrawerMediaBox();
          loadDrawerMedia(conversationId);
        }
      }
    });

    socket.on('message:reactions', ({ conversationId, messageId, reactions }) => {
      if (conversationId === state.activeConvId) {
        const target = state.messages.find((m) => m.id === messageId);
        if (target) {
          target.reactions = reactions;
          renderMessages();
        }
      }
    });

    socket.on('poll:updated', ({ conversationId, messageId, poll }) => {
      if (conversationId === state.activeConvId) {
        const target = state.messages.find((m) => m.id === messageId);
        if (target) {
          target.poll = poll;
          renderMessages();
        }
      }
    });

    socket.on('typing:update', ({ conversationId, userId, displayName, isTyping }) => {
      if (userId === state.user?.id) return;
      if (!state.typingByConv.has(conversationId)) {
        state.typingByConv.set(conversationId, new Map());
      }
      const map = state.typingByConv.get(conversationId);
      if (isTyping) map.set(userId, displayName);
      else map.delete(userId);
      if (conversationId === state.activeConvId) renderTypingBar();
    });

    // Call signaling events
    socket.on('call:active-list', ({ calls }) => callManager?.setActiveCallList(calls));
    socket.on('call:incoming', (payload) => {
      callManager?.handleIncomingCall(payload);
      if (document.hidden) {
        notifyBrowser({
          title: `📞 Cuộc gọi ${payload.callType === 'video' ? 'video' : 'thoại'} đến`,
          body: `${payload.caller?.displayName || 'Bạn bè'} đang gọi trong ${payload.convName || 'phòng chat'}`,
          conversationId: payload.conversationId,
          tag: `call-${payload.conversationId}`,
        });
      }
    });
    socket.on('call:state', (payload) => {
      callManager?.handleCallState(payload);
      renderConversations();
      renderCallBanner();
    });
    socket.on('call:peer-joined', (payload) => callManager?.handlePeerJoined(payload));
    socket.on('call:offer', (payload) => callManager?.handleOffer(payload));
    socket.on('call:answer', (payload) => callManager?.handleAnswer(payload));
    socket.on('call:ice-candidate', (payload) => callManager?.handleIceCandidate(payload));
    socket.on('call:peer-media', (payload) => callManager?.handlePeerMedia(payload));
    socket.on('call:peer-left', (payload) => callManager?.handlePeerLeft(payload));
    socket.on('call:declined', (payload) => callManager?.handleCallDeclined(payload));
    socket.on('call:ended', (payload) => {
      callManager?.handleCallEnded(payload);
      renderConversations();
      renderCallBanner();
    });

    // Group 3 Activity events
    socket.on('embed:state', (payload) => activityManager?.handleEmbedState(payload));
    socket.on('watch:state', (payload) => activityManager?.handleWatchState(payload));
    socket.on('caro:state', (payload) => activityManager?.handleCaroState(payload));
    socket.on('chess:state', (payload) => activityManager?.handleChessState(payload));
    socket.on('wordchain:state', (payload) => activityManager?.handleWordChainState(payload));
    socket.on('quiz:state', (payload) => activityManager?.handleQuizState(payload));
    socket.on('draw:state', (payload) => activityManager?.handleDrawState(payload));
    socket.on('draw:strokes', (payload) => activityManager?.handleDrawStrokes(payload));
    socket.on('draw:cleared', (payload) => activityManager?.handleDrawCleared(payload));

    // Go Live Screen / Browser Broadcast events
    socket.on('stream:state', (payload) => activityManager?.handleStreamState(payload));
    socket.on('stream:viewer-joined', (payload) => activityManager?.handleStreamViewerJoined(payload));
    socket.on('stream:viewer-left', (payload) => activityManager?.handleStreamViewerLeft(payload));
    socket.on('stream:offer', (payload) => activityManager?.handleStreamOffer(payload));
    socket.on('stream:answer', (payload) => activityManager?.handleStreamAnswer(payload));
    socket.on('stream:ice-candidate', (payload) => activityManager?.handleStreamIceCandidate(payload));
    socket.on('stream:ended', (payload) => activityManager?.handleStreamEnded(payload));

    // Security alert toast
    socket.on('security:alert', ({ text }) => {
      if (text) showToast(text, true);
    });

    // Stickers real-time events
    socket.on('stickers:updated', ({ stickers }) => {
      state.customStickers = stickers || [];
      if (!$('sticker-popover').classList.contains('hidden') && state.stickerPackId === 'custom') {
        renderStickerDrawer();
      }
    });
    socket.on('sticker:float', (payload) => {
      const inThisRoom = payload.conversationId === state.activeConvId;
      const inThisCall = callManager?.isInCall(payload.conversationId);
      if (inThisRoom || inThisCall) {
        spawnFloatingSticker(payload);
      }
    });
  }

  function upsertConversation(conv) {
    if (conv.activities && activityManager) {
      activityManager.setSummary(conv.id, conv.activities);
    }
    const idx = state.conversations.findIndex((c) => c.id === conv.id);
    if (idx >= 0) state.conversations[idx] = conv;
    else state.conversations.unshift(conv);

    state.conversations.sort((a, b) => {
      const ta = parseUtcDate(a.updatedAt).getTime();
      const tb = parseUtcDate(b.updatedAt).getTime();
      return tb - ta || b.id - a.id;
    });
    updateDocumentTitle();
  }

  // ---------- Rendering: Conversations ----------
  function renderConversations() {
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.conversations.filter((c) => !q || (c.name || '').toLowerCase().includes(q));
    const groups = filtered.filter((c) => c.type === 'group');
    const dms = filtered.filter((c) => c.type === 'dm');

    const groupEl = $('group-list');
    const dmEl = $('dm-list');
    groupEl.innerHTML = '';
    dmEl.innerHTML = '';

    if (groups.length === 0) {
      groupEl.innerHTML = '<div class="conv-empty-hint">Chưa có nhóm nào</div>';
    } else {
      for (const c of groups) groupEl.appendChild(buildConvItem(c));
    }

    if (dms.length === 0) {
      dmEl.innerHTML = '<div class="conv-empty-hint">Bấm "+ Nhắn bạn" để bắt đầu</div>';
    } else {
      for (const c of dms) dmEl.appendChild(buildConvItem(c));
    }
  }

  function buildConvItem(conv) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `conv-item${conv.id === state.activeConvId ? ' active' : ''}`;
    btn.addEventListener('click', () => {
      selectConversation(conv.id);
      closeMobileSidebar();
    });

    const isDm = conv.type === 'dm';
    const online = isDm && conv.otherUser ? state.onlineUserIds.has(conv.otherUser.id) : false;
    btn.appendChild(
      createAvatarEl(conv.name, getConvDisplayColor(conv), {
        size: 'md',
        isGroup: !isDm,
        showDot: isDm,
        online,
        avatarUrl: isDm ? conv.otherUser?.avatarUrl || '' : conv.avatarUrl || '',
        avatarFrame: isDm ? conv.otherUser?.avatarFrame || 'none' : 'none',
      })
    );

    const body = document.createElement('div');
    body.className = 'conv-body';

    const top = document.createElement('div');
    top.className = 'conv-row-top';
    const nameEl = document.createElement('span');
    nameEl.className = 'conv-name';
    nameEl.textContent = conv.name;
    if (callManager?.getCallSummary(conv.id)) {
      const liveDot = document.createElement('span');
      liveDot.className = 'call-live-chip';
      liveDot.title = 'Cuộc gọi đang diễn ra';
      nameEl.appendChild(liveDot);
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'conv-time';
    timeEl.textContent = conv.lastMessage ? formatTime(conv.lastMessage.createdAt) : '';

    top.appendChild(nameEl);
    top.appendChild(timeEl);

    const bottom = document.createElement('div');
    bottom.className = 'conv-row-bottom';
    const preview = document.createElement('span');
    preview.className = 'conv-preview';
    preview.textContent = formatLastMessagePreview(conv.lastMessage);
    bottom.appendChild(preview);

    if (conv.unreadCount > 0 && conv.id !== state.activeConvId) {
      const badge = document.createElement('span');
      badge.className = 'unread-badge';
      badge.textContent = conv.unreadCount > 99 ? '99+' : String(conv.unreadCount);
      bottom.appendChild(badge);
    }

    body.appendChild(top);
    body.appendChild(bottom);
    btn.appendChild(body);
    return btn;
  }

  function formatLastMessagePreview(msg) {
    if (!msg) return 'Chưa có tin nhắn';
    if (msg.isExpired) return '💨 Tin nhắn tự hủy đã biến mất';
    if (msg.isDeleted) return 'Tin nhắn đã bị thu hồi';
    if (msg.msgType === 'system' || msg.msgType === 'call') return msg.content;
    const prefix = msg.senderId === state.user?.id ? 'Bạn: ' : `${msg.sender?.displayName || ''}: `;
    if (msg.msgType === 'image') return `${prefix}[Hình ảnh]`;
    if (msg.msgType === 'audio') return `${prefix}[Tin nhắn thoại]`;
    if (msg.msgType === 'sticker') {
      if (msg.fileName) return `${prefix}[Sticker] ${msg.fileName}`;
      const st = window.getStickerById?.(msg.content);
      return `${prefix}[Sticker] ${st ? st.label : ''}`;
    }
    if (msg.msgType === 'poll') return `${prefix}📊 ${msg.content}`;
    if (msg.msgType === 'file') return `${prefix}[Tệp] ${msg.fileName || ''}`;
    return `${prefix}${msg.content}`;
  }

  function renderRoomEffect(effectId = 'none') {
    const layer = $('room-effect-layer');
    if (!layer) return;
    const safeId = ROOM_EFFECTS.some((e) => e.id === effectId) ? effectId : 'none';
    if (state.activeBgEffect === safeId) return;
    state.activeBgEffect = safeId;
    layer.dataset.effect = safeId;
    layer.innerHTML = '';

    const seeded = (i, salt) => {
      const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    if (safeId === 'aurora') {
      for (let i = 1; i <= 3; i += 1) {
        const orb = document.createElement('span');
        orb.className = `fx-orb fx-orb-${i}`;
        layer.appendChild(orb);
      }
    } else if (safeId === 'snow') {
      for (let i = 0; i < 24; i += 1) {
        const el = document.createElement('span');
        el.className = 'fx-flake';
        el.style.setProperty('--x', `${(seeded(i, 1) * 100).toFixed(1)}%`);
        el.style.setProperty('--size', `${(5 + seeded(i, 2) * 6).toFixed(1)}px`);
        el.style.setProperty('--dur', `${(6 + seeded(i, 3) * 5).toFixed(2)}s`);
        el.style.setProperty('--delay', `${(-seeded(i, 4) * 11).toFixed(2)}s`);
        el.style.setProperty('--drift', `${(-28 + seeded(i, 5) * 56).toFixed(0)}px`);
        layer.appendChild(el);
      }
    } else if (safeId === 'sakura') {
      for (let i = 0; i < 20; i += 1) {
        const el = document.createElement('span');
        el.className = 'fx-petal';
        el.style.setProperty('--x', `${(seeded(i, 6) * 100).toFixed(1)}%`);
        el.style.setProperty('--size', `${(10 + seeded(i, 7) * 8).toFixed(1)}px`);
        el.style.setProperty('--dur', `${(7 + seeded(i, 8) * 5).toFixed(2)}s`);
        el.style.setProperty('--delay', `${(-seeded(i, 9) * 12).toFixed(2)}s`);
        el.style.setProperty('--drift', `${(24 + seeded(i, 10) * 68).toFixed(0)}px`);
        layer.appendChild(el);
      }
    } else if (safeId === 'fireflies') {
      for (let i = 0; i < 20; i += 1) {
        const el = document.createElement('span');
        el.className = 'fx-firefly';
        el.style.setProperty('--x', `${(5 + seeded(i, 11) * 90).toFixed(1)}%`);
        el.style.setProperty('--y', `${(6 + seeded(i, 12) * 86).toFixed(1)}%`);
        el.style.setProperty('--dur', `${(3.5 + seeded(i, 13) * 3).toFixed(2)}s`);
        el.style.setProperty('--delay', `${(-seeded(i, 14) * 6).toFixed(2)}s`);
        layer.appendChild(el);
      }
    } else if (safeId === 'bubbles') {
      for (let i = 0; i < 18; i += 1) {
        const el = document.createElement('span');
        el.className = 'fx-bubble';
        el.style.setProperty('--x', `${(4 + seeded(i, 15) * 92).toFixed(1)}%`);
        el.style.setProperty('--size', `${(14 + seeded(i, 16) * 26).toFixed(0)}px`);
        el.style.setProperty('--dur', `${(7 + seeded(i, 17) * 6).toFixed(2)}s`);
        el.style.setProperty('--delay', `${(-seeded(i, 18) * 13).toFixed(2)}s`);
        layer.appendChild(el);
      }
    } else if (safeId === 'stars') {
      for (let i = 0; i < 26; i += 1) {
        const el = document.createElement('span');
        el.className = 'fx-twinkle';
        el.style.setProperty('--x', `${(seeded(i, 19) * 100).toFixed(1)}%`);
        el.style.setProperty('--y', `${(seeded(i, 20) * 100).toFixed(1)}%`);
        el.style.setProperty('--dur', `${(1.8 + seeded(i, 21) * 2.8).toFixed(2)}s`);
        el.style.setProperty('--delay', `${(-seeded(i, 22) * 4.5).toFixed(2)}s`);
        layer.appendChild(el);
      }
      for (let i = 0; i < 4; i += 1) {
        const s = document.createElement('span');
        s.className = 'fx-shooting-star';
        s.style.setProperty('--y', `${(6 + i * 21).toFixed(0)}%`);
        s.style.setProperty('--delay', `${(i * 1.5).toFixed(1)}s`);
        layer.appendChild(s);
      }
    }
  }

  function applyRoomTheme(conv) {
    const pane = $('chat-pane');
    const stage = $('message-stage');
    if (!pane || !stage) return;
    const themeId = conv?.themeId || 'default';
    const wp = conv?.wallpaperUrl || '';
    pane.setAttribute('data-room-theme', themeId);
    stage.removeAttribute('data-room-pattern');
    stage.classList.remove('has-custom-wallpaper');
    stage.style.removeProperty('--room-wallpaper');

    if (wp.startsWith('pattern:')) {
      stage.setAttribute('data-room-pattern', wp.slice('pattern:'.length));
    } else if (wp.startsWith('/uploads/')) {
      stage.classList.add('has-custom-wallpaper');
      stage.style.setProperty('--room-wallpaper', `url("${encodeURI(wp)}")`);
    }
    renderRoomEffect(conv?.bgEffect || 'none');
  }

  function formatRemainingShort(expiresAtStr) {
    const ms = parseUtcDate(expiresAtStr).getTime() - Date.now();
    const secs = Math.max(0, Math.ceil(ms / 1000));
    if (secs >= 60) {
      return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    }
    return `${secs}s`;
  }

  function updateTtlCountdowns() {
    document.querySelectorAll('.msg-ttl-chip[data-expires-at]').forEach((el) => {
      const exp = el.dataset.expiresAt;
      if (!exp) return;
      el.textContent = `🔥 ${formatRemainingShort(exp)}`;
    });
  }

  // ---------- Select Conversation & Banners ----------
  async function selectConversation(convId) {
    state.activeConvId = Number(convId);
    state.replyTo = null;
    state.editingMessageId = null;
    state.msgSearchQuery = '';
    $('msg-search-bar').classList.add('hidden');
    $('msg-search-input').value = '';
    hideReplyPreview();
    hideMentionPopover();
    clearPendingAttachment();
    state.draftYouTubeDismissedId = '';
    state.drawerMediaReqSeq += 1;
    state.drawerMediaData = null;

    $('empty-state').classList.add('hidden');
    $('chat-active').classList.remove('hidden');

    renderConversations();
    renderChatHeader();
    applyRoomTheme(getActiveConversation());
    renderCallBanner();
    renderPinnedBar();
    renderActivityBanner();
    renderTypingBar();

    if (!$('info-drawer').classList.contains('hidden')) {
      renderInfoDrawer();
      loadDrawerMedia(state.activeConvId);
    }
    activityManager?.handleConversationChange();

    await loadMessages(state.activeConvId, { reset: true });
    $('message-input').focus();
  }

  function renderChatHeader() {
    const conv = getActiveConversation();
    if (!conv) return;

    const isDm = conv.type === 'dm';
    const online = isDm && conv.otherUser ? state.onlineUserIds.has(conv.otherUser.id) : false;

    const avatarEl = $('chat-avatar');
    avatarEl.className = `avatar avatar-md${!isDm ? ' is-group' : ''}`;
    avatarEl.style.background = getConvDisplayColor(conv);
    applyAvatarFrame(avatarEl, isDm ? conv.otherUser?.avatarFrame || 'none' : 'none');
    fillAvatarContent(
      avatarEl,
      conv.name,
      isDm ? conv.otherUser?.avatarUrl || '' : conv.avatarUrl || '',
      !isDm
    );
    if (isDm) {
      const dot = document.createElement('span');
      dot.className = `status-dot${online ? ' online' : ''}`;
      avatarEl.appendChild(dot);
    }

    $('chat-title').textContent = conv.name;
    if (isDm) {
      const st = conv.otherUser?.statusText;
      $('chat-subtitle').textContent = online
        ? st ? `Đang online · ${st}` : 'Đang online'
        : st ? `Ngoại tuyến · ${st}` : 'Ngoại tuyến';
    } else {
      const memberCount = conv.members?.length || 0;
      const onlineCount = (conv.members || []).filter((m) => state.onlineUserIds.has(m.id)).length;
      $('chat-subtitle').textContent = `${memberCount} thành viên · ${onlineCount} đang online`;
    }
  }

  function renderCallBanner() {
    const conv = getActiveConversation();
    const banner = $('active-call-banner');
    if (!conv || !callManager) {
      banner.classList.add('hidden');
      return;
    }
    const summary = callManager.getCallSummary(conv.id);
    if (summary && !callManager.isInCall(conv.id)) {
      const n = summary.participants?.length || 0;
      const label = summary.callType === 'video' ? 'video' : 'thoại';
      $('call-banner-text').textContent = `Cuộc gọi ${label} đang diễn ra (${n} người)`;
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  function renderPinnedBar() {
    const conv = getActiveConversation();
    const bar = $('pinned-bar');
    const pins = conv?.pinnedMessages || [];
    if (!conv || pins.length === 0) {
      bar.classList.add('hidden');
      return;
    }
    const latest = pins[0];
    const summary =
      latest.msgType === 'image'
        ? '[Hình ảnh]'
        : latest.msgType === 'audio'
          ? '[Tin nhắn thoại]'
          : latest.msgType === 'sticker'
            ? '[Sticker]'
            : latest.msgType === 'poll'
              ? `📊 ${latest.content}`
              : latest.content;
    $('pinned-bar-text').textContent = `${latest.sender?.displayName || ''}: ${summary}`;
    $('pinned-bar-count').textContent = pins.length > 1 ? `(${pins.length})` : 'ghim';
    bar.classList.remove('hidden');
  }

  function renderActivityBanner() {
    const conv = getActiveConversation();
    const banner = $('activity-banner');
    const dot = $('activity-menu-dot');
    if (!conv || !activityManager) {
      banner.classList.add('hidden');
      dot.classList.add('hidden');
      return;
    }
    const sum = activityManager.getSummary(conv.id);
    const active = [];
    if (sum.stream) {
      active.push({
        tab: 'stream',
        label: `🖥️ ${sum.stream.hostUser?.displayName || 'Bạn'} đang chiếu màn hình (${sum.stream.viewerCount || 0} xem)`,
      });
    }
    if (sum.embed) {
      active.push({ tab: 'embed', label: `🌐 Nhúng web (${sum.embed.host})` });
    }
    if (sum.watch) {
      const qLen = sum.watch.queue?.length || 0;
      active.push({
        tab: 'watch',
        label: qLen > 0 ? `🎵 Xem & Nghe chung (+${qLen} chờ)` : '🎵 Xem & Nghe chung',
      });
    }
    if (sum.caro) active.push({ tab: 'caro', label: '⭕ Ván Cờ Caro' });
    if (sum.chess) active.push({ tab: 'chess', label: '♟️ Ván Cờ Vua' });
    if (sum.wordChain && sum.wordChain.status === 'playing') {
      active.push({ tab: 'games', gameMode: 'wordchain', label: `🔤 Nối Từ ("${sum.wordChain.currentWord}")` });
    }
    if (sum.quiz && sum.quiz.status !== 'finished') {
      active.push({
        tab: 'games',
        gameMode: 'quiz',
        label: `⚡ Đố Vui (${sum.quiz.currentIndex + 1}/${sum.quiz.totalQuestions})`,
      });
    }
    if (sum.boardActive) active.push({ tab: 'draw', label: '🎨 Bảng vẽ chung' });

    dot.classList.toggle('hidden', active.length === 0);
    if (active.length === 0 || activityManager.isOpen) {
      banner.classList.add('hidden');
      return;
    }
    $('activity-banner-text').textContent = `Đang mở: ${active.map((a) => a.label).join(' · ')}`;
    $('activity-banner-open-btn').textContent = active[0].tab === 'stream' ? 'Xem ngay' : 'Mở ngay';
    $('activity-banner-open-btn').dataset.openTab = active[0].tab;
    $('activity-banner-open-btn').dataset.openGameMode = active[0].gameMode || '';
    banner.classList.remove('hidden');
  }

  // ---------- Messages ----------
  async function loadMessages(convId, { reset = false, before = 0, q = '' } = {}) {
    const params = new URLSearchParams({ limit: '50' });
    if (before > 0) params.set('before', String(before));
    if (q) params.set('q', q);

    const data = await api(`/api/conversations/${convId}/messages?${params.toString()}`);
    if (convId !== state.activeConvId) return;

    if (reset) {
      state.messages = data.messages || [];
      state.hasMoreMessages = Boolean(data.hasMore);
      renderMessages();
      scrollToBottom();
    } else if (before > 0) {
      const stream = $('message-stream');
      const prevHeight = stream.scrollHeight;
      state.messages = [...(data.messages || []), ...state.messages];
      state.hasMoreMessages = Boolean(data.hasMore);
      renderMessages();
      stream.scrollTop = stream.scrollHeight - prevHeight;
    }

    const last = state.messages[state.messages.length - 1];
    if (last && !q && state.socket) {
      state.socket.emit('conversation:read', {
        conversationId: convId,
        lastMessageId: last.id,
      });
    }
  }

  function renderMessages() {
    const container = $('messages-container');
    container.innerHTML = '';
    $('load-more-btn').classList.toggle('hidden', !state.hasMoreMessages);

    if (state.messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'system-pill';
      empty.textContent = state.msgSearchQuery
        ? 'Không tìm thấy tin nhắn phù hợp.'
        : 'Chưa có tin nhắn nào. Hãy gửi lời chào đầu tiên!';
      container.appendChild(empty);
      return;
    }

    let lastDate = '';
    let prevMsg = null;

    for (const msg of state.messages) {
      const dateLabel = formatDateLabel(msg.createdAt);
      if (dateLabel !== lastDate) {
        const div = document.createElement('div');
        div.className = 'date-divider';
        const span = document.createElement('span');
        span.textContent = dateLabel;
        div.appendChild(span);
        container.appendChild(div);
        lastDate = dateLabel;
        prevMsg = null;
      }

      container.appendChild(buildMessageNode(msg, prevMsg));
      prevMsg = msg;
    }

    renderSeenIndicators();
  }

  function appendMessageEl(msg) {
    const container = $('messages-container');
    if (state.messages.length === 1) {
      renderMessages();
      return;
    }
    const prevMsg = state.messages.length >= 2 ? state.messages[state.messages.length - 2] : null;
    const dateLabel = formatDateLabel(msg.createdAt);
    const prevDate = prevMsg ? formatDateLabel(prevMsg.createdAt) : '';
    if (dateLabel !== prevDate) {
      const div = document.createElement('div');
      div.className = 'date-divider';
      const span = document.createElement('span');
      span.textContent = dateLabel;
      div.appendChild(span);
      container.appendChild(div);
    }
    container.appendChild(buildMessageNode(msg, prevMsg));
  }

  function renderRichText(containerEl, text) {
    const raw = String(text || '');
    const tokenRe = /(https?:\/\/[^\s<>]+|@[a-zA-Z0-9_.-]{2,24})/g;
    let lastIdx = 0;
    let match;
    let firstYouTubeId = null;
    let firstYouTubeUrl = null;

    while ((match = tokenRe.exec(raw)) !== null) {
      if (match.index > lastIdx) {
        containerEl.appendChild(document.createTextNode(raw.slice(lastIdx, match.index)));
      }
      const token = match[0];
      if (token.startsWith('http://') || token.startsWith('https://')) {
        const link = document.createElement('a');
        link.className = 'msg-link';
        link.href = token;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = token;
        containerEl.appendChild(link);

        const ytId = window.parseYouTubeIdClient?.(token);
        if (ytId && !firstYouTubeId) {
          firstYouTubeId = ytId;
          firstYouTubeUrl = token;
        }
      } else {
        const uname = token.slice(1).toLowerCase();
        const isMe = state.user && state.user.username.toLowerCase() === uname;
        const span = document.createElement('span');
        span.className = `mention-tag${isMe ? ' is-me' : ''}`;
        span.textContent = token;
        containerEl.appendChild(span);
      }
      lastIdx = tokenRe.lastIndex;
    }

    if (lastIdx < raw.length) {
      containerEl.appendChild(document.createTextNode(raw.slice(lastIdx)));
    }

    if (firstYouTubeId) {
      const card = document.createElement('div');
      card.className = 'yt-preview-card';
      const thumb = document.createElement('img');
      thumb.src = `https://img.youtube.com/vi/${encodeURIComponent(firstYouTubeId)}/hqdefault.jpg`;
      thumb.alt = 'YouTube preview';
      thumb.loading = 'lazy';
      card.appendChild(thumb);

      const footer = document.createElement('div');
      footer.className = 'yt-preview-footer';
      const label = document.createElement('span');
      label.textContent = 'Video YouTube';
      const btns = document.createElement('div');
      btns.className = 'yt-preview-btns';
      const queueBtn = document.createElement('button');
      queueBtn.type = 'button';
      queueBtn.className = 'btn btn-outline btn-sm';
      queueBtn.textContent = '+ Hàng đợi';
      queueBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        activityManager?.addVideoToQueue(firstYouTubeUrl);
      });
      const watchBtn = document.createElement('button');
      watchBtn.type = 'button';
      watchBtn.className = 'btn btn-soft btn-sm';
      watchBtn.textContent = '📺 Xem chung';
      watchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        activityManager?.openWithVideo(firstYouTubeUrl);
      });
      btns.appendChild(queueBtn);
      btns.appendChild(watchBtn);
      footer.appendChild(label);
      footer.appendChild(btns);
      card.appendChild(footer);
      containerEl.appendChild(card);
    }
  }

  function buildPollCard(msg) {
    const poll = msg.poll;
    const wrap = document.createElement('div');
    if (!poll) {
      wrap.textContent = msg.content || '[Bình chọn]';
      return wrap;
    }

    const title = document.createElement('div');
    title.className = 'poll-card-title';
    title.textContent = `📊 ${poll.question}`;
    wrap.appendChild(title);

    const sub = document.createElement('div');
    sub.className = 'poll-card-sub';
    sub.textContent = poll.allowMultiple ? 'Chọn được nhiều đáp án' : 'Chọn 1 đáp án';
    wrap.appendChild(sub);

    const optWrap = document.createElement('div');
    optWrap.className = 'poll-options-wrap';
    const maxVotes = Math.max(poll.totalVotes || 0, 1);

    for (const opt of poll.options) {
      const voted = (opt.userIds || []).includes(state.user?.id);
      const pct = Math.round(((opt.count || 0) / maxVotes) * 100);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `poll-option-btn${voted ? ' voted' : ''}`;

      const fill = document.createElement('span');
      fill.className = 'poll-option-fill';
      fill.style.width = `${poll.totalVotes > 0 ? pct : 0}%`;

      const txt = document.createElement('span');
      txt.className = 'poll-option-text';
      txt.textContent = `${voted ? '✓ ' : ''}${opt.text}`;

      const cnt = document.createElement('span');
      cnt.className = 'poll-option-count';
      cnt.textContent = `${opt.count || 0}`;

      btn.appendChild(fill);
      btn.appendChild(txt);
      btn.appendChild(cnt);
      btn.addEventListener('click', () => {
        state.socket?.emit('poll:vote', { pollId: poll.id, optionIndex: opt.index }, (res) => {
          if (res && !res.ok) showToast(res.error || 'Không thể bình chọn.', true);
        });
      });
      optWrap.appendChild(btn);
    }
    wrap.appendChild(optWrap);

    const footer = document.createElement('div');
    footer.className = 'poll-card-footer';
    footer.textContent = `${poll.voterCount || 0} người đã bình chọn · ${poll.totalVotes || 0} lượt`;
    wrap.appendChild(footer);
    return wrap;
  }

  function buildMessageNode(msg, prevMsg) {
    if (msg.msgType === 'system' || msg.msgType === 'call') {
      const pill = document.createElement('div');
      const isAlert = msg.msgType === 'system' && /^(📸|🖨️|💾)/.test(msg.content || '');
      pill.className = `system-pill${msg.msgType === 'call' ? ' is-call' : ''}${isAlert ? ' is-alert' : ''}`;
      pill.textContent = msg.msgType === 'call' ? `📞 ${msg.content} · ${formatTime(msg.createdAt)}` : msg.content;
      return pill;
    }

    const isSelf = msg.senderId === state.user?.id;
    const canDelete = !msg.isDeleted && (isSelf || state.user?.role === 'admin');
    const canEdit = !msg.isDeleted && isSelf && msg.msgType === 'text';
    const prevSameSender =
      prevMsg &&
      prevMsg.msgType !== 'system' &&
      prevMsg.msgType !== 'call' &&
      prevMsg.senderId === msg.senderId &&
      parseUtcDate(msg.createdAt).getTime() - parseUtcDate(prevMsg.createdAt).getTime() < 5 * 60 * 1000;

    const row = document.createElement('div');
    row.className = `msg-row${isSelf ? ' self' : ''}${!prevSameSender ? ' grouped-start' : ''}`;
    row.dataset.messageId = String(msg.id);

    const conv = getActiveConversation();
    const liveSender = conv?.members?.find((m) => m.id === msg.senderId) || null;
    const senderFrame = liveSender?.avatarFrame || msg.sender?.avatarFrame || 'none';
    const senderGroupRole = liveSender ? liveSender.groupRole || null : msg.sender?.groupRole || null;

    if (!isSelf) {
      if (!prevSameSender) {
        row.appendChild(
          createAvatarEl(msg.sender?.displayName, msg.sender?.avatarColor, {
            size: 'sm',
            avatarUrl: liveSender?.avatarUrl || msg.sender?.avatarUrl || '',
            avatarFrame: senderFrame,
          })
        );
      } else {
        const spacer = document.createElement('div');
        spacer.className = 'msg-avatar-spacer';
        row.appendChild(spacer);
      }
    }

    const col = document.createElement('div');
    col.className = 'msg-col';

    if (!isSelf && !prevSameSender && conv?.type === 'group') {
      const senderHead = document.createElement('div');
      senderHead.className = 'msg-sender-head';
      const senderName = document.createElement('span');
      senderName.className = 'msg-sender-name';
      senderName.textContent = msg.sender?.displayName || 'Người dùng';
      if (senderGroupRole?.color) {
        senderName.style.color = senderGroupRole.color;
      }
      senderHead.appendChild(senderName);
      if (senderGroupRole) {
        senderHead.appendChild(createRolePill(senderGroupRole));
      }
      col.appendChild(senderHead);
    }

    if (msg.isPinned && !msg.isDeleted) {
      const pinTag = document.createElement('span');
      pinTag.className = 'msg-pin-tag';
      pinTag.textContent = '📌 Đã ghim';
      col.appendChild(pinTag);
    }

    const bubbleWrap = document.createElement('div');
    bubbleWrap.className = 'msg-bubble-wrap';

    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    if (msg.isDeleted) bubble.classList.add(msg.isExpired ? 'is-expired' : 'is-deleted');
    if (msg.msgType === 'sticker' && !msg.isDeleted) bubble.classList.add('is-sticker');
    if (msg.msgType === 'poll' && !msg.isDeleted) bubble.classList.add('is-poll');

    if (msg.isDeleted) {
      bubble.textContent = msg.isExpired ? '💨 Tin nhắn tự hủy đã biến mất' : 'Tin nhắn đã bị thu hồi';
    } else if (state.editingMessageId === msg.id) {
      const box = document.createElement('div');
      box.className = 'msg-edit-box';
      const ta = document.createElement('textarea');
      ta.value = msg.content;
      const btns = document.createElement('div');
      btns.className = 'msg-edit-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-outline btn-sm';
      cancelBtn.textContent = 'Hủy';
      cancelBtn.addEventListener('click', () => {
        state.editingMessageId = null;
        renderMessages();
      });
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-primary btn-sm';
      saveBtn.textContent = 'Lưu';
      saveBtn.addEventListener('click', () => {
        const nextText = ta.value.trim();
        if (!nextText) return;
        const msgId = msg.id;
        state.editingMessageId = null;
        state.socket?.emit('message:edit', { messageId: msgId, content: nextText }, (res) => {
          if (!res?.ok) {
            showToast(res?.error || 'Không thể sửa tin nhắn.', true);
            state.editingMessageId = msgId;
          }
          renderMessages();
        });
      });
      btns.appendChild(cancelBtn);
      btns.appendChild(saveBtn);
      box.appendChild(ta);
      box.appendChild(btns);
      bubble.appendChild(box);
      setTimeout(() => ta.focus(), 0);
    } else {
      if (msg.replyTo) {
        const quote = document.createElement('div');
        quote.className = 'msg-reply-quote';
        const qAuthor = document.createElement('strong');
        qAuthor.textContent = msg.replyTo.senderName;
        const qText = document.createElement('span');
        qText.textContent =
          msg.replyTo.msgType === 'image'
            ? '[Hình ảnh]'
            : msg.replyTo.msgType === 'audio'
              ? '[Tin nhắn thoại]'
              : msg.replyTo.msgType === 'sticker'
                ? '[Sticker]'
                : msg.replyTo.msgType === 'file'
                  ? '[Tệp đính kèm]'
                  : msg.replyTo.content;
        quote.appendChild(qAuthor);
        quote.appendChild(qText);
        quote.addEventListener('click', () => {
          const target = document.querySelector(`.msg-row[data-message-id="${msg.replyTo.id}"]`);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        bubble.appendChild(quote);
      }

      if (msg.msgType === 'image' && msg.fileUrl) {
        const img = document.createElement('img');
        img.className = 'msg-image';
        img.src = msg.fileUrl;
        img.alt = msg.fileName || 'Hình ảnh';
        img.loading = 'lazy';
        img.addEventListener('load', () => {
          const stream = $('message-stream');
          if (stream && (isSelf || stream.scrollHeight - stream.scrollTop - stream.clientHeight < 360)) {
            scrollToBottom();
          }
        });
        img.addEventListener('click', () => openLightbox(msg.fileUrl, msg.fileName));
        bubble.appendChild(img);
        if (msg.content) {
          const cap = document.createElement('div');
          cap.className = 'msg-image-caption';
          renderRichText(cap, msg.content);
          bubble.appendChild(cap);
        }
      } else if (msg.msgType === 'audio' && msg.fileUrl) {
        const audio = document.createElement('audio');
        audio.className = 'msg-audio-player';
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = msg.fileUrl;
        bubble.appendChild(audio);
      } else if (msg.msgType === 'sticker') {
        const stickerEl = window.createStickerElement?.(msg.content, 128, msg.fileUrl || '', msg.fileName || '');
        if (stickerEl) bubble.appendChild(stickerEl);
        else bubble.textContent = msg.content;
      } else if (msg.msgType === 'poll') {
        bubble.appendChild(buildPollCard(msg));
      } else if (msg.msgType === 'file' && msg.fileUrl) {
        const card = document.createElement('a');
        card.className = 'msg-file-card';
        card.href = msg.fileUrl;
        card.download = msg.fileName || 'tep-dinh-kem';
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
        card.innerHTML =
          '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
        const meta = document.createElement('div');
        meta.className = 'msg-file-meta';
        const fn = document.createElement('span');
        fn.className = 'msg-file-name';
        fn.textContent = msg.fileName || 'Tệp đính kèm';
        const fs = document.createElement('span');
        fs.className = 'msg-file-size';
        fs.textContent = formatFileSize(msg.fileSize);
        meta.appendChild(fn);
        meta.appendChild(fs);
        card.appendChild(meta);
        bubble.appendChild(card);
        if (msg.content) {
          const cap = document.createElement('div');
          cap.className = 'msg-image-caption';
          renderRichText(cap, msg.content);
          bubble.appendChild(cap);
        }
      } else {
        renderRichText(bubble, msg.content);
      }
    }

    bubbleWrap.appendChild(bubble);

    if (!msg.isDeleted && state.editingMessageId !== msg.id) {
      const actions = document.createElement('div');
      actions.className = 'msg-actions';

      const reactBtn = document.createElement('button');
      reactBtn.type = 'button';
      reactBtn.className = 'msg-act-btn';
      reactBtn.title = 'Thả cảm xúc';
      reactBtn.textContent = '😊';
      reactBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleQuickReactBar(col, actions, msg.id);
      });

      const replyBtn = document.createElement('button');
      replyBtn.type = 'button';
      replyBtn.className = 'msg-act-btn';
      replyBtn.title = 'Trả lời';
      replyBtn.textContent = '↩';
      replyBtn.addEventListener('click', () => setReplyTo(msg));

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'msg-act-btn';
      pinBtn.title = msg.isPinned ? 'Bỏ ghim' : 'Ghim tin nhắn';
      pinBtn.textContent = '📌';
      pinBtn.addEventListener('click', () => {
        state.socket?.emit('message:pin', { messageId: msg.id }, (res) => {
          if (!res?.ok) showToast(res?.error || 'Không thể ghim.', true);
        });
      });

      actions.appendChild(reactBtn);
      actions.appendChild(replyBtn);
      actions.appendChild(pinBtn);

      if (canEdit) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'msg-act-btn';
        editBtn.title = 'Sửa tin nhắn';
        editBtn.textContent = '✎';
        editBtn.addEventListener('click', () => {
          state.editingMessageId = msg.id;
          renderMessages();
        });
        actions.appendChild(editBtn);
      }

      if (canDelete) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'msg-act-btn danger';
        delBtn.title = 'Thu hồi tin nhắn';
        delBtn.textContent = '×';
        delBtn.addEventListener('click', () => {
          if (confirm('Bạn muốn thu hồi tin nhắn này?')) {
            state.socket?.emit('message:delete', { messageId: msg.id }, (res) => {
              if (!res?.ok) showToast(res?.error || 'Không thể thu hồi.', true);
            });
          }
        });
        actions.appendChild(delBtn);
      }

      bubbleWrap.appendChild(actions);
    }

    col.appendChild(bubbleWrap);

    if (msg.reactions && msg.reactions.length > 0) {
      const reactRow = document.createElement('div');
      reactRow.className = 'msg-reactions';
      for (const r of msg.reactions) {
        const chip = document.createElement('button');
        chip.type = 'button';
        const isMine = (r.userIds || []).includes(state.user?.id);
        chip.className = `reaction-chip${isMine ? ' mine' : ''}`;
        chip.textContent = `${r.emoji} ${r.count}`;
        chip.addEventListener('click', () => {
          state.socket?.emit('message:react', { messageId: msg.id, emoji: r.emoji });
        });
        reactRow.appendChild(chip);
      }
      col.appendChild(reactRow);
    }

    const time = document.createElement('span');
    time.className = 'msg-time';
    time.textContent = formatTime(msg.createdAt);
    if (msg.editedAt && !msg.isDeleted) {
      const ed = document.createElement('span');
      ed.className = 'msg-edited-tag';
      ed.textContent = '(đã sửa)';
      time.appendChild(ed);
    }
    if (msg.expiresAt && !msg.isDeleted) {
      const chip = document.createElement('span');
      chip.className = 'msg-ttl-chip';
      chip.dataset.expiresAt = msg.expiresAt;
      chip.textContent = `🔥 ${formatRemainingShort(msg.expiresAt)}`;
      chip.title = 'Tin nhắn tự hủy';
      time.appendChild(chip);
    }
    col.appendChild(time);

    row.appendChild(col);
    return row;
  }

  function renderSeenIndicators() {
    document.querySelectorAll('.seen-row').forEach((el) => el.remove());
    const conv = getActiveConversation();
    if (!conv || !state.user || state.messages.length === 0) return;

    const byMsgId = new Map();
    const visibleMsgIds = state.messages.filter((m) => m.msgType !== 'system').map((m) => m.id);
    if (visibleMsgIds.length === 0) return;

    for (const m of conv.members || []) {
      if (m.id === state.user.id) continue;
      const lastRead = m.lastReadMessageId || 0;
      if (lastRead <= 0) continue;
      // Place mini avatar on the latest visible message <= lastRead
      let anchorId = 0;
      for (const mid of visibleMsgIds) {
        if (mid <= lastRead) anchorId = mid;
      }
      if (!anchorId) continue;
      if (!byMsgId.has(anchorId)) byMsgId.set(anchorId, []);
      byMsgId.get(anchorId).push(m);
    }

    for (const [msgId, readers] of byMsgId.entries()) {
      const row = document.querySelector(`.msg-row[data-message-id="${msgId}"]`);
      if (!row) continue;
      const seenRow = document.createElement('div');
      seenRow.className = 'seen-row';
      for (const r of readers.slice(0, 6)) {
        const mini = document.createElement('div');
        mini.className = 'seen-mini';
        mini.style.background = r.avatarColor || '#0F766E';
        mini.title = `${r.nickname || r.displayName} đã xem`;
        fillAvatarContent(mini, r.nickname || r.displayName, r.avatarUrl || '', false);
        seenRow.appendChild(mini);
      }
      row.after(seenRow);
    }
  }

  function toggleQuickReactBar(col, actionsEl, messageId) {
    document.querySelectorAll('.quick-react-bar').forEach((el) => el.remove());
    document.querySelectorAll('.msg-actions.open').forEach((el) => el.classList.remove('open'));

    const bar = document.createElement('div');
    bar.className = 'quick-react-bar';
    for (const emoji of QUICK_REACTIONS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = emoji;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        state.socket?.emit('message:react', { messageId, emoji });
        bar.remove();
        actionsEl.classList.remove('open');
      });
      bar.appendChild(b);
    }
    actionsEl.classList.add('open');
    col.appendChild(bar);
  }

  function scrollToBottom() {
    const stream = $('message-stream');
    stream.scrollTop = stream.scrollHeight;
  }

  function renderTypingBar() {
    const bar = $('typing-bar');
    const map = state.typingByConv.get(state.activeConvId);
    if (!map || map.size === 0) {
      bar.innerHTML = '';
      return;
    }
    const names = Array.from(map.values());
    const text =
      names.length === 1
        ? `${names[0]} đang nhập...`
        : `${names.slice(0, 2).join(', ')} đang nhập...`;
    bar.innerHTML = `<span class="typing-dots"><i></i><i></i><i></i></span><span>${escapeHtml(text)}</span>`;
  }

  // ---------- Reply, Send, Stickers, Upload, Voice ----------
  function setReplyTo(msg) {
    state.replyTo = msg;
    $('reply-preview-sender').textContent = `Trả lời ${msg.sender?.displayName || ''}`;
    $('reply-preview-content').textContent =
      msg.msgType === 'image'
        ? '[Hình ảnh]'
        : msg.msgType === 'audio'
          ? '[Tin nhắn thoại]'
          : msg.msgType === 'sticker'
            ? '[Sticker]'
            : msg.msgType === 'file'
              ? `[Tệp] ${msg.fileName || ''}`
              : msg.content;
    $('reply-preview').classList.remove('hidden');
    $('message-input').focus();
  }

  function hideReplyPreview() {
    state.replyTo = null;
    $('reply-preview').classList.add('hidden');
  }

  function classifyAttachmentKind(file) {
    const type = String(file?.type || '').toLowerCase();
    const name = String(file?.name || '').toLowerCase();
    if (type.startsWith('image/') && /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(name || '.png')) {
      return 'image';
    }
    if (type.startsWith('image/') && !name.includes('.')) return 'image';
    if (type.startsWith('audio/') || /\.(webm|ogg|mp3|m4a|wav|opus)$/i.test(name)) {
      return 'audio';
    }
    return 'file';
  }

  function stageAttachment(file) {
    if (!file || !state.activeConvId) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Tệp vượt quá giới hạn 15MB.', true);
      return;
    }
    clearPendingAttachment();
    const kind = classifyAttachmentKind(file);
    const objectUrl = kind === 'image' || kind === 'audio' ? URL.createObjectURL(file) : '';
    state.pendingAttachment = {
      file,
      kind,
      objectUrl,
      name: file.name || (kind === 'audio' ? 'Tin nhắn thoại' : kind === 'image' ? 'Hình ảnh' : 'Tệp đính kèm'),
      size: file.size || 0,
    };
    renderDraftPreview();
    $('message-input')?.focus();
  }

  function clearPendingAttachment() {
    if (state.pendingAttachment?.objectUrl) {
      try { URL.revokeObjectURL(state.pendingAttachment.objectUrl); } catch { /* ignore */ }
    }
    state.pendingAttachment = null;
    renderDraftPreview();
  }

  function findFirstYouTubeInText(text) {
    const matches = String(text || '').match(/https?:\/\/[^\s<>]+/g) || [];
    for (const raw of matches) {
      const id = window.parseYouTubeIdClient?.(raw);
      if (id) return { id, url: raw };
    }
    return null;
  }

  function renderDraftPreview() {
    const bar = $('draft-preview-bar');
    if (!bar) return;
    bar.innerHTML = '';

    const att = state.pendingAttachment;
    if (att) {
      const main = document.createElement('div');
      main.className = 'draft-main';

      if (att.kind === 'image' && att.objectUrl) {
        const thumbBtn = document.createElement('button');
        thumbBtn.type = 'button';
        thumbBtn.className = 'draft-thumb-btn';
        thumbBtn.title = 'Bấm để phóng to xem trước';
        const img = document.createElement('img');
        img.src = att.objectUrl;
        img.alt = att.name;
        thumbBtn.appendChild(img);
        thumbBtn.addEventListener('click', () => openLightbox(att.objectUrl, att.name));
        main.appendChild(thumbBtn);

        const meta = document.createElement('div');
        meta.className = 'draft-meta';
        const title = document.createElement('span');
        title.className = 'draft-title';
        title.textContent = att.name;
        const sub = document.createElement('span');
        sub.className = 'draft-sub';
        sub.textContent = `${formatFileSize(att.size)} · Nhập chú thích (tùy chọn) rồi bấm Gửi`;
        meta.appendChild(title);
        meta.appendChild(sub);
        main.appendChild(meta);
      } else if (att.kind === 'audio' && att.objectUrl) {
        const wrap = document.createElement('div');
        wrap.className = 'draft-audio-wrap';
        const icon = document.createElement('span');
        icon.textContent = '🎙️';
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = att.objectUrl;
        const reRecBtn = document.createElement('button');
        reRecBtn.type = 'button';
        reRecBtn.className = 'btn btn-outline btn-sm';
        reRecBtn.textContent = 'Ghi lại';
        reRecBtn.addEventListener('click', () => {
          clearPendingAttachment();
          startVoiceRecording();
        });
        wrap.appendChild(icon);
        wrap.appendChild(audio);
        wrap.appendChild(reRecBtn);
        main.appendChild(wrap);
      } else {
        const icon = document.createElement('div');
        icon.className = 'draft-file-icon';
        icon.textContent = '📄';
        main.appendChild(icon);

        const meta = document.createElement('div');
        meta.className = 'draft-meta';
        const title = document.createElement('span');
        title.className = 'draft-title';
        title.textContent = att.name;
        const sub = document.createElement('span');
        sub.className = 'draft-sub';
        sub.textContent = `${formatFileSize(att.size)} · Sẵn sàng gửi (thêm chú thích nếu muốn)`;
        meta.appendChild(title);
        meta.appendChild(sub);
        main.appendChild(meta);
      }

      const acts = document.createElement('div');
      acts.className = 'draft-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'icon-btn';
      cancelBtn.title = 'Hủy tệp đính kèm';
      cancelBtn.setAttribute('aria-label', 'Hủy tệp đính kèm');
      cancelBtn.textContent = '×';
      cancelBtn.addEventListener('click', clearPendingAttachment);
      acts.appendChild(cancelBtn);

      bar.appendChild(main);
      bar.appendChild(acts);
      bar.classList.remove('hidden');
      return;
    }

    // Live YouTube URL preview chip while typing
    const textVal = $('message-input')?.value || '';
    const yt = findFirstYouTubeInText(textVal);
    if (yt && yt.id !== state.draftYouTubeDismissedId) {
      const main = document.createElement('div');
      main.className = 'draft-main';
      const img = document.createElement('img');
      img.className = 'draft-yt-thumb';
      img.src = `https://img.youtube.com/vi/${encodeURIComponent(yt.id)}/mqdefault.jpg`;
      img.alt = 'Xem trước video YouTube';
      const meta = document.createElement('div');
      meta.className = 'draft-meta';
      const title = document.createElement('span');
      title.className = 'draft-title';
      title.textContent = 'Xem trước video YouTube';
      const sub = document.createElement('span');
      sub.className = 'draft-sub';
      sub.textContent = yt.url;
      meta.appendChild(title);
      meta.appendChild(sub);
      main.appendChild(img);
      main.appendChild(meta);

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'icon-btn';
      dismissBtn.title = 'Ẩn xem trước';
      dismissBtn.textContent = '×';
      dismissBtn.addEventListener('click', () => {
        state.draftYouTubeDismissedId = yt.id;
        renderDraftPreview();
      });

      bar.appendChild(main);
      bar.appendChild(dismissBtn);
      bar.classList.remove('hidden');
      return;
    }

    bar.classList.add('hidden');
  }

  async function sendTextMessage() {
    if (!state.activeConvId || !state.socket || state.isSendingDraft) return;
    const input = $('message-input');
    const content = input.value.trim();

    // Send staged image / audio / file (with optional caption)
    if (state.pendingAttachment) {
      const att = state.pendingAttachment;
      state.isSendingDraft = true;
      $('send-btn').disabled = true;
      try {
        const ok = await uploadAndSendFile(att.file, content);
        if (ok) {
          input.value = '';
          input.style.height = 'auto';
          state.draftYouTubeDismissedId = '';
          clearPendingAttachment();
          hideReplyPreview();
          hideMentionPopover();
          stopTyping();
        }
      } finally {
        state.isSendingDraft = false;
        $('send-btn').disabled = false;
      }
      return;
    }

    if (!content) return;

    const payload = {
      conversationId: state.activeConvId,
      msgType: 'text',
      content,
      replyToId: state.replyTo?.id || null,
      ttlSeconds: state.messageTtlSeconds || 0,
    };

    input.value = '';
    input.style.height = 'auto';
    state.draftYouTubeDismissedId = '';
    renderDraftPreview();
    hideReplyPreview();
    hideMentionPopover();
    stopTyping();

    state.socket.emit('message:send', payload, (res) => {
      if (!res?.ok) showToast(res?.error || 'Không thể gửi tin nhắn.', true);
    });
  }

  function sendSticker(stickerId, customUrl = '', customLabel = '') {
    if (!state.activeConvId || !state.socket) return;
    if (state.stickerFloatMode) {
      tossFloatingSticker(stickerId, customUrl, customLabel);
      return;
    }
    state.socket.emit(
      'message:send',
      {
        conversationId: state.activeConvId,
        msgType: 'sticker',
        content: stickerId || 'custom',
        fileUrl: customUrl || null,
        fileName: customLabel || null,
        replyToId: state.replyTo?.id || null,
        ttlSeconds: state.messageTtlSeconds || 0,
      },
      (res) => {
        if (!res?.ok) showToast(res?.error || 'Không thể gửi sticker.', true);
      }
    );
    hideReplyPreview();
    $('sticker-popover').classList.add('hidden');
  }

  function tossFloatingSticker(stickerId, customUrl = '', customLabel = '') {
    const convId = callManager?.activeConvId || state.activeConvId;
    if (!convId || !state.socket) return;
    state.socket.emit('sticker:float', {
      conversationId: convId,
      stickerId: customUrl ? '' : stickerId,
      imageUrl: customUrl || '',
      label: customLabel || '',
    });
  }

  function spawnFloatingSticker({ stickerId, imageUrl, label, senderName }) {
    const layer = $('floating-sticker-layer');
    if (!layer) return;
    const count = 4;
    for (let i = 0; i < count; i += 1) {
      setTimeout(() => {
        const sprite = document.createElement('div');
        sprite.className = 'floating-sticker-sprite';
        const leftPct = 10 + Math.random() * 78;
        sprite.style.left = `${leftPct}vw`;
        sprite.style.setProperty('--drift-a', `${Math.round((Math.random() - 0.5) * 44)}px`);
        sprite.style.setProperty('--drift-b', `${Math.round((Math.random() - 0.5) * 56)}px`);

        const el = window.createStickerElement?.(stickerId, 82, imageUrl || '', label || '');
        if (el) sprite.appendChild(el);
        if (i === 0 && senderName) {
          const tag = document.createElement('span');
          tag.className = 'floating-sticker-sender';
          tag.textContent = senderName;
          sprite.appendChild(tag);
        }
        layer.appendChild(sprite);
        setTimeout(() => sprite.remove(), 2500);
      }, i * 110);
    }
  }

  function renderStickerDrawer() {
    const tabsEl = $('sticker-pack-tabs');
    const gridEl = $('sticker-pack-grid');
    if (!tabsEl || !gridEl) return;

    const packs = [...(window.TUHOP_STICKER_PACKS || []), { id: 'custom', label: 'Tự tạo' }];
    tabsEl.innerHTML = '';
    for (const p of packs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sticker-pack-tab${state.stickerPackId === p.id ? ' active' : ''}`;
      btn.textContent = p.label;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.stickerPackId = p.id;
        renderStickerDrawer();
      });
      tabsEl.appendChild(btn);
    }

    $('sticker-float-mode').classList.toggle('active', state.stickerFloatMode);

    gridEl.innerHTML = '';
    if (state.stickerPackId === 'custom') {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'sticker-create-btn';
      addBtn.textContent = '+ Tạo sticker mới từ ảnh';
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        $('custom-sticker-input').click();
      });
      gridEl.appendChild(addBtn);

      if (state.customStickers.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'media-empty';
        empty.style.gridColumn = '1 / -1';
        empty.textContent = 'Chưa có sticker tự tạo nào. Tải ảnh meme của hội bạn lên nhé!';
        gridEl.appendChild(empty);
        return;
      }

      for (const cs of state.customStickers) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sticker-tile-btn';
        btn.title = cs.label;
        const img = document.createElement('img');
        img.src = cs.imageUrl;
        img.alt = cs.label;
        const lbl = document.createElement('span');
        lbl.className = 'sticker-tile-label';
        lbl.textContent = cs.label;
        btn.appendChild(img);
        btn.appendChild(lbl);
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          sendSticker(`custom:${cs.id}`, cs.imageUrl, cs.label);
        });

        if (cs.createdBy === state.user?.id || state.user?.role === 'admin') {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'custom-sticker-del';
          del.title = 'Xóa sticker';
          del.textContent = '×';
          del.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
              await api(`/api/stickers/${cs.id}`, { method: 'DELETE' });
              showToast('Đã xóa sticker.');
            } catch (err) {
              showToast(err.message, true);
            }
          });
          btn.appendChild(del);
        }
        gridEl.appendChild(btn);
      }
      return;
    }

    const activePack =
      (window.TUHOP_STICKER_PACKS || []).find((p) => p.id === state.stickerPackId) ||
      (window.TUHOP_STICKER_PACKS || [])[0];
    if (!activePack) return;

    for (const s of activePack.stickers) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sticker-tile-btn';
      btn.title = s.label;
      const img = document.createElement('img');
      img.src = s.src;
      img.alt = s.label;
      const lbl = document.createElement('span');
      lbl.className = 'sticker-tile-label';
      lbl.textContent = s.label;
      btn.appendChild(img);
      btn.appendChild(lbl);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendSticker(s.id, '', s.label);
      });
      gridEl.appendChild(btn);
    }
  }

  async function uploadAndSendFile(file, caption = '') {
    if (!file || !state.activeConvId || !state.socket) return false;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Tệp vượt quá giới hạn 15MB.', true);
      return false;
    }
    const form = new FormData();
    form.append('file', file);
    try {
      const uploaded = await api('/api/upload', { method: 'POST', body: form });
      const ack = await new Promise((resolve) => {
        state.socket.emit(
          'message:send',
          {
            conversationId: state.activeConvId,
            msgType: uploaded.msgType,
            content: caption,
            fileUrl: uploaded.url,
            fileName: uploaded.fileName,
            fileSize: uploaded.fileSize,
            replyToId: state.replyTo?.id || null,
            ttlSeconds: state.messageTtlSeconds || 0,
          },
          resolve
        );
      });
      if (!ack?.ok) {
        showToast(ack?.error || 'Gửi tệp thất bại.', true);
        return false;
      }
      hideReplyPreview();
      return true;
    } catch (err) {
      showToast(err.message, true);
      return false;
    }
  }

  async function uploadImageBlob(blob, fileName, caption = '') {
    const file = new File([blob], fileName, { type: blob.type || 'image/png' });
    await uploadAndSendFile(file, caption);
  }

  // Voice recording
  async function startVoiceRecording() {
    if (!state.activeConvId) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Trình duyệt không hỗ trợ ghi âm tại địa chỉ này (cần localhost hoặc HTTPS).', true);
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg')
          ? 'audio/ogg'
          : '';
      mediaRecorder = mime ? new MediaRecorder(recStream, { mimeType: mime }) : new MediaRecorder(recStream);
      recChunks = [];
      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
      };
      mediaRecorder.start();
      recStartMs = Date.now();
      $('voice-timer').textContent = '00:00';
      $('voice-record-bar').classList.remove('hidden');
      recTimer = setInterval(() => {
        const secs = Math.floor((Date.now() - recStartMs) / 1000);
        $('voice-timer').textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
      }, 500);
    } catch {
      showToast('Không thể truy cập micro để ghi âm.', true);
    }
  }

  function cancelVoiceRecording() {
    clearInterval(recTimer);
    recTimer = null;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.onstop = null;
      mediaRecorder.stop();
    }
    if (recStream) {
      recStream.getTracks().forEach((t) => t.stop());
      recStream = null;
    }
    mediaRecorder = null;
    recChunks = [];
    $('voice-record-bar').classList.add('hidden');
  }

  function finishAndSendVoice(previewOnly = false) {
    if (!mediaRecorder) return;
    const mr = mediaRecorder;
    const mime = mr.mimeType || 'audio/webm';
    const ext = mime.includes('ogg') ? 'ogg' : 'webm';
    clearInterval(recTimer);
    recTimer = null;
    mr.onstop = async () => {
      const blob = new Blob(recChunks, { type: mime });
      if (recStream) {
        recStream.getTracks().forEach((t) => t.stop());
        recStream = null;
      }
      mediaRecorder = null;
      recChunks = [];
      $('voice-record-bar').classList.add('hidden');
      if (blob.size < 200) {
        showToast('Bản ghi quá ngắn.', true);
        return;
      }
      const file = new File([blob], `thoai-${Date.now()}.${ext}`, { type: mime });
      if (previewOnly) {
        stageAttachment(file);
      } else {
        await uploadAndSendFile(file);
      }
    };
    mr.stop();
  }

  // Mention autocomplete
  function updateMentionSuggestions() {
    const conv = getActiveConversation();
    const input = $('message-input');
    if (!conv) {
      hideMentionPopover();
      return;
    }
    const pos = input.selectionStart || 0;
    const before = input.value.slice(0, pos);
    const match = before.match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);
    if (!match) {
      hideMentionPopover();
      return;
    }
    const q = match[1].toLowerCase();
    mentionMatches = (conv.members || []).filter(
      (m) =>
        m.username.toLowerCase().includes(q) ||
        (m.nickname || m.displayName).toLowerCase().includes(q)
    ).slice(0, 6);

    if (mentionMatches.length === 0) {
      hideMentionPopover();
      return;
    }

    mentionRange = { start: pos - match[1].length - 1, end: pos };
    mentionIndex = 0;
    renderMentionPopover();
  }

  function renderMentionPopover() {
    const pop = $('mention-popover');
    pop.innerHTML = '';
    mentionMatches.forEach((m, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mention-item${idx === mentionIndex ? ' active' : ''}`;
      btn.appendChild(createAvatarEl(m.displayName, m.avatarColor, { size: 'sm', avatarUrl: m.avatarUrl || '' }));
      const txt = document.createElement('span');
      txt.textContent = `${m.nickname || m.displayName} (@${m.username})`;
      btn.appendChild(txt);
      btn.addEventListener('click', () => applyMention(m));
      pop.appendChild(btn);
    });
    pop.classList.remove('hidden');
  }

  function applyMention(member) {
    if (!mentionRange) return;
    const input = $('message-input');
    const val = input.value;
    const insert = `@${member.username} `;
    input.value = val.slice(0, mentionRange.start) + insert + val.slice(mentionRange.end);
    const nextPos = mentionRange.start + insert.length;
    input.focus();
    input.setSelectionRange(nextPos, nextPos);
    hideMentionPopover();
  }

  function hideMentionPopover() {
    mentionMatches = [];
    mentionRange = null;
    $('mention-popover').classList.add('hidden');
  }

  function emitTyping() {
    if (!state.activeConvId || !state.socket) return;
    if (!isSendingTyping) {
      isSendingTyping = true;
      state.socket.emit('typing:start', { conversationId: state.activeConvId });
    }
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(stopTyping, 1800);
  }

  function stopTyping() {
    clearTimeout(typingTimeout);
    if (isSendingTyping && state.activeConvId && state.socket) {
      isSendingTyping = false;
      state.socket.emit('typing:stop', { conversationId: state.activeConvId });
    }
  }

  // ---------- Poll & Pinned Modals ----------
  function openPollModal() {
    if (!state.activeConvId) return;
    $('poll-question').value = '';
    $('poll-allow-multi').checked = false;
    $('poll-form-error').classList.add('hidden');
    const list = $('poll-options-list');
    list.innerHTML = '';
    addPollOptionInput('Phương án 1');
    addPollOptionInput('Phương án 2');
    openModal('modal-poll');
    $('poll-question').focus();
  }

  function addPollOptionInput(placeholder = 'Lựa chọn mới') {
    const list = $('poll-options-list');
    if (list.children.length >= 8) return;
    const row = document.createElement('div');
    row.className = 'poll-opt-row';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.maxLength = 80;
    inp.className = 'poll-opt-input';
    inp.placeholder = placeholder;
    row.appendChild(inp);
    if (list.children.length >= 2) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn btn-outline btn-sm';
      rm.textContent = '×';
      rm.addEventListener('click', () => row.remove());
      row.appendChild(rm);
    }
    list.appendChild(row);
  }

  function openPinnedModal() {
    const conv = getActiveConversation();
    if (!conv) return;
    const list = $('pinned-list');
    list.innerHTML = '';
    const pins = conv.pinnedMessages || [];
    if (pins.length === 0) {
      list.innerHTML = '<div class="conv-empty-hint">Chưa có tin nhắn nào được ghim.</div>';
    } else {
      for (const m of pins) {
        const card = document.createElement('div');
        card.className = 'pinned-item';
        const top = document.createElement('div');
        top.className = 'pinned-item-top';
        const who = document.createElement('strong');
        who.textContent = m.sender?.displayName || '';
        const when = document.createElement('span');
        when.textContent = formatTime(m.createdAt);
        top.appendChild(who);
        top.appendChild(when);

        const body = document.createElement('div');
        body.textContent =
          m.msgType === 'image'
            ? '[Hình ảnh]'
            : m.msgType === 'audio'
              ? '[Tin nhắn thoại]'
              : m.msgType === 'sticker'
                ? '[Sticker]'
                : m.msgType === 'poll'
                  ? `📊 ${m.content}`
                  : m.content;

        const acts = document.createElement('div');
        acts.className = 'pinned-item-actions';
        const jump = document.createElement('button');
        jump.type = 'button';
        jump.className = 'btn btn-soft btn-sm';
        jump.textContent = 'Đi tới tin nhắn';
        jump.addEventListener('click', () => {
          closeAllModals();
          const el = document.querySelector(`.msg-row[data-message-id="${m.id}"]`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
        const unpin = document.createElement('button');
        unpin.type = 'button';
        unpin.className = 'btn btn-outline btn-sm';
        unpin.textContent = 'Bỏ ghim';
        unpin.addEventListener('click', () => {
          state.socket?.emit('message:pin', { messageId: m.id }, () => {
            setTimeout(openPinnedModal, 120);
          });
        });
        acts.appendChild(jump);
        acts.appendChild(unpin);
        card.appendChild(top);
        card.appendChild(body);
        card.appendChild(acts);
        list.appendChild(card);
      }
    }
    openModal('modal-pinned');
  }

  // ---------- Info Drawer (with Nicknames!) ----------
  function renderInfoDrawer() {
    const conv = getActiveConversation();
    const body = $('drawer-body');
    body.innerHTML = '';
    if (!conv) return;

    const isDm = conv.type === 'dm';
    const canManage = !isDm && (state.user.role === 'admin' || conv.myMemberRole === 'owner');

    const hero = document.createElement('div');
    hero.className = 'drawer-hero';
    hero.appendChild(
      createAvatarEl(conv.name, getConvDisplayColor(conv), {
        size: 'lg',
        isGroup: !isDm,
        avatarUrl: isDm ? conv.otherUser?.avatarUrl || '' : conv.avatarUrl || '',
        avatarFrame: isDm ? conv.otherUser?.avatarFrame || 'none' : 'none',
      })
    );
    const title = document.createElement('h4');
    title.textContent = conv.name;
    const sub = document.createElement('p');
    sub.textContent = isDm
      ? conv.otherUser?.statusText || `@${conv.otherUser?.username || ''}`
      : `${conv.members.length} thành viên`;
    hero.appendChild(title);
    hero.appendChild(sub);

    if (!isDm) {
      const avtActions = document.createElement('div');
      avtActions.className = 'drawer-hero-actions';
      const avtInput = document.createElement('input');
      avtInput.type = 'file';
      avtInput.accept = 'image/*';
      avtInput.className = 'hidden';
      avtInput.id = 'group-avatar-input';
      avtInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const form = new FormData();
        form.append('file', file);
        try {
          const uploaded = await api('/api/upload', { method: 'POST', body: form });
          if (uploaded.msgType !== 'image') {
            showToast('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).', true);
            return;
          }
          const data = await api(`/api/conversations/${conv.id}/avatar`, {
            method: 'PATCH',
            body: { avatarUrl: uploaded.url },
          });
          upsertConversation(data.conversation);
          renderConversations();
          renderChatHeader();
          renderInfoDrawer();
          showToast('Đã cập nhật ảnh đại diện nhóm!');
        } catch (err) {
          showToast(err.message, true);
        }
      });

      const uploadAvtBtn = document.createElement('button');
      uploadAvtBtn.type = 'button';
      uploadAvtBtn.id = 'group-avatar-upload-btn';
      uploadAvtBtn.className = 'btn btn-soft btn-sm';
      uploadAvtBtn.textContent = '🖼️ Đổi ảnh nhóm';
      uploadAvtBtn.addEventListener('click', () => avtInput.click());

      avtActions.appendChild(avtInput);
      avtActions.appendChild(uploadAvtBtn);

      if (conv.avatarUrl) {
        const clearAvtBtn = document.createElement('button');
        clearAvtBtn.type = 'button';
        clearAvtBtn.className = 'btn btn-outline btn-sm';
        clearAvtBtn.textContent = 'Gỡ ảnh';
        clearAvtBtn.addEventListener('click', async () => {
          try {
            const data = await api(`/api/conversations/${conv.id}/avatar`, {
              method: 'PATCH',
              body: { avatarUrl: '' },
            });
            upsertConversation(data.conversation);
            renderConversations();
            renderChatHeader();
            renderInfoDrawer();
            showToast('Đã gỡ ảnh đại diện nhóm.');
          } catch (err) {
            showToast(err.message, true);
          }
        });
        avtActions.appendChild(clearAvtBtn);
      }
      hero.appendChild(avtActions);
    }

    const themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'btn btn-soft btn-sm';
    themeBtn.textContent = '🎨 Chủ đề, nền & hiệu ứng';
    themeBtn.addEventListener('click', openRoomThemeModal);
    hero.appendChild(themeBtn);

    if (canManage) {
      const roleManageBtn = document.createElement('button');
      roleManageBtn.type = 'button';
      roleManageBtn.id = 'drawer-roles-btn';
      roleManageBtn.className = 'btn btn-soft btn-sm';
      roleManageBtn.textContent = '🏷️ Quản lý Role';
      roleManageBtn.addEventListener('click', openRolesModal);
      hero.appendChild(roleManageBtn);

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'btn btn-outline btn-sm';
      renameBtn.textContent = 'Đổi tên nhóm';
      renameBtn.addEventListener('click', async () => {
        const nextName = prompt('Nhập tên nhóm mới:', conv.name);
        if (!nextName || !nextName.trim()) return;
        try {
          await api(`/api/conversations/${conv.id}`, {
            method: 'PATCH',
            body: { name: nextName.trim() },
          });
        } catch (err) {
          showToast(err.message, true);
        }
      });
      hero.appendChild(renameBtn);
    }

    body.appendChild(hero);
    body.appendChild(Object.assign(document.createElement('hr'), { className: 'divider' }));

    const secHead = document.createElement('div');
    secHead.className = 'drawer-section-head';
    const secTitle = document.createElement('span');
    secTitle.textContent = `Thành viên (${conv.members.length})`;
    secHead.appendChild(secTitle);
    if (canManage) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'btn btn-soft btn-sm';
      addBtn.textContent = '+ Thêm';
      addBtn.addEventListener('click', () => openAddMemberModal(conv));
      secHead.appendChild(addBtn);
    }
    body.appendChild(secHead);

    const list = document.createElement('div');
    for (const m of conv.members) {
      const row = document.createElement('div');
      row.className = 'drawer-member-row';
      const left = document.createElement('div');
      left.className = 'drawer-member-info';
      const online = state.onlineUserIds.has(m.id);
      left.appendChild(
        createAvatarEl(m.displayName, m.avatarColor, {
          size: 'sm',
          showDot: true,
          online,
          avatarUrl: m.avatarUrl || '',
          avatarFrame: m.avatarFrame || 'none',
        })
      );
      const txt = document.createElement('div');
      const nameRow = document.createElement('div');
      nameRow.className = 'drawer-member-name-row';
      const nameEl = document.createElement('strong');
      const shownName = m.nickname ? `${m.nickname} (${m.displayName})` : m.displayName;
      nameEl.textContent = m.id === state.user.id ? `${shownName} · Bạn` : shownName;
      if (m.groupRole?.color) nameEl.style.color = m.groupRole.color;
      nameRow.appendChild(nameEl);
      if (m.groupRole) nameRow.appendChild(createRolePill(m.groupRole));
      const roleEl = document.createElement('small');
      const tags = [];
      if (m.role === 'admin') tags.push('Admin');
      if (!isDm && m.memberRole === 'owner') tags.push('Trưởng nhóm');
      tags.push(online ? 'Online' : 'Offline');
      roleEl.textContent = tags.join(' · ');
      txt.appendChild(nameRow);
      txt.appendChild(roleEl);
      left.appendChild(txt);
      row.appendChild(left);

      const mActs = document.createElement('div');
      mActs.className = 'drawer-member-actions';

      const nickBtn = document.createElement('button');
      nickBtn.type = 'button';
      nickBtn.className = 'icon-btn';
      nickBtn.title = 'Đặt biệt danh';
      nickBtn.style.width = '28px';
      nickBtn.style.height = '28px';
      nickBtn.style.fontSize = '13px';
      nickBtn.textContent = '✎';
      nickBtn.addEventListener('click', async () => {
        const nextNick = prompt(
          `Đặt biệt danh cho ${m.displayName} (để trống để xóa):`,
          m.nickname || ''
        );
        if (nextNick === null) return;
        try {
          await api(`/api/conversations/${conv.id}/nicknames`, {
            method: 'PATCH',
            body: { targetUserId: m.id, nickname: nextNick.trim() },
          });
        } catch (err) {
          showToast(err.message, true);
        }
      });
      mActs.appendChild(nickBtn);

      if (canManage && m.id !== state.user.id) {
        const kickBtn = document.createElement('button');
        kickBtn.type = 'button';
        kickBtn.className = 'btn btn-outline btn-sm';
        kickBtn.textContent = 'Mời ra';
        kickBtn.addEventListener('click', async () => {
          if (!confirm(`Mời ${m.displayName} ra khỏi nhóm?`)) return;
          try {
            await api(`/api/conversations/${conv.id}/members/${m.id}`, { method: 'DELETE' });
          } catch (err) {
            showToast(err.message, true);
          }
        });
        mActs.appendChild(kickBtn);
      }
      row.appendChild(mActs);
      list.appendChild(row);
    }
    body.appendChild(list);

    // Media Gallery section (Images / Files / Links)
    body.appendChild(Object.assign(document.createElement('hr'), { className: 'divider' }));
    const mediaHead = document.createElement('div');
    mediaHead.className = 'drawer-section-head';
    const mediaTitle = document.createElement('span');
    mediaTitle.textContent = 'Kho Ảnh / Tệp / Link';
    mediaHead.appendChild(mediaTitle);
    body.appendChild(mediaHead);

    const mediaBox = document.createElement('div');
    mediaBox.id = 'drawer-media-box';
    mediaBox.className = 'media-section';
    body.appendChild(mediaBox);
    renderDrawerMediaBox();

    const actions = document.createElement('div');
    actions.className = 'drawer-bottom-actions';

    const clearHistoryBtn = document.createElement('button');
    clearHistoryBtn.type = 'button';
    clearHistoryBtn.id = 'drawer-clear-history-btn';
    clearHistoryBtn.className = 'btn btn-outline';
    clearHistoryBtn.textContent = '🧹 Xóa lịch sử tin nhắn';
    clearHistoryBtn.addEventListener('click', () => openClearHistoryModal(conv));
    actions.appendChild(clearHistoryBtn);

    if (isDm && conv.otherUser && conv.otherUser.id !== state.user.id) {
      const removeFriendBtn = document.createElement('button');
      removeFriendBtn.type = 'button';
      removeFriendBtn.id = 'drawer-remove-friend-btn';
      removeFriendBtn.className = 'btn btn-danger';
      removeFriendBtn.textContent = '🚫 Xóa bạn bè';
      removeFriendBtn.addEventListener('click', () => openRemoveFriendModal(conv.otherUser));
      actions.appendChild(removeFriendBtn);
    }

    if (!isDm) {
      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'btn btn-outline';
      leaveBtn.textContent = 'Rời nhóm';
      leaveBtn.addEventListener('click', async () => {
        if (!confirm(`Bạn chắc chắn muốn rời nhóm "${conv.name}"?`)) return;
        try {
          await api(`/api/conversations/${conv.id}/members/${state.user.id}`, { method: 'DELETE' });
        } catch (err) {
          showToast(err.message, true);
        }
      });
      actions.appendChild(leaveBtn);

      if (canManage) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.id = 'drawer-delete-group-btn';
        delBtn.className = 'btn btn-danger';
        delBtn.textContent = '🗑️ Xóa nhóm';
        delBtn.addEventListener('click', () => openDeleteGroupModal(conv));
        actions.appendChild(delBtn);
      }
    }

    body.appendChild(actions);
  }

  function pruneDrawerMediaByMessageId(messageId) {
    if (!state.drawerMediaData) return;
    const targetId = Number(messageId);
    const removedImg = (state.drawerMediaData.images || []).find((x) => Number(x.messageId) === targetId);
    state.drawerMediaData = {
      images: (state.drawerMediaData.images || []).filter((x) => Number(x.messageId) !== targetId),
      files: (state.drawerMediaData.files || []).filter((x) => Number(x.messageId) !== targetId),
      links: (state.drawerMediaData.links || []).filter((x) => Number(x.messageId) !== targetId),
    };
    if (removedImg) {
      const lbModal = $('modal-lightbox');
      const lbImg = $('lightbox-img');
      if (lbModal && !lbModal.classList.contains('hidden') && lbImg) {
        const rawSrc = lbImg.getAttribute('src') || '';
        let pathMatches = rawSrc === removedImg.url;
        if (!pathMatches && lbImg.src) {
          try {
            pathMatches = new URL(lbImg.src).pathname === removedImg.url;
          } catch {
            pathMatches = false;
          }
        }
        if (pathMatches) closeAllModals();
      }
    }
  }

  async function loadDrawerMedia(convId) {
    if (!convId) return;
    const reqSeq = ++state.drawerMediaReqSeq;
    try {
      const data = await api(`/api/conversations/${convId}/media`);
      if (convId !== state.activeConvId || reqSeq !== state.drawerMediaReqSeq) return;
      state.drawerMediaData = data;
      renderDrawerMediaBox();
    } catch {
      // ignore transient errors
    }
  }

  function renderDrawerMediaBox() {
    const box = $('drawer-media-box');
    if (!box) return;
    box.innerHTML = '';

    const data = state.drawerMediaData || { images: [], files: [], links: [] };
    const tabs = document.createElement('div');
    tabs.className = 'media-tabs';
    const defs = [
      { key: 'images', label: `Ảnh (${data.images?.length || 0})` },
      { key: 'files', label: `Tệp (${data.files?.length || 0})` },
      { key: 'links', label: `Link (${data.links?.length || 0})` },
    ];
    for (const d of defs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `media-tab${state.drawerMediaTab === d.key ? ' active' : ''}`;
      btn.textContent = d.label;
      btn.addEventListener('click', () => {
        state.drawerMediaTab = d.key;
        renderDrawerMediaBox();
      });
      tabs.appendChild(btn);
    }
    box.appendChild(tabs);

    if (state.drawerMediaTab === 'images') {
      const imgs = data.images || [];
      if (imgs.length === 0) {
        box.appendChild(Object.assign(document.createElement('div'), { className: 'media-empty', textContent: 'Chưa có ảnh nào trong phòng.' }));
        return;
      }
      const grid = document.createElement('div');
      grid.className = 'media-img-grid';
      for (const item of imgs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'media-thumb';
        btn.title = `${item.senderName} · ${formatDateLabel(item.createdAt)}`;
        const img = document.createElement('img');
        img.src = item.url;
        img.alt = item.fileName || 'Hình ảnh';
        img.loading = 'lazy';
        btn.appendChild(img);
        btn.addEventListener('click', () => openLightbox(item.url, item.fileName));
        grid.appendChild(btn);
      }
      box.appendChild(grid);
    } else if (state.drawerMediaTab === 'files') {
      const files = data.files || [];
      if (files.length === 0) {
        box.appendChild(Object.assign(document.createElement('div'), { className: 'media-empty', textContent: 'Chưa có tệp hoặc bản ghi âm nào.' }));
        return;
      }
      const list = document.createElement('div');
      list.className = 'media-file-list';
      for (const f of files) {
        const a = document.createElement('a');
        a.className = 'media-file-item';
        a.href = f.url;
        a.download = f.fileName || 'tep-dinh-kem';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const title = document.createElement('div');
        title.className = 'media-item-title';
        title.textContent = `${f.msgType === 'audio' ? '🎙️ ' : '📄 '}${f.fileName}`;
        const meta = document.createElement('div');
        meta.className = 'media-item-meta';
        const s = document.createElement('span');
        s.textContent = f.senderName;
        const sz = document.createElement('span');
        sz.textContent = `${formatFileSize(f.fileSize)} · ${formatDateLabel(f.createdAt)}`;
        meta.appendChild(s);
        meta.appendChild(sz);
        a.appendChild(title);
        a.appendChild(meta);
        list.appendChild(a);
      }
      box.appendChild(list);
    } else {
      const links = data.links || [];
      if (links.length === 0) {
        box.appendChild(Object.assign(document.createElement('div'), { className: 'media-empty', textContent: 'Chưa có link nào được chia sẻ.' }));
        return;
      }
      const list = document.createElement('div');
      list.className = 'media-link-list';
      for (const l of links) {
        const card = document.createElement('div');
        card.className = 'media-link-item';
        const host = document.createElement('div');
        host.className = 'media-link-host';
        host.textContent = `🔗 ${l.host}`;
        const urlTxt = document.createElement('div');
        urlTxt.className = 'media-item-title';
        urlTxt.textContent = l.url;
        const meta = document.createElement('div');
        meta.className = 'media-item-meta';
        meta.textContent = `${l.senderName} · ${formatDateLabel(l.createdAt)}`;
        const acts = document.createElement('div');
        acts.className = 'media-link-actions';
        const openA = document.createElement('a');
        openA.className = 'btn btn-soft btn-sm';
        openA.href = l.url;
        openA.target = '_blank';
        openA.rel = 'noopener noreferrer';
        openA.textContent = 'Mở link';
        acts.appendChild(openA);
        if (String(l.url || '').startsWith('https://')) {
          const embedBtn = document.createElement('button');
          embedBtn.type = 'button';
          embedBtn.className = 'btn btn-outline btn-sm';
          embedBtn.textContent = '🌐 Nhúng';
          embedBtn.addEventListener('click', () => {
            activityManager?.openWithEmbed(l.url, l.host);
          });
          acts.appendChild(embedBtn);
        }
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'btn btn-outline btn-sm';
        jumpBtn.textContent = 'Tới tin';
        jumpBtn.addEventListener('click', () => {
          const el = document.querySelector(`.msg-row[data-message-id="${l.messageId}"]`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          else showToast('Tin nhắn này ở trang cũ hơn — hãy bấm "Xem tin nhắn cũ hơn".');
        });
        acts.appendChild(jumpBtn);
        card.appendChild(host);
        card.appendChild(urlTxt);
        card.appendChild(meta);
        card.appendChild(acts);
        list.appendChild(card);
      }
      box.appendChild(list);
    }
  }

  // ---------- Modals: DM, Group, Add Member, Admin, Profile ----------
  async function openNewDmModal() {
    await loadUsers();
    $('dm-user-search').value = '';
    renderDmPicker('');
    openModal('modal-dm');
    $('dm-user-search').focus();
  }

  function renderDmPicker(q) {
    const query = q.trim().toLowerCase();
    const list = $('dm-user-list');
    list.innerHTML = '';
    const friends = state.users.filter(
      (u) =>
        u.id !== state.user.id &&
        (!query || u.displayName.toLowerCase().includes(query) || u.username.toLowerCase().includes(query))
    );
    if (friends.length === 0) {
      list.innerHTML = '<div class="conv-empty-hint">Chưa có bạn bè khác phù hợp. Hãy gửi đường dẫn cho hội bạn nhé!</div>';
    } else {
      for (const u of friends) {
        const row = document.createElement('div');
        row.className = 'picker-item-row';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'picker-item';
        const left = document.createElement('div');
        left.className = 'picker-left';
        const online = state.onlineUserIds.has(u.id);
        left.appendChild(
          createAvatarEl(u.displayName, u.avatarColor, {
            size: 'sm',
            showDot: true,
            online,
            avatarUrl: u.avatarUrl || '',
            avatarFrame: u.avatarFrame || 'none',
          })
        );
        const txt = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = u.displayName;
        const small = document.createElement('small');
        small.textContent = `@${u.username} · ${online ? 'Đang online' : 'Ngoại tuyến'}`;
        txt.appendChild(strong);
        txt.appendChild(small);
        left.appendChild(txt);
        btn.appendChild(left);
        btn.addEventListener('click', async () => {
          try {
            const data = await api('/api/conversations/dm', {
              method: 'POST',
              body: { targetUserId: u.id },
            });
            upsertConversation(data.conversation);
            closeAllModals();
            selectConversation(data.conversation.id);
          } catch (err) {
            showToast(err.message, true);
          }
        });

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'picker-remove-btn';
        rmBtn.title = `Xóa bạn bè ${u.displayName}`;
        rmBtn.setAttribute('aria-label', `Xóa bạn bè ${u.displayName}`);
        rmBtn.textContent = '×';
        rmBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openRemoveFriendModal(u);
        });

        row.appendChild(btn);
        row.appendChild(rmBtn);
        list.appendChild(row);
      }
    }

    const hiddenWrap = $('hidden-friends-wrap');
    const hiddenList = $('hidden-friends-list');
    if (hiddenWrap && hiddenList) {
      hiddenList.innerHTML = '';
      const hiddenMatches = (state.hiddenUsers || []).filter(
        (u) => !query || u.displayName.toLowerCase().includes(query) || u.username.toLowerCase().includes(query)
      );
      hiddenWrap.classList.toggle('hidden', hiddenMatches.length === 0);
      for (const u of hiddenMatches) {
        const hRow = document.createElement('div');
        hRow.className = 'hidden-friend-row';
        const left = document.createElement('div');
        left.className = 'picker-left';
        left.appendChild(
          createAvatarEl(u.displayName, u.avatarColor, {
            size: 'sm',
            avatarUrl: u.avatarUrl || '',
            avatarFrame: u.avatarFrame || 'none',
          })
        );
        const txt = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = u.displayName;
        const small = document.createElement('small');
        small.textContent = `@${u.username}`;
        txt.appendChild(strong);
        txt.appendChild(small);
        left.appendChild(txt);

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'btn btn-soft btn-sm';
        restoreBtn.textContent = '+ Kết bạn lại';
        restoreBtn.addEventListener('click', async () => {
          try {
            await api(`/api/friends/${u.id}/hidden`, { method: 'DELETE' });
            await loadUsers();
            renderDmPicker($('dm-user-search').value);
            showToast(`Đã kết bạn lại với ${u.displayName}.`);
          } catch (err) {
            showToast(err.message, true);
          }
        });

        hRow.appendChild(left);
        hRow.appendChild(restoreBtn);
        hiddenList.appendChild(hRow);
      }
    }
  }

  async function openNewGroupModal() {
    await loadUsers();
    $('group-name-input').value = '';
    $('group-form-error').classList.add('hidden');
    const list = $('group-member-list');
    list.innerHTML = '';
    const friends = state.users.filter((u) => u.id !== state.user.id);
    if (friends.length === 0) {
      list.innerHTML = '<div class="conv-empty-hint">Bạn vẫn có thể tạo nhóm trước rồi thêm bạn sau.</div>';
    } else {
      for (const u of friends) list.appendChild(buildCheckboxUserRow(u, 'group-member-cb'));
    }
    openModal('modal-group');
    $('group-name-input').focus();
  }

  async function openAddMemberModal(conv) {
    await loadUsers();
    const list = $('add-member-list');
    list.innerHTML = '';
    const existingIds = new Set(conv.members.map((m) => m.id));
    const candidates = state.users.filter((u) => !existingIds.has(u.id));
    if (candidates.length === 0) {
      list.innerHTML = '<div class="conv-empty-hint">Tất cả bạn bè đều đã ở trong nhóm này.</div>';
    } else {
      for (const u of candidates) list.appendChild(buildCheckboxUserRow(u, 'add-member-cb'));
    }
    openModal('modal-add-member');
  }

  function buildCheckboxUserRow(u, cls) {
    const label = document.createElement('label');
    label.className = 'picker-item';
    const left = document.createElement('div');
    left.className = 'picker-left';
    const online = state.onlineUserIds.has(u.id);
    left.appendChild(
      createAvatarEl(u.displayName, u.avatarColor, {
        size: 'sm',
        showDot: true,
        online,
        avatarUrl: u.avatarUrl || '',
      })
    );
    const txt = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = u.displayName;
    const small = document.createElement('small');
    small.textContent = `@${u.username}`;
    txt.appendChild(strong);
    txt.appendChild(small);
    left.appendChild(txt);

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = `picker-checkbox ${cls}`;
    cb.value = String(u.id);

    label.appendChild(left);
    label.appendChild(cb);
    return label;
  }

  async function openAdminModal() {
    $('admin-error').classList.add('hidden');
    openModal('modal-admin');
    setAdminTab(state.adminTab || 'users');
  }

  function setAdminTab(tab) {
    state.adminTab = tab === 'groups' ? 'groups' : 'users';
    document.querySelectorAll('.admin-tab').forEach((btn) => {
      const isAct = btn.dataset.adminTab === state.adminTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
    $('admin-users-pane')?.classList.toggle('hidden', state.adminTab !== 'users');
    $('admin-groups-pane')?.classList.toggle('hidden', state.adminTab !== 'groups');
    $('admin-error')?.classList.add('hidden');
    if (state.adminTab === 'groups') {
      refreshAdminGroups();
    } else {
      refreshAdminUsers();
    }
  }

  function updateSelectedAdminGroupsBtn() {
    const btn = $('admin-delete-selected-groups-btn');
    if (!btn) return;
    const count = state.adminSelectedGroupIds.size;
    btn.textContent = `🗑️ Xóa đã chọn (${count})`;
    btn.disabled = count === 0;
  }

  async function refreshAdminGroups() {
    const wrap = $('admin-group-list');
    const statsEl = $('admin-cleanup-stats');
    const refreshBtn = $('admin-groups-refresh-btn');
    const cleanRedBtn = $('admin-clean-redundant-btn');
    const cleanOrphBtn = $('admin-clean-orphans-btn');
    const errEl = $('admin-error');
    if (!wrap) return;
    if (errEl) errEl.classList.add('hidden');
    if (refreshBtn) refreshBtn.disabled = true;
    const hadRows = Boolean(wrap.querySelector('.admin-row'));
    if (!hadRows) {
      wrap.innerHTML = '<div class="admin-empty-state">Đang quét danh sách nhóm và tệp lưu trữ...</div>';
    }
    try {
      const data = await api('/api/admin/groups', { timeoutMs: 15000 });
      const groups = Array.isArray(data?.groups) ? data.groups : [];
      const stats = data?.stats || {};
      const validIds = new Set(groups.filter((g) => !g.isDefault).map((g) => g.id));
      for (const id of Array.from(state.adminSelectedGroupIds)) {
        if (!validIds.has(id)) state.adminSelectedGroupIds.delete(id);
      }
      updateSelectedAdminGroupsBtn();

      if (statsEl) {
        statsEl.innerHTML = '';
        const cards = [
          { label: 'Tổng nhóm chat', value: String(stats.totalGroups || 0), warn: false },
          { label: 'Nhóm dư thừa', value: String(stats.redundantGroupCount || 0), warn: (stats.redundantGroupCount || 0) > 0 },
          { label: 'Tệp lưu trữ', value: `${stats.totalFiles || 0} (${formatFileSize(stats.totalBytes || 0) || '0 B'})`, warn: false },
          { label: 'Tệp rác mồ côi', value: `${stats.orphanCount || 0} (${formatFileSize(stats.orphanBytes || 0) || '0 B'})`, warn: (stats.orphanCount || 0) > 0 },
        ];
        for (const c of cards) {
          const card = document.createElement('div');
          card.className = `admin-stat-card${c.warn ? ' warn' : ''}`;
          const strong = document.createElement('strong');
          strong.textContent = c.value;
          const small = document.createElement('small');
          small.textContent = c.label;
          card.appendChild(strong);
          card.appendChild(small);
          statsEl.appendChild(card);
        }
      }

      if (cleanRedBtn) {
        const cnt = Number(stats.redundantGroupCount || 0);
        cleanRedBtn.textContent = `🧹 Dọn nhóm dư thừa (${cnt})`;
        cleanRedBtn.disabled = cnt === 0;
      }
      if (cleanOrphBtn) {
        const cnt = Number(stats.orphanCount || 0);
        cleanOrphBtn.textContent = `✨ Dọn tệp rác (${cnt})`;
        cleanOrphBtn.disabled = cnt === 0;
      }

      wrap.innerHTML = '';
      if (groups.length === 0) {
        wrap.innerHTML = '<div class="admin-empty-state">Chưa có nhóm chat nào.</div>';
        return;
      }
      for (const g of groups) {
        const row = document.createElement('div');
        row.className = 'admin-row';

        const meta = document.createElement('div');
        meta.className = 'admin-user-meta';

        if (!g.isDefault) {
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.className = 'admin-group-check';
          cb.checked = state.adminSelectedGroupIds.has(g.id);
          cb.setAttribute('aria-label', `Chọn nhóm ${g.name}`);
          cb.addEventListener('change', () => {
            if (cb.checked) state.adminSelectedGroupIds.add(g.id);
            else state.adminSelectedGroupIds.delete(g.id);
            updateSelectedAdminGroupsBtn();
          });
          meta.appendChild(cb);
        }

        meta.appendChild(
          createAvatarEl(g.name, '#0F766E', {
            size: 'sm',
            isGroup: true,
            avatarUrl: g.avatarUrl || '',
          })
        );

        const info = document.createElement('div');
        const nameLine = document.createElement('strong');
        nameLine.textContent = g.name;
        if (g.isDefault) {
          const b = document.createElement('span');
          b.className = 'badge badge-admin';
          b.textContent = 'Mặc định';
          nameLine.appendChild(b);
        } else if (g.isRedundant) {
          const b = document.createElement('span');
          b.className = 'badge badge-warn';
          b.textContent = 'Dư thừa';
          nameLine.appendChild(b);
        }
        const sub = document.createElement('small');
        sub.textContent = `${g.memberCount} thành viên · ${g.messageCount} tin nhắn · ${formatFileSize(g.mediaBytes || 0) || '0 B'}`;
        info.appendChild(nameLine);
        info.appendChild(sub);
        meta.appendChild(info);

        const acts = document.createElement('div');
        acts.className = 'admin-actions';
        if (!g.isDefault) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-danger btn-sm';
          delBtn.textContent = '🗑️ Xóa';
          delBtn.addEventListener('click', async () => {
            if (!confirm(`Xóa vĩnh viễn nhóm "${g.name}" (${g.memberCount} thành viên, ${g.messageCount} tin nhắn)?`)) return;
            try {
              await api(`/api/admin/conversations/${g.id}`, { method: 'DELETE' });
              state.adminSelectedGroupIds.delete(g.id);
              showToast(`Đã xóa nhóm "${g.name}".`);
              await Promise.all([refreshAdminGroups(), loadConversations()]);
            } catch (err) {
              showAdminError(err.message);
            }
          });
          acts.appendChild(delBtn);
        }

        row.appendChild(meta);
        row.appendChild(acts);
        wrap.appendChild(row);
      }
    } catch (err) {
      showAdminError(err.message || 'Không thể tải danh sách nhóm chat.');
      if (!hadRows) {
        wrap.innerHTML = '';
        const box = document.createElement('div');
        box.className = 'admin-empty-state';
        const txt = document.createElement('div');
        txt.textContent = 'Không thể tải danh sách nhóm chat.';
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'btn btn-soft btn-sm';
        retryBtn.textContent = '↻ Thử lại';
        retryBtn.addEventListener('click', () => refreshAdminGroups());
        box.appendChild(txt);
        box.appendChild(retryBtn);
        wrap.appendChild(box);
      }
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  async function runAdminCleanup(mode, groupIds = []) {
    const labelMap = {
      'redundant-groups': 'tất cả nhóm dư thừa (0 tin nhắn hoặc ≤ 1 thành viên) và tệp rác mồ côi',
      'orphan-files': 'tất cả tệp rác mồ côi không còn tham chiếu',
      'selected-groups': `${groupIds.length} nhóm đã chọn và tệp rác mồ côi`,
    };
    if (!confirm(`Bạn chắc chắn muốn dọn dẹp ${labelMap[mode] || 'dữ liệu đã chọn'}? Hành động này không thể hoàn tác.`)) {
      return;
    }
    const errEl = $('admin-error');
    if (errEl) errEl.classList.add('hidden');
    try {
      const res = await api('/api/admin/cleanup', {
        method: 'POST',
        body: mode === 'selected-groups' ? { mode, groupIds } : { mode },
      });
      if (mode === 'selected-groups') state.adminSelectedGroupIds.clear();
      const parts = [];
      if (res.deletedGroups > 0) parts.push(`xóa ${res.deletedGroups} nhóm`);
      if (res.removedFiles > 0) parts.push(`dọn ${res.removedFiles} tệp rác (${formatFileSize(res.freedBytes || 0)})`);
      showToast(parts.length > 0 ? `Đã dọn dẹp xong: ${parts.join(', ')}.` : 'Không có dữ liệu dư thừa nào cần xóa.');
      await Promise.all([refreshAdminGroups(), loadConversations()]);
    } catch (err) {
      showAdminError(err.message || 'Không thể dọn dẹp dữ liệu.');
    }
  }

  async function refreshAdminUsers() {
    const wrap = $('admin-user-list');
    const refreshBtn = $('admin-refresh-btn');
    const errEl = $('admin-error');
    if (!wrap) return;
    if (errEl) errEl.classList.add('hidden');
    if (refreshBtn) refreshBtn.disabled = true;
    const hadRows = Boolean(wrap.querySelector('.admin-row'));
    if (!hadRows) {
      wrap.innerHTML = '<div class="admin-empty-state">Đang tải danh sách thành viên...</div>';
    }
    try {
      const data = await api('/api/admin/users', { timeoutMs: 15000 });
      const users = Array.isArray(data?.users) ? data.users : [];
      wrap.innerHTML = '';
      if (users.length === 0) {
        wrap.innerHTML = '<div class="admin-empty-state">Chưa có thành viên nào.</div>';
        return;
      }
      for (const u of users) {
        const row = document.createElement('div');
        row.className = 'admin-row';

        const meta = document.createElement('div');
        meta.className = 'admin-user-meta';
        meta.appendChild(
          createAvatarEl(u.displayName, u.avatarColor, {
            size: 'sm',
            showDot: true,
            online: u.online,
            avatarUrl: u.avatarUrl || '',
          })
        );
        const info = document.createElement('div');
        const nameLine = document.createElement('strong');
        nameLine.textContent = u.displayName;
        if (u.role === 'admin') {
          const b = document.createElement('span');
          b.className = 'badge badge-admin';
          b.textContent = 'Admin';
          nameLine.appendChild(b);
        }
        if (!u.isActive) {
          const b = document.createElement('span');
          b.className = 'badge badge-locked';
          b.textContent = 'Đã khóa';
          nameLine.appendChild(b);
        }
        const sub = document.createElement('small');
        sub.textContent = `@${u.username} · ${u.messageCount} tin nhắn`;
        info.appendChild(nameLine);
        info.appendChild(sub);
        meta.appendChild(info);

        const acts = document.createElement('div');
        acts.className = 'admin-actions';

        const roleBtn = document.createElement('button');
        roleBtn.type = 'button';
        roleBtn.className = 'btn btn-outline btn-sm';
        roleBtn.textContent = u.role === 'admin' ? 'Hạ xuống Member' : 'Cấp Admin';
        roleBtn.addEventListener('click', async () => {
          try {
            await api(`/api/admin/users/${u.id}`, {
              method: 'PATCH',
              body: { role: u.role === 'admin' ? 'member' : 'admin' },
            });
            refreshAdminUsers();
          } catch (err) {
            showAdminError(err.message);
          }
        });

        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = `btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-soft'}`;
        lockBtn.textContent = u.isActive ? 'Khóa' : 'Mở khóa';
        lockBtn.addEventListener('click', async () => {
          try {
            await api(`/api/admin/users/${u.id}`, {
              method: 'PATCH',
              body: { isActive: !u.isActive },
            });
            refreshAdminUsers();
          } catch (err) {
            showAdminError(err.message);
          }
        });

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn btn-outline btn-sm';
        resetBtn.textContent = 'Đặt lại MK';
        resetBtn.addEventListener('click', async () => {
          const nextPass = prompt(`Nhập mật khẩu mới cho @${u.username} (tối thiểu 6 ký tự):`);
          if (!nextPass) return;
          try {
            await api(`/api/admin/users/${u.id}`, {
              method: 'PATCH',
              body: { newPassword: nextPass },
            });
            showToast(`Đã đặt lại mật khẩu cho @${u.username}.`);
          } catch (err) {
            showAdminError(err.message);
          }
        });

        const renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.className = 'btn btn-soft btn-sm';
        renameBtn.textContent = 'Đổi tên';
        renameBtn.addEventListener('click', () => openAdminRenameModal(u));

        acts.appendChild(renameBtn);
        acts.appendChild(roleBtn);
        acts.appendChild(lockBtn);
        acts.appendChild(resetBtn);

        if (u.id !== state.user?.id) {
          const delUserBtn = document.createElement('button');
          delUserBtn.type = 'button';
          delUserBtn.className = 'btn btn-danger btn-sm';
          delUserBtn.textContent = 'Xóa TK';
          delUserBtn.addEventListener('click', async () => {
            if (!confirm(`Xóa vĩnh viễn tài khoản @${u.username} (${u.displayName})? Toàn bộ tin nhắn và đoạn chat 1-1 của người này sẽ bị xóa.`)) return;
            try {
              await api(`/api/admin/users/${u.id}`, { method: 'DELETE' });
              showToast(`Đã xóa tài khoản @${u.username}.`);
              await Promise.all([refreshAdminUsers(), loadUsers()]);
            } catch (err) {
              showAdminError(err.message);
            }
          });
          acts.appendChild(delUserBtn);
        }

        row.appendChild(meta);
        row.appendChild(acts);
        wrap.appendChild(row);
      }
    } catch (err) {
      showAdminError(err.message || 'Không thể tải danh sách người dùng.');
      if (!hadRows) {
        wrap.innerHTML = '';
        const box = document.createElement('div');
        box.className = 'admin-empty-state';
        const txt = document.createElement('div');
        txt.textContent = 'Không thể tải danh sách thành viên.';
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'btn btn-soft btn-sm';
        retryBtn.textContent = '↻ Thử lại';
        retryBtn.addEventListener('click', () => refreshAdminUsers());
        box.appendChild(txt);
        box.appendChild(retryBtn);
        wrap.appendChild(box);
      }
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  function openAdminRenameModal(u) {
    state.pendingRenameUserId = u.id;
    $('admin-rename-sub').textContent = `Đang chỉnh sửa tài khoản ${u.displayName} (@${u.username})`;
    $('admin-rename-displayname').value = u.displayName || '';
    $('admin-rename-username').value = u.username || '';
    $('admin-rename-error').classList.add('hidden');
    $('admin-rename-save-btn').disabled = false;
    openModal('modal-admin-rename');
    $('admin-rename-displayname').focus();
  }

  function showAdminError(msg) {
    const el = $('admin-error');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function openProfileModal() {
    if (!state.user) return;
    $('prof-displayname').value = state.user.displayName;
    $('prof-status').value = state.user.statusText || '';
    $('prof-cur-pass').value = '';
    $('prof-new-pass').value = '';
    $('profile-error').classList.add('hidden');
    state.selectedAvatarColor = state.user.avatarColor;
    state.selectedAvatarUrl = state.user.avatarUrl || '';
    state.selectedAvatarFrame = state.user.avatarFrame || 'none';
    renderProfileAvatarPreview();
    renderColorSwatches();
    renderAvatarFramePicker();
    openModal('modal-profile');
  }

  function createRolePill(role) {
    const pill = document.createElement('span');
    pill.className = 'role-pill';
    const color = role?.color || '#0F766E';
    pill.style.setProperty('--role-color', color);
    pill.textContent = `${role.icon || '🏷️'} ${role.name}`;
    return pill;
  }

  function renderProfileAvatarPreview() {
    const preview = $('prof-avatar-preview');
    preview.style.background = state.selectedAvatarColor;
    applyAvatarFrame(preview, state.selectedAvatarFrame);
    fillAvatarContent(preview, state.user?.displayName || '?', state.selectedAvatarUrl, false);
  }

  function renderAvatarFramePicker() {
    const wrap = $('prof-frames');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (const f of AVATAR_FRAMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `frame-opt${state.selectedAvatarFrame === f.id ? ' selected' : ''}`;
      btn.dataset.frameId = f.id;
      const mini = document.createElement('span');
      mini.className = 'avatar avatar-sm';
      mini.style.background = state.selectedAvatarColor;
      mini.textContent = getInitials(state.user?.displayName || 'U');
      applyAvatarFrame(mini, f.id);
      const lbl = document.createElement('span');
      lbl.className = 'frame-opt-label';
      lbl.textContent = f.label;
      btn.appendChild(mini);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        state.selectedAvatarFrame = f.id;
        renderAvatarFramePicker();
        renderProfileAvatarPreview();
      });
      wrap.appendChild(btn);
    }
  }

  function openRolesModal() {
    const conv = getActiveConversation();
    if (!conv || conv.type !== 'group') return;
    $('role-error').classList.add('hidden');
    $('role-name-input').value = '';
    renderRolesModal();
    openModal('modal-roles');
  }

  function renderRolesModal() {
    const conv = getActiveConversation();
    if (!conv || conv.type !== 'group') return;

    // Presets
    const presetBar = $('role-preset-bar');
    presetBar.innerHTML = '';
    for (const p of ROLE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'embed-preset-btn';
      btn.textContent = `${p.icon} ${p.name}`;
      btn.addEventListener('click', () => {
        createGroupRole(conv.id, p.name, p.color, p.icon);
      });
      presetBar.appendChild(btn);
    }

    // Icon picker
    const iconWrap = $('role-icon-picker');
    iconWrap.innerHTML = '';
    for (const ic of ROLE_ICONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `role-icon-btn${state.draftRoleIcon === ic ? ' selected' : ''}`;
      btn.textContent = ic;
      btn.addEventListener('click', () => {
        state.draftRoleIcon = ic;
        renderRolesModal();
      });
      iconWrap.appendChild(btn);
    }

    // Color picker
    const colorWrap = $('role-color-picker');
    colorWrap.innerHTML = '';
    for (const color of ROLE_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-swatch${state.draftRoleColor === color ? ' selected' : ''}`;
      btn.style.background = color;
      btn.addEventListener('click', () => {
        state.draftRoleColor = color;
        renderRolesModal();
      });
      colorWrap.appendChild(btn);
    }

    // Existing roles list
    const roles = conv.roles || [];
    const roleList = $('role-list');
    roleList.innerHTML = '';
    if (roles.length === 0) {
      roleList.innerHTML = '<div class="conv-empty-hint">Chưa có Role nào. Bấm gợi ý phía trên hoặc tự tạo!</div>';
    } else {
      for (const r of roles) {
        const chip = document.createElement('div');
        chip.className = 'role-chip-item';
        chip.appendChild(createRolePill(r));
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'role-del-btn';
        delBtn.title = `Xóa role ${r.name}`;
        delBtn.textContent = '×';
        delBtn.addEventListener('click', async () => {
          $('role-error').classList.add('hidden');
          try {
            const data = await api(`/api/conversations/${conv.id}/roles/${r.id}`, { method: 'DELETE' });
            upsertConversation(data.conversation);
            renderRolesModal();
            renderInfoDrawer();
            renderMessages();
          } catch (err) {
            $('role-error').textContent = err.message;
            $('role-error').classList.remove('hidden');
          }
        });
        chip.appendChild(delBtn);
        roleList.appendChild(chip);
      }
    }

    // Members assignment list
    const mList = $('role-members-list');
    mList.innerHTML = '';
    for (const m of conv.members || []) {
      const row = document.createElement('div');
      row.className = 'role-member-assign-row';
      const left = document.createElement('div');
      left.className = 'drawer-member-info';
      left.appendChild(
        createAvatarEl(m.displayName, m.avatarColor, {
          size: 'sm',
          avatarUrl: m.avatarUrl || '',
          avatarFrame: m.avatarFrame || 'none',
        })
      );
      const name = document.createElement('strong');
      name.textContent = m.nickname ? `${m.nickname} (${m.displayName})` : m.displayName;
      left.appendChild(name);

      const sel = document.createElement('select');
      sel.className = 'role-select';
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = '— Không có Role —';
      sel.appendChild(noneOpt);
      for (const r of roles) {
        const opt = document.createElement('option');
        opt.value = String(r.id);
        opt.textContent = `${r.icon} ${r.name}`;
        if (m.groupRole?.id === r.id) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', async () => {
        $('role-error').classList.add('hidden');
        try {
          const data = await api(`/api/conversations/${conv.id}/members/${m.id}/role`, {
            method: 'PATCH',
            body: { roleId: sel.value ? Number(sel.value) : null },
          });
          upsertConversation(data.conversation);
          renderRolesModal();
          renderInfoDrawer();
          renderMessages();
        } catch (err) {
          $('role-error').textContent = err.message;
          $('role-error').classList.remove('hidden');
        }
      });

      row.appendChild(left);
      row.appendChild(sel);
      mList.appendChild(row);
    }
  }

  async function createGroupRole(convId, name, color, icon) {
    const errEl = $('role-error');
    errEl.classList.add('hidden');
    try {
      const data = await api(`/api/conversations/${convId}/roles`, {
        method: 'POST',
        body: { name, color, icon },
      });
      upsertConversation(data.conversation);
      $('role-name-input').value = '';
      renderRolesModal();
      showToast(`Đã tạo Role "${icon} ${name}"!`);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  }

  function renderColorSwatches() {
    const wrap = $('prof-colors');
    wrap.innerHTML = '';
    for (const color of AVATAR_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `color-swatch${state.selectedAvatarColor === color ? ' selected' : ''}`;
      btn.style.background = color;
      btn.setAttribute('aria-label', `Chọn màu ${color}`);
      btn.addEventListener('click', () => {
        state.selectedAvatarColor = color;
        renderColorSwatches();
        renderProfileAvatarPreview();
      });
      wrap.appendChild(btn);
    }
  }

  function openDeleteGroupModal(conv) {
    if (!conv) return;
    state.pendingDeleteGroupId = conv.id;
    $('delete-group-desc').textContent = `Bạn có chắc chắn muốn xóa vĩnh viễn nhóm "${conv.name}"? Toàn bộ tin nhắn, bình chọn, ảnh và tệp trong nhóm này sẽ bị xóa khỏi hệ thống và không thể khôi phục.`;
    $('delete-group-error').classList.add('hidden');
    $('confirm-delete-group-btn').disabled = false;
    openModal('modal-delete-group');
  }

  function openClearHistoryModal(conv) {
    if (!conv) return;
    state.pendingClearConvId = conv.id;
    const isDm = conv.type === 'dm';
    const canClearAll = isDm || state.user?.role === 'admin' || conv.myMemberRole === 'owner';
    $('clear-history-desc').textContent = canClearAll
      ? `Chọn phạm vi xóa lịch sử tin nhắn của "${conv.name}". "Xóa phía tôi" chỉ ẩn tin cũ với riêng bạn; "Xóa cho mọi người" sẽ xóa vĩnh viễn toàn bộ tin nhắn và tệp đính kèm của phòng này.`
      : `Chỉ có bạn mới bị ẩn các tin nhắn cũ trong nhóm "${conv.name}". Tin nhắn mới gửi sau này vẫn hiển thị bình thường.`;
    $('clear-history-error').classList.add('hidden');
    $('clear-history-me-btn').disabled = false;
    $('clear-history-all-btn').disabled = false;
    $('clear-history-all-btn').classList.toggle('hidden', !canClearAll);
    openModal('modal-clear-history');
  }

  function openRemoveFriendModal(user) {
    if (!user) return;
    state.pendingRemoveFriend = user;
    $('remove-friend-desc').textContent = `Bạn có chắc muốn xóa bạn bè với ${user.displayName} (@${user.username})? Đoạn chat 1-1 giữa hai người (nếu có) sẽ bị xóa và người này sẽ chuyển vào mục "Bạn bè đã xóa". Bạn vẫn có thể kết bạn lại sau.`;
    $('remove-friend-error').classList.add('hidden');
    $('confirm-remove-friend-btn').disabled = false;
    openModal('modal-remove-friend');
  }

  function openRoomThemeModal() {
    const conv = getActiveConversation();
    if (!conv) return;
    state.draftRoomTheme = conv.themeId || 'default';
    state.draftRoomWallpaper = conv.wallpaperUrl || '';
    state.draftRoomEffect = conv.bgEffect || 'none';
    $('theme-form-error').classList.add('hidden');
    $('wallpaper-status').textContent = '';
    renderRoomThemeModal();
    openModal('modal-theme');
  }

  function renderRoomThemeModal() {
    const tGrid = $('theme-card-grid');
    tGrid.innerHTML = '';
    for (const t of ROOM_THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `theme-card${state.draftRoomTheme === t.id ? ' selected' : ''}`;
      const dot = document.createElement('span');
      dot.className = 'theme-card-dot';
      dot.style.background = t.color;
      const lbl = document.createElement('span');
      lbl.textContent = t.label;
      btn.appendChild(dot);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => {
        state.draftRoomTheme = t.id;
        renderRoomThemeModal();
      });
      tGrid.appendChild(btn);
    }

    const pGrid = $('pattern-grid');
    pGrid.innerHTML = '';
    for (const p of ROOM_PATTERNS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pattern-btn${state.draftRoomWallpaper === p.id ? ' selected' : ''}`;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        state.draftRoomWallpaper = p.id;
        renderRoomThemeModal();
      });
      pGrid.appendChild(btn);
    }

    const eGrid = $('effect-grid');
    if (eGrid) {
      eGrid.innerHTML = '';
      for (const ef of ROOM_EFFECTS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `effect-btn${state.draftRoomEffect === ef.id ? ' selected' : ''}`;
        btn.dataset.effectId = ef.id;
        btn.textContent = `${ef.icon} ${ef.label}`;
        btn.addEventListener('click', () => {
          state.draftRoomEffect = ef.id;
          renderRoomThemeModal();
          renderRoomEffect(ef.id); // Live preview behind modal
        });
        eGrid.appendChild(btn);
      }
    }

    const preview = $('wallpaper-preview');
    if (state.draftRoomWallpaper && state.draftRoomWallpaper.startsWith('/uploads/')) {
      preview.style.backgroundImage = `url("${encodeURI(state.draftRoomWallpaper)}")`;
      preview.classList.remove('hidden');
    } else {
      preview.classList.add('hidden');
      preview.style.backgroundImage = '';
    }
  }

  function updateTtlUI() {
    const secs = state.messageTtlSeconds || 0;
    const btn = $('ttl-btn');
    const badge = $('ttl-badge');
    btn.classList.toggle('active', secs > 0);
    if (secs > 0) {
      badge.textContent = secs >= 60 ? `${secs / 60}m` : `${secs}s`;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
    document.querySelectorAll('#ttl-popover .ttl-opt').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.ttl) === secs);
    });
  }

  function openLightbox(url, fileName) {
    $('lightbox-img').src = url;
    const dl = $('lightbox-download');
    dl.href = url;
    dl.download = fileName || 'anh-tu-hop';
    openModal('modal-lightbox');
  }

  function openMobileSidebar() {
    $('sidebar').classList.add('open');
    $('mobile-backdrop').classList.remove('hidden');
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('mobile-backdrop').classList.add('hidden');
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    document.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => setAuthTab(btn.dataset.authTab));
    });

    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').classList.add('hidden');
      try {
        const data = await api('/api/auth/login', {
          method: 'POST',
          body: {
            username: $('login-username').value.trim(),
            password: $('login-password').value,
          },
        });
        state.token = data.token;
        state.user = data.user;
        saveAuthToken(data.token, Boolean($('login-remember')?.checked));
        await enterApp();
      } catch (err) {
        showAuthError(err.message);
      }
    });

    $('register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('auth-error').classList.add('hidden');
      try {
        const data = await api('/api/auth/register', {
          method: 'POST',
          body: {
            displayName: $('reg-displayname').value.trim(),
            username: $('reg-username').value.trim(),
            password: $('reg-password').value,
          },
        });
        state.token = data.token;
        state.user = data.user;
        saveAuthToken(data.token, Boolean($('reg-remember')?.checked));
        showToast(
          data.user.role === 'admin'
            ? 'Tài khoản đã được tạo với quyền Admin!'
            : 'Đăng ký thành công! Chào mừng bạn đến Tụ Họp.'
        );
        await enterApp();
      } catch (err) {
        showAuthError(err.message);
      }
    });

    // Top controls
    $('notif-toggle').addEventListener('click', async () => {
      if (!('Notification' in window)) {
        showToast('Trình duyệt không hỗ trợ thông báo nổi.', true);
        return;
      }
      if (Notification.permission === 'denied') {
        showToast('Bạn đang chặn thông báo. Hãy bật lại trong phần cài đặt trình duyệt.', true);
        return;
      }
      if (Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          state.notifEnabled = true;
          localStorage.setItem('tuhop_notif', 'on');
          showToast('Đã bật thông báo nổi!');
        } else {
          showToast('Chưa cấp quyền thông báo.', true);
        }
        updateNotifToggleUI();
        return;
      }
      state.notifEnabled = !state.notifEnabled;
      localStorage.setItem('tuhop_notif', state.notifEnabled ? 'on' : 'off');
      updateNotifToggleUI();
      showToast(state.notifEnabled ? 'Đã bật thông báo nổi.' : 'Đã tắt thông báo nổi.');
    });

    // Unlock Web Audio on first user interaction
    ['pointerdown', 'keydown', 'touchstart'].forEach((evName) => {
      window.addEventListener(evName, unlockMessageAudio, { passive: true, once: true });
    });

    // Message Sound popover controls
    $('sound-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      unlockMessageAudio();
      const pop = $('sound-popover');
      const willOpen = pop.classList.contains('hidden');
      $('emoji-popover').classList.add('hidden');
      $('sticker-popover').classList.add('hidden');
      $('ttl-popover').classList.add('hidden');
      $('activity-menu').classList.add('hidden');
      pop.classList.toggle('hidden', !willOpen);
      if (willOpen) updateSoundUI();
    });
    $('sound-popover').addEventListener('click', (e) => {
      e.stopPropagation();
    });
    $('sound-enabled-cb').addEventListener('change', (e) => {
      state.soundEnabled = Boolean(e.target.checked);
      localStorage.setItem('tuhop_sound', state.soundEnabled ? 'on' : 'off');
      updateSoundUI();
      if (state.soundEnabled) {
        unlockMessageAudio();
        playMessageSound({ force: true });
        showToast('Đã bật âm thanh thông báo tin nhắn.');
      } else {
        showToast('Đã tắt âm thanh thông báo tin nhắn.');
      }
    });
    $('sound-active-cb').addEventListener('change', (e) => {
      state.soundInActive = Boolean(e.target.checked);
      localStorage.setItem('tuhop_sound_active', state.soundInActive ? 'on' : 'off');
    });
    $('sound-volume-slider').addEventListener('input', (e) => {
      const pct = Math.min(100, Math.max(10, Number(e.target.value) || 75));
      state.soundVolume = pct / 100;
      const lbl = $('sound-volume-label');
      if (lbl) lbl.textContent = `${pct}%`;
    });
    $('sound-volume-slider').addEventListener('change', () => {
      localStorage.setItem('tuhop_sound_volume', String(state.soundVolume));
      unlockMessageAudio();
      playMessageSound({ force: true });
    });
    $('sound-test-btn').addEventListener('click', () => {
      unlockMessageAudio();
      playMessageSound({ force: true });
    });
    $('pwa-install-btn').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      $('pwa-install-btn').classList.add('hidden');
    });
    $('theme-toggle').addEventListener('click', toggleTheme);
    $('logout-btn').addEventListener('click', () => logout());
    $('admin-btn').addEventListener('click', openAdminModal);
    $('admin-refresh-btn').addEventListener('click', () => refreshAdminUsers());
    $('admin-groups-refresh-btn').addEventListener('click', () => refreshAdminGroups());
    document.querySelectorAll('.admin-tab').forEach((btn) => {
      btn.addEventListener('click', () => setAdminTab(btn.dataset.adminTab));
    });
    $('admin-clean-redundant-btn').addEventListener('click', () => runAdminCleanup('redundant-groups'));
    $('admin-clean-orphans-btn').addEventListener('click', () => runAdminCleanup('orphan-files'));
    $('admin-delete-selected-groups-btn').addEventListener('click', () => {
      const ids = Array.from(state.adminSelectedGroupIds);
      if (ids.length > 0) runAdminCleanup('selected-groups', ids);
    });
    $('profile-btn').addEventListener('click', openProfileModal);

    // Mobile sidebar
    $('mobile-menu-btn').addEventListener('click', openMobileSidebar);
    $('mobile-menu-empty').addEventListener('click', openMobileSidebar);
    $('mobile-backdrop').addEventListener('click', closeMobileSidebar);

    // Sidebar actions
    $('conv-search').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderConversations();
    });
    $('new-dm-btn').addEventListener('click', openNewDmModal);
    $('new-group-btn').addEventListener('click', openNewGroupModal);
    $('empty-dm-btn').addEventListener('click', openNewDmModal);
    $('empty-group-btn').addEventListener('click', openNewGroupModal);

    // Entertainment dropdown & banner
    $('theme-room-btn').addEventListener('click', openRoomThemeModal);
    $('activity-menu-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      $('activity-menu').classList.toggle('hidden');
    });
    document.querySelectorAll('#activity-menu button[data-open-activity]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        $('activity-menu').classList.add('hidden');
        activityManager?.openTab(btn.dataset.openActivity);
      });
    });
    $('activity-banner-open-btn').addEventListener('click', (e) => {
      const tab = e.currentTarget.dataset.openTab || 'watch';
      const gameMode = e.currentTarget.dataset.openGameMode || '';
      if (tab === 'stream') activityManager?.openStreamAndAutoJoin();
      else if (tab === 'games' && gameMode) activityManager?.openGameMode(gameMode);
      else activityManager?.openTab(tab);
    });

    // Pinned bar
    $('pinned-bar').addEventListener('click', (e) => {
      if (e.target.closest('#pinned-view-all-btn')) {
        openPinnedModal();
      } else {
        const pins = getActiveConversation()?.pinnedMessages || [];
        if (pins[0]) {
          const el = document.querySelector(`.msg-row[data-message-id="${pins[0].id}"]`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          else openPinnedModal();
        }
      }
    });

    // Chat header
    $('info-drawer-btn').addEventListener('click', () => {
      const drawer = $('info-drawer');
      drawer.classList.toggle('hidden');
      if (!drawer.classList.contains('hidden')) {
        renderInfoDrawer();
        loadDrawerMedia(state.activeConvId);
      }
    });
    $('drawer-close-btn').addEventListener('click', () => $('info-drawer').classList.add('hidden'));
    $('audio-call-btn').addEventListener('click', () => {
      if (state.activeConvId) callManager?.startCall(state.activeConvId, 'audio');
    });
    $('video-call-btn').addEventListener('click', () => {
      if (state.activeConvId) callManager?.startCall(state.activeConvId, 'video');
    });
    $('join-call-banner-btn').addEventListener('click', () => {
      if (state.activeConvId) callManager?.joinCall(state.activeConvId);
    });

    // Message search
    $('search-msg-btn').addEventListener('click', () => {
      const bar = $('msg-search-bar');
      bar.classList.toggle('hidden');
      if (!bar.classList.contains('hidden')) $('msg-search-input').focus();
    });
    let searchDebounce = null;
    $('msg-search-input').addEventListener('input', (e) => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => {
        state.msgSearchQuery = e.target.value.trim();
        if (state.activeConvId) {
          loadMessages(state.activeConvId, { reset: true, q: state.msgSearchQuery });
        }
      }, 250);
    });
    $('msg-search-clear').addEventListener('click', () => {
      $('msg-search-bar').classList.add('hidden');
      $('msg-search-input').value = '';
      state.msgSearchQuery = '';
      if (state.activeConvId) loadMessages(state.activeConvId, { reset: true });
    });

    $('load-more-btn').addEventListener('click', async () => {
      if (!state.activeConvId || state.loadingOlder || state.messages.length === 0) return;
      state.loadingOlder = true;
      await loadMessages(state.activeConvId, { before: state.messages[0].id });
      state.loadingOlder = false;
    });

    // Composer
    $('reply-cancel-btn').addEventListener('click', hideReplyPreview);
    $('send-btn').addEventListener('click', sendTextMessage);
    $('poll-btn').addEventListener('click', openPollModal);
    $('ttl-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      $('ttl-popover').classList.toggle('hidden');
      $('emoji-popover').classList.add('hidden');
    });
    document.querySelectorAll('#ttl-popover .ttl-opt').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.messageTtlSeconds = Number(btn.dataset.ttl) || 0;
        updateTtlUI();
        $('ttl-popover').classList.add('hidden');
        if (state.messageTtlSeconds > 0) {
          showToast(`Đã bật tin nhắn tự hủy (${btn.textContent}).`);
        }
      });
    });
    $('voice-btn').addEventListener('click', startVoiceRecording);
    $('voice-cancel-btn').addEventListener('click', cancelVoiceRecording);
    $('voice-preview-btn').addEventListener('click', () => finishAndSendVoice(true));
    $('voice-send-btn').addEventListener('click', () => finishAndSendVoice(false));

    $('attach-btn').addEventListener('click', () => $('file-input').click());
    $('file-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) stageAttachment(file);
      e.target.value = '';
    });

    const input = $('message-input');
    input.addEventListener('keydown', (e) => {
      if (mentionMatches.length > 0 && !$('mention-popover').classList.contains('hidden')) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          mentionIndex = (mentionIndex + 1) % mentionMatches.length;
          renderMentionPopover();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          mentionIndex = (mentionIndex - 1 + mentionMatches.length) % mentionMatches.length;
          renderMentionPopover();
          return;
        }
        if (e.key === 'Tab' || e.key === 'Enter') {
          e.preventDefault();
          applyMention(mentionMatches[mentionIndex]);
          return;
        }
        if (e.key === 'Escape') {
          hideMentionPopover();
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendTextMessage();
      }
    });
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 130)}px`;
      if (input.value.trim()) emitTyping();
      updateMentionSuggestions();
      renderDraftPreview();
    });
    input.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            stageAttachment(file);
            break;
          }
        }
      }
    });

    // Drag & drop upload
    const streamEl = $('message-stream');
    streamEl.addEventListener('dragover', (e) => e.preventDefault());
    streamEl.addEventListener('drop', (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file) stageAttachment(file);
    });

    // Emoji & Sticker popovers
    const emojiGrid = $('emoji-grid');
    for (const emoji of EMOJI_LIST) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = emoji;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        input.value += emoji;
        input.focus();
      });
      emojiGrid.appendChild(b);
    }

    $('emoji-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      $('emoji-popover').classList.toggle('hidden');
      $('sticker-popover').classList.add('hidden');
      $('ttl-popover').classList.add('hidden');
    });

    $('sticker-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      const pop = $('sticker-popover');
      const willOpen = pop.classList.contains('hidden');
      pop.classList.toggle('hidden');
      $('emoji-popover').classList.add('hidden');
      $('ttl-popover').classList.add('hidden');
      if (willOpen) renderStickerDrawer();
    });

    $('sticker-float-mode').addEventListener('click', (e) => {
      e.stopPropagation();
      state.stickerFloatMode = !state.stickerFloatMode;
      e.currentTarget.classList.toggle('active', state.stickerFloatMode);
      showToast(
        state.stickerFloatMode
          ? '🎉 Đang bật Thả bay — bấm sticker để thả bay khắp màn hình!'
          : 'Đã chuyển về gửi sticker vào khung chat.'
      );
    });

    $('custom-sticker-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const label = prompt('Đặt tên ngắn cho sticker (vd: Quá đã, Cứu tôi):', 'Meme mới');
      if (!label || !label.trim()) return;
      const form = new FormData();
      form.append('file', file);
      try {
        const uploaded = await api('/api/upload', { method: 'POST', body: form });
        if (uploaded.msgType !== 'image') {
          showToast('Vui lòng chọn tệp ảnh (PNG, JPG, GIF, WebP).', true);
          return;
        }
        await api('/api/stickers', {
          method: 'POST',
          body: { label: label.trim().slice(0, 30), imageUrl: uploaded.url },
        });
        showToast('Đã thêm sticker tự tạo cho cả nhóm!');
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Call overlay sticker bar
    const callStickerBar = $('call-sticker-bar');
    const favoriteCallIds = ['ok', 'cuoi_xiu', 'chot_keo', 'yeu_thuong', 'quay_len', 'hao_han', 'ua_gi_zo', 'cafe'];
    for (const sid of favoriteCallIds) {
      const st = window.getStickerById?.(sid);
      if (!st) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.title = st.label;
      const img = document.createElement('img');
      img.src = st.src;
      img.alt = st.label;
      b.appendChild(img);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        tossFloatingSticker(st.id, '', st.label);
        callStickerBar.classList.add('hidden');
      });
      callStickerBar.appendChild(b);
    }
    $('call-sticker-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      callStickerBar.classList.toggle('hidden');
    });

    // Close popovers on outside click
    document.addEventListener('click', () => {
      $('emoji-popover').classList.add('hidden');
      $('sticker-popover').classList.add('hidden');
      $('call-sticker-bar').classList.add('hidden');
      $('ttl-popover').classList.add('hidden');
      $('activity-menu').classList.add('hidden');
      $('sound-popover')?.classList.add('hidden');
      document.querySelectorAll('.quick-react-bar').forEach((el) => el.remove());
      document.querySelectorAll('.msg-actions.open').forEach((el) => el.classList.remove('open'));
    });

    // Modals close
    document.querySelectorAll('.modal-close').forEach((btn) => {
      btn.addEventListener('click', closeAllModals);
    });
    $('modal-overlay').addEventListener('click', (e) => {
      if (e.target === $('modal-overlay')) closeAllModals();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $('sound-popover')?.classList.add('hidden');
        closeAllModals();
      }
    });

    // Screenshot / Save / Print shortcut detection
    let lastMetaShiftMs = 0;
    window.addEventListener('keyup', (e) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        reportCaptureAttempt('screenshot');
      }
    });
    window.addEventListener('keydown', (e) => {
      const key = String(e.key || '');
      const lower = key.toLowerCase();
      if (
        (e.metaKey && e.shiftKey) ||
        (key === 'Meta' && e.shiftKey) ||
        (key === 'Shift' && e.metaKey)
      ) {
        lastMetaShiftMs = Date.now();
      }
      if (key === 'PrintScreen' || e.code === 'PrintScreen') {
        reportCaptureAttempt('screenshot');
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && ['3', '4', '5'].includes(key)) {
        reportCaptureAttempt('screenshot');
      } else if (e.metaKey && e.shiftKey && lower === 's') {
        lastMetaShiftMs = 0;
        reportCaptureAttempt('snip');
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && lower === 'p') {
        reportCaptureAttempt('print');
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && lower === 's') {
        reportCaptureAttempt('save');
      }
    });
    // Windows 10/11 intercepts the 'S' in Win+Shift+S before it reaches the browser,
    // so detect Meta+Shift followed immediately by window blur (Snipping Tool overlay).
    window.addEventListener('blur', () => {
      if (lastMetaShiftMs > 0 && Date.now() - lastMetaShiftMs < 1500) {
        lastMetaShiftMs = 0;
        reportCaptureAttempt('snip');
      }
    });
    window.addEventListener('beforeprint', () => {
      reportCaptureAttempt('print');
    });

    // Room theme & wallpaper form
    $('wallpaper-upload-btn').addEventListener('click', () => $('wallpaper-file-input').click());
    $('wallpaper-file-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      $('wallpaper-status').textContent = 'Đang tải ảnh...';
      try {
        const uploaded = await api('/api/upload', { method: 'POST', body: form });
        if (uploaded.msgType !== 'image') {
          $('wallpaper-status').textContent = '';
          showToast('Vui lòng chọn tệp hình ảnh.', true);
          return;
        }
        state.draftRoomWallpaper = uploaded.url;
        $('wallpaper-status').textContent = 'Đã tải xong!';
        renderRoomThemeModal();
      } catch (err) {
        $('wallpaper-status').textContent = '';
        showToast(err.message, true);
      }
    });
    $('wallpaper-clear-btn').addEventListener('click', () => {
      state.draftRoomWallpaper = '';
      $('wallpaper-status').textContent = '';
      renderRoomThemeModal();
    });
    $('room-theme-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!state.activeConvId) return;
      const errEl = $('theme-form-error');
      errEl.classList.add('hidden');
      try {
        const data = await api(`/api/conversations/${state.activeConvId}/theme`, {
          method: 'PATCH',
          body: {
            themeId: state.draftRoomTheme,
            wallpaperUrl: state.draftRoomWallpaper,
            bgEffect: state.draftRoomEffect,
          },
        });
        upsertConversation(data.conversation);
        applyRoomTheme(data.conversation);
        closeAllModals();
        showToast('Đã cập nhật chủ đề phòng chat.');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });

    // Poll form
    $('poll-add-option').addEventListener('click', () => addPollOptionInput());
    $('poll-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = $('poll-form-error');
      errEl.classList.add('hidden');
      const question = $('poll-question').value.trim();
      const options = Array.from(document.querySelectorAll('.poll-opt-input'))
        .map((el) => el.value.trim())
        .filter(Boolean);
      const allowMultiple = $('poll-allow-multi').checked;
      state.socket?.emit(
        'poll:create',
        { conversationId: state.activeConvId, question, options, allowMultiple },
        (res) => {
          if (!res?.ok) {
            errEl.textContent = res?.error || 'Không thể tạo bình chọn.';
            errEl.classList.remove('hidden');
          } else {
            closeAllModals();
          }
        }
      );
    });

    // DM search
    $('dm-user-search').addEventListener('input', (e) => renderDmPicker(e.target.value));

    // Create Group
    $('create-group-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('group-form-error');
      errEl.classList.add('hidden');
      const name = $('group-name-input').value.trim();
      const memberIds = Array.from(document.querySelectorAll('.group-member-cb:checked')).map((el) =>
        Number(el.value)
      );
      try {
        const data = await api('/api/conversations/group', {
          method: 'POST',
          body: { name, memberIds },
        });
        upsertConversation(data.conversation);
        closeAllModals();
        selectConversation(data.conversation.id);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });

    // Create Group Role form
    $('role-create-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const conv = getActiveConversation();
      if (!conv || conv.type !== 'group') return;
      const name = $('role-name-input').value.trim();
      if (!name) return;
      createGroupRole(conv.id, name, state.draftRoleColor, state.draftRoleIcon);
    });

    // Admin Rename User modal
    $('admin-rename-cancel-btn').addEventListener('click', () => {
      state.pendingRenameUserId = null;
      openAdminModal();
    });
    $('admin-rename-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const targetId = state.pendingRenameUserId;
      if (!targetId) return;
      const errEl = $('admin-rename-error');
      const saveBtn = $('admin-rename-save-btn');
      errEl.classList.add('hidden');
      const displayName = $('admin-rename-displayname').value.trim();
      const username = $('admin-rename-username').value.trim();
      saveBtn.disabled = true;
      try {
        const data = await api(`/api/admin/users/${targetId}`, {
          method: 'PATCH',
          body: { displayName, username },
        });
        state.pendingRenameUserId = null;
        showToast(`Đã đổi tên tài khoản thành "${data.user.displayName}" (@${data.user.username}).`);
        await loadUsers();
        await openAdminModal();
      } catch (err) {
        errEl.textContent = err.message || 'Không thể đổi tên tài khoản.';
        errEl.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
      }
    });

    // Confirm Delete Group
    $('confirm-delete-group-btn').addEventListener('click', async () => {
      const targetId = state.pendingDeleteGroupId;
      if (!targetId) return;
      const btn = $('confirm-delete-group-btn');
      const errEl = $('delete-group-error');
      errEl.classList.add('hidden');
      btn.disabled = true;
      try {
        await api(`/api/conversations/${targetId}`, { method: 'DELETE' });
        state.pendingDeleteGroupId = null;
        closeAllModals();
        if (state.conversations.some((c) => c.id === targetId)) {
          state.conversations = state.conversations.filter((c) => c.id !== targetId);
          if (state.activeConvId === targetId) {
            state.activeConvId = null;
            $('chat-active').classList.add('hidden');
            $('empty-state').classList.remove('hidden');
            $('info-drawer').classList.add('hidden');
            activityManager?.hidePanel();
          }
          renderConversations();
          updateDocumentTitle();
        }
      } catch (err) {
        errEl.textContent = err.message || 'Không thể xóa nhóm chat.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });

    // Clear Chat History handlers
    const runClearHistory = async (scope) => {
      const targetId = state.pendingClearConvId;
      if (!targetId) return;
      const meBtn = $('clear-history-me-btn');
      const allBtn = $('clear-history-all-btn');
      const errEl = $('clear-history-error');
      errEl.classList.add('hidden');
      meBtn.disabled = true;
      allBtn.disabled = true;
      try {
        await api(`/api/conversations/${targetId}/messages`, {
          method: 'DELETE',
          body: { scope },
        });
        state.pendingClearConvId = null;
        closeAllModals();
        if (targetId === state.activeConvId) {
          state.messages = [];
          state.hasMoreMessages = false;
          state.drawerMediaReqSeq += 1;
          state.drawerMediaData = { images: [], files: [], links: [] };
          renderMessages();
          renderPinnedBar();
          if (!$('info-drawer').classList.contains('hidden')) renderDrawerMediaBox();
        }
      } catch (err) {
        errEl.textContent = err.message || 'Không thể xóa lịch sử tin nhắn.';
        errEl.classList.remove('hidden');
      } finally {
        meBtn.disabled = false;
        allBtn.disabled = false;
      }
    };
    $('clear-history-me-btn').addEventListener('click', () => runClearHistory('me'));
    $('clear-history-all-btn').addEventListener('click', () => runClearHistory('all'));

    // Confirm Remove Friend
    $('confirm-remove-friend-btn').addEventListener('click', async () => {
      const target = state.pendingRemoveFriend;
      if (!target) return;
      const btn = $('confirm-remove-friend-btn');
      const errEl = $('remove-friend-error');
      errEl.classList.add('hidden');
      btn.disabled = true;
      try {
        await api(`/api/friends/${target.id}`, { method: 'DELETE' });
        state.pendingRemoveFriend = null;
        await loadUsers();
        closeAllModals();
        renderConversations();
      } catch (err) {
        errEl.textContent = err.message || 'Không thể xóa bạn bè.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });

    // Add Member
    $('add-member-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const conv = getActiveConversation();
      if (!conv) return;
      const memberIds = Array.from(document.querySelectorAll('.add-member-cb:checked')).map((el) =>
        Number(el.value)
      );
      if (memberIds.length === 0) {
        closeAllModals();
        return;
      }
      try {
        await api(`/api/conversations/${conv.id}/members`, {
          method: 'POST',
          body: { memberIds },
        });
        closeAllModals();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Profile Avatar Upload & Update
    $('prof-avatar-upload-btn').addEventListener('click', () => $('prof-avatar-input').click());
    $('prof-avatar-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      try {
        const uploaded = await api('/api/upload', { method: 'POST', body: form });
        if (uploaded.msgType !== 'image') {
          showToast('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).', true);
          return;
        }
        state.selectedAvatarUrl = uploaded.url;
        renderProfileAvatarPreview();
      } catch (err) {
        showToast(err.message, true);
      }
    });
    $('prof-avatar-clear-btn').addEventListener('click', () => {
      state.selectedAvatarUrl = '';
      renderProfileAvatarPreview();
    });

    $('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('profile-error');
      errEl.classList.add('hidden');
      const body = {
        displayName: $('prof-displayname').value.trim(),
        statusText: $('prof-status').value.trim(),
        avatarColor: state.selectedAvatarColor,
        avatarUrl: state.selectedAvatarUrl,
        avatarFrame: state.selectedAvatarFrame,
      };
      const newPass = $('prof-new-pass').value;
      if (newPass) {
        body.currentPassword = $('prof-cur-pass').value;
        body.newPassword = newPass;
      }
      try {
        const data = await api('/api/auth/profile', { method: 'PATCH', body });
        state.user = data.user;
        renderMeHeader();
        closeAllModals();
        showToast('Đã lưu thay đổi hồ sơ.');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    });
  }

  // ---------- Init ----------
  async function init() {
    initTheme();
    callManager = new window.WebRTCCallManager({
      getSocket: () => state.socket,
      getCurrentUser: () => state.user,
      getConversationById,
      showToast,
      onActiveCallChange: () => {
        renderConversations();
        renderCallBanner();
      },
    });
    activityManager = new window.ActivityManager({
      getSocket: () => state.socket,
      getCurrentUser: () => state.user,
      getActiveConvId: () => state.activeConvId,
      uploadImageBlob,
      showToast,
      onStateChange: () => renderActivityBanner(),
    });
    bindEvents();
    updateNotifToggleUI();
    updateSoundUI();
    registerPWA();
    setInterval(updateTtlCountdowns, 1000);

    if (!state.token) {
      showAuthView();
      return;
    }

    try {
      const data = await api('/api/auth/me');
      state.user = data.user;
      await enterApp();
    } catch {
      logout();
    }
  }

  init();
})();
