const { expect } = require('chai');
const net = require('net');
const { createSecureChatServer } = require('../../../server/server10');
const { createECDHKeyPair, deriveAesKey, encryptJson, decryptJson } = require('../../../shared/cryptoUtils');

function createSecureTestClient(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const { ecdh, publicKeyHex } = createECDHKeyPair();
    let aesKey = null;
    let buffer = '';
    const queue = [];
    const waiters = [];
    const rawFrames = [];

    socket.on('connect', () => {
      socket.write(JSON.stringify({ action: 'ecdh-client-key', publicKey: publicKeyHex }) + '\n');
    });

    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      lines.filter(Boolean).forEach((line) => {
        rawFrames.push(line);
        const raw = JSON.parse(line);
        if (!aesKey && raw.action === 'ecdh-server-key') {
          aesKey = deriveAesKey(ecdh, raw.publicKey);
          resolve({
            socket,
            rawFrames,
            send: (payload) => socket.write(JSON.stringify(encryptJson(payload, aesKey)) + '\n'),
            nextWhere: async (pred, timeoutMs = 1500) => {
              const deadline = Date.now() + timeoutMs;
              while (Date.now() < deadline) {
                const idx = queue.findIndex(pred);
                if (idx !== -1) return queue.splice(idx, 1)[0];
                const msg = await Promise.race([
                  new Promise((r) => waiters.push(r)),
                  new Promise((_, rej) => setTimeout(() => rej(new Error('Timeout')), Math.max(10, deadline - Date.now())))
                ]);
                if (pred(msg)) return msg;
                queue.push(msg);
              }
              throw new Error('Condition not met');
            }
          });
          return;
        }
        const msg = raw.encrypted ? decryptJson(raw, aesKey) : raw;
        if (waiters.length > 0) waiters.shift()(msg);
        else queue.push(msg);
      });
    });

    socket.on('error', reject);
  });
}

describe('TD5 Secure TCP Server Integration', () => {
  let server;
  let port;

  beforeEach(async () => {
    server = await createSecureChatServer({ dbPath: ':memory:' });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve();
    }));
  });

  afterEach(async () => {
    server.clientsMap.forEach((c) => c.socket.destroy());
    await new Promise((resolve) => server.close(resolve));
    await server.authDb.close();
  });

  it('encrypts auth & chat over ECDH + AES-256-CBC and persists users with bcrypt', async () => {
    const theo = await createSecureTestClient(port);
    theo.send({ action: 'client-register', username: 'theo', password: 'MySecretPassword!' });
    const authTheo = await theo.nextWhere((m) => m.action === 'auth-success');
    expect(authTheo.sender).to.equal('theo');

    const bob = await createSecureTestClient(port);
    bob.send({ action: 'client-register', username: 'bob', password: 'BobPassword!' });
    await bob.nextWhere((m) => m.action === 'auth-success');

    // Encrypted private message
    theo.send({ action: 'client-send', sender: 'theo', dest: 'bob', msg: 'Message confidentiel AES' });
    const priv = await bob.nextWhere((m) => m.action === 'server-send');
    expect(priv.msg).to.equal('Message confidentiel AES');

    // Verify wire frames are encrypted (no plaintext leak!)
    const wireCombined = bob.rawFrames.join('\n');
    expect(wireCombined).to.include('"encrypted":true');
    expect(wireCombined).to.not.include('Message confidentiel AES');

    // Disconnect bob and test login with wrong password vs correct password
    bob.socket.destroy();
    const bobBad = await createSecureTestClient(port);
    bobBad.send({ action: 'client-login', username: 'bob', password: 'WrongPassword' });
    const fail = await bobBad.nextWhere((m) => m.action === 'auth-failed');
    expect(fail.message).to.include('Mot de passe incorrect');
    bobBad.socket.destroy();

    const bobGood = await createSecureTestClient(port);
    bobGood.send({ action: 'client-login', username: 'bob', password: 'BobPassword!' });
    const ok = await bobGood.nextWhere((m) => m.action === 'auth-success');
    expect(ok.sender).to.equal('bob');

    theo.socket.destroy();
    bobGood.socket.destroy();
  });
});
