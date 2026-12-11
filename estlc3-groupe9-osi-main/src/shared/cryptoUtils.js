// src/shared/cryptoUtils.js
const crypto = require('crypto');

const ECDH_CURVE = 'prime256v1';
const CIPHER_ALGO = 'aes-256-cbc';
const IV_LENGTH = 16;

function createECDHKeyPair() {
  const ecdh = crypto.createECDH(ECDH_CURVE);
  const publicKeyHex = ecdh.generateKeys('hex');
  return { ecdh, publicKeyHex };
}

function deriveAesKey(ecdh, peerPublicKeyHex) {
  const sharedSecret = ecdh.computeSecret(Buffer.from(peerPublicKeyHex, 'hex'));
  return crypto.createHash('sha256').update(sharedSecret).digest(); // 32 bytes for AES-256
}

function encryptJson(payload, aesKey) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(CIPHER_ALGO, aesKey, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    encrypted: true,
    iv: iv.toString('hex'),
    data: encrypted.toString('hex')
  };
}

function decryptJson(envelope, aesKey) {
  if (!envelope || !envelope.encrypted || !envelope.iv || !envelope.data) {
    throw new Error('Enveloppe chiffrée invalide');
  }
  const iv = Buffer.from(envelope.iv, 'hex');
  const encryptedBuf = Buffer.from(envelope.data, 'hex');
  const decipher = crypto.createDecipheriv(CIPHER_ALGO, aesKey, iv);
  const decrypted = Buffer.concat([decipher.update(encryptedBuf), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

module.exports = {
  ECDH_CURVE,
  CIPHER_ALGO,
  createECDHKeyPair,
  deriveAesKey,
  encryptJson,
  decryptJson
};
