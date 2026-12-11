const { expect } = require('chai');
const { parseUserInput } = require('../../../shared/commands');

describe('TD4 Commands Parser', () => {
  it('parses all 12 TD4 group commands accurately', () => {
    expect(parseUserInput('cg;wob', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', action: 'cgroupe' });
    expect(parseUserInput('j;wob', 'bob').payload).to.deep.equal({ sender: 'bob', group: 'wob', action: 'join' });
    expect(parseUserInput('bg;wob;hello', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', msg: 'hello', action: 'gbroadcast' });
    expect(parseUserInput('members;wob', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', action: 'members' });
    expect(parseUserInput('messages;wob', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', action: 'msgs' });
    expect(parseUserInput('groups;', 'alice').payload).to.include({ action: 'groups' });
    expect(parseUserInput('leave;wob', 'bob').payload).to.deep.equal({ sender: 'bob', group: 'wob', action: 'leave' });
    expect(parseUserInput('invite;wob;charlie', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', dest: 'charlie', action: 'invite' });
    expect(parseUserInput('kick;wob;bob;spam', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', dest: 'bob', reason: 'spam', action: 'kick' });
    expect(parseUserInput('ban;wob;bob;abuse', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', dest: 'bob', reason: 'abuse', action: 'ban' });
    expect(parseUserInput('unban;wob;bob', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', dest: 'bob', action: 'unban' });
    expect(parseUserInput('states;wob', 'alice').payload).to.deep.equal({ sender: 'alice', group: 'wob', action: 'states' });
  });
});
