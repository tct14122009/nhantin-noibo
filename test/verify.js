const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tuhop-test-'));
const dbPath = path.join(tmpDir, 'test.db');
const uploadsDir = path.join(tmpDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

process.env.DB_PATH = dbPath;
process.env.UPLOADS_DIR = uploadsDir;
process.env.PORT = '0';
process.env.ALLOW_FAST_TTL = '1';
process.env.ALLOW_FAST_GAME_TIMERS = '1';
process.env.SKIP_OEMBED = '1';

const { startServer } = require('../src/server');
const { closeDb, toPgSql } = require('../src/db');
const { getDictStats } = require('../src/vietnameseDict');

function waitForEvent(socket, eventName, timeoutMs = 4000, predicate = null) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timeout waiting for event "${eventName}"`));
    }, timeoutMs);
    function handler(payload) {
      if (!predicate || predicate(payload)) {
        clearTimeout(timer);
        socket.off(eventName, handler);
        resolve(payload);
      }
    }
    socket.on(eventName, handler);
  });
}

function connectSocket(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const s = io(baseUrl, { auth: { token }, transports: ['websocket'] });
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
    s.once('connect', () => {
      clearTimeout(timer);
      resolve(s);
    });
    s.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function apiJson(baseUrl, urlPath, { method = 'GET', token = '', body = null } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function testHttpsBoot() {
  const httpsPort = 3499;
  const httpsDb = path.join(tmpDir, 'https-test.db');
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js'), '--https'], {
    env: { ...process.env, PORT: String(httpsPort), DB_PATH: httpsDb, UPLOADS_DIR: uploadsDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('HTTPS server boot timeout')), 8000);
      let out = '';
      child.stdout.on('data', (chunk) => {
        out += chunk.toString();
        if (out.includes(`https://localhost:${httpsPort}`)) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.stderr.on('data', (chunk) => {
        out += chunk.toString();
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`HTTPS server exited early with code ${code}: ${out}`));
      });
    });

    const health = await new Promise((resolve, reject) => {
      const req = https.get(
        `https://127.0.0.1:${httpsPort}/api/health`,
        { rejectUnauthorized: false },
        (res) => {
          let body = '';
          res.on('data', (d) => { body += d.toString(); });
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
        }
      );
      req.on('error', reject);
    });

    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.https, true);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
  }
}

