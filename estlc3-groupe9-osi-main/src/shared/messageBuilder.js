// src/shared/messageBuilder.js
const { MESSAGE_TYPES } = require('./constants');

module.exports = {
  createNotification: (event, message, usersOnline = [], extra = {}) => ({
    type: MESSAGE_TYPES.NOTIFICATION,
    event,
    message,
    usersOnline,
    timestamp: new Date().toISOString(),
    ...extra
  }),

  createChatMessage: (sender, content, extra = {}) => ({
    type: MESSAGE_TYPES.MESSAGE,
    sender,
    content,
    msg: content,
    timestamp: new Date().toISOString(),
    ...extra
  }),

  createPrivateMessage: (from, to, content, extra = {}) => ({
    type: MESSAGE_TYPES.PRIVATE,
    from,
    to,
    sender: from,
    dest: to,
    content,
    msg: content,
    timestamp: new Date().toISOString(),
    ...extra
  }),

  createUserList: (users, extra = {}) => ({
    type: MESSAGE_TYPES.USER_LIST,
    users,
    clients: users,
    timestamp: new Date().toISOString(),
    ...extra
  }),

  createGroupResponse: (action, group, payload = {}) => ({
    type: MESSAGE_TYPES.GROUP,
    action,
    group,
    status: 'ok',
    timestamp: new Date().toISOString(),
    ...payload
  }),

  createError: (message, action = null) => ({
    type: MESSAGE_TYPES.ERROR,
    status: 'error',
    ...(action ? { action } : {}),
    message,
    msg: message,
    timestamp: new Date().toISOString()
  })
};
