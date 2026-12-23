/* Tụ Họp - Main Frontend Application */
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

  const state = {
    token: localStorage.getItem('tuhop_token') || '',
    user: null,
    users: [],
    conversations: [],
    activeConvId: null,
    messages: [],
    hasMoreMessages: false,
    loadingOlder: false,
    replyTo: null,
    onlineUserIds: new Set(),
    typingByConv: new Map(), // convId -> Map<userId, displayName>
    searchQuery: '',
    msgSearchQuery: '',
    selectedAvatarColor: '#0F766E',
    socket: null,
    unreadTitleTimer: null,
    baseTitle: 'Tụ Họp — Nhắn tin & Gọi nhóm bạn bè',
  };

  let typingTimeout = null;
  let isSendingTyping = false;
  let callManager = null;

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

  function playMessageSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
      setTimeout(() => ctx.close().catch(() => {}), 300);
    } catch {
      // ignore autoplay blocks
    }
  }

  function updateDocumentTitle() {
    const totalUnread = state.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    document.title = totalUnread > 0 ? `(${totalUnread}) ${state.baseTitle}` : state.baseTitle;
  }

  async function api(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.body);
    }
    const res = await fetch(url, { ...options, headers });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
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

  function createAvatarEl(name, color, { size = 'md', isGroup = false, showDot = false, online = false } = {}) {
    const el = document.createElement('div');
    el.className = `avatar avatar-${size}${isGroup ? ' is-group' : ''}`;
    el.style.background = color || '#0F766E';
    el.textContent = isGroup ? (name || '#').trim().slice(0, 1).toUpperCase() : getInitials(name);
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
    $('modal-overlay').classList.add('hidden');
    document.querySelectorAll('#modal-overlay > .modal, #modal-overlay > .lightbox').forEach((m) => {
      m.classList.add('hidden');
    });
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
    document.title = state.baseTitle;
  }

  function logout(message) {
    if (callManager?.isInCall()) {
      callManager.leaveCall();
    }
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
    state.onlineUserIds.clear();
    localStorage.removeItem('tuhop_token');
    showAuthView();
    if (message) showToast(message, true);
  }

  // ---------- App Bootstrap ----------
  async function enterApp() {
    $('auth-view').classList.add('hidden');
    $('app-view').classList.remove('hidden');
    renderMeHeader();
    await Promise.all([loadUsers(), loadConversations()]);
    connectSocket();

    // Auto-open "Phòng Chung" on first visit if user has it
    if (!state.activeConvId && state.conversations.length > 0) {
      const general = state.conversations.find((c) => c.type === 'group' && c.name === 'Phòng Chung');
      if (general) {
        selectConversation(general.id);
      }
    }
    renderConversations();
  }

  function renderMeHeader() {
    if (!state.user) return;
    const avatar = $('me-avatar');
    avatar.textContent = getInitials(state.user.displayName);
    avatar.style.background = state.user.avatarColor;
    $('me-name').textContent = state.user.displayName;
    $('me-status').textContent = state.user.statusText || `@${state.user.username}`;
    $('me-role-badge').classList.toggle('hidden', state.user.role !== 'admin');
    $('admin-btn').classList.toggle('hidden', state.user.role !== 'admin');
  }

  async function loadUsers() {
    const data = await api('/api/users');
    state.users = data.users || [];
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
    }
    renderConversations();
    updateDocumentTitle();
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
      for (const u of state.users) {
        u.online = state.onlineUserIds.has(u.id);
      }
      for (const c of state.conversations) {
        for (const m of c.members || []) {
          m.online = state.onlineUserIds.has(m.id);
        }
        if (c.otherUser) c.otherUser.online = state.onlineUserIds.has(c.otherUser.id);
      }
      updateOnlineSummary();
      renderConversations();
      renderChatHeader();
      if (!$('info-drawer').classList.contains('hidden')) renderInfoDrawer();
    });

    socket.on('user:registered', (u) => {
      if (!state.users.some((x) => x.id === u.id)) {
        state.users.push(u);
      }
      updateOnlineSummary();
    });

    socket.on('user:updated', (u) => {
      const idx = state.users.findIndex((x) => x.id === u.id);
      if (idx >= 0) state.users[idx] = { ...state.users[idx], ...u };
      if (u.id === state.user?.id) {
        state.user = { ...state.user, ...u };
        renderMeHeader();
      }
      renderConversations();
      renderChatHeader();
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
        if (!$('info-drawer').classList.contains('hidden')) renderInfoDrawer();
      }
    });

    socket.on('conversation:removed', ({ conversationId }) => {
      state.conversations = state.conversations.filter((c) => c.id !== conversationId);
      if (state.activeConvId === conversationId) {
        state.activeConvId = null;
        $('chat-active').classList.add('hidden');
        $('empty-state').classList.remove('hidden');
        $('info-drawer').classList.add('hidden');
      }
      renderConversations();
      updateDocumentTitle();
    });

    socket.on('conversation:deleted', ({ conversationId }) => {
      state.conversations = state.conversations.filter((c) => c.id !== conversationId);
      if (state.activeConvId === conversationId) {
        state.activeConvId = null;
        $('chat-active').classList.add('hidden');
        $('empty-state').classList.remove('hidden');
        $('info-drawer').classList.add('hidden');
        showToast('Nhóm chat này đã bị quản trị viên xóa.');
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
          scrollToBottom();
        }
        if (msg.senderId !== state.user.id) {
          socket.emit('conversation:read', {
            conversationId: msg.conversationId,
            lastMessageId: msg.id,
          });
        }
      } else if (msg.senderId !== state.user.id && msg.msgType !== 'system') {
        playMessageSound();
      }
      if (document.hidden && msg.senderId !== state.user.id && msg.msgType !== 'system') {
        playMessageSound();
      }
    });

    socket.on('message:deleted', ({ messageId, conversationId }) => {
      if (conversationId === state.activeConvId) {
        const target = state.messages.find((m) => m.id === messageId);
        if (target) {
          target.isDeleted = true;
          target.content = '';
          target.fileUrl = null;
          target.reactions = [];
          renderMessages();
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
    socket.on('call:incoming', (payload) => callManager?.handleIncomingCall(payload));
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
  }

  function upsertConversation(conv) {
    const idx = state.conversations.findIndex((c) => c.id === conv.id);
    if (idx >= 0) {
      state.conversations[idx] = conv;
    } else {
      state.conversations.unshift(conv);
    }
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
      })
    );

    const body = document.createElement('div');
    body.className = 'conv-body';

    const top = document.createElement('div');
    top.className = 'conv-row-top';
    const nameEl = document.createElement('span');
    nameEl.className = 'conv-name';
    nameEl.textContent = conv.name;
    const callSummary = callManager?.getCallSummary(conv.id);
    if (callSummary) {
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
    if (msg.isDeleted) return 'Tin nhắn đã bị thu hồi';
    if (msg.msgType === 'system' || msg.msgType === 'call') return msg.content;
    const prefix = msg.senderId === state.user?.id ? 'Bạn: ' : `${msg.sender?.displayName || ''}: `;
    if (msg.msgType === 'image') return `${prefix}[Hình ảnh]`;
    if (msg.msgType === 'file') return `${prefix}[Tệp] ${msg.fileName || ''}`;
    return `${prefix}${msg.content}`;
  }

  // ---------- Select Conversation & Messages ----------
  async function selectConversation(convId) {
    state.activeConvId = Number(convId);
    state.replyTo = null;
    state.msgSearchQuery = '';
    $('msg-search-bar').classList.add('hidden');
    $('msg-search-input').value = '';
    hideReplyPreview();

    $('empty-state').classList.add('hidden');
    $('chat-active').classList.remove('hidden');

    renderConversations();
    renderChatHeader();
    renderCallBanner();
    renderTypingBar();

    if (!$('info-drawer').classList.contains('hidden')) {
      renderInfoDrawer();
    }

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
    avatarEl.textContent = isDm ? getInitials(conv.name) : conv.name.trim().slice(0, 1).toUpperCase();
    avatarEl.innerHTML = escapeHtml(avatarEl.textContent);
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

    // Mark latest message as read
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
  }

  function appendMessageEl(msg) {
    const container = $('messages-container');
    // Remove empty placeholder if present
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

  function buildMessageNode(msg, prevMsg) {
    if (msg.msgType === 'system' || msg.msgType === 'call') {
      const pill = document.createElement('div');
      pill.className = `system-pill${msg.msgType === 'call' ? ' is-call' : ''}`;
      pill.textContent = msg.msgType === 'call' ? `📞 ${msg.content} · ${formatTime(msg.createdAt)}` : msg.content;
      return pill;
    }

    const isSelf = msg.senderId === state.user?.id;
    const canDelete = !msg.isDeleted && (isSelf || state.user?.role === 'admin');
    const prevSameSender =
      prevMsg &&
      prevMsg.msgType !== 'system' &&
      prevMsg.msgType !== 'call' &&
      prevMsg.senderId === msg.senderId &&
      parseUtcDate(msg.createdAt).getTime() - parseUtcDate(prevMsg.createdAt).getTime() < 5 * 60 * 1000;

    const row = document.createElement('div');
    row.className = `msg-row${isSelf ? ' self' : ''}${!prevSameSender ? ' grouped-start' : ''}`;
    row.dataset.messageId = String(msg.id);

    if (!isSelf) {
      if (!prevSameSender) {
        row.appendChild(createAvatarEl(msg.sender?.displayName, msg.sender?.avatarColor, { size: 'sm' }));
      } else {
        const spacer = document.createElement('div');
        spacer.className = 'msg-avatar-spacer';
        row.appendChild(spacer);
      }
    }

    const col = document.createElement('div');
    col.className = 'msg-col';

    const conv = getActiveConversation();
    if (!isSelf && !prevSameSender && conv?.type === 'group') {
      const senderName = document.createElement('span');
      senderName.className = 'msg-sender-name';
      senderName.textContent = msg.sender?.displayName || 'Người dùng';
      col.appendChild(senderName);
    }

    const bubbleWrap = document.createElement('div');
    bubbleWrap.className = 'msg-bubble-wrap';

    const bubble = document.createElement('div');
    bubble.className = `msg-bubble${msg.isDeleted ? ' is-deleted' : ''}`;

    if (msg.isDeleted) {
      bubble.textContent = 'Tin nhắn đã bị thu hồi';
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
        img.addEventListener('click', () => openLightbox(msg.fileUrl, msg.fileName));
        bubble.appendChild(img);
        if (msg.content) {
          const cap = document.createElement('div');
          cap.className = 'msg-image-caption';
          cap.textContent = msg.content;
          bubble.appendChild(cap);
        }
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
          cap.textContent = msg.content;
          bubble.appendChild(cap);
        }
      } else {
        bubble.textContent = msg.content;
      }
    }

    bubbleWrap.appendChild(bubble);

    if (!msg.isDeleted) {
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
      replyBtn.innerHTML = '↩';
      replyBtn.addEventListener('click', () => setReplyTo(msg));

      actions.appendChild(reactBtn);
      actions.appendChild(replyBtn);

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
    col.appendChild(time);

    row.appendChild(col);
    return row;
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

  // ---------- Reply & Send ----------
  function setReplyTo(msg) {
    state.replyTo = msg;
    $('reply-preview-sender').textContent = `Trả lời ${msg.sender?.displayName || ''}`;
    $('reply-preview-content').textContent =
      msg.msgType === 'image'
        ? '[Hình ảnh]'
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

  function sendTextMessage() {
    if (!state.activeConvId || !state.socket) return;
    const input = $('message-input');
    const content = input.value.trim();
    if (!content) return;

    const payload = {
      conversationId: state.activeConvId,
      msgType: 'text',
      content,
      replyToId: state.replyTo?.id || null,
    };

    input.value = '';
    input.style.height = 'auto';
    hideReplyPreview();
    stopTyping();

    state.socket.emit('message:send', payload, (res) => {
      if (!res?.ok) showToast(res?.error || 'Không thể gửi tin nhắn.', true);
    });
  }

  async function uploadAndSendFile(file) {
    if (!file || !state.activeConvId || !state.socket) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Tệp vượt quá giới hạn 15MB.', true);
      return;
    }
    const form = new FormData();
    form.append('file', file);
    try {
      showToast(`Đang tải lên "${file.name}"...`);
      const uploaded = await api('/api/upload', { method: 'POST', body: form });
      state.socket.emit(
        'message:send',
        {
          conversationId: state.activeConvId,
          msgType: uploaded.msgType,
          content: '',
          fileUrl: uploaded.url,
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
          replyToId: state.replyTo?.id || null,
        },
        (res) => {
          if (!res?.ok) showToast(res?.error || 'Gửi tệp thất bại.', true);
        }
      );
      hideReplyPreview();
    } catch (err) {
      showToast(err.message, true);
    }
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

  // ---------- Info Drawer ----------
  function renderInfoDrawer() {
    const conv = getActiveConversation();
    const body = $('drawer-body');
    body.innerHTML = '';
    if (!conv) return;

    const isDm = conv.type === 'dm';
    const canManage =
      !isDm && (state.user.role === 'admin' || conv.myMemberRole === 'owner');

    const hero = document.createElement('div');
    hero.className = 'drawer-hero';
    hero.appendChild(
      createAvatarEl(conv.name, getConvDisplayColor(conv), {
        size: 'lg',
        isGroup: !isDm,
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

    if (canManage) {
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

    const hr = document.createElement('hr');
    hr.className = 'divider';
    body.appendChild(hr);

    const secHead = document.createElement('div');
    secHead.className = 'drawer-section-head';
    secHead.innerHTML = `<span>Thành viên (${conv.members.length})</span>`;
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
      left.appendChild(createAvatarEl(m.displayName, m.avatarColor, { size: 'sm', showDot: true, online }));
      const txt = document.createElement('div');
      const nameEl = document.createElement('strong');
      nameEl.textContent = m.id === state.user.id ? `${m.displayName} (Bạn)` : m.displayName;
      const roleEl = document.createElement('small');
      const tags = [];
      if (m.role === 'admin') tags.push('Admin');
      if (!isDm && m.memberRole === 'owner') tags.push('Trưởng nhóm');
      tags.push(online ? 'Online' : 'Offline');
      roleEl.textContent = tags.join(' · ');
      txt.appendChild(nameEl);
      txt.appendChild(roleEl);
      left.appendChild(txt);
      row.appendChild(left);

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
        row.appendChild(kickBtn);
      }
      list.appendChild(row);
    }
    body.appendChild(list);

    if (!isDm) {
      const actions = document.createElement('div');
      actions.style.display = 'flex';
      actions.style.flexDirection = 'column';
      actions.style.gap = '8px';
      actions.style.marginTop = 'auto';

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

      if (state.user.role === 'admin' && conv.name !== 'Phòng Chung') {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger';
        delBtn.textContent = 'Xóa nhóm (Admin)';
        delBtn.addEventListener('click', async () => {
          if (!confirm(`Xóa vĩnh viễn nhóm "${conv.name}" và toàn bộ tin nhắn?`)) return;
          try {
            await api(`/api/admin/conversations/${conv.id}`, { method: 'DELETE' });
          } catch (err) {
            showToast(err.message, true);
          }
        });
        actions.appendChild(delBtn);
      }

      body.appendChild(actions);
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
      list.innerHTML = '<div class="conv-empty-hint">Chưa có bạn bè khác đăng ký. Hãy gửi đường dẫn cho hội bạn nhé!</div>';
      return;
    }
    for (const u of friends) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker-item';
      const left = document.createElement('div');
      left.className = 'picker-left';
      const online = state.onlineUserIds.has(u.id);
      left.appendChild(createAvatarEl(u.displayName, u.avatarColor, { size: 'sm', showDot: true, online }));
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
      list.appendChild(btn);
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
      for (const u of friends) {
        list.appendChild(buildCheckboxUserRow(u, 'group-member-cb'));
      }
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
      for (const u of candidates) {
        list.appendChild(buildCheckboxUserRow(u, 'add-member-cb'));
      }
    }
    openModal('modal-add-member');
  }

  function buildCheckboxUserRow(u, cls) {
    const label = document.createElement('label');
    label.className = 'picker-item';
    const left = document.createElement('div');
    left.className = 'picker-left';
    const online = state.onlineUserIds.has(u.id);
    left.appendChild(createAvatarEl(u.displayName, u.avatarColor, { size: 'sm', showDot: true, online }));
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
    await refreshAdminUsers();
  }

  async function refreshAdminUsers() {
    try {
      const data = await api('/api/admin/users');
      const wrap = $('admin-user-list');
      wrap.innerHTML = '';
      for (const u of data.users) {
        const row = document.createElement('div');
        row.className = 'admin-row';

        const meta = document.createElement('div');
        meta.className = 'admin-user-meta';
        meta.appendChild(createAvatarEl(u.displayName, u.avatarColor, { size: 'sm', showDot: true, online: u.online }));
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

        acts.appendChild(roleBtn);
        acts.appendChild(lockBtn);
        acts.appendChild(resetBtn);

        row.appendChild(meta);
        row.appendChild(acts);
        wrap.appendChild(row);
      }
    } catch (err) {
      showAdminError(err.message);
    }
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
    renderColorSwatches();
    openModal('modal-profile');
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
      });
      wrap.appendChild(btn);
    }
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
    // Auth tabs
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
        localStorage.setItem('tuhop_token', data.token);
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
        localStorage.setItem('tuhop_token', data.token);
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
    $('theme-toggle').addEventListener('click', toggleTheme);
    $('logout-btn').addEventListener('click', () => logout());
    $('admin-btn').addEventListener('click', openAdminModal);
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
    $('empty-general-btn').addEventListener('click', () => {
      const general = state.conversations.find((c) => c.type === 'group' && c.name === 'Phòng Chung') || state.conversations[0];
      if (general) selectConversation(general.id);
    });

    // Chat header
    $('info-drawer-btn').addEventListener('click', () => {
      const drawer = $('info-drawer');
      drawer.classList.toggle('hidden');
      if (!drawer.classList.contains('hidden')) renderInfoDrawer();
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
    $('attach-btn').addEventListener('click', () => $('file-input').click());
    $('file-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) uploadAndSendFile(file);
      e.target.value = '';
    });

    const input = $('message-input');
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendTextMessage();
      }
    });
    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 130)}px`;
      if (input.value.trim()) emitTyping();
    });
    input.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            uploadAndSendFile(file);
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
      if (file) uploadAndSendFile(file);
    });

    // Emoji popover
    const popover = $('emoji-popover');
    for (const emoji of EMOJI_LIST) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = emoji;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        input.value += emoji;
        input.focus();
      });
      popover.appendChild(b);
    }
    $('emoji-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      popover.classList.toggle('hidden');
    });

    // Close popovers on outside click
    document.addEventListener('click', () => {
      popover.classList.add('hidden');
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
      if (e.key === 'Escape') closeAllModals();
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

    // Profile Update
    $('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('profile-error');
      errEl.classList.add('hidden');
      const body = {
        displayName: $('prof-displayname').value.trim(),
        statusText: $('prof-status').value.trim(),
        avatarColor: state.selectedAvatarColor,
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
    bindEvents();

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
