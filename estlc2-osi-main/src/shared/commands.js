// src/shared/commands.js
const { CLIENT_ACTIONS, GROUP_ACTIONS } = require('./constants');

/**
 * Parse une ligne saisie par l'utilisateur (TD3 + TD4) en payload JSON prêt à envoyer.
 */
function parseUserInput(rawInput, username) {
  const input = rawInput.trim();
  if (!input) return null;

  if (input === 'q' || input === 'q;') {
    return { isQuit: true, payload: { sender: username, action: CLIENT_ACTIONS.QUIT } };
  }

  if (input === 'ls' || input === 'ls;' || input === '/users') {
    return { payload: { sender: username, action: CLIENT_ACTIONS.LIST_CLIENTS } };
  }

  if (input === 'groups;' || input === 'groups') {
    return { payload: { name: username, sender: username, action: GROUP_ACTIONS.GROUPS } };
  }

  if (input.startsWith('s;')) {
    const parts = input.split(';');
    const dest = (parts[1] || '').trim();
    const msg = parts.slice(2).join(';').trim();
    if (!dest || !msg) return { error: 'Syntaxe: s;destinataire;message' };
    return { payload: { sender: username, dest, msg, action: CLIENT_ACTIONS.SEND } };
  }

  if (input.startsWith('b;')) {
    const msg = input.slice(2).trim();
    if (!msg) return { error: 'Syntaxe: b;message' };
    return { payload: { sender: username, msg, action: CLIENT_ACTIONS.BROADCAST } };
  }

  if (input.startsWith('cg;')) {
    const group = input.slice(3).trim().replace(/;$/, '');
    if (!group) return { error: 'Syntaxe: cg;nom_groupe' };
    return { payload: { sender: username, group, action: GROUP_ACTIONS.CREATE } };
  }

  if (input.startsWith('j;')) {
    const group = input.slice(2).trim().replace(/;$/, '');
    if (!group) return { error: 'Syntaxe: j;nom_groupe' };
    return { payload: { sender: username, group, action: GROUP_ACTIONS.JOIN } };
  }

  if (input.startsWith('bg;')) {
    const parts = input.split(';');
    const group = (parts[1] || '').trim();
    const msg = parts.slice(2).join(';').trim();
    if (!group || !msg) return { error: 'Syntaxe: bg;nom_groupe;message' };
    return { payload: { sender: username, group, msg, action: GROUP_ACTIONS.BROADCAST } };
  }

  if (input.startsWith('members;')) {
    const group = input.slice(8).trim().replace(/;$/, '');
    if (!group) return { error: 'Syntaxe: members;nom_groupe' };
    return { payload: { sender: username, group, action: GROUP_ACTIONS.MEMBERS } };
  }

  if (input.startsWith('messages;')) {
    const group = input.slice(9).trim().replace(/;$/, '');
    if (!group) return { error: 'Syntaxe: messages;nom_groupe' };
    return { payload: { sender: username, group, action: GROUP_ACTIONS.MESSAGES } };
  }

  if (input.startsWith('leave;')) {
    const group = input.slice(6).trim().replace(/;$/, '');
    if (!group) return { error: 'Syntaxe: leave;nom_groupe' };
    return { payload: { sender: username, group, action: GROUP_ACTIONS.LEAVE } };
  }

  if (input.startsWith('invite;')) {
    const parts = input.split(';');
    const group = (parts[1] || '').trim();
    const dest = (parts[2] || '').trim();
    if (!group || !dest) return { error: 'Syntaxe: invite;groupe;destinataire' };
    return { payload: { sender: username, group, dest, action: GROUP_ACTIONS.INVITE } };
  }

  if (input.startsWith('kick;')) {
    const parts = input.split(';');
    const group = (parts[1] || '').trim();
    const dest = (parts[2] || '').trim();
    const reason = parts.slice(3).join(';').trim() || 'Aucune raison spécifiée';
    if (!group || !dest) return { error: 'Syntaxe: kick;groupe;destinataire;raison' };
    return { payload: { sender: username, group, dest, reason, action: GROUP_ACTIONS.KICK } };
  }

  if (input.startsWith('ban;')) {
    const parts = input.split(';');
    const group = (parts[1] || '').trim();
    const dest = (parts[2] || '').trim();
    const reason = parts.slice(3).join(';').trim() || 'Aucune raison spécifiée';
    if (!group || !dest) return { error: 'Syntaxe: ban;groupe;destinataire;raison' };
    return { payload: { sender: username, group, dest, reason, action: GROUP_ACTIONS.BAN } };
  }

  if (input.startsWith('unban;')) {
    const parts = input.split(';');
    const group = (parts[1] || '').trim();
    const dest = (parts[2] || '').trim();
    if (!group || !dest) return { error: 'Syntaxe: unban;groupe;destinataire' };
    return { payload: { sender: username, group, dest, action: GROUP_ACTIONS.UNBAN } };
  }

  if (input.startsWith('states;')) {
    const group = input.slice(7).trim().replace(/;$/, '');
    if (!group) return { error: 'Syntaxe: states;nom_groupe' };
    return { payload: { sender: username, group, action: GROUP_ACTIONS.STATES } };
  }

  // Par défaut, un texte libre est envoyé en broadcast
  return { payload: { sender: username, msg: input, action: CLIENT_ACTIONS.BROADCAST } };
}

module.exports = { parseUserInput };
