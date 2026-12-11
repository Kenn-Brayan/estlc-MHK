// test/unit/client/client.test.js
const { expect } = require('chai');
const { parseUserInput } = require('../../../client/client9');

describe('TD3 Client Command Parser', () => {
  it('parses private message command s;dest;msg', () => {
    const res = parseUserInput('s;david;hello world', 'alice');
    expect(res.payload).to.include({
      sender: 'alice',
      dest: 'david',
      msg: 'hello world',
      action: 'client-send'
    });
  });

  it('parses broadcast command b;hello', () => {
    const res = parseUserInput('b;hello', 'alice');
    expect(res.payload).to.include({
      sender: 'alice',
      msg: 'hello',
      action: 'client-broadcast'
    });
  });

  it('parses list command ls;', () => {
    const res = parseUserInput('ls;', 'alice');
    expect(res.payload).to.include({
      sender: 'alice',
      action: 'client-list-clients'
    });
  });

  it('parses quit command q;', () => {
    const res = parseUserInput('q;', 'alice');
    expect(res.isQuit).to.be.true;
    expect(res.payload).to.include({
      sender: 'alice',
      action: 'client-quit'
    });
  });
});
