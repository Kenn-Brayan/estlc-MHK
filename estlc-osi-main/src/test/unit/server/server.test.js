// test/unit/server/server.test.js
const { expect } = require('chai');
const net = require('net');
const { createChatServer } = require('../../../server/server2');

function connectClient(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => resolve(socket));
    socket.on('error', reject);
  });
}

function createLineReader(socket) {
  const queue = [];
  let buffer = '';
  const waiters = [];

  socket.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.filter(Boolean).forEach((line) => {
      const msg = JSON.parse(line);
      if (waiters.length > 0) {
        waiters.shift()(msg);
      } else {
        queue.push(msg);
      }
    });
  });

  return () => {
    if (queue.length > 0) return Promise.resolve(queue.shift());
    return new Promise((resolve) => waiters.push(resolve));
  };
}

describe('TD3 Server (TCP)', () => {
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

  it('handles client-hello, broadcast, private send, list-clients, and quit', async () => {
    const alice = await connectClient(port);
    const readAlice = createLineReader(alice);
    alice.write(JSON.stringify({ sender: 'Alice', action: 'client-hello' }) + '\n');

    const welcomeAlice = await readAlice();
    expect(welcomeAlice.action).to.equal('server-hello');
    expect(welcomeAlice.sender).to.equal('Alice');

    const bob = await connectClient(port);
    const readBob = createLineReader(bob);
    bob.write(JSON.stringify({ sender: 'Bob', action: 'client-hello' }) + '\n');

    const joinNotif = await readAlice();
    expect(joinNotif.action).to.equal('server-notify-join');
    expect(joinNotif.sender).to.equal('Bob');

    const welcomeBob = await readBob();
    expect(welcomeBob.action).to.equal('server-hello');

    // Broadcast
    alice.write(JSON.stringify({ sender: 'Alice', msg: 'Bonjour à tous', action: 'client-broadcast' }) + '\n');
    const bcast = await readBob();
    expect(bcast.action).to.equal('server-broadcast');
    expect(bcast.sender).to.equal('Alice');
    expect(bcast.msg).to.equal('Bonjour à tous');

    // Private send
    bob.write(JSON.stringify({ sender: 'Bob', dest: 'Alice', msg: 'Secret', action: 'client-send' }) + '\n');
    const priv = await readAlice();
    expect(priv.action).to.equal('server-send');
    expect(priv.sender).to.equal('Bob');
    expect(priv.msg).to.equal('Secret');

    // List clients
    alice.write(JSON.stringify({ sender: 'Alice', action: 'client-list-clients' }) + '\n');
    const list = await readAlice();
    expect(list.action).to.equal('server-list-clients');
    expect(list.users).to.have.members(['Alice', 'Bob']);

    // Quit
    bob.write(JSON.stringify({ sender: 'Bob', action: 'client-quit' }) + '\n');
    const quitAck = await readBob();
    expect(quitAck.action).to.equal('server-quit');

    const leaveNotif = await readAlice();
    expect(leaveNotif.action).to.equal('server-notify-leave');
    expect(leaveNotif.sender).to.equal('Bob');

    alice.destroy();
    bob.destroy();
  });
});
