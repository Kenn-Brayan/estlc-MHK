// src/client/client9.js
const net = require('net');
require('dotenv').config();
const debug = require('debug')('app:client');
const chalk = require('chalk');
const readline = require('readline');
const { MESSAGE_TYPES, CLIENT_ACTIONS } = require('../shared/constants');

// Configuration de yargs
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const argv = yargs(hideBin(process.argv))
    .option('name', {
        alias: 'n',
        type: 'string',
        description: "Votre nom d'utilisateur",
        default: 'Anonyme'
    })
    .option('host', {
        alias: 'h',
        type: 'string',
        description: 'Adresse du serveur',
        default: process.env.HOST || '127.0.0.1'
    })
    .option('port', {
        alias: 'p',
        type: 'number',
        description: 'Port du serveur',
        default: Number(process.env.PORT) || 8080
    })
    .help()
    .argv;

class ChatUI {
    constructor(username) {
        this.username = username;
    }

    displayWelcome() {
        console.log(chalk.green.bold('\n=== Bienvenue sur le chat OSI (TD3) ===\n'));
        console.log(chalk.blue(`Connecté en tant que: ${this.username}`));
        console.log(chalk.yellow('\nCommandes disponibles:'));
        console.log('- b;message              : diffuser un message à tous');
        console.log('- s;destinataire;message : envoyer un message privé');
        console.log('- ls; (ou /users)        : lister les utilisateurs connectés');
        console.log('- q;                     : quitter proprement\n');
    }

    displayMessage(message) {
        const timestamp = new Date().toLocaleTimeString();

        switch (message.type) {
            case MESSAGE_TYPES.NOTIFICATION:
                console.log(chalk.yellow(`\n[${timestamp}] [SYSTÈME] ${message.message || message.msg}`));
                if (message.usersOnline && message.usersOnline.length > 0) {
                    console.log('Utilisateurs en ligne: ' + message.usersOnline.join(', '));
                }
                break;

            case MESSAGE_TYPES.PRIVATE:
                console.log(chalk.magenta(`\n[${timestamp}] [PRIVÉ] ${message.from || message.sender} -> ${message.content || message.msg}`));
                break;

            case MESSAGE_TYPES.MESSAGE:
                console.log(chalk.blue(`[${timestamp}] ${message.sender}: ${message.content || message.msg}`));
                break;

            case MESSAGE_TYPES.USER_LIST:
                console.log(chalk.green('\n=== Utilisateurs connectés ==='));
                if (message.users && message.users.length > 0) {
                    message.users.forEach(user => console.log(`- ${user}`));
                } else {
                    console.log('Aucun utilisateur connecté');
                }
                console.log('=============================');
                break;

            case MESSAGE_TYPES.ERROR:
                console.error(chalk.red(`\n[${timestamp}] [ERREUR] ${message.message}`));
                break;

            default:
                debug('Message reçu:', message);
        }
    }

    displayError(error) {
        console.error(chalk.red(`\n[ERREUR] ${error}`));
    }
}

function parseUserInput(rawInput, username) {
    const input = rawInput.trim();
    if (!input) return null;

    if (input === 'q' || input === 'q;') {
        return {
            isQuit: true,
            payload: { sender: username, action: CLIENT_ACTIONS.QUIT, timestamp: new Date().toISOString() }
        };
    }

    if (input === 'ls' || input === 'ls;' || input === '/users') {
        return {
            payload: { sender: username, action: CLIENT_ACTIONS.LIST_CLIENTS, timestamp: new Date().toISOString() }
        };
    }

    if (input.startsWith('s;')) {
        const parts = input.split(';');
        if (parts.length >= 3 && parts[1].trim() && parts.slice(2).join(';').trim()) {
            const dest = parts[1].trim();
            const content = parts.slice(2).join(';').trim();
            return {
                payload: {
                    sender: username,
                    dest,
                    msg: content,
                    action: CLIENT_ACTIONS.SEND,
                    timestamp: new Date().toISOString()
                }
            };
        }
        return { error: 'Format incorrect. Utilisez: s;destinataire;message' };
    }

    if (input.startsWith('/msg ')) {
        const parts = input.slice(5).trim().split(' ');
        if (parts.length >= 2) {
            const dest = parts[0];
            const content = parts.slice(1).join(' ');
            return {
                payload: {
                    sender: username,
                    dest,
                    msg: content,
                    action: CLIENT_ACTIONS.SEND,
                    timestamp: new Date().toISOString()
                }
            };
        }
        return { error: 'Format incorrect. Utilisez: /msg destinataire message' };
    }

    const content = input.startsWith('b;') ? input.slice(2).trim() : input;
    if (!content) return { error: 'Message vide' };

    return {
        payload: {
            sender: username,
            msg: content,
            action: CLIENT_ACTIONS.BROADCAST,
            timestamp: new Date().toISOString()
        }
    };
}

if (require.main === module) {
    const { host: HOST, port: PORT, name: username } = argv;
    const ui = new ChatUI(username);
    const client = new net.Socket();
    let buffer = '';

    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        prompt: '> '
    });

    client.connect(PORT, HOST, () => {
        debug('Connecté au serveur %s:%d', HOST, PORT);
        client.write(JSON.stringify({
            action: CLIENT_ACTIONS.HELLO,
            sender: username,
            username,
            timestamp: new Date().toISOString()
        }) + '\n');
        ui.displayWelcome();
        rl.prompt();
    });

    client.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop();
        lines.filter(Boolean).forEach((msgStr) => {
            try {
                const msg = JSON.parse(msgStr);
                ui.displayMessage(msg);
                rl.prompt();
            } catch (e) {
                debug('Erreur de parsing du message: %s', e.message);
            }
        });
    });

    rl.on('line', (line) => {
        const parsed = parseUserInput(line, username);
        if (!parsed) {
            rl.prompt();
            return;
        }
        if (parsed.error) {
            ui.displayError(parsed.error);
            rl.prompt();
            return;
        }
        client.write(JSON.stringify(parsed.payload) + '\n');
        if (parsed.isQuit) {
            rl.close();
            return;
        }
        rl.prompt();
    });

    client.on('error', (err) => {
        ui.displayError(`Erreur de connexion: ${err.message}`);
        process.exit(1);
    });

    client.on('close', () => {
        console.log(chalk.yellow('\nDéconnecté du serveur'));
        process.exit(0);
    });

    process.on('SIGINT', () => {
        client.write(JSON.stringify({ sender: username, action: CLIENT_ACTIONS.QUIT }) + '\n');
        client.end();
    });
}

module.exports = { ChatUI, parseUserInput };