async function run() {
  const server = await startServer();
  const sockets = [];

  try {
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    console.log(`Testing against ${baseUrl}`);

    // 1. Health check
    const h = await apiJson(baseUrl, '/api/health');
    assert.equal(h.status, 200);
    assert.equal(h.data.ok, true);
    assert.equal(h.data.db, 'sqlite');

    // 2. Register 3 users (first becomes admin)
    const r1 = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'alice', displayName: 'Alice', password: 'password123' },
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.data.user.role, 'admin');

    const r2 = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'bob', displayName: 'Bob', password: 'password123' },
    });
    assert.equal(r2.status, 201);
    assert.equal(r2.data.user.role, 'member');

    const r3 = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'charlie', displayName: 'Charlie', password: 'password123' },
    });
    assert.equal(r3.status, 201);
    assert.equal(r3.data.user.role, 'member');

    // Duplicate username rejected
    const dup = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'ALICE', displayName: 'Fake Alice', password: 'password123' },
    });
    assert.equal(dup.status, 409);

    // Login valid & invalid
    const badLogin = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'alice', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'bob', password: 'password123' },
    });
    assert.equal(goodLogin.status, 200);

    const t1 = r1.data.token;
    const t2 = r2.data.token;
    const t3 = r3.data.token;

    // 2b. Verify /api/auth/me isolation & strict no-store cache headers
    const meAnon = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(meAnon.status, 401);
    assert.ok((meAnon.headers.get('cache-control') || '').includes('no-store'));
    assert.ok((meAnon.headers.get('vary') || '').toLowerCase().includes('authorization'));

    const me1Res = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${t1}` } });
    const me1Data = await me1Res.json();
    const me2Res = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${t2}` } });
    const me2Data = await me2Res.json();
    assert.equal(me1Res.status, 200);
    assert.equal(me2Res.status, 200);
    assert.equal(me1Data.user.username, 'alice');
    assert.equal(me2Data.user.username, 'bob');
    assert.notEqual(me1Data.user.id, me2Data.user.id);

    // 3. Admin permissions & lock/unlock
    const bobAdminAttempt = await apiJson(baseUrl, '/api/admin/users', { token: t2 });
    assert.equal(bobAdminAttempt.status, 403);

    const adminList = await apiJson(baseUrl, '/api/admin/users', { token: t1 });
    assert.equal(adminList.status, 200);
    assert.equal(adminList.data.users.length, 3);

    const lockRes = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t1,
      body: { isActive: false },
    });
    assert.equal(lockRes.status, 200);
    assert.equal(lockRes.data.user.isActive, false);

    const lockedLogin = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'charlie', password: 'password123' },
    });
    assert.equal(lockedLogin.status, 403);

    const unlockRes = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t1,
      body: { isActive: true },
    });
    assert.equal(unlockRes.status, 200);
    assert.equal(unlockRes.data.user.isActive, true);

    // 4. New users start with no auto-joined default group
    const convs1 = await apiJson(baseUrl, '/api/conversations', { token: t1 });
    assert.equal(convs1.status, 200);
    assert.equal(convs1.data.conversations.length, 0);

    // 5. DM creation & idempotency
    const dm1 = await apiJson(baseUrl, '/api/conversations/dm', {
      method: 'POST',
      token: t1,
      body: { targetUserId: r2.data.user.id },
    });
    assert.equal(dm1.status, 201);
    const dm2 = await apiJson(baseUrl, '/api/conversations/dm', {
      method: 'POST',
      token: t2,
      body: { targetUserId: r1.data.user.id },
    });
    assert.equal(dm2.status, 200);
    assert.equal(dm1.data.conversation.id, dm2.data.conversation.id);
    const dmId = dm1.data.conversation.id;

    // 6. Group creation + add/remove member
    const grp = await apiJson(baseUrl, '/api/conversations/group', {
      method: 'POST',
      token: t1,
      body: { name: 'Team Cà Phê', memberIds: [r2.data.user.id] },
    });
    assert.equal(grp.status, 201);
    const grpId = grp.data.conversation.id;
    assert.equal(grp.data.conversation.members.length, 2);

    const addMem = await apiJson(baseUrl, `/api/conversations/${grpId}/members`, {
      method: 'POST',
      token: t1,
      body: { memberIds: [r3.data.user.id] },
    });
    assert.equal(addMem.status, 200);
    assert.equal(addMem.data.conversation.members.length, 3);

    // 7. File upload
    const form = new FormData();
    form.append('file', new Blob(['hello world'], { type: 'text/plain' }), 'ghi-chu.txt');
    const upRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: form,
    });
    assert.equal(upRes.status, 201);
    const upData = await upRes.json();
    assert.equal(upData.msgType, 'file');
    const dlRes = await fetch(`${baseUrl}${upData.url}`);
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await dlRes.text(), 'hello world');

    // Also verify SVG uploads are forced to attachment to avoid stored XSS
    const svgForm = new FormData();
    svgForm.append('file', new Blob(['<svg></svg>'], { type: 'image/svg+xml' }), 'xss.svg');
    const svgUp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: svgForm,
    });
    const svgData = await svgUp.json();
    assert.equal(svgData.msgType, 'file');
    const svgDl = await fetch(`${baseUrl}${svgData.url}`);
    assert.equal(svgDl.headers.get('content-disposition'), 'attachment');

    // 8. Real-time sockets & messaging
    const s1 = await connectSocket(baseUrl, t1);
    const s2 = await connectSocket(baseUrl, t2);
    const s3 = await connectSocket(baseUrl, t3);
    sockets.push(s1, s2, s3);

    const msgPromise = waitForEvent(s2, 'message:new', 4000, (m) => m.content === 'Chào Bob nhé!');
    const sendAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'text', content: 'Chào Bob nhé!' }, resolve)
    );
    assert.equal(sendAck.ok, true);
    const recvMsg = await msgPromise;
    assert.equal(recvMsg.sender.displayName, 'Alice');

    // Typing
    const typingPromise = waitForEvent(s2, 'typing:update', 4000, (t) => t.conversationId === dmId && t.isTyping);
    s1.emit('typing:start', { conversationId: dmId });
    const typingEv = await typingPromise;
    assert.equal(typingEv.userId, r1.data.user.id);

    // Reply + Reaction
    const replyAck = await new Promise((resolve) =>
      s2.emit(
        'message:send',
        { conversationId: dmId, msgType: 'text', content: 'Chào Alice!', replyToId: recvMsg.id },
        resolve
      )
    );
    assert.equal(replyAck.ok, true);
    assert.equal(replyAck.message.replyTo.id, recvMsg.id);

    const reactPromise = waitForEvent(s1, 'message:reactions', 4000, (r) => r.messageId === recvMsg.id);
    s2.emit('message:react', { messageId: recvMsg.id, emoji: '❤️' });
    const reactEv = await reactPromise;
    assert.equal(reactEv.reactions[0].emoji, '❤️');
    assert.equal(reactEv.reactions[0].count, 1);

    // Unread check & read receipt
    const bobConvsBefore = await apiJson(baseUrl, '/api/conversations', { token: t2 });
    const bobDmBefore = bobConvsBefore.data.conversations.find((c) => c.id === dmId);
    assert.ok(bobDmBefore.unreadCount >= 0);

    // Delete message (recalled messages must leave zero trace)
    const delPromise = waitForEvent(s2, 'message:deleted', 4000, (d) => d.messageId === recvMsg.id);
    const delAck = await new Promise((resolve) =>
      s1.emit('message:delete', { messageId: recvMsg.id }, resolve)
    );
    assert.equal(delAck.ok, true);
    await delPromise;

    const afterDelMsgs = await apiJson(baseUrl, `/api/conversations/${dmId}/messages`, { token: t2 });
    assert.ok(!afterDelMsgs.data.messages.some((m) => m.id === recvMsg.id));

    // Replying to a message then recalling the parent leaves reply intact with replyTo === null
    const parentAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'text', content: 'Tin gốc sẽ thu hồi' }, resolve)
    );
    assert.equal(parentAck.ok, true);
    const recallReplyAck = await new Promise((resolve) =>
      s2.emit(
        'message:send',
        { conversationId: dmId, msgType: 'text', content: 'Trả lời tin gốc', replyToId: parentAck.message.id },
        resolve
      )
    );
    assert.equal(recallReplyAck.ok, true);
    assert.equal(recallReplyAck.message.replyTo.id, parentAck.message.id);

    const parentDelP = waitForEvent(s2, 'message:deleted', 4000, (d) => d.messageId === parentAck.message.id);
    const parentDelAck = await new Promise((resolve) =>
      s1.emit('message:delete', { messageId: parentAck.message.id }, resolve)
    );
    assert.equal(parentDelAck.ok, true);
    await parentDelP;

    const afterParentDel = await apiJson(baseUrl, `/api/conversations/${dmId}/messages`, { token: t2 });
    assert.ok(!afterParentDel.data.messages.some((m) => m.id === parentAck.message.id));
    const replyAfterDel = afterParentDel.data.messages.find((m) => m.id === recallReplyAck.message.id);
    assert.ok(replyAfterDel);
    assert.equal(replyAfterDel.replyTo, null);

    // Recalling the latest message must not leave a "đã bị thu hồi" stub in lastMessage
    const lastAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'text', content: 'Tin mới nhất sắp thu hồi' }, resolve)
    );
    assert.equal(lastAck.ok, true);
    const lastDelP = waitForEvent(s2, 'message:deleted', 4000, (d) => d.messageId === lastAck.message.id);
    await new Promise((resolve) => s1.emit('message:delete', { messageId: lastAck.message.id }, resolve));
    await lastDelP;
    const convsAfterLastDel = await apiJson(baseUrl, '/api/conversations', { token: t2 });
    const dmAfterLastDel = convsAfterLastDel.data.conversations.find((c) => c.id === dmId);
    assert.ok(dmAfterLastDel.lastMessage);
    assert.equal(dmAfterLastDel.lastMessage.id, recallReplyAck.message.id);
    assert.equal(dmAfterLastDel.lastMessage.isDeleted, false);

    // 9. 1-1 Call signaling
    const incDmPromise = waitForEvent(s2, 'call:incoming', 4000, (c) => c.conversationId === dmId);
    const startDmCall = await new Promise((resolve) =>
      s1.emit('call:start', { conversationId: dmId, callType: 'video' }, resolve)
    );
    assert.equal(startDmCall.ok, true);
    assert.equal(startDmCall.isNew, true);
    const incDm = await incDmPromise;
    assert.equal(incDm.callType, 'video');

    const peerJoinedPromise = waitForEvent(s1, 'call:peer-joined', 4000, (p) => p.conversationId === dmId);
    const joinDmCall = await new Promise((resolve) =>
      s2.emit('call:join', { conversationId: dmId }, resolve)
    );
    assert.equal(joinDmCall.ok, true);
    assert.equal(joinDmCall.existingPeers.length, 1);
    await peerJoinedPromise;

    // Relay offer / answer / ICE
    const offerPromise = waitForEvent(s1, 'call:offer', 4000);
    s2.emit('call:offer', { conversationId: dmId, targetSocketId: s1.id, offer: { type: 'offer', sdp: 'fake-offer' } });
    const gotOffer = await offerPromise;
    assert.equal(gotOffer.fromSocketId, s2.id);

    const ansPromise = waitForEvent(s2, 'call:answer', 4000);
    s1.emit('call:answer', { conversationId: dmId, targetSocketId: s2.id, answer: { type: 'answer', sdp: 'fake-answer' } });
    const gotAns = await ansPromise;
    assert.equal(gotAns.fromSocketId, s1.id);

    const icePromise = waitForEvent(s1, 'call:ice-candidate', 4000);
    s2.emit('call:ice-candidate', { conversationId: dmId, targetSocketId: s1.id, candidate: { candidate: 'fake-ice' } });
    const gotIce = await icePromise;
    assert.equal(gotIce.candidate.candidate, 'fake-ice');

    // Leaving DM call ends it for both
    const dmEndedPromise = waitForEvent(s1, 'call:ended', 4000, (e) => e.conversationId === dmId);
    s2.emit('call:leave', { conversationId: dmId });
    await dmEndedPromise;

    // 10. Group Call signaling (3 users: 1 leaves, call stays active for remaining 2)
    const startGrp = await new Promise((resolve) =>
      s1.emit('call:start', { conversationId: grpId, callType: 'audio' }, resolve)
    );
    assert.equal(startGrp.ok, true);

    const joinGrp2 = await new Promise((resolve) => s2.emit('call:join', { conversationId: grpId }, resolve));
    assert.equal(joinGrp2.existingPeers.length, 1);
    const joinGrp3 = await new Promise((resolve) => s3.emit('call:join', { conversationId: grpId }, resolve));
    assert.equal(joinGrp3.existingPeers.length, 2);

    const peerLeftGrp = waitForEvent(s1, 'call:peer-left', 4000, (p) => p.conversationId === grpId && p.socketId === s3.id);
    s3.emit('call:leave', { conversationId: grpId });
    await peerLeftGrp;

    // Verify call is still active with 2 members
    const stateRes = await apiJson(baseUrl, '/api/conversations', { token: t1 });
    const grpState = stateRes.data.conversations.find((c) => c.id === grpId);
    assert.ok(grpState.activeCall, 'Group call should remain active after 1 of 3 leaves');
    assert.equal(grpState.activeCall.participants.length, 2);

    const grpEndedPromise = waitForEvent(s2, 'call:ended', 4000, (e) => e.conversationId === grpId);
    s1.emit('call:leave', { conversationId: grpId });
    s2.emit('call:leave', { conversationId: grpId });
    await grpEndedPromise;

    // Remove member check
    const removeRes = await apiJson(baseUrl, `/api/conversations/${grpId}/members/${r3.data.user.id}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(removeRes.status, 200);

    // ========== NEW GROUP 2 & 3 TESTS ==========
    // 10b. Avatar URL update & Nickname update
    const profRes = await apiJson(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: t1,
      body: { avatarUrl: upData.url },
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.user.avatarUrl, upData.url);

    const nickRes = await apiJson(baseUrl, `/api/conversations/${dmId}/nicknames`, {
      method: 'PATCH',
      token: t1,
      body: { targetUserId: r2.data.user.id, nickname: 'Bob Đại Ca' },
    });
    assert.equal(nickRes.status, 200);
    assert.equal(nickRes.data.conversation.otherUser.nickname, 'Bob Đại Ca');

    // 10c. Voice (audio) upload + inline serving
    const audioForm = new FormData();
    audioForm.append('file', new Blob(['fake-audio-bytes'], { type: 'audio/webm' }), 'voice.webm');
    const audioUp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: audioForm,
    });
    assert.equal(audioUp.status, 201);
    const audioData = await audioUp.json();
    assert.equal(audioData.msgType, 'audio');
    const audioDl = await fetch(`${baseUrl}${audioData.url}`);
    assert.equal(audioDl.status, 200);
    assert.equal(audioDl.headers.get('content-disposition'), null);

    // HTTP Range partial content (for <audio> seeking from stored_files)
    const rangeDl = await fetch(`${baseUrl}${audioData.url}`, {
      headers: { Range: 'bytes=0-3' },
    });
    assert.equal(rangeDl.status, 206);
    assert.equal(await rangeDl.text(), 'fake');

    // Send audio & sticker messages
    const audioMsgAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'audio', fileUrl: audioData.url, fileName: audioData.fileName, fileSize: audioData.fileSize }, resolve)
    );
    assert.equal(audioMsgAck.ok, true);
    assert.equal(audioMsgAck.message.msgType, 'audio');

    const stickerAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'sticker', content: 'cafe' }, resolve)
    );
    assert.equal(stickerAck.ok, true);
    assert.equal(stickerAck.message.msgType, 'sticker');

    // 10d. Edit message (sender OK, non-sender rejected) & Pin/Unpin
    const textAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'text', content: 'Bản nháp cũ' }, resolve)
    );
    assert.equal(textAck.ok, true);

    const badEditAck = await new Promise((resolve) =>
      s2.emit('message:edit', { messageId: textAck.message.id, content: 'Sửa lén' }, resolve)
    );
    assert.equal(badEditAck.ok, false);

    const editEventP = waitForEvent(s2, 'message:edited', 4000, (e) => e.message.id === textAck.message.id);
    const goodEditAck = await new Promise((resolve) =>
      s1.emit('message:edit', { messageId: textAck.message.id, content: 'Nội dung đã sửa!' }, resolve)
    );
    assert.equal(goodEditAck.ok, true);
    assert.ok(goodEditAck.message.editedAt);
    const editEv = await editEventP;
    assert.equal(editEv.message.content, 'Nội dung đã sửa!');

    const pinEventP = waitForEvent(s2, 'message:pinned', 4000, (e) => e.messageId === textAck.message.id && e.isPinned === true);
    const pinAck = await new Promise((resolve) => s1.emit('message:pin', { messageId: textAck.message.id }, resolve));
    assert.equal(pinAck.ok, true);
    assert.equal(pinAck.isPinned, true);
    const pinEv = await pinEventP;
    assert.equal(pinEv.pinnedMessages.length, 1);

    const unpinAck = await new Promise((resolve) => s2.emit('message:pin', { messageId: textAck.message.id }, resolve));
    assert.equal(unpinAck.ok, true);
    assert.equal(unpinAck.isPinned, false);

    // 10e. Seen broadcast
    const seenP = waitForEvent(s1, 'conversation:seen', 4000, (e) => e.conversationId === dmId && e.userId === r2.data.user.id);
    s2.emit('conversation:read', { conversationId: dmId, lastMessageId: textAck.message.id });
    const seenEv = await seenP;
    assert.equal(seenEv.lastReadMessageId, textAck.message.id);

    // 10f. Poll creation & single-choice / multi-choice voting
    const pollAck = await new Promise((resolve) =>
      s1.emit('poll:create', { conversationId: dmId, question: 'Tối nay ăn gì?', options: ['Lẩu', 'Nướng', 'Phở'], allowMultiple: false }, resolve)
    );
    assert.equal(pollAck.ok, true);
    const pollId = pollAck.message.poll.id;

    const vote1P = waitForEvent(s1, 'poll:updated', 4000, (e) => e.poll.id === pollId && e.poll.options[0].count === 1);
    const vote1 = await new Promise((resolve) => s2.emit('poll:vote', { pollId, optionIndex: 0 }, resolve));
    assert.equal(vote1.ok, true);
    await vote1P;

    // Switching vote in single-choice poll removes previous vote
    const vote2 = await new Promise((resolve) => s2.emit('poll:vote', { pollId, optionIndex: 1 }, resolve));
    assert.equal(vote2.ok, true);
    assert.equal(vote2.poll.options[0].count, 0);
    assert.equal(vote2.poll.options[1].count, 1);

    const multiPoll = await new Promise((resolve) =>
      s1.emit('poll:create', { conversationId: dmId, question: 'Chọn đồ uống?', options: ['Cà phê', 'Trà sữa'], allowMultiple: true }, resolve)
    );
    assert.equal(multiPoll.ok, true);
    const mpId = multiPoll.message.poll.id;
    await new Promise((resolve) => s1.emit('poll:vote', { pollId: mpId, optionIndex: 0 }, resolve));
    const mv2 = await new Promise((resolve) => s1.emit('poll:vote', { pollId: mpId, optionIndex: 1 }, resolve));
    assert.equal(mv2.poll.options[0].count, 1);
    assert.equal(mv2.poll.options[1].count, 1);
    assert.equal(mv2.poll.totalVotes, 2);

    // 10g. Watch Together & Music Playlist Queue
    const watchEvP = waitForEvent(s2, 'watch:state', 4000, (e) => e.conversationId === dmId && e.watch?.videoId === 'dQw4w9WgXcQ');
    const watchSet = await new Promise((resolve) =>
      s1.emit('watch:set-video', { conversationId: dmId, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, resolve)
    );
    assert.equal(watchSet.ok, true);
    await watchEvP;

    const watchSyncP = waitForEvent(s2, 'watch:state', 4000, (e) => e.conversationId === dmId && e.watch?.isPlaying === false);
    s1.emit('watch:sync', { conversationId: dmId, isPlaying: false, currentTime: 42 });
    const watchSynced = await watchSyncP;
    assert.equal(Math.floor(watchSynced.watch.currentTime), 42);

    // Enqueue 2 tracks while 1st is playing
    const qAdd1 = await new Promise((resolve) =>
      s2.emit('watch:queue-add', { conversationId: dmId, url: 'https://youtu.be/9bZkp7q19f0', title: 'Track Two' }, resolve)
    );
    assert.equal(qAdd1.ok, true);
    assert.equal(qAdd1.autoStarted, false);
    assert.equal(qAdd1.watch.queue.length, 1);
    const qItem1Id = qAdd1.item.id;

    const qAdd2 = await new Promise((resolve) =>
      s1.emit('watch:queue-add', { conversationId: dmId, url: 'https://www.youtube.com/watch?v=3JZ_D3ELwOQ', title: 'Track Three' }, resolve)
    );
    assert.equal(qAdd2.ok, true);
    assert.equal(qAdd2.watch.queue.length, 2);
    const qItem2Id = qAdd2.item.id;

    // Non-member rejected on queue-add
    const badQueueAdd = await new Promise((resolve) =>
      s3.emit('watch:queue-add', { conversationId: dmId, url: 'https://youtu.be/kJQP7kiw5Fk' }, resolve)
    );
    assert.equal(badQueueAdd.ok, false);

    // Loop mode -> queue, then advance -> Track Two plays & old track wraps to back
    const loopAck = await new Promise((resolve) =>
      s1.emit('watch:loop', { conversationId: dmId, loopMode: 'queue' }, resolve)
    );
    assert.equal(loopAck.ok, true);
    assert.equal(loopAck.watch.loopMode, 'queue');

    const nextAck = await new Promise((resolve) =>
      s1.emit('watch:next', { conversationId: dmId, expectedVideoId: 'dQw4w9WgXcQ', fromEnded: true }, resolve)
    );
    assert.equal(nextAck.ok, true);
    assert.equal(nextAck.watch.videoId, '9bZkp7q19f0');
    assert.equal(nextAck.watch.queue.length, 2);
    assert.equal(nextAck.watch.queue[1].videoId, 'dQw4w9WgXcQ');

    // Duplicate fromEnded with stale expectedVideoId must be ignored
    const dupNext = await new Promise((resolve) =>
      s2.emit('watch:next', { conversationId: dmId, expectedVideoId: 'dQw4w9WgXcQ', fromEnded: true }, resolve)
    );
    assert.equal(dupNext.ok, true);
    assert.equal(dupNext.ignored, true);
    assert.equal(dupNext.watch.videoId, '9bZkp7q19f0');

    // Play specific item from queue (Track Three)
    const playItemAck = await new Promise((resolve) =>
      s2.emit('watch:queue-play', { conversationId: dmId, itemId: qItem2Id }, resolve)
    );
    assert.equal(playItemAck.ok, true);
    assert.equal(playItemAck.watch.videoId, '3JZ_D3ELwOQ');

    // Switch loop to 'one' and verify guard ignores instant fromEnded
    const loopOneAck = await new Promise((resolve) =>
      s1.emit('watch:loop', { conversationId: dmId, loopMode: 'one' }, resolve)
    );
    assert.equal(loopOneAck.watch.loopMode, 'one');
    const instantEnd = await new Promise((resolve) =>
      s1.emit('watch:next', { conversationId: dmId, expectedVideoId: '3JZ_D3ELwOQ', fromEnded: true }, resolve)
    );
    assert.equal(instantEnd.ignored, true);

    // Clear queue & remove flow
    const qAdd3 = await new Promise((resolve) =>
      s1.emit('watch:queue-add', { conversationId: dmId, url: 'https://youtu.be/kJQP7kiw5Fk', title: 'Track Four' }, resolve)
    );
    const qRem = await new Promise((resolve) =>
      s2.emit('watch:queue-remove', { conversationId: dmId, itemId: qAdd3.item.id }, resolve)
    );
    assert.equal(qRem.ok, true);
    assert.ok(!qRem.watch.queue.some((x) => x.id === qAdd3.item.id));
    assert.ok(qItem1Id);

    const qClr = await new Promise((resolve) =>
      s1.emit('watch:queue-clear', { conversationId: dmId }, resolve)
    );
    assert.equal(qClr.ok, true);
    assert.equal(qClr.watch.queue.length, 0);

    const watchStopP = waitForEvent(s2, 'watch:state', 4000, (e) => e.conversationId === dmId && e.watch === null);
    s1.emit('watch:stop', { conversationId: dmId });
    await watchStopP;

    // Queue-add when idle auto-starts playback
    const autoQ = await new Promise((resolve) =>
      s2.emit('watch:queue-add', { conversationId: dmId, url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Auto Track' }, resolve)
    );
    assert.equal(autoQ.ok, true);
    assert.equal(autoQ.autoStarted, true);
    assert.equal(autoQ.watch.videoId, 'dQw4w9WgXcQ');
    s1.emit('watch:stop', { conversationId: dmId });

    // 10g-2. Word Chain (Nối Từ) + Real Vietnamese Dictionary Validation
    assert.ok(getDictStats().totalWords > 20000, 'Vietnamese dictionary should contain > 20,000 word pairs');

    // Gibberish starter rejected
    const badStarter = await new Promise((resolve) =>
      s1.emit('wordchain:start', { conversationId: dmId, turnSeconds: 2, startWord: 'abc xyz' }, resolve)
    );
    assert.equal(badStarter.ok, false);
    assert.ok(badStarter.error.includes('từ điển'));

    const wcStart = await new Promise((resolve) =>
      s1.emit('wordchain:start', { conversationId: dmId, turnSeconds: 2, startWord: 'hoa hồng' }, resolve)
    );
    assert.equal(wcStart.ok, true);
    assert.equal(wcStart.game.currentWord, 'hoa hồng');
    assert.equal(wcStart.game.nextSyllable, 'hồng');
    assert.ok(wcStart.game.dictWordCount > 20000);
    assert.ok(wcStart.game.availableNextCount > 0);

    // Reroll works before any word is chained
    const wcReroll = await new Promise((resolve) =>
      s1.emit('wordchain:reroll', { conversationId: dmId }, resolve)
    );
    assert.equal(wcReroll.ok, true);
    assert.notEqual(wcReroll.game.currentWord, 'hoa hồng');

    // Reset with known starter for deterministic checks
    const wcStart2 = await new Promise((resolve) =>
      s1.emit('wordchain:start', { conversationId: dmId, turnSeconds: 2, startWord: 'cà phê' }, resolve)
    );
    assert.equal(wcStart2.ok, true);

    // Invalid syllable count, duplicate syllable, wrong starting syllable, non-member rejected
    assert.equal((await new Promise((r) => s1.emit('wordchain:submit', { conversationId: dmId, word: 'phê' }, r))).ok, false);
    assert.equal((await new Promise((r) => s1.emit('wordchain:submit', { conversationId: dmId, word: 'phê phê' }, r))).ok, false);
    assert.equal((await new Promise((r) => s1.emit('wordchain:submit', { conversationId: dmId, word: 'hoa sen' }, r))).ok, false);
    assert.equal((await new Promise((r) => s3.emit('wordchain:submit', { conversationId: dmId, word: 'phê pha' }, r))).ok, false);

    // Gibberish / non-existent 2-syllable words rejected by dictionary
    for (const fakeWord of ['phê asdfgh', 'phê zzz', 'phê bàn']) {
      const fakeRes = await new Promise((r) => s1.emit('wordchain:submit', { conversationId: dmId, word: fakeWord }, r));
      assert.equal(fakeRes.ok, false, `Expected "${fakeWord}" to be rejected`);
      assert.ok(fakeRes.error.includes('từ điển'), `Expected dictionary error for "${fakeWord}", got: ${fakeRes.error}`);
    }

    // Valid NFC word accepted; consecutive turn by same user rejected
    const wcOk1 = await new Promise((r) => s1.emit('wordchain:submit', { conversationId: dmId, word: 'phê bình'.normalize('NFD') }, r));
    assert.equal(wcOk1.ok, true);
    assert.equal(wcOk1.game.currentWord, 'phê bình');
    assert.equal(wcOk1.game.nextSyllable, 'bình');

    const wcConsec = await new Promise((r) => s1.emit('wordchain:submit', { conversationId: dmId, word: 'bình minh' }, r));
    assert.equal(wcConsec.ok, false);

    // Duplicate word rejected
    const wcDup = await new Promise((r) => s2.emit('wordchain:submit', { conversationId: dmId, word: 'cà phê' }, r));
    assert.equal(wcDup.ok, false);

    // Bob chains -> then wait for 2s timeout -> Bob wins with +3 bonus (total 4)
    const wcTimeoutP = waitForEvent(s1, 'wordchain:state', 4500, (e) => e.conversationId === dmId && e.game?.status === 'finished');
    const wcOk2 = await new Promise((r) => s2.emit('wordchain:submit', { conversationId: dmId, word: 'bình minh' }, r));
    assert.equal(wcOk2.ok, true);
    const wcTimedOut = await wcTimeoutP;
    assert.equal(wcTimedOut.game.winner.id, r2.data.user.id);
    const bobWcEntry = wcTimedOut.game.leaderboard.find((x) => x.user.id === r2.data.user.id);
    assert.equal(bobWcEntry.score, 4);
    s1.emit('wordchain:close', { conversationId: dmId });

    // 10g-3. Quick Trivia Quiz (Đố Vui Nhanh)
    const qzStart = await new Promise((resolve) =>
      s1.emit('quiz:start', { conversationId: dmId, category: 'science', totalQuestions: 2, questionSeconds: 2 }, resolve)
    );
    assert.equal(qzStart.ok, true);
    assert.equal(qzStart.game.status, 'question');
    assert.equal(qzStart.game.totalQuestions, 2);
    // CRITICAL: correctIndex & explanation must NOT leak during 'question'
    assert.equal(qzStart.game.currentQuestion.correctIndex, undefined);
    assert.equal(qzStart.game.currentQuestion.explanation, undefined);

    // Answer & duplicate answer rejection
    const qzAns1 = await new Promise((r) => s1.emit('quiz:answer', { conversationId: dmId, optionIndex: 1 }, r));
    assert.equal(qzAns1.ok, true);
    assert.equal(qzAns1.game.answeredCount, 1);
    const qzDup = await new Promise((r) => s1.emit('quiz:answer', { conversationId: dmId, optionIndex: 0 }, r));
    assert.equal(qzDup.ok, false);
    const qzNonMem = await new Promise((r) => s3.emit('quiz:answer', { conversationId: dmId, optionIndex: 0 }, r));
    assert.equal(qzNonMem.ok, false);

    // Early reveal exposes correctIndex & explanation
    const qzRev = await new Promise((r) => s1.emit('quiz:next', { conversationId: dmId }, r));
    assert.equal(qzRev.ok, true);
    assert.equal(qzRev.game.status, 'reveal');
    assert.equal(typeof qzRev.game.currentQuestion.correctIndex, 'number');
    assert.ok(qzRev.game.currentQuestion.explanation);

    // Advance to Q2, then reveal, then finish -> podium & system message
    const qzQ2 = await new Promise((r) => s1.emit('quiz:next', { conversationId: dmId }, r));
    assert.equal(qzQ2.game.status, 'question');
    assert.equal(qzQ2.game.currentIndex, 1);
    assert.equal(qzQ2.game.currentQuestion.correctIndex, undefined);

    await new Promise((r) => s2.emit('quiz:answer', { conversationId: dmId, optionIndex: 2 }, r));
    await new Promise((r) => s1.emit('quiz:next', { conversationId: dmId }, r)); // reveal Q2

    const qzSysP = waitForEvent(s2, 'message:new', 4000, (m) => m.conversationId === dmId && m.content.includes('Đố Vui kết thúc'));
    const qzFin = await new Promise((r) => s1.emit('quiz:next', { conversationId: dmId }, r)); // finish
    assert.equal(qzFin.ok, true);
    assert.equal(qzFin.game.status, 'finished');
    await qzSysP;
    s1.emit('quiz:close', { conversationId: dmId });

    // 10h. Cờ Caro 15x15 (5-in-a-row win + reset)
    const caroStart = await new Promise((resolve) => s1.emit('caro:start', { conversationId: dmId }, resolve));
    assert.equal(caroStart.ok, true);
    assert.equal(caroStart.game.status, 'waiting');

    const caroJoin = await new Promise((resolve) => s2.emit('caro:join', { conversationId: dmId }, resolve));
    assert.equal(caroJoin.ok, true);
    assert.equal(caroJoin.game.status, 'playing');

    // Out-of-turn move rejected
    const badMove = await new Promise((resolve) => s2.emit('caro:move', { conversationId: dmId, row: 7, col: 7 }, resolve));
    assert.equal(badMove.ok, false);

    // X wins horizontally (row 7, cols 3..7)
    for (let i = 0; i < 4; i += 1) {
      assert.equal((await new Promise((res) => s1.emit('caro:move', { conversationId: dmId, row: 7, col: 3 + i }, res))).ok, true);
      assert.equal((await new Promise((res) => s2.emit('caro:move', { conversationId: dmId, row: 8, col: 3 + i }, res))).ok, true);
    }
    const winMove = await new Promise((res) => s1.emit('caro:move', { conversationId: dmId, row: 7, col: 7 }, res));
    assert.equal(winMove.ok, true);
    assert.equal(winMove.finished, true);
    assert.equal(winMove.game.winner, 'X');
    assert.equal(winMove.game.scores.X, 1);

    const resetCaro = await new Promise((res) => s1.emit('caro:reset', { conversationId: dmId }, res));
    assert.equal(resetCaro.ok, true);
    assert.equal(resetCaro.game.status, 'playing');
    assert.equal(resetCaro.game.scores.O, 1); // X/O swapped!
    s1.emit('caro:close', { conversationId: dmId });

    // 10i. Whiteboard sync + clear
    await new Promise((res) => s1.emit('draw:open', { conversationId: dmId }, res));
    const drawEvP = waitForEvent(s2, 'draw:strokes', 4000, (e) => e.conversationId === dmId && e.strokes.length === 1);
    s1.emit('draw:stroke', { conversationId: dmId, strokes: [{ x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.4, color: '#0F766E', size: 4, eraser: false }] });
    await drawEvP;

    const actLate = await new Promise((res) => s2.emit('activity:get', { conversationId: dmId }, res));
    assert.equal(actLate.board.active, true);
    assert.equal(actLate.board.strokes.length, 1);

    const clearedP = waitForEvent(s2, 'draw:cleared', 4000, (e) => e.conversationId === dmId);
    s1.emit('draw:clear', { conversationId: dmId });
    await clearedP;
    s1.emit('draw:close', { conversationId: dmId });

    // 10i-2. Cờ Vua (Chess) — start, join, validation, Fool's Mate, reset swap, resign, close
    const chessStart = await new Promise((res) => s1.emit('chess:start', { conversationId: dmId, solo: false }, res));
    assert.equal(chessStart.ok, true);
    assert.equal(chessStart.game.status, 'waiting');
    assert.equal(chessStart.game.turn, 'w');

    // Non-member cannot join
    const badChessJoin = await new Promise((res) => s3.emit('chess:join', { conversationId: dmId }, res));
    assert.equal(badChessJoin.ok, false);

    const chessJoin = await new Promise((res) => s2.emit('chess:join', { conversationId: dmId }, res));
    assert.equal(chessJoin.ok, true);
    assert.equal(chessJoin.game.status, 'playing');

    // Out-of-turn & illegal moves rejected
    assert.equal((await new Promise((res) => s2.emit('chess:move', { conversationId: dmId, from: 'e7', to: 'e5' }, res))).ok, false);
    assert.equal((await new Promise((res) => s1.emit('chess:move', { conversationId: dmId, from: 'e2', to: 'e5' }, res))).ok, false);

    // Fool's Mate: 1. f3 e5 2. g4 Qh4#
    assert.equal((await new Promise((res) => s1.emit('chess:move', { conversationId: dmId, from: 'f2', to: 'f3' }, res))).ok, true);
    assert.equal((await new Promise((res) => s2.emit('chess:move', { conversationId: dmId, from: 'e7', to: 'e5' }, res))).ok, true);
    assert.equal((await new Promise((res) => s1.emit('chess:move', { conversationId: dmId, from: 'g2', to: 'g4' }, res))).ok, true);
    const mateSysP = waitForEvent(s1, 'message:new', 4000, (m) => m.conversationId === dmId && m.content.includes('Chiếu hết'));
    const mateMove = await new Promise((res) => s2.emit('chess:move', { conversationId: dmId, from: 'd8', to: 'h4' }, res));
    assert.equal(mateMove.ok, true);
    assert.equal(mateMove.finished, true);
    assert.equal(mateMove.game.endReason, 'checkmate');
    assert.equal(mateMove.game.winner, 'b');
    assert.equal(mateMove.game.scores.b, 1);
    await mateSysP;

    // Reset swaps White/Black and scores
    const chessReset = await new Promise((res) => s1.emit('chess:reset', { conversationId: dmId }, res));
    assert.equal(chessReset.ok, true);
    assert.equal(chessReset.game.status, 'playing');
    assert.equal(chessReset.game.white.id, r2.data.user.id);
    assert.equal(chessReset.game.black.id, r1.data.user.id);
    assert.equal(chessReset.game.scores.w, 1);
    assert.equal(chessReset.game.scores.b, 0);

    // Resign awards win to opponent (Alice = Black now)
    const resignAck = await new Promise((res) => s2.emit('chess:resign', { conversationId: dmId }, res));
    assert.equal(resignAck.ok, true);
    assert.equal(resignAck.game.endReason, 'resign');
    assert.equal(resignAck.game.winner, 'b');
    assert.equal(resignAck.game.scores.b, 1);

    const chessClosedP = waitForEvent(s2, 'chess:state', 4000, (e) => e.conversationId === dmId && e.game === null);
    s1.emit('chess:close', { conversationId: dmId });
    await chessClosedP;

    // 10j. Screenshot / Capture alert detection, throttling, and membership check
    const secAlertP = waitForEvent(s2, 'security:alert', 4000, (e) => e.conversationId === dmId && e.action === 'screenshot');
    const secMsgP = waitForEvent(s2, 'message:new', 4000, (m) => m.conversationId === dmId && m.content.startsWith('📸'));
    const capAck1 = await new Promise((res) =>
      s1.emit('security:capture-alert', { conversationId: dmId, action: 'screenshot' }, res)
    );
    assert.equal(capAck1.ok, true);
    assert.equal(capAck1.throttled, false);
    const secAlert = await secAlertP;
    const secMsg = await secMsgP;
    assert.ok(secAlert.text.includes('Alice'));
    assert.ok(secMsg.content.includes('chụp màn hình'));

    // Immediate duplicate should be throttled
    const capAck2 = await new Promise((res) =>
      s1.emit('security:capture-alert', { conversationId: dmId, action: 'screenshot' }, res)
    );
    assert.equal(capAck2.ok, true);
    assert.equal(capAck2.throttled, true);

    // Non-member (charlie) rejected on Alice-Bob DM
    const badCapAck = await new Promise((res) =>
      s3.emit('security:capture-alert', { conversationId: dmId, action: 'print' }, res)
    );
    assert.equal(badCapAck.ok, false);

    // 10k. Room Theme & Wallpaper
    const themeNonMember = await apiJson(baseUrl, `/api/conversations/${dmId}/theme`, {
      method: 'PATCH',
      token: t3,
      body: { themeId: 'ocean' },
    });
    assert.equal(themeNonMember.status, 403);

    const badTheme = await apiJson(baseUrl, `/api/conversations/${dmId}/theme`, {
      method: 'PATCH',
      token: t1,
      body: { themeId: 'invalid-theme' },
    });
    assert.equal(badTheme.status, 400);

    const badWallpaper = await apiJson(baseUrl, `/api/conversations/${dmId}/theme`, {
      method: 'PATCH',
      token: t1,
      body: { wallpaperUrl: 'javascript:alert(1)' },
    });
    assert.equal(badWallpaper.status, 400);

    const convUpdatedP = waitForEvent(
      s2,
      'conversation:updated',
      4000,
      (c) => c.id === dmId && c.themeId === 'terracotta' && c.wallpaperUrl === 'pattern:cafe'
    );
    const themeOk = await apiJson(baseUrl, `/api/conversations/${dmId}/theme`, {
      method: 'PATCH',
      token: t1,
      body: { themeId: 'terracotta', wallpaperUrl: 'pattern:cafe' },
    });
    assert.equal(themeOk.status, 200);
    assert.equal(themeOk.data.conversation.themeId, 'terracotta');
    assert.equal(themeOk.data.conversation.wallpaperUrl, 'pattern:cafe');
    await convUpdatedP;

    const customWpOk = await apiJson(baseUrl, `/api/conversations/${dmId}/theme`, {
      method: 'PATCH',
      token: t2,
      body: { wallpaperUrl: upData.url },
    });
    assert.equal(customWpOk.status, 200);
    assert.equal(customWpOk.data.conversation.wallpaperUrl, upData.url);

    // 10l. Disappearing Messages (TTL = 1s)
    const ttlMsgAck = await new Promise((res) =>
      s1.emit(
        'message:send',
        { conversationId: dmId, msgType: 'text', content: 'Tin nhắn mật tự hủy', ttlSeconds: 1 },
        res
      )
    );
    assert.equal(ttlMsgAck.ok, true);
    assert.equal(ttlMsgAck.message.ttlSeconds, 1);
    assert.ok(ttlMsgAck.message.expiresAt);

    // Cannot pin a disappearing message
    const pinTtlAck = await new Promise((res) =>
      s1.emit('message:pin', { messageId: ttlMsgAck.message.id }, res)
    );
    assert.equal(pinTtlAck.ok, false);

    // Wait for automatic server sweeper to expire & broadcast
    const expiredEv = await waitForEvent(
      s2,
      'message:expired',
      4500,
      (e) => e.conversationId === dmId && e.messageId === ttlMsgAck.message.id
    );
    assert.equal(expiredEv.messageId, ttlMsgAck.message.id);

    // Confirm wiped in DB via REST reload
    const afterExp = await apiJson(baseUrl, `/api/conversations/${dmId}/messages`, { token: t2 });
    const wipedMsg = afterExp.data.messages.find((m) => m.id === ttlMsgAck.message.id);
    assert.ok(wipedMsg);
    assert.equal(wipedMsg.isDeleted, true);
    assert.equal(wipedMsg.isExpired, true);
    assert.equal(wipedMsg.content, '');

    // 10m. Media Gallery (images, files/audio, links, excludes deleted/expired, non-member 403)
    const imgForm = new FormData();
    imgForm.append('file', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'photo.png');
    const imgUp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: imgForm,
    });
    assert.equal(imgUp.status, 201);
    const imgData = await imgUp.json();
    assert.equal(imgData.msgType, 'image');

    await new Promise((res) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'image', content: 'Xem https://example.com/album nhé!', fileUrl: imgData.url, fileName: imgData.fileName, fileSize: imgData.fileSize }, res)
    );
    await new Promise((res) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'file', fileUrl: upData.url, fileName: upData.fileName, fileSize: upData.fileSize }, res)
    );

    const mediaNonMem = await apiJson(baseUrl, `/api/conversations/${dmId}/media`, { token: t3 });
    assert.equal(mediaNonMem.status, 403);

    const mediaRes = await apiJson(baseUrl, `/api/conversations/${dmId}/media`, { token: t1 });
    assert.equal(mediaRes.status, 200);
    assert.ok(mediaRes.data.images.some((i) => i.url === imgData.url));
    assert.ok(mediaRes.data.files.some((f) => f.url === upData.url));
    assert.ok(mediaRes.data.files.some((f) => f.msgType === 'audio'));
    assert.ok(mediaRes.data.links.some((l) => l.url === 'https://example.com/album' && l.host === 'example.com'));
    // Expired message must not appear in gallery
    assert.ok(!mediaRes.data.links.some((l) => l.messageId === ttlMsgAck.message.id));

    // Recalling a dedicated image removes it immediately from gallery & stored_files; a subsequent new image appears cleanly
    const recallImgForm1 = new FormData();
    recallImgForm1.append('file', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1])], { type: 'image/png' }), 'recall1.png');
    const recallImgUp1 = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: recallImgForm1,
    });
    assert.equal(recallImgUp1.status, 201);
    const recallImgData1 = await recallImgUp1.json();
    const recallImgMsg1 = await new Promise((res) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'image', content: '', fileUrl: recallImgData1.url, fileName: recallImgData1.fileName, fileSize: recallImgData1.fileSize }, res)
    );
    assert.equal(recallImgMsg1.ok, true);
    const mediaWithRecall1 = await apiJson(baseUrl, `/api/conversations/${dmId}/media`, { token: t1 });
    assert.ok(mediaWithRecall1.data.images.some((i) => i.messageId === recallImgMsg1.message.id));

    const recallImgDelEv = waitForEvent(s2, 'message:deleted', 4000, (d) => d.messageId === recallImgMsg1.message.id);
    const recallImgDelAck = await new Promise((res) =>
      s1.emit('message:delete', { messageId: recallImgMsg1.message.id }, res)
    );
    assert.equal(recallImgDelAck.ok, true);
    await recallImgDelEv;

    const mediaAfterRecall1 = await apiJson(baseUrl, `/api/conversations/${dmId}/media`, { token: t1 });
    assert.ok(!mediaAfterRecall1.data.images.some((i) => i.messageId === recallImgMsg1.message.id));
    assert.ok(!mediaAfterRecall1.data.images.some((i) => i.url === recallImgData1.url));
    const purgedFetch = await fetch(`${baseUrl}${recallImgData1.url}`);
    assert.equal(purgedFetch.status, 404);

    // Send a second fresh image after recalling the first one
    const recallImgForm2 = new FormData();
    recallImgForm2.append('file', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 2])], { type: 'image/png' }), 'recall2.png');
    const recallImgUp2 = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: recallImgForm2,
    });
    assert.equal(recallImgUp2.status, 201);
    const recallImgData2 = await recallImgUp2.json();
    const recallImgMsg2 = await new Promise((res) =>
      s1.emit('message:send', { conversationId: dmId, msgType: 'image', content: '', fileUrl: recallImgData2.url, fileName: recallImgData2.fileName, fileSize: recallImgData2.fileSize }, res)
    );
    assert.equal(recallImgMsg2.ok, true);
    const mediaAfterImg2 = await apiJson(baseUrl, `/api/conversations/${dmId}/media`, { token: t1 });
    assert.ok(mediaAfterImg2.data.images.some((i) => i.messageId === recallImgMsg2.message.id && i.url === recallImgData2.url));
    assert.ok(!mediaAfterImg2.data.images.some((i) => i.messageId === recallImgMsg1.message.id));
    const img2Fetch = await fetch(`${baseUrl}${recallImgData2.url}`);
    assert.equal(img2Fetch.status, 200);

    // 10n. PWA manifest, service worker & PNG icons
    const manifestRes = await fetch(`${baseUrl}/manifest.json`);
    assert.equal(manifestRes.status, 200);
    const manifestJson = await manifestRes.json();
    assert.equal(manifestJson.short_name, 'Tụ Họp');
    assert.equal(manifestJson.display, 'standalone');
    assert.ok(manifestJson.icons.length >= 2);

    const swRes = await fetch(`${baseUrl}/sw.js`);
    assert.equal(swRes.status, 200);
    assert.ok((await swRes.text()).includes('notificationclick'));

    for (const iconPath of ['/icons/icon-192.png', '/icons/icon-512.png']) {
      const iRes = await fetch(`${baseUrl}${iconPath}`);
      assert.equal(iRes.status, 200);
      const buf = Buffer.from(await iRes.arrayBuffer());
      assert.deepEqual(Array.from(buf.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
    }
    const svgIconRes = await fetch(`${baseUrl}/icons/icon.svg`);
    assert.equal(svgIconRes.status, 200);

    // 10o. Custom Stickers CRUD & Floating Sticker Toss
    const badSticker = await apiJson(baseUrl, '/api/stickers', {
      method: 'POST',
      token: t2,
      body: { label: 'Bad', imageUrl: 'https://evil.com/x.png' },
    });
    assert.equal(badSticker.status, 400);

    const stickerUpdP = waitForEvent(s1, 'stickers:updated', 4000, (e) => e.stickers.some((x) => x.label === 'Meme Test'));
    const createSticker = await apiJson(baseUrl, '/api/stickers', {
      method: 'POST',
      token: t2,
      body: { label: 'Meme Test', imageUrl: imgData.url },
    });
    assert.equal(createSticker.status, 201);
    const createdStickerId = createSticker.data.sticker.id;
    await stickerUpdP;

    const listStickers = await apiJson(baseUrl, '/api/stickers', { token: t1 });
    assert.equal(listStickers.status, 200);
    assert.ok(listStickers.data.stickers.some((x) => x.id === createdStickerId));

    // Send custom sticker message
    const csMsgAck = await new Promise((res) =>
      s2.emit('message:send', {
        conversationId: dmId,
        msgType: 'sticker',
        content: `custom:${createdStickerId}`,
        fileUrl: imgData.url,
        fileName: 'Meme Test',
      }, res)
    );
    assert.equal(csMsgAck.ok, true);
    assert.equal(csMsgAck.message.fileUrl, imgData.url);

    // Floating sticker toss
    const floatP = waitForEvent(s2, 'sticker:float', 4000, (f) => f.conversationId === dmId && f.stickerId === 'quay_len');
    const floatAck = await new Promise((res) =>
      s1.emit('sticker:float', { conversationId: dmId, stickerId: 'quay_len', label: 'Quẩy lên!' }, res)
    );
    assert.equal(floatAck.ok, true);
    const floatEv = await floatP;
    assert.equal(floatEv.senderId, r1.data.user.id);

    // Non-member rejected on sticker:float
    const badFloatAck = await new Promise((res) =>
      s3.emit('sticker:float', { conversationId: dmId, stickerId: 'ok' }, res)
    );
    assert.equal(badFloatAck.ok, false);

    // Non-owner member (charlie) rejected deleting Bob's sticker
    const badDelSticker = await apiJson(baseUrl, `/api/stickers/${createdStickerId}`, {
      method: 'DELETE',
      token: t3,
    });
    assert.equal(badDelSticker.status, 403);

    // Owner (bob) deletes sticker
    const delSticker = await apiJson(baseUrl, `/api/stickers/${createdStickerId}`, {
      method: 'DELETE',
      token: t2,
    });
    assert.equal(delSticker.status, 200);
    assert.ok(!delSticker.data.stickers.some((x) => x.id === createdStickerId));

    // 10p. Go Live Screen / Browser Broadcast signaling
    const streamStateP = waitForEvent(s2, 'stream:state', 4000, (e) => e.conversationId === dmId && e.stream?.title === 'Lướt TikTok');
    const startStreamAck = await new Promise((res) =>
      s1.emit('stream:start', { conversationId: dmId, title: 'Lướt TikTok' }, res)
    );
    assert.equal(startStreamAck.ok, true);
    assert.equal(startStreamAck.stream.title, 'Lướt TikTok');
    await streamStateP;

    // 10p-2. Web Embed (Nhúng trang web chung)
    // Unsafe protocols & non-members must be rejected
    for (const badUrl of [
      'javascript:alert(1)',
      'data:text/html,<h1>x</h1>',
      'file:///etc/passwd',
      'http://example.com',
    ]) {
      const badEmbed = await new Promise((res) =>
        s1.emit('embed:set', { conversationId: dmId, url: badUrl }, res)
      );
      assert.equal(badEmbed.ok, false, `Expected unsafe URL "${badUrl}" to be rejected`);
    }
    const nonMemEmbed = await new Promise((res) =>
      s3.emit('embed:set', { conversationId: dmId, url: 'https://vi.m.wikipedia.org/wiki/Trang_Ch%C3%ADnh' }, res)
    );
    assert.equal(nonMemEmbed.ok, false);

    // Valid https URL broadcasts embed:state
    const embedP = waitForEvent(s2, 'embed:state', 4000, (e) => e.conversationId === dmId && e.embed?.host === 'vi.m.wikipedia.org');
    const embedOk = await new Promise((res) =>
      s1.emit('embed:set', { conversationId: dmId, url: 'https://vi.m.wikipedia.org/wiki/Trang_Ch%C3%ADnh', title: 'Wikipedia VN' }, res)
    );
    assert.equal(embedOk.ok, true);
    await embedP;

    // Raw <iframe> snippet extraction
    const embedIframeAck = await new Promise((res) =>
      s2.emit('embed:set', { conversationId: dmId, url: '<iframe src="https://www.desmos.com/calculator" width="800"></iframe>' }, res)
    );
    assert.equal(embedIframeAck.ok, true);
    assert.equal(embedIframeAck.embed.url, 'https://www.desmos.com/calculator');
    assert.equal(embedIframeAck.embed.history.length, 2);

    // YouTube URL auto-converts to /embed/
    const embedYtAck = await new Promise((res) =>
      s1.emit('embed:set', { conversationId: dmId, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, res)
    );
    assert.equal(embedYtAck.ok, true);
    assert.equal(embedYtAck.embed.url, 'https://www.youtube.com/embed/dQw4w9WgXcQ');
    assert.equal(embedYtAck.embed.history.length, 3);

    const embedStopP = waitForEvent(s2, 'embed:state', 4000, (e) => e.conversationId === dmId && e.embed === null);
    s1.emit('embed:stop', { conversationId: dmId });
    await embedStopP;

    // Non-member rejected
    const badStreamJoin = await new Promise((res) =>
      s3.emit('stream:join', { conversationId: dmId }, res)
    );
    assert.equal(badStreamJoin.ok, false);

    // Viewer joins -> Host notified
    const viewerJoinedP = waitForEvent(s1, 'stream:viewer-joined', 4000, (e) => e.viewerSocketId === s2.id);
    const joinStreamAck = await new Promise((res) =>
      s2.emit('stream:join', { conversationId: dmId }, res)
    );
    assert.equal(joinStreamAck.ok, true);
    assert.equal(joinStreamAck.isHost, false);
    assert.equal(joinStreamAck.stream.viewerCount, 1);
    await viewerJoinedP;

    // Host -> Viewer offer, Viewer -> Host answer, ICE relay
    const sOfferP = waitForEvent(s2, 'stream:offer', 4000);
    s1.emit('stream:offer', { conversationId: dmId, targetSocketId: s2.id, offer: { type: 'offer', sdp: 's-offer' } });
    assert.equal((await sOfferP).fromSocketId, s1.id);

    const sAnsP = waitForEvent(s1, 'stream:answer', 4000);
    s2.emit('stream:answer', { conversationId: dmId, targetSocketId: s1.id, answer: { type: 'answer', sdp: 's-ans' } });
    assert.equal((await sAnsP).fromSocketId, s2.id);

    const sIceP = waitForEvent(s2, 'stream:ice-candidate', 4000);
    s1.emit('stream:ice-candidate', { conversationId: dmId, targetSocketId: s2.id, candidate: { candidate: 's-ice' } });
    assert.equal((await sIceP).candidate.candidate, 's-ice');

    // Viewer leaves -> Host notified, stream stays active
    const viewerLeftP = waitForEvent(s1, 'stream:viewer-left', 4000, (e) => e.viewerSocketId === s2.id);
    s2.emit('stream:leave', { conversationId: dmId });
    await viewerLeftP;
    const stillLive = await new Promise((res) => s1.emit('activity:get', { conversationId: dmId }, res));
    assert.ok(stillLive.stream, 'Stream should stay alive after viewer leaves');
    assert.equal(stillLive.stream.viewerCount, 0);

    // Host leaves -> Room receives stream:ended
    const streamEndedP = waitForEvent(s2, 'stream:ended', 4000, (e) => e.conversationId === dmId);
    s1.emit('stream:leave', { conversationId: dmId });
    await streamEndedP;

    // 10q. Group Avatar & Animated Background Effects
    const badAvtNonMem = await apiJson(baseUrl, `/api/conversations/${grpId}/avatar`, {
      method: 'PATCH',
      token: t3,
      body: { avatarUrl: imgData.url },
    });
    assert.equal(badAvtNonMem.status, 403);

    const badAvtDm = await apiJson(baseUrl, `/api/conversations/${dmId}/avatar`, {
      method: 'PATCH',
      token: t1,
      body: { avatarUrl: imgData.url },
    });
    assert.equal(badAvtDm.status, 400);

    const badAvtUrl = await apiJson(baseUrl, `/api/conversations/${grpId}/avatar`, {
      method: 'PATCH',
      token: t1,
      body: { avatarUrl: 'https://evil.com/x.png' },
    });
    assert.equal(badAvtUrl.status, 400);

    const grpAvtEvP = waitForEvent(
      s2,
      'conversation:updated',
      4000,
      (c) => c.id === grpId && c.avatarUrl === imgData.url
    );
    const setGrpAvt = await apiJson(baseUrl, `/api/conversations/${grpId}/avatar`, {
      method: 'PATCH',
      token: t1,
      body: { avatarUrl: imgData.url },
    });
    assert.equal(setGrpAvt.status, 200);
    assert.equal(setGrpAvt.data.conversation.avatarUrl, imgData.url);
    await grpAvtEvP;

    const clearGrpAvt = await apiJson(baseUrl, `/api/conversations/${grpId}/avatar`, {
      method: 'PATCH',
      token: t1,
      body: { avatarUrl: '' },
    });
    assert.equal(clearGrpAvt.status, 200);
    assert.equal(clearGrpAvt.data.conversation.avatarUrl, '');

    const badEffect = await apiJson(baseUrl, `/api/conversations/${grpId}/theme`, {
      method: 'PATCH',
      token: t1,
      body: { bgEffect: 'matrix-hack' },
    });
    assert.equal(badEffect.status, 400);

    const effectEvP = waitForEvent(
      s2,
      'conversation:updated',
      4000,
      (c) => c.id === grpId && c.bgEffect === 'sakura'
    );
    const okEffect = await apiJson(baseUrl, `/api/conversations/${grpId}/theme`, {
      method: 'PATCH',
      token: t1,
      body: { bgEffect: 'sakura' },
    });
    assert.equal(okEffect.status, 200);
    assert.equal(okEffect.data.conversation.bgEffect, 'sakura');
    await effectEvP;

    // 10q-2. Delete Group (Owner & Admin allowed; non-owner 403; DM 400)
    const bobGrp = await apiJson(baseUrl, '/api/conversations/group', {
      method: 'POST',
      token: t2,
      body: { name: 'Nhóm Của Bob', memberIds: [r1.data.user.id, r3.data.user.id] },
    });
    assert.equal(bobGrp.status, 201);
    const bobGrpId = bobGrp.data.conversation.id;

    // Non-owner regular member (charlie) rejected
    const badDelNonOwner = await apiJson(baseUrl, `/api/conversations/${bobGrpId}`, {
      method: 'DELETE',
      token: t3,
    });
    assert.equal(badDelNonOwner.status, 403);

    // DM rejected
    const badDelDm = await apiJson(baseUrl, `/api/conversations/${dmId}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(badDelDm.status, 400);

    // Owner (bob) deletes own group -> all members get conversation:deleted
    const grpDelP1 = waitForEvent(
      s1,
      'conversation:deleted',
      4000,
      (e) => e.conversationId === bobGrpId && e.deletedBy === 'Bob'
    );
    const grpDelP3 = waitForEvent(
      s3,
      'conversation:deleted',
      4000,
      (e) => e.conversationId === bobGrpId && e.name === 'Nhóm Của Bob'
    );
    const okDelGrp = await apiJson(baseUrl, `/api/conversations/${bobGrpId}`, {
      method: 'DELETE',
      token: t2,
    });
    assert.equal(okDelGrp.status, 200);
    await Promise.all([grpDelP1, grpDelP3]);

    // Deleting again returns 404
    const reDel = await apiJson(baseUrl, `/api/conversations/${bobGrpId}`, {
      method: 'DELETE',
      token: t2,
    });
    assert.equal(reDel.status, 404);

    // 10q-3. Avatar Frames & Group Roles (Discord-style)
    const badFrame = await apiJson(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: t1,
      body: { avatarFrame: 'rainbow-invalid' },
    });
    assert.equal(badFrame.status, 400);

    const okFrame = await apiJson(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: t1,
      body: { avatarFrame: 'neon' },
    });
    assert.equal(okFrame.status, 200);
    assert.equal(okFrame.data.user.avatarFrame, 'neon');

    const meFrame = await apiJson(baseUrl, '/api/auth/me', { token: t1 });
    assert.equal(meFrame.data.user.avatarFrame, 'neon');

    // Non-owner regular member (bob) cannot create role in Alice's group (grpId)
    const badRolePerm = await apiJson(baseUrl, `/api/conversations/${grpId}/roles`, {
      method: 'POST',
      token: t2,
      body: { name: 'Hack', color: '#1D4ED8', icon: '👑' },
    });
    assert.equal(badRolePerm.status, 403);

    // Owner/Admin (alice) creates role
    const createRole = await apiJson(baseUrl, `/api/conversations/${grpId}/roles`, {
      method: 'POST',
      token: t1,
      body: { name: 'Game thủ', color: '#1D4ED8', icon: '🎮' },
    });
    assert.equal(createRole.status, 201);
    const createdRoleId = createRole.data.role.id;
    assert.equal(createRole.data.role.name, 'Game thủ');

    // Assign role to Bob
    const roleConvUpdP = waitForEvent(
      s2,
      'conversation:updated',
      4000,
      (c) => c.id === grpId && c.members.some((m) => m.id === r2.data.user.id && m.groupRole?.name === 'Game thủ')
    );
    const assignRole = await apiJson(
      baseUrl,
      `/api/conversations/${grpId}/members/${r2.data.user.id}/role`,
      { method: 'PATCH', token: t1, body: { roleId: createdRoleId } }
    );
    assert.equal(assignRole.status, 200);
    await roleConvUpdP;

    // Bob sends a message -> sender includes avatarFrame & groupRole
    const roleMsgAck = await new Promise((resolve) =>
      s2.emit('message:send', { conversationId: grpId, msgType: 'text', content: 'Alo team!' }, resolve)
    );
    assert.equal(roleMsgAck.ok, true);
    assert.equal(roleMsgAck.message.sender.groupRole.name, 'Game thủ');
    assert.equal(roleMsgAck.message.sender.groupRole.color, '#1D4ED8');

    // Alice sends a message -> sender includes avatarFrame 'neon'
    const frameMsgAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: grpId, msgType: 'text', content: 'Vào game thôi!' }, resolve)
    );
    assert.equal(frameMsgAck.ok, true);
    assert.equal(frameMsgAck.message.sender.avatarFrame, 'neon');

    // Delete role -> clears groupRole on assigned member cleanly
    const delRole = await apiJson(baseUrl, `/api/conversations/${grpId}/roles/${createdRoleId}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(delRole.status, 200);
    const bobMemberAfter = delRole.data.conversation.members.find((m) => m.id === r2.data.user.id);
    assert.equal(bobMemberAfter.groupRole, null);

    // 10q-4. Clear Message History (scope: 'me' watermark & scope: 'all' wipe)
    const badClearAll = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, {
      method: 'DELETE',
      token: t2,
      body: { scope: 'all' },
    });
    assert.equal(badClearAll.status, 403);

    const beforeMeAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: grpId, msgType: 'text', content: 'Before clear me' }, resolve)
    );
    assert.equal(beforeMeAck.ok, true);

    const clearedMeEv = waitForEvent(
      s2,
      'conversation:cleared',
      4000,
      (e) => e.conversationId === grpId && e.scope === 'me'
    );
    const clearMeRes = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, {
      method: 'DELETE',
      token: t2,
      body: { scope: 'me' },
    });
    assert.equal(clearMeRes.status, 200);
    await clearedMeEv;

    const bobMsgsAfterMe = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, { token: t2 });
    assert.equal(bobMsgsAfterMe.data.messages.length, 0);
    const aliceMsgsAfterBobClear = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, { token: t1 });
    assert.ok(aliceMsgsAfterBobClear.data.messages.some((m) => m.content === 'Before clear me'));

    const afterMeAck = await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: grpId, msgType: 'text', content: 'After clear me' }, resolve)
    );
    assert.equal(afterMeAck.ok, true);
    const bobMsgsNew = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, { token: t2 });
    assert.equal(bobMsgsNew.data.messages.length, 1);
    assert.equal(bobMsgsNew.data.messages[0].content, 'After clear me');

    // Owner/Admin clears for everyone
    const clearedAllP1 = waitForEvent(
      s1,
      'conversation:cleared',
      4000,
      (e) => e.conversationId === grpId && e.scope === 'all'
    );
    const clearedAllP2 = waitForEvent(
      s2,
      'conversation:cleared',
      4000,
      (e) => e.conversationId === grpId && e.scope === 'all'
    );
    const clearAllGrp = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, {
      method: 'DELETE',
      token: t1,
      body: { scope: 'all' },
    });
    assert.equal(clearAllGrp.status, 200);
    await Promise.all([clearedAllP1, clearedAllP2]);

    const aliceEmpty = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, { token: t1 });
    const bobEmpty = await apiJson(baseUrl, `/api/conversations/${grpId}/messages`, { token: t2 });
    assert.equal(aliceEmpty.data.messages.length, 0);
    assert.equal(bobEmpty.data.messages.length, 0);

    // DM: either party can clear for everyone
    await new Promise((resolve) =>
      s2.emit('message:send', { conversationId: dmId, msgType: 'text', content: 'DM secret' }, resolve)
    );
    const dmClearAll = await apiJson(baseUrl, `/api/conversations/${dmId}/messages`, {
      method: 'DELETE',
      token: t2,
      body: { scope: 'all' },
    });
    assert.equal(dmClearAll.status, 200);
    const dmMsgsAfter = await apiJson(baseUrl, `/api/conversations/${dmId}/messages`, { token: t1 });
    assert.equal(dmMsgsAfter.data.messages.length, 0);

    // 10q-5. Remove Friend & Restore Friend
    const badSelfUnfriend = await apiJson(baseUrl, `/api/friends/${r1.data.user.id}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(badSelfUnfriend.status, 400);

    const unfriendEv1 = waitForEvent(
      s1,
      'conversation:deleted',
      4000,
      (e) => e.conversationId === dmId && e.reason === 'unfriended'
    );
    const unfriendEv2 = waitForEvent(
      s2,
      'conversation:deleted',
      4000,
      (e) => e.conversationId === dmId && e.reason === 'unfriended'
    );
    const unfriendRes = await apiJson(baseUrl, `/api/friends/${r2.data.user.id}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(unfriendRes.status, 200);
    assert.equal(unfriendRes.data.removedConversationId, dmId);
    await Promise.all([unfriendEv1, unfriendEv2]);

    const usersAfterUnfriend = await apiJson(baseUrl, '/api/users', { token: t1 });
    assert.ok(!usersAfterUnfriend.data.users.some((u) => u.id === r2.data.user.id));
    assert.ok(usersAfterUnfriend.data.hiddenUsers.some((u) => u.id === r2.data.user.id));

    const restoreFriend = await apiJson(baseUrl, `/api/friends/${r2.data.user.id}/hidden`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(restoreFriend.status, 200);
    const usersAfterRestore = await apiJson(baseUrl, '/api/users', { token: t1 });
    assert.ok(usersAfterRestore.data.users.some((u) => u.id === r2.data.user.id));
    assert.ok(!usersAfterRestore.data.hiddenUsers.some((u) => u.id === r2.data.user.id));

    // 10q-6. Admin Delete User
    const regTemp = await apiJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { username: 'tempdel', displayName: 'Temp Delete', password: 'password123' },
    });
    assert.equal(regTemp.status, 201);
    const tempUserId = regTemp.data.user.id;
    const tempToken = regTemp.data.token;

    const tempDm = await apiJson(baseUrl, '/api/conversations/dm', {
      method: 'POST',
      token: tempToken,
      body: { targetUserId: r1.data.user.id },
    });
    assert.equal(tempDm.status, 201);

    const badAdminDel = await apiJson(baseUrl, `/api/admin/users/${tempUserId}`, {
      method: 'DELETE',
      token: t2,
    });
    assert.equal(badAdminDel.status, 403);

    const badSelfDel = await apiJson(baseUrl, `/api/admin/users/${r1.data.user.id}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(badSelfDel.status, 400);

    const okAdminDel = await apiJson(baseUrl, `/api/admin/users/${tempUserId}`, {
      method: 'DELETE',
      token: t1,
    });
    assert.equal(okAdminDel.status, 200);

    const tempMe = await apiJson(baseUrl, '/api/auth/me', { token: tempToken });
    assert.equal(tempMe.status, 401);
    const adminUsersList = await apiJson(baseUrl, '/api/admin/users', { token: t1 });
    assert.ok(!adminUsersList.data.users.some((u) => u.id === tempUserId));

    // 10q-7. Admin Rename User (displayName & username)
    const badRenamePerm = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t2,
      body: { displayName: 'Hack Name' },
    });
    assert.equal(badRenamePerm.status, 403);

    const badRenameEmpty = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t1,
      body: { displayName: '   ' },
    });
    assert.equal(badRenameEmpty.status, 400);

    const badRenameUser = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t1,
      body: { username: 'a!' },
    });
    assert.equal(badRenameUser.status, 400);

    const dupRenameUser = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t1,
      body: { username: 'alice' },
    });
    assert.equal(dupRenameUser.status, 409);

    const renameEvP = waitForEvent(
      s2,
      'user:updated',
      4000,
      (u) => u.id === r3.data.user.id && u.displayName === 'Charlie Mới' && u.username === 'charlie_new'
    );
    const okRename = await apiJson(baseUrl, `/api/admin/users/${r3.data.user.id}`, {
      method: 'PATCH',
      token: t1,
      body: { displayName: 'Charlie Mới', username: 'charlie_new' },
    });
    assert.equal(okRename.status, 200);
    assert.equal(okRename.data.user.displayName, 'Charlie Mới');
    assert.equal(okRename.data.user.username, 'charlie_new');
    await renameEvP;

    const charlieMe = await apiJson(baseUrl, '/api/auth/me', { token: t3 });
    assert.equal(charlieMe.status, 200);
    assert.equal(charlieMe.data.user.displayName, 'Charlie Mới');
    assert.equal(charlieMe.data.user.username, 'charlie_new');

    const loginNew = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'charlie_new', password: 'password123' },
    });
    assert.equal(loginNew.status, 200);
    const loginOld = await apiJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { username: 'charlie', password: 'password123' },
    });
    assert.equal(loginOld.status, 401);

    // 10q-8. Admin Groups & Data Cleanup (redundant groups, selected groups & orphan files)
    const badAdminGroups = await apiJson(baseUrl, '/api/admin/groups', { token: t2 });
    assert.equal(badAdminGroups.status, 403);
    const badAdminCleanup = await apiJson(baseUrl, '/api/admin/cleanup', {
      method: 'POST',
      token: t2,
      body: { mode: 'orphan-files' },
    });
    assert.equal(badAdminCleanup.status, 403);

    // Empty redundant group
    const emptyGrp = await apiJson(baseUrl, '/api/conversations/group', {
      method: 'POST',
      token: t1,
      body: { name: 'Nhóm Rỗng Test', memberIds: [] },
    });
    assert.equal(emptyGrp.status, 201);
    const emptyGrpId = emptyGrp.data.conversation.id;

    // Active multi-member group with a message + dedicated uploaded image
    const activeGrp = await apiJson(baseUrl, '/api/conversations/group', {
      method: 'POST',
      token: t1,
      body: { name: 'Nhóm Hoạt Động', memberIds: [r2.data.user.id] },
    });
    assert.equal(activeGrp.status, 201);
    const activeGrpId = activeGrp.data.conversation.id;

    const actImgForm = new FormData();
    actImgForm.append('file', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 8])], { type: 'image/png' }), 'activegrp.png');
    const actImgUp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: actImgForm,
    });
    assert.equal(actImgUp.status, 201);
    const actImgData = await actImgUp.json();
    await new Promise((resolve) =>
      s1.emit('message:send', { conversationId: activeGrpId, msgType: 'image', content: '', fileUrl: actImgData.url, fileName: actImgData.fileName, fileSize: actImgData.fileSize }, resolve)
    );

    // Unattached orphan uploaded file
    const orphanForm = new FormData();
    orphanForm.append('file', new Blob([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 9])], { type: 'image/png' }), 'orphan.png');
    const orphanUp = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1}` },
      body: orphanForm,
    });
    assert.equal(orphanUp.status, 201);
    const orphanData = await orphanUp.json();

    const adminGroupsRes = await apiJson(baseUrl, '/api/admin/groups', { token: t1 });
    assert.equal(adminGroupsRes.status, 200);
    const emptySummary = adminGroupsRes.data.groups.find((g) => g.id === emptyGrpId);
    const activeSummary = adminGroupsRes.data.groups.find((g) => g.id === activeGrpId);
    assert.ok(emptySummary && emptySummary.isRedundant === true);
    assert.ok(activeSummary && activeSummary.isRedundant === false);
    assert.ok(adminGroupsRes.data.stats.orphanCount >= 1);

    const cleanRed = await apiJson(baseUrl, '/api/admin/cleanup', {
      method: 'POST',
      token: t1,
      body: { mode: 'redundant-groups' },
    });
    assert.equal(cleanRed.status, 200);
    assert.ok(cleanRed.data.deletedGroups >= 1);
    assert.ok(cleanRed.data.removedFiles >= 1);
    assert.equal((await fetch(`${baseUrl}${orphanData.url}`)).status, 404);
    assert.equal((await fetch(`${baseUrl}${actImgData.url}`)).status, 200);

    const afterRedGroups = await apiJson(baseUrl, '/api/admin/groups', { token: t1 });
    assert.ok(!afterRedGroups.data.groups.some((g) => g.id === emptyGrpId));
    assert.ok(afterRedGroups.data.groups.some((g) => g.id === activeGrpId));

    // Cleanup selected active group -> deletes group & its uploaded image
    const cleanSel = await apiJson(baseUrl, '/api/admin/cleanup', {
      method: 'POST',
      token: t1,
      body: { mode: 'selected-groups', groupIds: [activeGrpId] },
    });
    assert.equal(cleanSel.status, 200);
    assert.equal(cleanSel.data.deletedGroups, 1);
    assert.equal((await fetch(`${baseUrl}${actImgData.url}`)).status, 404);

    // 11. Legacy DB auto-migration test (in a subprocess against an old schema DB)
    const legacyDbPath = path.join(tmpDir, 'legacy.db');
    const { DatabaseSync } = require('node:sqlite');
    const legacyDb = new DatabaseSync(legacyDbPath);
    legacyDb.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', avatar_color TEXT NOT NULL, status_text TEXT NOT NULL DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, name TEXT, created_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE conversation_members (conversation_id INTEGER NOT NULL, user_id INTEGER NOT NULL, member_role TEXT NOT NULL DEFAULT 'member', last_read_message_id INTEGER NOT NULL DEFAULT 0, joined_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (conversation_id, user_id));
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL, sender_id INTEGER NOT NULL, content TEXT NOT NULL DEFAULT '', msg_type TEXT NOT NULL DEFAULT 'text' CHECK(msg_type IN ('text','image','file','system','call')), file_url TEXT, file_name TEXT, file_size INTEGER, reply_to_id INTEGER, is_deleted INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO users (username, display_name, password_hash, role, avatar_color) VALUES ('olduser', 'Old User', 'hash', 'admin', '#0F766E');
      INSERT INTO conversations (type, name, created_by) VALUES ('group', 'Old Room', 1);
      INSERT INTO conversation_members (conversation_id, user_id, member_role) VALUES (1, 1, 'owner');
      INSERT INTO messages (conversation_id, sender_id, content, msg_type) VALUES (1, 1, 'Legacy hello', 'text');
    `);
    legacyDb.close();

    await new Promise((resolve, reject) => {
      const migChild = spawn(process.execPath, ['-e', `
        (async () => {
          const { initDb, closeDb, queryGet, queryRun } = require('./src/db');
          await initDb();
          const old = await queryGet("SELECT content FROM messages WHERE id = 1");
          if (!old || old.content !== 'Legacy hello') process.exit(2);
          await queryRun("INSERT INTO messages (conversation_id, sender_id, content, msg_type) VALUES (1, 1, 'cafe', 'sticker')");
          await queryRun("INSERT INTO messages (conversation_id, sender_id, content, msg_type) VALUES (1, 1, '', 'audio')");
          await queryRun("UPDATE users SET avatar_url = '/uploads/a.png', avatar_frame = 'fire' WHERE id = 1");
          await queryRun("INSERT INTO group_roles (conversation_id, name, color, icon, created_by) VALUES (1, 'VIP', '#D97706', '👑', 1)");
          await queryRun("UPDATE conversation_members SET nickname = 'Boss', role_id = 1, cleared_before_message_id = 0 WHERE conversation_id = 1 AND user_id = 1");
          await queryRun("INSERT INTO hidden_friends (user_id, target_user_id, created_at) VALUES (1, 1, '2026-01-01 00:00:00') ON CONFLICT DO NOTHING");
          await queryRun("UPDATE conversations SET avatar_url = '/uploads/grp.png', theme_id = 'ocean', wallpaper_url = 'pattern:dots', bg_effect = 'aurora' WHERE id = 1");
          await queryRun("INSERT INTO messages (conversation_id, sender_id, content, msg_type, ttl_seconds, is_expired) VALUES (1, 1, '', 'text', 10, 1)");
          await closeDb();
        })().catch((e) => { console.error(e); process.exit(1); });
      `], { cwd: path.join(__dirname, '..'), env: { ...process.env, DB_PATH: legacyDbPath } });
      migChild.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Legacy migration failed with code ${code}`))));
    });

    // 11b. PostgreSQL dialect safety audit
    assert.equal(
      toPgSql("SELECT * FROM users WHERE a = ? AND b = 'what?' AND c = ?"),
      "SELECT * FROM users WHERE a = $1 AND b = 'what?' AND c = $2"
    );
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
    const dbSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
    const runtimeDbPart = dbSrc.slice(dbSrc.indexOf('// ---------- File Storage ----------'));
    for (const [label, src] of [['src/server.js', serverSrc], ['src/db.js (runtime)', runtimeDbPart]]) {
      assert.ok(!/INSERT OR IGNORE/i.test(src), `${label} must not use INSERT OR IGNORE`);
      assert.ok(!/COLLATE NOCASE/i.test(src), `${label} must not use COLLATE NOCASE`);
      assert.ok(!/ORDER BY rowid/i.test(src), `${label} must not use ORDER BY rowid`);
      assert.ok(!/MAX\(last_read_message_id,/i.test(src), `${label} must not use scalar MAX(a, b)`);
      assert.ok(!/MAX\(cleared_before_message_id,/i.test(src), `${label} must not use scalar MAX(a, b)`);
      assert.ok(!/datetime\('now'\)/i.test(src), `${label} must not use datetime('now') at runtime`);
    }

    // 12. HTTPS boot test
    await testHttpsBoot();

    console.log('ALL TESTS PASSED!');
  } finally {
    for (const s of sockets) s.disconnect();
    await new Promise((r) => server.close(r));
    try { await closeDb(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
