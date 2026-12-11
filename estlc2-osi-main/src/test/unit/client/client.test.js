const { expect } = require('chai');
const GroupManager = require('../../../server/groupManager');

describe('TD4 GroupManager Unit Tests', () => {
  it('prevents non-owners from kicking or banning', () => {
    const gm = new GroupManager();
    gm.createGroup('Alice', 'dev');
    gm.joinGroup('Bob', 'dev');

    const kickRes = gm.kickUser('Bob', 'dev', 'Alice', 'test');
    expect(kickRes.error).to.include('propriétaire');

    const banRes = gm.banUser('Bob', 'dev', 'Alice', 'test');
    expect(banRes.error).to.include('propriétaire');
  });
});
