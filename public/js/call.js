/* WebRTC Call Manager for Tụ Họp (1-1 & Group Calls) */
(() => {
  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  };

  function formatDuration(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function getInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }

  class WebRTCCallManager {
    constructor({ getSocket, getCurrentUser, getConversationById, showToast, onActiveCallChange }) {
      this.getSocket = getSocket;
      this.getCurrentUser = getCurrentUser;
      this.getConversationById = getConversationById;
      this.showToast = showToast;
      this.onActiveCallChange = onActiveCallChange;

      this.activeConvId = null;
      this.convName = '';
      this.callType = 'audio';
      this.isMinimized = false;

      this.localStream = null;
      this.screenStream = null;
      this.cameraTrack = null;
      this.audioEnabled = true;
      this.videoEnabled = false;
      this.screenSharing = false;

      this.peers = new Map(); // socketId -> { socketId, pc, stream, info, pendingCandidates: [] }
      this.activeCallSummaries = new Map(); // convId -> summary
      this.incomingCall = null;

      this.timerInterval = null;
      this.callStartedAtMs = 0;

      this.ringCtx = null;
      this.ringInterval = null;

      this.bindUI();
    }

    bindUI() {
      this.elIncoming = document.getElementById('incoming-call-modal');
      this.elIncomingAvatar = document.getElementById('incoming-avatar');
      this.elIncomingName = document.getElementById('incoming-caller-name');
      this.elIncomingDesc = document.getElementById('incoming-call-desc');

      this.elOverlay = document.getElementById('call-overlay');
      this.elRoomTitle = document.getElementById('call-room-title');
      this.elStatusText = document.getElementById('call-status-text');
      this.elNotice = document.getElementById('call-notice');
      this.elGrid = document.getElementById('call-grid');

      this.elMicBtn = document.getElementById('call-mic-btn');
      this.elCamBtn = document.getElementById('call-cam-btn');
      this.elScreenBtn = document.getElementById('call-screen-btn');
      this.elHangupBtn = document.getElementById('call-hangup-btn');
      this.elMinBtn = document.getElementById('call-minimize-btn');

      this.elPill = document.getElementById('call-pill');
      this.elPillLabel = document.getElementById('call-pill-label');
      this.elExpandBtn = document.getElementById('call-expand-btn');
      this.elPillHangup = document.getElementById('call-pill-hangup');

      document.getElementById('decline-call-btn').addEventListener('click', () => this.declineIncoming());
      document.getElementById('accept-audio-btn').addEventListener('click', () => this.acceptIncoming(false));
      document.getElementById('accept-video-btn').addEventListener('click', () => this.acceptIncoming(true));

      this.elMicBtn.addEventListener('click', () => this.toggleMic());
      this.elCamBtn.addEventListener('click', () => this.toggleCamera());
      this.elScreenBtn.addEventListener('click', () => this.toggleScreenShare());
      this.elHangupBtn.addEventListener('click', () => this.leaveCall());
      this.elPillHangup.addEventListener('click', () => this.leaveCall());
      this.elMinBtn.addEventListener('click', () => this.setMinimized(true));
      this.elExpandBtn.addEventListener('click', () => this.setMinimized(false));
    }

    setActiveCallList(calls) {
      this.activeCallSummaries.clear();
      for (const c of calls || []) {
        this.activeCallSummaries.set(Number(c.conversationId), c);
      }
      this.onActiveCallChange?.();
    }

    getCallSummary(convId) {
      return this.activeCallSummaries.get(Number(convId)) || null;
    }

    isInCall(convId) {
      return convId ? this.activeConvId === Number(convId) : this.activeConvId !== null;
    }

    // ---------- Ringtone ----------
    startRingtone() {
      this.stopRingtone();
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ringCtx = new AudioCtx();
        const playBeep = () => {
          if (!this.ringCtx) return;
          const now = this.ringCtx.currentTime;
          const osc = this.ringCtx.createOscillator();
          const gain = this.ringCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(523.25, now);
          osc.frequency.setValueAtTime(659.25, now + 0.16);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.09, now + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          osc.connect(gain);
          gain.connect(this.ringCtx.destination);
          osc.start(now);
          osc.stop(now + 0.48);
        };
        playBeep();
        this.ringInterval = setInterval(playBeep, 2200);
      } catch {
        // Autoplay might be blocked before interaction
      }
    }

    stopRingtone() {
      if (this.ringInterval) {
        clearInterval(this.ringInterval);
        this.ringInterval = null;
      }
      if (this.ringCtx) {
        this.ringCtx.close().catch(() => {});
        this.ringCtx = null;
      }
    }

    // ---------- Media Capture ----------
    showNotice(text) {
      if (!text) {
        this.elNotice.classList.add('hidden');
        this.elNotice.textContent = '';
      } else {
        this.elNotice.textContent = text;
        this.elNotice.classList.remove('hidden');
      }
    }

    async acquireMedia(wantVideo) {
      this.showNotice('');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.showNotice(
          'Trình duyệt không cho phép bật Mic/Camera trên địa chỉ HTTP mạng LAN. Hãy chạy server bằng lệnh "npm.cmd run start:https" và mở link https://...'
        );
        return { stream: null, audioOk: false, videoOk: false };
      }

      if (wantVideo) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
          return { stream, audioOk: true, videoOk: true };
        } catch {
          // Fallback to audio-only
          try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            this.showNotice('Không truy cập được camera — đã tự chuyển sang gọi thoại.');
            return { stream, audioOk: true, videoOk: false };
          } catch {
            this.showNotice('Không truy cập được micro/camera — bạn đang ở chế độ chỉ nghe.');
            return { stream: null, audioOk: false, videoOk: false };
          }
        }
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        return { stream, audioOk: true, videoOk: false };
      } catch {
        this.showNotice('Không truy cập được micro — bạn đang ở chế độ chỉ nghe.');
        return { stream: null, audioOk: false, videoOk: false };
      }
    }

    // ---------- Start / Join / Incoming ----------
    async startCall(conversationId, callType = 'audio') {
      const socket = this.getSocket();
      if (!socket) return;

      if (this.activeConvId && this.activeConvId !== Number(conversationId)) {
        this.showToast('Bạn đang ở trong một cuộc gọi khác. Hãy rời cuộc gọi hiện tại trước.', true);
        return;
      }
      if (this.activeConvId === Number(conversationId)) {
        this.setMinimized(false);
        return;
      }

      const conv = this.getConversationById(conversationId);
      const wantVideo = callType === 'video';
      const media = await this.acquireMedia(wantVideo);

      this.activeConvId = Number(conversationId);
      this.convName = conv ? conv.name : 'Cuộc gọi';
      this.callType = wantVideo ? 'video' : 'audio';
      this.localStream = media.stream;
      this.cameraTrack = media.stream?.getVideoTracks()[0] || null;
      this.audioEnabled = media.audioOk;
      this.videoEnabled = media.videoOk;
      this.screenSharing = false;
      this.isMinimized = false;

      socket.emit(
        'call:start',
        {
          conversationId: this.activeConvId,
          callType: this.callType,
          audioEnabled: this.audioEnabled,
          videoEnabled: this.videoEnabled,
        },
        async (res) => {
          if (!res || !res.ok) {
            this.showToast(res?.error || 'Không thể bắt đầu cuộc gọi.', true);
            this.cleanupLocalOnly();
            return;
          }
          if (res.callSummary) {
            this.activeCallSummaries.set(this.activeConvId, res.callSummary);
          }
          this.openCallOverlay();
          // Connect to existing peers (if joining an already running call)
          for (const peer of res.existingPeers || []) {
            await this.createPeerConnection(peer.socketId, peer, true);
          }
          this.renderGrid();
          this.onActiveCallChange?.();
        }
      );
    }

    async joinCall(conversationId, wantVideo = null) {
      const socket = this.getSocket();
      if (!socket) return;

      const summary = this.getCallSummary(conversationId);
      if (!summary) {
        this.showToast('Cuộc gọi đã kết thúc.', true);
        return;
      }
      if (this.activeConvId && this.activeConvId !== Number(conversationId)) {
        this.showToast('Hãy rời cuộc gọi hiện tại trước khi tham gia cuộc gọi mới.', true);
        return;
      }

      const conv = this.getConversationById(conversationId);
      const useVideo = wantVideo !== null ? wantVideo : summary.callType === 'video';
      const media = await this.acquireMedia(useVideo);

      this.activeConvId = Number(conversationId);
      this.convName = conv ? conv.name : 'Cuộc gọi';
      this.callType = summary.callType;
      this.localStream = media.stream;
      this.cameraTrack = media.stream?.getVideoTracks()[0] || null;
      this.audioEnabled = media.audioOk;
      this.videoEnabled = media.videoOk;
      this.screenSharing = false;
      this.isMinimized = false;

      socket.emit(
        'call:join',
        {
          conversationId: this.activeConvId,
          audioEnabled: this.audioEnabled,
          videoEnabled: this.videoEnabled,
        },
        async (res) => {
          if (!res || !res.ok) {
            this.showToast(res?.error || 'Không thể tham gia cuộc gọi.', true);
            this.cleanupLocalOnly();
            return;
          }
          if (res.callSummary) {
            this.activeCallSummaries.set(this.activeConvId, res.callSummary);
          }
          this.hideIncomingModal();
          this.openCallOverlay();
          for (const peer of res.existingPeers || []) {
            await this.createPeerConnection(peer.socketId, peer, true);
          }
          this.renderGrid();
          this.onActiveCallChange?.();
        }
      );
    }

    handleIncomingCall(payload) {
      if (this.activeConvId) {
        // Already in a call; just let user see the banner
        this.showToast(
          `${payload.caller?.displayName || 'Ai đó'} đang gọi trong ${payload.convName || 'nhóm'}`
        );
        return;
      }
      this.incomingCall = payload;
      const caller = payload.caller || {};
      this.elIncomingAvatar.innerHTML = '';
      if (caller.avatarUrl) {
        const img = document.createElement('img');
        img.src = caller.avatarUrl;
        img.alt = caller.displayName || '';
        img.className = 'avatar-img';
        this.elIncomingAvatar.appendChild(img);
      } else {
        this.elIncomingAvatar.textContent = getInitials(caller.displayName);
      }
      this.elIncomingAvatar.style.background = caller.avatarColor || '#0F766E';
      this.elIncomingName.textContent = caller.displayName || 'Bạn bè';
      const typeLabel = payload.callType === 'video' ? 'cuộc gọi video' : 'cuộc gọi thoại';
      this.elIncomingDesc.textContent =
        payload.convType === 'group'
          ? `Mời vào ${typeLabel} trong nhóm "${payload.convName}"`
          : `Đang gọi ${typeLabel} cho bạn...`;
      this.elIncoming.classList.remove('hidden');
      this.startRingtone();
    }

    hideIncomingModal() {
      this.stopRingtone();
      this.incomingCall = null;
      this.elIncoming.classList.add('hidden');
    }

    declineIncoming() {
      const inc = this.incomingCall;
      this.hideIncomingModal();
      const socket = this.getSocket();
      if (inc && socket) {
        socket.emit('call:decline', { conversationId: inc.conversationId });
      }
    }

    acceptIncoming(withVideo) {
      const inc = this.incomingCall;
      if (!inc) return;
      this.hideIncomingModal();
      this.joinCall(inc.conversationId, withVideo);
    }

    // ---------- Socket Signaling Handlers ----------
    handleCallState({ conversationId, callSummary }) {
      const id = Number(conversationId);
      if (callSummary) {
        this.activeCallSummaries.set(id, callSummary);
      } else {
        this.activeCallSummaries.delete(id);
      }
      if (this.incomingCall && Number(this.incomingCall.conversationId) === id && !callSummary) {
        this.hideIncomingModal();
      }
      if (this.activeConvId === id) {
        this.updateStatusText();
      }
      this.onActiveCallChange?.();
    }

    handlePeerJoined({ conversationId, peer }) {
      if (this.activeConvId !== Number(conversationId) || !peer) return;
      if (!this.peers.has(peer.socketId)) {
        this.createPeerConnection(peer.socketId, peer, false);
      }
      this.renderGrid();
    }

    async handleOffer({ conversationId, fromSocketId, fromPeer, offer }) {
      if (this.activeConvId !== Number(conversationId) || !offer) return;
      let entry = this.peers.get(fromSocketId);
      if (!entry) {
        entry = await this.createPeerConnection(fromSocketId, fromPeer || {}, false);
      }
      if (!entry) return;

      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(offer));
        await this.flushCandidates(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        this.getSocket()?.emit('call:answer', {
          conversationId: this.activeConvId,
          targetSocketId: fromSocketId,
          answer,
        });
      } catch (err) {
        console.error('Error handling offer:', err);
      }
    }

    async handleAnswer({ conversationId, fromSocketId, fromPeer, answer }) {
      if (this.activeConvId !== Number(conversationId) || !answer) return;
      const entry = this.peers.get(fromSocketId);
      if (!entry) return;
      if (fromPeer) entry.info = { ...entry.info, ...fromPeer };
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(answer));
        await this.flushCandidates(entry);
      } catch (err) {
        console.error('Error handling answer:', err);
      }
    }

    async handleIceCandidate({ conversationId, fromSocketId, candidate }) {
      if (this.activeConvId !== Number(conversationId) || !candidate) return;
      const entry = this.peers.get(fromSocketId);
      if (!entry) return;
      if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.error('Error adding ICE candidate:', err);
        }
      } else {
        entry.pendingCandidates.push(candidate);
      }
    }

    handlePeerMedia({ conversationId, socketId, peer }) {
      if (this.activeConvId !== Number(conversationId)) return;
      const entry = this.peers.get(socketId);
      if (entry && peer) {
        entry.info = { ...entry.info, ...peer };
        this.renderGrid();
      }
    }

    handlePeerLeft({ conversationId, socketId }) {
      if (this.activeConvId !== Number(conversationId)) return;
      this.closePeer(socketId);
      this.renderGrid();
      this.updateStatusText();
    }

    handleCallDeclined({ conversationId, byUser }) {
      if (this.activeConvId === Number(conversationId)) {
        this.showToast(`${byUser?.displayName || 'Người nhận'} đã từ chối cuộc gọi.`);
        this.cleanupLocalOnly();
      }
    }

    handleCallEnded({ conversationId, reason }) {
      const id = Number(conversationId);
      this.activeCallSummaries.delete(id);
      if (this.incomingCall && Number(this.incomingCall.conversationId) === id) {
        this.hideIncomingModal();
      }
      if (this.activeConvId === id) {
        if (reason === 'ended') {
          this.showToast('Cuộc gọi đã kết thúc.');
        }
        this.cleanupLocalOnly();
      }
      this.onActiveCallChange?.();
    }

    // ---------- PeerConnection ----------
    async createPeerConnection(peerSocketId, peerInfo, shouldOffer) {
      if (this.peers.has(peerSocketId)) return this.peers.get(peerSocketId);

      const pc = new RTCPeerConnection(ICE_CONFIG);
      const entry = {
        socketId: peerSocketId,
        pc,
        stream: new MediaStream(),
        info: { ...peerInfo },
        pendingCandidates: [],
      };
      this.peers.set(peerSocketId, entry);

      // Attach local tracks
      if (this.localStream) {
        for (const track of this.localStream.getTracks()) {
          pc.addTrack(track, this.localStream);
        }
      }
      // If currently screen sharing, ensure video sender carries screen track
      if (this.screenSharing && this.screenStream) {
        const screenTrack = this.screenStream.getVideoTracks()[0];
        if (screenTrack) {
          const videoSender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
          if (videoSender) {
            videoSender.replaceTrack(screenTrack).catch(() => {});
          } else {
            pc.addTrack(screenTrack, this.screenStream);
          }
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate && this.activeConvId !== null) {
          this.getSocket()?.emit('call:ice-candidate', {
            conversationId: this.activeConvId,
            targetSocketId: peerSocketId,
            candidate: e.candidate,
          });
        }
      };

      pc.ontrack = (e) => {
        if (e.streams && e.streams[0]) {
          entry.stream = e.streams[0];
        } else if (e.track) {
          entry.stream.addTrack(e.track);
        }
        this.renderGrid();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          this.updateStatusText();
        }
      };

      if (shouldOffer) {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: true,
          });
          await pc.setLocalDescription(offer);
          this.getSocket()?.emit('call:offer', {
            conversationId: this.activeConvId,
            targetSocketId: peerSocketId,
            offer,
          });
        } catch (err) {
          console.error('Error creating offer:', err);
        }
      }

      return entry;
    }

    async flushCandidates(entry) {
      while (entry.pendingCandidates.length > 0) {
        const c = entry.pendingCandidates.shift();
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(c));
        } catch (err) {
          console.error('Error flushing ICE candidate:', err);
        }
      }
    }

    closePeer(socketId) {
      const entry = this.peers.get(socketId);
      if (!entry) return;
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.close();
      } catch {
        // ignore
      }
      this.peers.delete(socketId);
    }

    // ---------- Controls ----------
    toggleMic() {
      if (!this.localStream) {
        this.showToast('Không có micro khả dụng.', true);
        return;
      }
      const audioTracks = this.localStream.getAudioTracks();
      if (audioTracks.length === 0) {
        this.showToast('Không tìm thấy thiết bị micro.', true);
        return;
      }
      this.audioEnabled = !this.audioEnabled;
      audioTracks.forEach((t) => {
        t.enabled = this.audioEnabled;
      });
      this.emitMediaState();
      this.updateControlButtons();
      this.renderGrid();
    }

    async toggleCamera() {
      if (this.screenSharing) {
        await this.stopScreenShare();
      }
      if (this.cameraTrack && this.cameraTrack.readyState === 'live') {
        this.videoEnabled = !this.videoEnabled;
        this.cameraTrack.enabled = this.videoEnabled;
        this.emitMediaState();
        this.updateControlButtons();
        this.renderGrid();
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.showToast('Cần kết nối HTTPS hoặc localhost để bật camera.', true);
        return;
      }

      try {
        const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const newTrack = camStream.getVideoTracks()[0];
        this.cameraTrack = newTrack;
        if (!this.localStream) {
          this.localStream = new MediaStream([newTrack]);
        } else {
          this.localStream.addTrack(newTrack);
        }
        this.videoEnabled = true;

        // Replace or add track to all peer connections + renegotiate if added
        for (const entry of this.peers.values()) {
          const sender = entry.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
          if (sender) {
            await sender.replaceTrack(newTrack);
          } else {
            entry.pc.addTrack(newTrack, this.localStream);
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            this.getSocket()?.emit('call:offer', {
              conversationId: this.activeConvId,
              targetSocketId: entry.socketId,
              offer,
            });
          }
        }
        this.emitMediaState();
        this.updateControlButtons();
        this.renderGrid();
      } catch {
        this.showToast('Không thể bật camera. Hãy kiểm tra quyền truy cập.', true);
      }
    }

    async toggleScreenShare() {
      if (this.screenSharing) {
        await this.stopScreenShare();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        this.showToast('Trình duyệt không hỗ trợ chia sẻ màn hình tại địa chỉ này.', true);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const screenTrack = stream.getVideoTracks()[0];
        this.screenStream = stream;
        this.screenSharing = true;

        screenTrack.onended = () => {
          this.stopScreenShare();
        };

        for (const entry of this.peers.values()) {
          const sender = entry.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
          if (sender) {
            await sender.replaceTrack(screenTrack);
          } else {
            entry.pc.addTrack(screenTrack, stream);
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            this.getSocket()?.emit('call:offer', {
              conversationId: this.activeConvId,
              targetSocketId: entry.socketId,
              offer,
            });
          }
        }
        this.emitMediaState();
        this.updateControlButtons();
        this.renderGrid();
      } catch {
        // User cancelled picker
      }
    }

    async stopScreenShare() {
      if (!this.screenSharing) return;
      this.screenSharing = false;
      if (this.screenStream) {
        this.screenStream.getTracks().forEach((t) => t.stop());
        this.screenStream = null;
      }

      const fallbackTrack =
        this.cameraTrack && this.cameraTrack.readyState === 'live' ? this.cameraTrack : null;
      if (fallbackTrack) fallbackTrack.enabled = this.videoEnabled;

      for (const entry of this.peers.values()) {
        const sender = entry.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
        if (sender) {
          await sender.replaceTrack(fallbackTrack).catch(() => {});
        }
      }
      this.emitMediaState();
      this.updateControlButtons();
      this.renderGrid();
    }

    emitMediaState() {
      if (this.activeConvId === null) return;
      this.getSocket()?.emit('call:media-state', {
        conversationId: this.activeConvId,
        audioEnabled: this.audioEnabled,
        videoEnabled: this.videoEnabled,
        screenSharing: this.screenSharing,
      });
    }

    leaveCall() {
      const convId = this.activeConvId;
      if (convId !== null) {
        this.getSocket()?.emit('call:leave', { conversationId: convId });
      }
      this.cleanupLocalOnly();
      this.onActiveCallChange?.();
    }

    cleanupLocalOnly() {
      this.stopTimer();
      this.stopRingtone();
      for (const sid of Array.from(this.peers.keys())) {
        this.closePeer(sid);
      }
      if (this.screenStream) {
        this.screenStream.getTracks().forEach((t) => t.stop());
        this.screenStream = null;
      }
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      this.cameraTrack = null;
      this.activeConvId = null;
      this.screenSharing = false;
      this.videoEnabled = false;
      this.audioEnabled = true;
      this.isMinimized = false;
      this.showNotice('');

      this.elOverlay.classList.add('hidden');
      this.elPill.classList.add('hidden');
      this.elGrid.innerHTML = '';
    }

    // ---------- UI Rendering ----------
    openCallOverlay() {
      this.elRoomTitle.textContent = this.convName || 'Cuộc gọi';
      this.elOverlay.classList.remove('hidden');
      this.elPill.classList.add('hidden');
      this.updateControlButtons();
      this.startTimer();
      this.updateStatusText();
    }

    setMinimized(min) {
      this.isMinimized = Boolean(min);
      if (this.activeConvId === null) return;
      if (this.isMinimized) {
        this.elOverlay.classList.add('hidden');
        this.elPill.classList.remove('hidden');
      } else {
        this.elOverlay.classList.remove('hidden');
        this.elPill.classList.add('hidden');
      }
    }

    startTimer() {
      this.stopTimer();
      this.callStartedAtMs = Date.now();
      this.timerInterval = setInterval(() => this.updateStatusText(), 1000);
    }

    stopTimer() {
      if (this.timerInterval) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
    }

    updateStatusText() {
      const elapsed = Math.max(0, Math.floor((Date.now() - this.callStartedAtMs) / 1000));
      const timeStr = formatDuration(elapsed);
      const count = this.peers.size;
      const statusLabel = count === 0 ? 'Đang chờ bạn bè vào...' : `${count + 1} người trong cuộc gọi`;
      this.elStatusText.textContent = `${statusLabel} · ${timeStr}`;
      this.elPillLabel.textContent = `${this.convName} · ${timeStr}`;
    }

    updateControlButtons() {
      this.elMicBtn.classList.toggle('off', !this.audioEnabled);
      this.elMicBtn.querySelector('span').textContent = this.audioEnabled ? 'Mic' : 'Đã tắt';

      this.elCamBtn.classList.toggle('off', !this.videoEnabled);
      this.elCamBtn.querySelector('span').textContent = this.videoEnabled ? 'Camera' : 'Bật cam';

      this.elScreenBtn.classList.toggle('active-share', this.screenSharing);
      this.elScreenBtn.querySelector('span').textContent = this.screenSharing ? 'Dừng chia' : 'Chia sẻ';
    }

    renderGrid() {
      if (this.activeConvId === null) return;
      const me = this.getCurrentUser();
      this.elGrid.innerHTML = '';

      // Local tile
      const localShowVideo =
        (this.screenSharing && this.screenStream) || (this.videoEnabled && this.localStream?.getVideoTracks().length > 0);
      const localStreamForVideo = this.screenSharing ? this.screenStream : this.localStream;

      this.elGrid.appendChild(
        this.buildTile({
          key: 'local',
          displayName: `${me?.displayName || 'Bạn'} (Bạn)`,
          avatarColor: me?.avatarColor || '#0F766E',
          avatarUrl: me?.avatarUrl || '',
          stream: localShowVideo ? localStreamForVideo : null,
          mutedAudio: true, // Always mute local playback to avoid echo
          micOff: !this.audioEnabled,
          isLocal: !this.screenSharing,
          isScreen: this.screenSharing,
        })
      );

      // Remote peer tiles
      for (const entry of this.peers.values()) {
        const hasVideoTrack =
          entry.stream &&
          entry.stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled);
        const showVideo =
          hasVideoTrack && (entry.info.videoEnabled !== false || entry.info.screenSharing);
        this.elGrid.appendChild(
          this.buildTile({
            key: entry.socketId,
            displayName: entry.info.displayName || 'Bạn bè',
            avatarColor: entry.info.avatarColor || '#C2410C',
            avatarUrl: entry.info.avatarUrl || '',
            stream: entry.stream,
            showVideo,
            mutedAudio: false,
            micOff: entry.info.audioEnabled === false,
            isLocal: false,
            isScreen: Boolean(entry.info.screenSharing),
          })
        );
      }

      this.updateStatusText();
    }

    buildTile({ displayName, avatarColor, avatarUrl = '', stream, showVideo = null, mutedAudio, micOff, isLocal, isScreen }) {
      const tile = document.createElement('div');
      tile.className = 'call-tile';
      if (isLocal) tile.classList.add('is-local');
      if (isScreen) tile.classList.add('is-screen');

      const shouldDisplayVideo =
        showVideo !== null ? Boolean(showVideo && stream) : Boolean(stream);

      if (stream) {
        const video = document.createElement('video');
        video.autoplay = true;
        video.playsInline = true;
        video.muted = Boolean(mutedAudio);
        video.srcObject = stream;
        if (!shouldDisplayVideo) {
          video.style.display = 'none';
        }
        tile.appendChild(video);
      }

      if (!shouldDisplayVideo) {
        const avatarWrap = document.createElement('div');
        avatarWrap.className = 'call-tile-avatar';
        const avatar = document.createElement('div');
        avatar.className = 'avatar avatar-lg';
        avatar.style.background = avatarColor;
        if (avatarUrl) {
          const img = document.createElement('img');
          img.src = avatarUrl;
          img.alt = displayName;
          img.className = 'avatar-img';
          avatar.appendChild(img);
        } else {
          avatar.textContent = getInitials(displayName.replace(/\s*\(Bạn\)$/, ''));
        }
        avatarWrap.appendChild(avatar);
        tile.appendChild(avatarWrap);
      }

      const label = document.createElement('div');
      label.className = 'call-tile-label';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = displayName;
      label.appendChild(nameSpan);
      if (micOff) {
        const muted = document.createElement('span');
        muted.className = 'muted-tag';
        muted.textContent = '• Tắt mic';
        label.appendChild(muted);
      }
      tile.appendChild(label);

      return tile;
    }
  }

  window.WebRTCCallManager = WebRTCCallManager;
})();
