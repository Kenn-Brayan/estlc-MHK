const { expect } = require('chai');
const { createECDHKeyPair, deriveAesKey, encryptJson, decryptJson } = require('../../../shared/cryptoUtils');

describe('TD5 CryptoUtils (ECDH + AES-256-CBC)', () => {
  it('derives identical AES-256 keys via ECDH and encrypts/decrypts with random IV', () => {
    const alice = createECDHKeyPair();
    const server = createECDHKeyPair();

    const keyAlice = deriveAesKey(alice.ecdh, server.publicKeyHex);
    const keyServer = deriveAesKey(server.ecdh, alice.publicKeyHex);
    expect(keyAlice.equals(keyServer)).to.be.true;
    expect(keyAlice.length).to.equal(32);

    const payload = { sender: 'Alice', msg: 'Top secret message' };
    const enc1 = encryptJson(payload, keyAlice);
    const enc2 = encryptJson(payload, keyAlice);

    expect(enc1.encrypted).to.be.true;
    expect(enc1.iv).to.not.equal(enc2.iv); // IV unique à chaque chiffrement
    expect(enc1.data).to.not.include('Top secret message');

    const dec = decryptJson(enc1, keyServer);
    expect(dec).to.deep.equal(payload);
  });

  it('fails decryption with an attacker key (Max)', () => {
    const alice = createECDHKeyPair();
    const server = createECDHKeyPair();
    const max = createECDHKeyPair();

    const keyAlice = deriveAesKey(alice.ecdh, server.publicKeyHex);
    const keyMax = deriveAesKey(max.ecdh, alice.publicKeyHex);

    const enc = encryptJson({ secret: '123456' }, keyAlice);
    expect(() => decryptJson(enc, keyMax)).to.throw();
  });
});
