// src/client/client9.js
const net = require('net');
require('dotenv').config();
const debug = require('debug')('app:client');
const chalk = require('chalk');
const readline = require('readline');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');

const { MESSAGE_TYPES, CLIENT_ACTIONS, GROUP_ACTIONS } = require('../shared/constants');
const { parseUserInput } = require('../shared/commands');

const argv = yargs(hideBin(process.argv))
  .option('name', { alias: 'n', type: 'string', default: 'Anonyme', description: 'Nom utilisateur' })
  .option('host', { alias: 'h', type: 'string', default: process.env.HOST || '127.0.0.1' })
  .option('port', { alias: 'p', type: 'number', default: Number(process.env.PORT) || 8080 })
  .help()
  .argv;

function displayHelp(username) {
  console.log(chalk.green.bold('\n=== Chat OSI TD4 (Groupes + Interopérable) ==='));
  console.log(chalk.blue(`Connecté en tant que: ${username}`));
  console.log(chalk.yellow('\nCommandes:'));
  console.log('  b;message                  | s;dest;message            | ls; | q;');
  console.log('  cg;groupe                  | j;groupe                  | bg;groupe;message');
  console.log('  members;groupe             | messages;groupe           | groups; | leave;groupe');
  console.log('  invite;groupe;dest         | kick;groupe;dest;raison   | ban;groupe;dest;raison');
  console.log('  unban;groupe;dest          | states;groupe\n');
}

function displayServerMessage(msg) {
  const ts = new Date().toLocaleTimeString();

  if (msg.type === MESSAGE_TYPES.ERROR || msg.status === 'error') {
    console.error(chalk.red(`[${ts}] [ERREUR] ${msg.message || msg.msg}`));
    return;
  }

  if (msg.type === MESSAGE_TYPES.GROUP) {
    if (msg.action === GROUP_ACTIONS.BROADCAST && msg.sender && msg.msg) {
      console.log(chalk.cyan(`[${ts}] [#${msg.group}] ${msg.sender}: ${msg.msg}`));
    } else if (msg.action === GROUP_ACTIONS.MEMBERS && msg.members) {
      console.log(chalk.green(`[${ts}] Membres de #${msg.group} (owner: ${msg.owner}): ${msg.members.join(', ')}`));
    } else if (msg.action === GROUP_ACTIONS.MESSAGES && msg.messages) {
      console.log(chalk.green(`\n=== Historique #${msg.group} ===`));
      msg.messages.forEach((m) => console.log(`  [${m.timestamp}] ${m.sender}: ${m.msg}`));
    } else if (msg.action === GROUP_ACTIONS.GROUPS && msg.groups) {
      console.log(chalk.green('\n=== Groupes disponibles ==='));
      msg.groups.forEach((g) => console.log(`  - ${g.name} (owner: ${g.owner}, membres: ${g.memberCount})`));
    } else if (msg.action === GROUP_ACTIONS.STATES && msg.states) {
      console.log(chalk.green(`\n=== Événements #${msg.group} ===`));
      msg.states.forEach((s) => console.log(`  [${s.timestamp}] ${s.event}: ${s.message}`));
    } else if (msg.message) {
      console.log(chalk.yellow(`[${ts}] [GROUPE #${msg.group || ''}] ${msg.message}`));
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
  const { host: HOST, port: PORT, name: username } = argv;
  const client = new net.Socket();
  let buffer = '';
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: '> ' });

  client.connect(PORT, HOST, () => {
    client.write(JSON.stringify({ sender: username, action: CLIENT_ACTIONS.HELLO }) + '\n');
    displayHelp(username);
    rl.prompt();
  });

  client.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.filter(Boolean).forEach((line) => {
      try {
        displayServerMessage(JSON.parse(line));
        rl.prompt();
      } catch (e) {
        debug('JSON parse error:', e.message);
      }
    });
  });

  rl.on('line', (line) => {
    const parsed = parseUserInput(line, username);
    if (!parsed) return rl.prompt();
    if (parsed.error) {
      console.error(chalk.red(parsed.error));
      return rl.prompt();
    }
    client.write(JSON.stringify(parsed.payload) + '\n');
    if (parsed.isQuit) rl.close();
    else rl.prompt();
  });

  client.on('close', () => {
    console.log(chalk.yellow('\nDéconnecté du serveur'));
    process.exit(0);
  });

  client.on('error', (err) => {
    console.error(chalk.red(`Erreur: ${err.message}`));
    process.exit(1);
  });
}

module.exports = { displayServerMessage };
