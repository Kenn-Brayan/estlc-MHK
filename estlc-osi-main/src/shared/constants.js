// src/shared/constants.js
module.exports = {
  // Types de messages
  MESSAGE_TYPES: {
    NOTIFICATION: 'notification',
    MESSAGE: 'message',
    PRIVATE: 'private',
    USER_LIST: 'user-list',
    ERROR: 'error'
  },

  // Événements de notification
  NOTIFICATION_EVENTS: {
    WELCOME: 'welcome',
    USER_JOINED: 'user-joined',
    USER_LEFT: 'user-left'
  },

  // Actions client (compatibles TD3 + alias)
  CLIENT_ACTIONS: {
    HELLO: 'client-hello',
    BROADCAST: 'client-broadcast',
    SEND: 'client-send',
    LIST: 'client-list',
    LIST_CLIENTS: 'client-list-clients',
    QUIT: 'client-quit'
  },

  // Actions serveur
  SERVER_ACTIONS: {
    HELLO: 'server-hello',
    SEND: 'server-send',
    BROADCAST: 'server-broadcast',
    LIST_CLIENTS: 'server-list-clients',
    QUIT: 'server-quit',
    NOTIFY_JOIN: 'server-notify-join',
    NOTIFY_LEAVE: 'server-notify-leave',
    AUTH_SUCCESS: 'auth-success',
    AUTH_FAILED: 'auth-failed',
    NOTIFICATION: 'notification'
  }
};
