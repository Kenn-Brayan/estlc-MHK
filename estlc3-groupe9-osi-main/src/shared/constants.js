// src/shared/constants.js
module.exports = {
  MESSAGE_TYPES: {
    NOTIFICATION: 'notification',
    MESSAGE: 'message',
    PRIVATE: 'private',
    USER_LIST: 'user-list',
    GROUP: 'group',
    AUTH: 'auth',
    CRYPTO: 'crypto',
    ERROR: 'error'
  },

  NOTIFICATION_EVENTS: {
    WELCOME: 'welcome',
    USER_JOINED: 'user-joined',
    USER_LEFT: 'user-left',
    GROUP_EVENT: 'group-event'
  },

  CRYPTO_ACTIONS: {
    ECDH_CLIENT_PUB: 'ecdh-client-key',
    ECDH_SERVER_PUB: 'ecdh-server-key'
  },

  AUTH_ACTIONS: {
    REGISTER: 'client-register',
    LOGIN: 'client-login'
  },

  CLIENT_ACTIONS: {
    HELLO: 'client-hello',
    BROADCAST: 'client-broadcast',
    SEND: 'client-send',
    LIST: 'client-list',
    LIST_CLIENTS: 'client-list-clients',
    QUIT: 'client-quit'
  },

  GROUP_ACTIONS: {
    CREATE: 'cgroupe',
    JOIN: 'join',
    BROADCAST: 'gbroadcast',
    MEMBERS: 'members',
    MESSAGES: 'msgs',
    GROUPS: 'groups',
    LEAVE: 'leave',
    INVITE: 'invite',
    KICK: 'kick',
    BAN: 'ban',
    UNBAN: 'unban',
    STATES: 'states'
  },

  SERVER_ACTIONS: {
    HELLO: 'server-hello',
    AUTH_SUCCESS: 'auth-success',
    AUTH_FAILED: 'auth-failed',
    SEND: 'server-send',
    BROADCAST: 'server-broadcast',
    LIST_CLIENTS: 'server-list-clients',
    QUIT: 'server-quit',
    NOTIFY_JOIN: 'server-notify-join',
    NOTIFY_LEAVE: 'server-notify-leave'
  }
};
