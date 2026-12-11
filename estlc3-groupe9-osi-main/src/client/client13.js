// src/client/client13.js
const net = require('net');
require('dotenv').config();
const debug = require('debug')('app:client');
const chalk = require('chalk');
const readline = require('readline');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');

const { MESSAGE_TYPES, CRYPTO_ACTIONS, AUTH_ACTIONS, CLIENT_ACTIONS, GROUP_ACTIONS, SERVER_ACTIONS } = require('../shared/constants');
const { createECDHKeyPair, deriveAesKey, encryptJson, decryptJson } = require('../shared/cryptoUtils');
const { parseUserInput } = require('../shared/commands');

const argv = yargs(hideBin(process.argv))
  .option('name', { alias: 'n', type: 'string', description: "Nom d'utilisateur" })
  .option('password', { alias: 'w', type: 'string', description: 'Mot de passe' })
  .option('register', { alias: 'r', type: 'boolean', default: false, description: 'Créer un compte' })
  .option('host', { alias: 'h', type: 'string', default: process.env.HOST || '127.0.0.1' })
  .option('port', { alias: 'p', type: 'number', default: Number(process.env.PORT) || 8080 })
  .help()
  .argv;

function displayServerMessage(msg) {
  const ts = new Date().toLocaleTimeString();
  if (msg.type === MESSAGE_TYPES.ERROR || msg.status === 'error') {
    console.error(chalk.red(`[${ts}] [ERREUR] ${msg.message || msg.msg}`));
    return;
  }
  if (msg.type === MESSAGE_TYPES.AUTH) {
    const color = msg.action === SERVER_ACTIONS.AUTH_SUCCESS ? chalk.green : chalk.red;
    console.log(color(`[${ts}] [AUTH] ${msg.msg || msg.message}`));
    return;
  }
  if (msg.type === MESSAGE_TYPES.GROUP) {
    if (msg.action === GROUP_ACTIONS.BROADCAST && msg.sender && msg.msg) {
      console.log(chalk.cyan(`[${ts}] [#${msg.group}] ${msg.sender}: ${msg.msg}`));
    } else if (msg.members) {
      console.log(chalk.green(`[${ts}] Membres #${msg.group}: ${msg.members.join(', ')}`));
    } else if (msg.messages) {
      msg.messages.forEach((m) => console.log(`  [${m.timestamp}] ${m.sender}: ${m.msg}`));
    } else if (msg.groups) {
      msg.groups.forEach((g) => console.log(`  - ${g.name} (owner: ${g.owner})`));
    } else if (msg.states) {
      msg.states.forEach((s) => console.log(`  [${s.timestamp}] ${s.event}: ${s.message}`));
    } else if (msg.message) {
      console.log(chalk.yellow(`[${ts}] [GROUPE] ${msg.message}`));
    }
    return;
  }
  switch (msg.type) {
    case MESSAGE_TYPES.NOTIFICATION:
      console.log(chalk.yellow(`[${ts}] [SYSTÈME] ${msg.message}`));
      break;
    case MESSAGE_TYPES.PRIVATE:
      console.log(chalk.magenta(`[${ts}] [PRIVÉ] ${msg.from}: ${msg.content}`));
      break;
    case MESSAGE_TYPES.MESSAGE:
      console.log(chalk.blue(`[${ts}] ${msg.sender}: ${msg.content}`));
      break;
    case MESSAGE_TYPES.USER_LIST:
      console.log(chalk.green(`[${ts}] Connectés: ${(msg.users || []).join(', ')}`));
      break;
    default:
      debug('Message:', msg);
  }
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });
  const ask = (q) => new Promise((resolve) => rl.question(q, resolve));

  (async () => {
    const username = argv.name || (await ask('Nom utilisateur: ')).trim();
    const password = argv.password || (await ask('Mot de passe: ')).trim();
    const isRegister = argv.register || (await ask('Créer un nouveau compte ? (o/N): ')).trim().toLowerCase() === 'o';

    const client = new net.Socket();
    const { ecdh, publicKeyHex } = createECDHKeyPair();
    let aesKey = null;
    let authenticated = false;
    let buffer = '';

    function sendEncrypted(payload) {
      client.write(JSON.stringify(encryptJson(payload, aesKey)) + '\n');
    }

    client.connect(argv.port, argv.host, () => {
      console.log(chalk.gray('Établissement de la session chiffrée ECDH...'));
      client.write(JSON.stringify({ action: CRYPTO_ACTIONS.ECDH_CLIENT_PUB, publicKey: publicKeyHex }) + '\n');
    });

    client.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();

      lines.filter(Boolean).forEach((line) => {
        const raw = JSON.parse(line);
        if (!aesKey && raw.action === CRYPTO_ACTIONS.ECDH_SERVER_PUB) {
          aesKey = deriveAesKey(ecdh, raw.publicKey);
          console.log(chalk.green('Canal chiffré AES-256-CBC établi !'));
          sendEncrypted({
            action: isRegister ? AUTH_ACTIONS.REGISTER : AUTH_ACTIONS.LOGIN,
            username,
            password
          });
          return;
        }

        const msg = raw.encrypted ? decryptJson(raw, aesKey) : raw;
        displayServerMessage(msg);
        if (msg.action === SERVER_ACTIONS.AUTH_SUCCESS) {
          authenticated = true;
          rl.prompt();
        } else if (msg.action === SERVER_ACTIONS.AUTH_FAILED) {
          client.end();
        } else if (authenticated) {
          rl.prompt();
        }
      });
    });

    rl.on('line', (line) => {
      if (!authenticated) return;
      const parsed = parseUserInput(line, username);
      if (!parsed) return rl.prompt();
      if (parsed.error) {
        console.error(chalk.red(parsed.error));
        return rl.prompt();
      }
      sendEncrypted(parsed.payload);
      if (parsed.isQuit) rl.close();
      else rl.prompt();
    });

    client.on('close', () => {
      console.log(chalk.yellow('\nDéconnecté.'));
      process.exit(0);
    });
  })();
}
