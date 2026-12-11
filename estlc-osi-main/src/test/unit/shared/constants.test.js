// test/unit/shared/constants.test.js
const { expect } = require('chai');
const constants = require('../../../shared/constants');

describe('Constants', () => {
  describe('MESSAGE_TYPES', () => {
    it('should have correct message types', () => {
      const { MESSAGE_TYPES } = constants;
      expect(MESSAGE_TYPES).to.have.property('NOTIFICATION', 'notification');
      expect(MESSAGE_TYPES).to.have.property('MESSAGE', 'message');
      expect(MESSAGE_TYPES).to.have.property('PRIVATE', 'private');
      expect(MESSAGE_TYPES).to.have.property('USER_LIST', 'user-list');
      expect(MESSAGE_TYPES).to.have.property('ERROR', 'error');
    });
  });

  describe('CLIENT_ACTIONS', () => {
    it('should define all TD3 client actions', () => {
      const { CLIENT_ACTIONS } = constants;
      expect(CLIENT_ACTIONS).to.have.property('HELLO', 'client-hello');
      expect(CLIENT_ACTIONS).to.have.property('BROADCAST', 'client-broadcast');
      expect(CLIENT_ACTIONS).to.have.property('SEND', 'client-send');
      expect(CLIENT_ACTIONS).to.have.property('LIST_CLIENTS', 'client-list-clients');
      expect(CLIENT_ACTIONS).to.have.property('QUIT', 'client-quit');
    });
  });
});
