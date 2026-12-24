class CallManager {
  constructor() {
    this.activeCalls = new Map();
  }

  getCall(conversationId) {
    return this.activeCalls.get(Number(conversationId)) || null;
  }

  getCallSummary(conversationId) {
    const room = this.getCall(conversationId);
    if (!room) return null;
    return {
      conversationId: room.conversationId,
      convType: room.convType,
      callType: room.callType,
      startedBy: room.startedBy,
      startedAt: room.startedAt,
      participants: Array.from(room.participants.values()).map((p) => ({ ...p })),
    };
  }

  getAllActiveSummaries() {
    const list = [];
    for (const convId of this.activeCalls.keys()) {
      const s = this.getCallSummary(convId);
      if (s) list.push(s);
    }
    return list;
  }

  startOrJoinCall({ conversationId, convType, callType, socketId, user, audioEnabled = true, videoEnabled }) {
    const id = Number(conversationId);
    let room = this.activeCalls.get(id);
    let isNew = false;

    if (!room) {
      isNew = true;
      room = {
        conversationId: id,
        convType,
        callType: callType === 'video' ? 'video' : 'audio',
        startedBy: user.id,
        startedAt: new Date().toISOString(),
        hadMultipleParticipants: false,
        participants: new Map(),
      };
      this.activeCalls.set(id, room);
    }

    // If same user joins from a new socket/tab, remove their old socket entry from the room
    const replacedSocketIds = [];
    for (const [sid, p] of room.participants.entries()) {
      if (p.userId === user.id && sid !== socketId) {
        room.participants.delete(sid);
        replacedSocketIds.push(sid);
      }
    }

    const existingPeers = Array.from(room.participants.values()).map((p) => ({ ...p }));

    const effectiveVideo =
      typeof videoEnabled === 'boolean' ? videoEnabled : (callType || room.callType) === 'video';

    const participant = {
      socketId,
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarColor: user.avatarColor,
      audioEnabled: Boolean(audioEnabled),
      videoEnabled: Boolean(effectiveVideo),
      screenSharing: false,
    };

    room.participants.set(socketId, participant);
    if (room.participants.size >= 2) {
      room.hadMultipleParticipants = true;
    }

    return {
      isNew,
      participant: { ...participant },
      existingPeers,
      replacedSocketIds,
      callSummary: this.getCallSummary(id),
    };
  }

  hasParticipant(conversationId, socketId) {
    const room = this.getCall(conversationId);
    return Boolean(room && room.participants.has(socketId));
  }

  updateMediaState(conversationId, socketId, state = {}) {
    const room = this.getCall(conversationId);
    if (!room) return null;
    const p = room.participants.get(socketId);
    if (!p) return null;
    if (typeof state.audioEnabled === 'boolean') p.audioEnabled = state.audioEnabled;
    if (typeof state.videoEnabled === 'boolean') p.videoEnabled = state.videoEnabled;
    if (typeof state.screenSharing === 'boolean') p.screenSharing = state.screenSharing;
    return { ...p };
  }

  leaveCall(conversationId, socketId) {
    const id = Number(conversationId);
    const room = this.activeCalls.get(id);
    if (!room || !room.participants.has(socketId)) {
      return { removed: false, ended: false, remainingSocketIds: [], callSummary: this.getCallSummary(id) };
    }

    const leftParticipant = { ...room.participants.get(socketId) };
    room.participants.delete(socketId);

    const remainingSocketIds = Array.from(room.participants.keys());
    const shouldEnd =
      room.participants.size === 0 ||
      (room.convType === 'dm' && room.hadMultipleParticipants && room.participants.size <= 1);

    if (shouldEnd) {
      this.activeCalls.delete(id);
      return {
        removed: true,
        ended: true,
        conversationId: id,
        leftParticipant,
        remainingSocketIds,
        callSummary: null,
      };
    }

    return {
      removed: true,
      ended: false,
      conversationId: id,
      leftParticipant,
      remainingSocketIds,
      callSummary: this.getCallSummary(id),
    };
  }

  leaveAllCallsForSocket(socketId) {
    const results = [];
    for (const convId of Array.from(this.activeCalls.keys())) {
      const room = this.activeCalls.get(convId);
      if (room && room.participants.has(socketId)) {
        results.push(this.leaveCall(convId, socketId));
      }
    }
    return results;
  }

  forceEndCall(conversationId) {
    const id = Number(conversationId);
    const room = this.activeCalls.get(id);
    if (!room) return { ended: false, participantSocketIds: [] };
    const participantSocketIds = Array.from(room.participants.keys());
    this.activeCalls.delete(id);
    return { ended: true, participantSocketIds };
  }
}

module.exports = { CallManager };
