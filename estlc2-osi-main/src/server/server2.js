// src/server/server2.js
const net = require('net');
require('dotenv').config();
const debug = require('debug')('app:server');
const debugClients = require('debug')('app:clients');
const debugMessages = require('debug')('app:messages');

const {
  MESSAGE_TYPES,
  NOTIFICATION_EVENTS,
  CLIENT_ACTIONS,
  GROUP_ACTIONS,
  SERVER_ACTIONS
} = require('../shared/constants');
const messageBuilder = require('../shared/messageBuilder');
const GroupManager = require('./groupManager');

const DEFAULT_HOST = process.env.HOST || '127.0.0.1';
const DEFAULT_PORT = Number(process.env.PORT) || 8080;

function sendJson(socket, payload) {
  if (socket && !socket.destroyed) {
    socket.write(JSON.stringify(payload) + '\n');
  }
}

function createChatServer() {
  const clients = new Map();
  const groupManager = new GroupManager();

  function getOnlineUsers(excludeId = null) {
    return Array.from(clients.values())
      .filter((c) => c.username && c.id !== excludeId)
      .map((c) => c.username);
  }

  function findClientByUsername(username) {
    return Array.from(clients.values()).find((c) => c.username === username);
  }

  function sendToUsers(usernames, payload) {
    if (!usernames || !payload) return;
    usernames.forEach((name) => {
      const target = findClientByUsername(name);
      if (target) sendJson(target.socket, payload);
    });
  }

  function broadcast(msg, excludeId = null) {
    const data = JSON.stringify(msg) + '\n';
    clients.forEach((client, id) => {
      if (id !== excludeId && client.username && !client.socket.destroyed) {
        client.socket.write(data);
      }
    });
    debugMessages('Broadcast: %o', msg);
  }

  function handleGroupAction(client, msg) {
    const sender = client.username;
    let result;

    switch (msg.action) {
      case GROUP_ACTIONS.CREATE:
        result = groupManager.createGroup(sender, msg.group);
        break;
      case GROUP_ACTIONS.JOIN:
        result = groupManager.joinGroup(sender, msg.group);
        break;
      case GROUP_ACTIONS.BROADCAST:
        result = groupManager.broadcastGroup(sender, msg.group, msg.msg ?? msg.content);
        break;
      case GROUP_ACTIONS.MEMBERS:
        result = groupManager.listMembers(msg.group);
        break;
      case GROUP_ACTIONS.MESSAGES:
        result = groupManager.listMessages(msg.group);
        break;
      case GROUP_ACTIONS.GROUPS:
        result = groupManager.listGroups();
        break;
      case GROUP_ACTIONS.LEAVE:
        result = groupManager.leaveGroup(sender, msg.group);
        break;
      case GROUP_ACTIONS.INVITE:
        result = groupManager.inviteUser(sender, msg.group, msg.dest);
        break;
      case GROUP_ACTIONS.KICK:
        result = groupManager.kickUser(sender, msg.group, msg.dest, msg.reason);
        break;
      case GROUP_ACTIONS.BAN:
        result = groupManager.banUser(sender, msg.group, msg.dest, msg.reason);
        break;
      case GROUP_ACTIONS.UNBAN:
        result = groupManager.unbanUser(sender, msg.group, msg.dest);
        break;
      case GROUP_ACTIONS.STATES:
        result = groupManager.listStates(msg.group);
        break;
      default:
        return false;
    }

    if (result.error) {
      sendJson(client.socket, messageBuilder.createError(result.error, msg.action));
      return true;
    }

    // Pour gbroadcast, l'expéditeur reçoit la notification de message de groupe + confirmation
    if (result.notifyTargets && result.notification) {
      sendToUsers(result.notifyTargets, result.notification);
    }
    if (result.reply) {
      sendJson(client.socket, result.reply);
    }
    return true;
  }

  const server = net.createServer((socket) => {
    const clientId = `${socket.remoteAddress}:${socket.remotePort}`;
    debug('Nouvelle connexion: %s', clientId);

    const client = { socket, username: null, id: clientId, quitNotified: false };
    clients.set(clientId, client);
    let buffer = '';

    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();

      lines.filter((line) => line.trim() !== '').forEach((msgStr) => {
        try {
          const msg = JSON.parse(msgStr);
          debugMessages('Reçu de %s: %o', clientId, msg);

          if (!client.username && msg.action === CLIENT_ACTIONS.HELLO) {
            client.username = msg.sender || msg.username || `user_${clientId}`;
            debugClients('Connecté: %s', client.username);

            const userList = getOnlineUsers();
            broadcast({
              ...messageBuilder.createNotification(
                NOTIFICATION_EVENTS.USER_JOINED,
                `${client.username} a rejoint le chat`,
                userList
              ),
              action: SERVER_ACTIONS.NOTIFY_JOIN,
              sender: client.username
            }, clientId);

            sendJson(socket, {
              ...messageBuilder.createNotification(
                NOTIFICATION_EVENTS.WELCOME,
                `Bienvenue sur le chat TD4, ${client.username}!`,
                userList
              ),
              action: SERVER_ACTIONS.HELLO,
              sender: client.username,
              msg: `Bienvenue sur le chat TD4, ${client.username}!`
            });
            return;
          }

          if (!client.username) {
            sendJson(socket, messageBuilder.createError('Identifiez-vous d\'abord avec client-hello'));
            return;
          }

          if (handleGroupAction(client, msg)) return;

          switch (msg.action) {
            case CLIENT_ACTIONS.BROADCAST: {
              const text = msg.msg ?? msg.content ?? '';
              broadcast({
                ...messageBuilder.createChatMessage(client.username, text),
                action: SERVER_ACTIONS.BROADCAST
              }, clientId);
              break;
            }
            case CLIENT_ACTIONS.SEND: {
              const dest = msg.dest || msg.recipient;
              const text = msg.msg ?? msg.content ?? '';
              const target = findClientByUsername(dest);
              if (target) {
                sendJson(target.socket, {
                  ...messageBuilder.createPrivateMessage(client.username, dest, text),
                  action: SERVER_ACTIONS.SEND
                });
              } else {
                sendJson(socket, messageBuilder.createError(`Utilisateur "${dest}" non trouvé`, CLIENT_ACTIONS.SEND));
              }
              break;
            }
            case CLIENT_ACTIONS.LIST:
            case CLIENT_ACTIONS.LIST_CLIENTS: {
              const users = getOnlineUsers();
              sendJson(socket, {
                ...messageBuilder.createUserList(users),
                action: SERVER_ACTIONS.LIST_CLIENTS
              });
              break;
            }
            case CLIENT_ACTIONS.QUIT: {
              sendJson(socket, {
                type: MESSAGE_TYPES.NOTIFICATION,
                action: SERVER_ACTIONS.QUIT,
                sender: client.username,
                message: `Au revoir ${client.username}!`,
                timestamp: new Date().toISOString()
              });
              socket.end();
              break;
            }
            default:
              sendJson(socket, messageBuilder.createError(`Action non reconnue: ${msg.action}`));
          }
        } catch (e) {
          debug('Erreur parsing JSON: %s', e.message);
          sendJson(socket, messageBuilder.createError('JSON invalide'));
        }
      });
    });

    socket.on('close', () => {
      if (client.username && !client.quitNotified) {
        client.quitNotified = true;
        const userList = getOnlineUsers(clientId);
        broadcast({
          ...messageBuilder.createNotification(
            NOTIFICATION_EVENTS.USER_LEFT,
            `${client.username} a quitté le chat`,
            userList
          ),
          action: SERVER_ACTIONS.NOTIFY_LEAVE,
          sender: client.username
        }, clientId);
      }
      clients.delete(clientId);
    });

    socket.on('error', (err) => debug('Erreur socket: %s', err.message));
  });

  server.clientsMap = clients;
  server.groupManager = groupManager;
  return server;
}

if (require.main === module) {
  const server = createChatServer();
  server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
    console.log(`Serveur TD4 démarré sur ${DEFAULT_HOST}:${DEFAULT_PORT}`);
  });
}

module.exports = { createChatServer };
