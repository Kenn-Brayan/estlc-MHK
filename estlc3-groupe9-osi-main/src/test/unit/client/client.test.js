const { expect } = require('chai');
const AuthDB = require('../../../server/authDb');

describe('TD5 AuthDB (SQLite + bcrypt)', () => {
  let db;

  beforeEach(async () => {
    db = new AuthDB(':memory:');
    await db.init();
  });

  afterEach(async () => {
    await db.close();
  });

  it('hashes passwords with bcrypt (never plaintext) and authenticates users', async () => {
    const reg = await db.registerUser('theo', 'SuperSecret!2026');
    expect(reg.ok).to.be.true;

    const stored = await db.getUser('theo');
    expect(stored.password_hash).to.be.a('string');
    expect(stored.password_hash).to.not.equal('SuperSecret!2026');
    expect(stored.password_hash).to.match(/^\$2[aby]\$/);

    const dup = await db.registerUser('theo', 'other');
    expect(dup.ok).to.be.false;

    const bad = await db.authenticateUser('theo', 'wrong-pass');
    expect(bad.ok).to.be.false;

    const good = await db.authenticateUser('theo', 'SuperSecret!2026');
    expect(good.ok).to.be.true;
    expect(good.user.username).to.equal('theo');
  });
});
