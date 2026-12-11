// src/server/server10.js
const net = require('net');
require('dotenv').config();
const debug = require('debug')('app:server');
const debugClients = require('debug')('app:clients');
const debugMessages = require('debug')('app:messages');

const {
  MESSAGE_TYPES,
  NOTIFICATION_EVENTS,
  CRYPTO_ACTIONS,
  AUTH_ACTIONS,
  CLIENT_ACTIONS,
  GROUP_ACTIONS,
  SERVER_ACTIONS
} = require('../shared/constants');
const messageBuilder = require('../shared/messageBuilder');
const { createECDHKeyPair, deriveAesKey, encryptJson, decryptJson } = require('../shared/cryptoUtils');
const AuthDB = require('./authDb');
const GroupManager = require('./groupManager');

const DEFAULT_HOST = process.env.HOST || '127.0.0.1';
const DEFAULT_PORT = Number(process.env.PORT) || 8080;

function writeLine(socket, payload) {
  if (socket && !socket.destroyed) {
    socket.write(JSON.stringify(payload) + '\n');
  }
}

function sendSecure(client, payload) {
  if (!client || !client.socket || client.socket.destroyed) return;
  if (client.aesKey) {
    writeLine(client.socket, encryptJson(payload, client.aesKey));
  } else {
    writeLine(client.socket, payload);
  }
}

