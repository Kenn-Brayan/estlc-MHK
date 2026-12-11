const { expect } = require('chai');
const net = require('net');
const { createChatServer } = require('../../../server/server2');

function connectClient(port, username) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(JSON.stringify({ sender: username, action: 'client-hello' }) + '\n');
      resolve(socket);
    });
    socket.on('error', reject);
  });
}

function createReader(socket) {
  const queue = [];
  let buffer = '';
  const waiters = [];

  socket.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.filter(Boolean).forEach((line) => {
      const msg = JSON.parse(line);
      if (waiters.length > 0) waiters.shift()(msg);
      else queue.push(msg);
    });
  });

  async function nextWhere(predicate, timeoutMs = 1500) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const idx = queue.findIndex(predicate);
      if (idx !== -1) return queue.splice(idx, 1)[0];
      const msg = await Promise.race([
        new Promise((r) => waiters.push(r)),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout waiting for message')), Math.max(10, deadline - Date.now())))
      ]);
      if (predicate(msg)) return msg;
      queue.push(msg);
    }
    throw new Error('Condition not met before timeout');
  }

  return { nextWhere };
}

describe('TD4 Group Server Integration (All 12 Group Commands)', () => {
  let server;
  let port;

  beforeEach((done) => {
    server = createChatServer();
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      done();
    });
  });

  afterEach((done) => {
    server.clientsMap.forEach((c) => c.socket.destroy());
    server.close(done);
  });

  it('supports cgroupe, join, gbroadcast, members, msgs, groups, invite, kick, ban, unban, leave, states', async () => {
    const alice = await connectClient(port, 'Alice');
    const rAlice = createReader(alice);
    await rAlice.nextWhere((m) => m.action === 'server-hello');

    const bob = await connectClient(port, 'Bob');
    const rBob = createReader(bob);
    await rBob.nextWhere((m) => m.action === 'server-hello');

    // 1. cgroupe
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', action: 'cgroupe' }) + '\n');
    const cg = await rAlice.nextWhere((m) => m.action === 'cgroupe');
    expect(cg.status).to.equal('ok');

    // 2. groups
    bob.write(JSON.stringify({ name: 'Bob', action: 'groups' }) + '\n');
    const grps = await rBob.nextWhere((m) => m.action === 'groups');
    expect(grps.groups.map((g) => g.name)).to.include('wob');

    // 3. invite & 4. join
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', dest: 'Bob', action: 'invite' }) + '\n');
    const inv = await rBob.nextWhere((m) => m.action === 'invite');
    expect(inv.sender).to.equal('Alice');

    bob.write(JSON.stringify({ sender: 'Bob', group: 'wob', action: 'join' }) + '\n');
    const joined = await rBob.nextWhere((m) => m.action === 'join' && m.status === 'ok');
    expect(joined.group).to.equal('wob');

    // 5. gbroadcast
    bob.write(JSON.stringify({ sender: 'Bob', group: 'wob', msg: 'Salut wob!', action: 'gbroadcast' }) + '\n');
    const recv = await rAlice.nextWhere((m) => m.action === 'gbroadcast' && m.sender === 'Bob');
    expect(recv.msg).to.equal('Salut wob!');

    // 6. members
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', action: 'members' }) + '\n');
    const mem = await rAlice.nextWhere((m) => m.action === 'members');
    expect(mem.members).to.have.members(['Alice', 'Bob']);

    // 7. msgs
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', action: 'msgs' }) + '\n');
    const hist = await rAlice.nextWhere((m) => m.action === 'msgs');
    expect(hist.messages).to.have.lengthOf(1);
    expect(hist.messages[0].msg).to.equal('Salut wob!');

    // 8. kick
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', dest: 'Bob', reason: 'pause', action: 'kick' }) + '\n');
    await rAlice.nextWhere((m) => m.action === 'kick');

    // Bob rejoins after kick, then gets banned
    bob.write(JSON.stringify({ sender: 'Bob', group: 'wob', action: 'join' }) + '\n');
    await rBob.nextWhere((m) => m.action === 'join');

    // 9. ban (permanent until unban)
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', dest: 'Bob', reason: 'spam', action: 'ban' }) + '\n');
    await rAlice.nextWhere((m) => m.action === 'ban');

    bob.write(JSON.stringify({ sender: 'Bob', group: 'wob', action: 'join' }) + '\n');
    const banErr = await rBob.nextWhere((m) => m.type === 'error');
    expect(banErr.message).to.include('banni');

    // 10. unban -> Bob can join & 11. leave
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', dest: 'Bob', action: 'unban' }) + '\n');
    await rAlice.nextWhere((m) => m.action === 'unban');

    bob.write(JSON.stringify({ sender: 'Bob', group: 'wob', action: 'join' }) + '\n');
    await rBob.nextWhere((m) => m.action === 'join');

    bob.write(JSON.stringify({ sender: 'Bob', group: 'wob', action: 'leave' }) + '\n');
    await rBob.nextWhere((m) => m.action === 'leave');

    // 12. states
    alice.write(JSON.stringify({ sender: 'Alice', group: 'wob', action: 'states' }) + '\n');
    const st = await rAlice.nextWhere((m) => m.action === 'states');
    const events = st.states.map((s) => s.event);
    expect(events).to.include.members(['created', 'invite', 'join', 'kick', 'ban', 'unban', 'leave']);

    alice.destroy();
    bob.destroy();
  });
});
