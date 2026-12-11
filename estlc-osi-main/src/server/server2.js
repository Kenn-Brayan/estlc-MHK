// src/server/server2.js
const net = require('net');
require('dotenv').config();
const debug = require('debug')('app:server');
const debugClients = require('debug')('app:clients');
const debugMessages = require('debug')('app:messages');

const { MESSAGE_TYPES, NOTIFICATION_EVENTS, CLIENT_ACTIONS, SERVER_ACTIONS } = require('../shared/constants');
const messageBuilder = require('../shared/messageBuilder');
const commands = require('../shared/commands');

const DEFAULT_HOST = process.env.HOST || '127.0.0.1';
const DEFAULT_PORT = Number(process.env.PORT) || 8080;

function sendJson(socket, payload) {
    if (socket && !socket.destroyed) {
        socket.write(JSON.stringify(payload) + '\n');
    }
}

function createChatServer() {
    const clients = new Map();

    function getOnlineUsers(excludeId = null) {
        return Array.from(clients.values())
            .filter(c => c.username && c.id !== excludeId)
            .map(c => c.username);
    }

    function broadcast(msg, excludeId = null) {
        const data = JSON.stringify(msg) + '\n';
        clients.forEach((client, id) => {
            if (id !== excludeId && client.username && !client.socket.destroyed) {
                client.socket.write(data);
            }
        });
        debugMessages('Message broadcast: %o', msg);
    }

    function sendPrivateMessage(sender, recipientName, message) {
        let recipientFound = false;
        clients.forEach((client) => {
            if (client.username === recipientName) {
                sendJson(client.socket, message);
                recipientFound = true;
            }
        });

        if (!recipientFound) {
            const notFoundMsg = messageBuilder.createError(`Utilisateur "${recipientName}" non trouvé`);
            sendJson(sender.socket, notFoundMsg);
            return false;
        }
        return true;
    }

    function sendClientList(client) {
        const userList = getOnlineUsers();
        const listMsg = {
            ...messageBuilder.createUserList(userList),
            action: SERVER_ACTIONS.LIST_CLIENTS,
            clients: userList
        };
        sendJson(client.socket, listMsg);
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

            lines.filter(line => line.trim() !== '').forEach((msgStr) => {
                try {
                    const msg = JSON.parse(msgStr);
                    debugMessages('Message reçu de %s: %o', clientId, msg);

                    if (msg.type === 'command') {
                        commands.handleCommand(msg.content, socket, clients, client.username);
                        return;
                    }

                    if (!client.username && msg.action === CLIENT_ACTIONS.HELLO) {
                        client.username = msg.sender || msg.username || `user_${clientId}`;
                        debugClients('Nouvel utilisateur connecté: %s', client.username);

                        const userList = getOnlineUsers();
                        const joinNotification = {
                            ...messageBuilder.createNotification(
                                NOTIFICATION_EVENTS.USER_JOINED,
                                `${client.username} a rejoint le chat`,
                                userList
                            ),
                            action: SERVER_ACTIONS.NOTIFY_JOIN,
                            sender: client.username
                        };
                        broadcast(joinNotification, clientId);

                        const welcomeMsg = {
                            ...messageBuilder.createNotification(
                                NOTIFICATION_EVENTS.WELCOME,
                                `Bienvenue sur le chat, ${client.username}!`,
                                userList
                            ),
                            action: SERVER_ACTIONS.HELLO,
                            sender: client.username,
                            msg: `Bienvenue sur le chat, ${client.username}!`
                        };
                        sendJson(socket, welcomeMsg);
                        return;
                    }

                    if (!client.username) {
                        sendJson(socket, messageBuilder.createError('Veuillez d\'abord vous identifier avec client-hello'));
                        return;
                    }

                    switch (msg.action) {
                        case CLIENT_ACTIONS.BROADCAST: {
                            const text = msg.msg ?? msg.content ?? '';
                            const broadcastMsg = {
                                ...messageBuilder.createChatMessage(client.username, text),
                                action: SERVER_ACTIONS.BROADCAST,
                                msg: text
                            };
                            broadcast(broadcastMsg, clientId);
                            break;
                        }

                        case CLIENT_ACTIONS.SEND: {
                            const recipient = msg.dest || msg.recipient;
                            const text = msg.msg ?? msg.content ?? '';
                            if (recipient && text) {
                                const privateMsg = {
                                    ...messageBuilder.createPrivateMessage(client.username, recipient, text),
                                    action: SERVER_ACTIONS.SEND,
                                    sender: client.username,
                                    dest: recipient,
                                    msg: text
                                };
                                sendPrivateMessage(client, recipient, privateMsg);
                            } else {
                                sendJson(socket, messageBuilder.createError('Destinataire ou message manquant'));
                            }
                            break;
                        }

                        case CLIENT_ACTIONS.LIST:
                        case CLIENT_ACTIONS.LIST_CLIENTS:
                            sendClientList(client);
                            break;

                        case CLIENT_ACTIONS.QUIT: {
                            sendJson(socket, {
                                type: MESSAGE_TYPES.NOTIFICATION,
                                action: SERVER_ACTIONS.QUIT,
                                sender: client.username,
                                msg: `Au revoir ${client.username}!`,
                                message: `Au revoir ${client.username}!`,
                                timestamp: new Date().toISOString()
                            });
                            socket.end();
                            break;
                        }

                        default:
                            sendJson(socket, messageBuilder.createError(`Action non reconnue: ${msg.action}`));
                            break;
                    }
                } catch (e) {
                    debug('Erreur de parsing du message: %s', e.message);
                    sendJson(socket, messageBuilder.createError('Format JSON invalide'));
                }
            });
        });

        socket.on('close', () => {
            if (client.username && !client.quitNotified) {
                client.quitNotified = true;
                debugClients('Déconnexion: %s', client.username);

                const userList = getOnlineUsers(clientId);
                const leaveNotification = {
                    ...messageBuilder.createNotification(
                        NOTIFICATION_EVENTS.USER_LEFT,
                        `${client.username} a quitté le chat`,
                        userList
                    ),
                    action: SERVER_ACTIONS.NOTIFY_LEAVE,
                    sender: client.username
                };
                broadcast(leaveNotification, clientId);
            }
            clients.delete(clientId);
        });

        socket.on('error', (error) => {
            debug('Erreur de socket: %s', error.message);
        });
    });

    server.broadcast = broadcast;
    server.clientsMap = clients;
    return server;
}

if (require.main === module) {
    const server = createChatServer();
    server.listen(DEFAULT_PORT, DEFAULT_HOST, () => {
        console.log(`Serveur TD3 démarré sur ${DEFAULT_HOST}:${DEFAULT_PORT}`);
        debug(`En attente de connexions sur ${DEFAULT_HOST}:${DEFAULT_PORT}`);
    });

    process.on('SIGINT', () => {
        console.log('\nArrêt du serveur...');
        server.clientsMap.forEach(c => c.socket.end());
        server.close(() => {
            console.log('Serveur arrêté');
            process.exit(0);
        });
    });
}

module.exports = {
    createChatServer
};