async function createSecureChatServer({ dbPath } = {}) {
  const authDb = new AuthDB(dbPath);
  await authDb.init();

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
      if (target) sendSecure(target, payload);
    });
  }

  function broadcast(msg, excludeId = null) {
    clients.forEach((c, id) => {
      if (id !== excludeId && c.username) {
        sendSecure(c, msg);
      }
    });
    debugMessages('Broadcast chiffré: %o', msg);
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
      sendSecure(client, messageBuilder.createError(result.error, msg.action));
      return true;
    }
    if (result.notifyTargets && result.notification) sendToUsers(result.notifyTargets, result.notification);
    if (result.reply) sendSecure(client, result.reply);
    return true;
  }

  async function handleAuth(client, msg) {
    const username = msg.username || msg.sender;
    const password = msg.password;

    if (findClientByUsername(username)) {
      sendSecure(client, {
        type: MESSAGE_TYPES.AUTH,
        action: SERVER_ACTIONS.AUTH_FAILED,
        message: `Utilisateur "${username}" déjà connecté`
      });
      return;
    }

    const res =
      msg.action === AUTH_ACTIONS.REGISTER || msg.register
        ? await authDb.registerUser(username, password)
        : await authDb.authenticateUser(username, password);

    if (!res.ok) {
      sendSecure(client, {
        type: MESSAGE_TYPES.AUTH,
        action: SERVER_ACTIONS.AUTH_FAILED,
        message: res.error
      });
      return;
    }

    client.username = res.user.username;
    debugClients('Authentifié (chiffré): %s', client.username);

    const userList = getOnlineUsers();
    broadcast(
      {
        ...messageBuilder.createNotification(
          NOTIFICATION_EVENTS.USER_JOINED,
          `${client.username} a rejoint le chat`,
          userList
        ),
        action: SERVER_ACTIONS.NOTIFY_JOIN,
        sender: client.username
      },
      client.id
    );

    sendSecure(client, {
      type: MESSAGE_TYPES.AUTH,
      action: SERVER_ACTIONS.AUTH_SUCCESS,
      sender: client.username,
      msg: `Authentification réussie. Bienvenue ${client.username}!`,
      usersOnline: userList,
      timestamp: new Date().toISOString()
    });
  }

  const server = net.createServer((socket) => {
    const clientId = `${socket.remoteAddress}:${socket.remotePort}`;
    debug('Nouvelle connexion TCP: %s', clientId);

    const client = { socket, id: clientId, username: null, aesKey: null, quitNotified: false };
    clients.set(clientId, client);
    let buffer = '';

    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();

      lines
        .filter((line) => line.trim() !== '')
        .forEach(async (line) => {
          try {
            const raw = JSON.parse(line);

            // Étape 1 : Handshake ECDH en clair pour établir le secret partagé AES-256-CBC
            if (!client.aesKey) {
              if (raw.action === CRYPTO_ACTIONS.ECDH_CLIENT_PUB && raw.publicKey) {
                const { ecdh, publicKeyHex } = createECDHKeyPair();
                client.aesKey = deriveAesKey(ecdh, raw.publicKey);
                writeLine(socket, {
                  type: MESSAGE_TYPES.CRYPTO,
                  action: CRYPTO_ACTIONS.ECDH_SERVER_PUB,
                  publicKey: publicKeyHex
                });
                debug('Secret partagé ECDH établi pour %s', clientId);
              } else {
                writeLine(socket, messageBuilder.createError('Handshake ECDH requis avant toute communication'));
              }
              return;
            }

            // Étape 2 : Tout message après ECDH doit être chiffré en AES-256-CBC
            let msg;
            try {
              msg = decryptJson(raw, client.aesKey);
            } catch (decryptErr) {
              sendSecure(client, messageBuilder.createError(`Échec déchiffrement: ${decryptErr.message}`));
              return;
            }

            // Étape 3 : Authentification bcrypt + SQLite requise avant les commandes chat
            if (!client.username) {
              if (
                msg.action === AUTH_ACTIONS.REGISTER ||
                msg.action === AUTH_ACTIONS.LOGIN ||
                msg.action === CLIENT_ACTIONS.HELLO
              ) {
                await handleAuth(client, msg);
              } else {
                sendSecure(client, messageBuilder.createError('Authentification requise (client-register / client-login)'));
              }
              return;
            }

            if (handleGroupAction(client, msg)) return;

            switch (msg.action) {
              case CLIENT_ACTIONS.BROADCAST: {
                const text = msg.msg ?? msg.content ?? '';
                broadcast(
                  {
                    ...messageBuilder.createChatMessage(client.username, text),
                    action: SERVER_ACTIONS.BROADCAST
                  },
                  client.id
                );
                break;
              }
              case CLIENT_ACTIONS.SEND: {
                const dest = msg.dest || msg.recipient;
                const text = msg.msg ?? msg.content ?? '';
                const target = findClientByUsername(dest);
                if (target) {
                  sendSecure(target, {
                    ...messageBuilder.createPrivateMessage(client.username, dest, text),
                    action: SERVER_ACTIONS.SEND
                  });
                } else {
                  sendSecure(client, messageBuilder.createError(`Utilisateur "${dest}" non trouvé`, CLIENT_ACTIONS.SEND));
                }
                break;
              }
              case CLIENT_ACTIONS.LIST:
              case CLIENT_ACTIONS.LIST_CLIENTS:
                sendSecure(client, {
                  ...messageBuilder.createUserList(getOnlineUsers()),
                  action: SERVER_ACTIONS.LIST_CLIENTS
                });
                break;
              case CLIENT_ACTIONS.QUIT:
                sendSecure(client, {
                  type: MESSAGE_TYPES.NOTIFICATION,
                  action: SERVER_ACTIONS.QUIT,
                  sender: client.username,
                  message: `Au revoir ${client.username}!`,
                  timestamp: new Date().toISOString()
                });
                socket.end();
                break;
              default:
                sendSecure(client, messageBuilder.createError(`Action non reconnue: ${msg.action}`));
            }
          } catch (e) {
            debug('Erreur traitement message: %s', e.message);
            sendSecure(client, messageBuilder.createError('Message invalide'));
          }
        });
    });

    socket.on('close', () => {
      if (client.username && !client.quitNotified) {
        client.quitNotified = true;
        broadcast(
          {
            ...messageBuilder.createNotification(
              NOTIFICATION_EVENTS.USER_LEFT,
              `${client.username} a quitté le chat`,
              getOnlineUsers(clientId)
            ),
            action: SERVER_ACTIONS.NOTIFY_LEAVE,
            sender: client.username
          },
          clientId
        );
      }
      clients.delete(clientId);
    });

    socket.on('error', (err) => debug('Erreur socket: %s', err.message));
  });

  server.clientsMap = clients;
  server.authDb = authDb;
  server.groupManager = groupManager;
  return server;
}

if (require.main === module) {
  createSecureChatServer()
    .then((server) => {
      server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
        console.log(`Serveur TD5 (ECDH + AES-256-CBC + SQLite/bcrypt) sur ${DEFAULT_HOST}:${DEFAULT_PORT}`);
      });
    })
    .catch((err) => {
      console.error('Erreur démarrage serveur TD5:', err);
      process.exit(1);
    });
}

module.exports = { createSecureChatServer };
