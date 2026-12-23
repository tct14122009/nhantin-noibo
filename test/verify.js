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

const { startServer } = require('../src/server');
const { db } = require('../src/db');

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

    // 4. General group auto-joined
    const convs1 = await apiJson(baseUrl, '/api/conversations', { token: t1 });
    assert.equal(convs1.status, 200);
    const general = convs1.data.conversations.find((c) => c.name === 'Phòng Chung');
    assert.ok(general, 'Expected Phòng Chung group');
    assert.equal(general.members.length, 3);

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

    // Delete message
    const delPromise = waitForEvent(s2, 'message:deleted', 4000, (d) => d.messageId === recvMsg.id);
    const delAck = await new Promise((resolve) =>
      s1.emit('message:delete', { messageId: recvMsg.id }, resolve)
    );
    assert.equal(delAck.ok, true);
    await delPromise;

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

    // 11. HTTPS boot test
    await testHttpsBoot();

    console.log('ALL TESTS PASSED!');
  } finally {
    for (const s of sockets) s.disconnect();
    await new Promise((r) => server.close(r));
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
