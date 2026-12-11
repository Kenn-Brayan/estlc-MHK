// src/server/groupManager.js
const { GROUP_ACTIONS, NOTIFICATION_EVENTS } = require('../shared/constants');
const messageBuilder = require('../shared/messageBuilder');

class GroupManager {
  constructor() {
    this.groups = new Map();
  }

  _recordState(groupInfo, event) {
    groupInfo.states.push({
      ...event,
      timestamp: new Date().toISOString()
    });
  }

  createGroup(sender, groupName) {
    if (!groupName) return { error: 'Nom de groupe manquant' };
    if (this.groups.has(groupName)) return { error: `Le groupe "${groupName}" existe déjà` };

    const groupInfo = {
      name: groupName,
      owner: sender,
      members: new Set([sender]),
      banned: new Set(),
      invited: new Set(),
      messages: [],
      states: []
    };
    this._recordState(groupInfo, {
      event: 'created',
      actor: sender,
      message: `${sender} a créé le groupe ${groupName}`
    });
    this.groups.set(groupName, groupInfo);

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.CREATE, groupName, {
        owner: sender,
        message: `Groupe ${groupName} créé avec succès`
      })
    };
  }

  joinGroup(sender, groupName) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (groupInfo.banned.has(sender)) return { error: `Vous êtes banni du groupe "${groupName}"` };
    if (groupInfo.members.has(sender)) return { error: `Vous êtes déjà membre du groupe "${groupName}"` };

    groupInfo.members.add(sender);
    groupInfo.invited.delete(sender);
    this._recordState(groupInfo, {
      event: 'join',
      actor: sender,
      message: `${sender} a rejoint le groupe ${groupName}`
    });

    const notification = messageBuilder.createGroupResponse(GROUP_ACTIONS.JOIN, groupName, {
      event: NOTIFICATION_EVENTS.GROUP_EVENT,
      sender,
      message: `${sender} a rejoint le groupe ${groupName}`
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.JOIN, groupName, {
        message: `Vous avez rejoint le groupe ${groupName}`
      }),
      notifyTargets: Array.from(groupInfo.members).filter((u) => u !== sender),
      notification
    };
  }

  broadcastGroup(sender, groupName, msg) {
    if (!groupName || !msg) return { error: 'Nom de groupe et message requis' };
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (!groupInfo.members.has(sender)) return { error: `Vous n'êtes pas membre du groupe "${groupName}"` };

    const entry = {
      sender,
      msg,
      timestamp: new Date().toISOString()
    };
    groupInfo.messages.push(entry);

    const delivery = messageBuilder.createGroupResponse(GROUP_ACTIONS.BROADCAST, groupName, {
      sender,
      msg,
      content: msg
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.BROADCAST, groupName, {
        status: 'delivered',
        message: `Message diffusé dans ${groupName}`
      }),
      notifyTargets: Array.from(groupInfo.members),
      notification: delivery
    };
  }

  listMembers(groupName) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.MEMBERS, groupName, {
        members: Array.from(groupInfo.members),
        owner: groupInfo.owner
      })
    };
  }

  listMessages(groupName) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.MESSAGES, groupName, {
        messages: [...groupInfo.messages]
      })
    };
  }

  listGroups() {
    const groups = Array.from(this.groups.values()).map((g) => ({
      name: g.name,
      owner: g.owner,
      memberCount: g.members.size
    }));
    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.GROUPS, null, {
        groups
      })
    };
  }

  leaveGroup(sender, groupName) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (!groupInfo.members.has(sender)) return { error: `Vous n'êtes pas membre du groupe "${groupName}"` };

    groupInfo.members.delete(sender);
    this._recordState(groupInfo, {
      event: 'leave',
      actor: sender,
      message: `${sender} a quitté le groupe ${groupName}`
    });

    const notification = messageBuilder.createGroupResponse(GROUP_ACTIONS.LEAVE, groupName, {
      event: NOTIFICATION_EVENTS.GROUP_EVENT,
      sender,
      message: `${sender} a quitté le groupe ${groupName}`
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.LEAVE, groupName, {
        message: `Vous avez quitté le groupe ${groupName}`
      }),
      notifyTargets: Array.from(groupInfo.members),
      notification
    };
  }

  inviteUser(sender, groupName, dest) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (!groupInfo.members.has(sender)) return { error: `Vous devez être membre de "${groupName}" pour inviter` };
    if (!dest) return { error: 'Destinataire manquant' };
    if (groupInfo.banned.has(dest)) return { error: `${dest} est banni du groupe "${groupName}"` };

    groupInfo.invited.add(dest);
    this._recordState(groupInfo, {
      event: 'invite',
      actor: sender,
      target: dest,
      message: `${sender} a invité ${dest} dans le groupe ${groupName}`
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.INVITE, groupName, {
        dest,
        message: `Invitation envoyée à ${dest} pour le groupe ${groupName}`
      }),
      notifyTargets: [dest],
      notification: messageBuilder.createGroupResponse(GROUP_ACTIONS.INVITE, groupName, {
        event: NOTIFICATION_EVENTS.GROUP_EVENT,
        sender,
        dest,
        message: `${sender} vous invite à rejoindre le groupe ${groupName} (j;${groupName})`
      })
    };
  }

  kickUser(sender, groupName, dest, reason = 'Aucune raison spécifiée') {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (groupInfo.owner !== sender) return { error: `Seul le propriétaire (${groupInfo.owner}) peut expulser` };
    if (dest === groupInfo.owner) return { error: 'Impossible d\'expulser le propriétaire du groupe' };
    if (!groupInfo.members.has(dest)) return { error: `${dest} n'est pas membre de "${groupName}"` };

    groupInfo.members.delete(dest);
    this._recordState(groupInfo, {
      event: 'kick',
      actor: sender,
      target: dest,
      reason,
      message: `${dest} a été expulsé de ${groupName} par ${sender} (${reason})`
    });

    const notification = messageBuilder.createGroupResponse(GROUP_ACTIONS.KICK, groupName, {
      event: NOTIFICATION_EVENTS.GROUP_EVENT,
      sender,
      dest,
      reason,
      message: `${dest} a été expulsé de ${groupName} (${reason})`
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.KICK, groupName, {
        dest,
        reason,
        message: `${dest} a été expulsé de ${groupName}`
      }),
      notifyTargets: [...Array.from(groupInfo.members).filter((u) => u !== sender), dest],
      notification
    };
  }

  banUser(sender, groupName, dest, reason = 'Aucune raison spécifiée') {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (groupInfo.owner !== sender) return { error: `Seul le propriétaire (${groupInfo.owner}) peut bannir` };
    if (dest === groupInfo.owner) return { error: 'Impossible de bannir le propriétaire du groupe' };

    groupInfo.members.delete(dest);
    groupInfo.banned.add(dest);
    this._recordState(groupInfo, {
      event: 'ban',
      actor: sender,
      target: dest,
      reason,
      message: `${dest} a été banni définitivement de ${groupName} par ${sender} (${reason})`
    });

    const notification = messageBuilder.createGroupResponse(GROUP_ACTIONS.BAN, groupName, {
      event: NOTIFICATION_EVENTS.GROUP_EVENT,
      sender,
      dest,
      reason,
      message: `${dest} a été banni de ${groupName} (${reason})`
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.BAN, groupName, {
        dest,
        reason,
        message: `${dest} a été banni de ${groupName}`
      }),
      notifyTargets: [...Array.from(groupInfo.members).filter((u) => u !== sender), dest],
      notification
    };
  }

  unbanUser(sender, groupName, dest) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };
    if (groupInfo.owner !== sender) return { error: `Seul le propriétaire (${groupInfo.owner}) peut débannir` };
    if (!groupInfo.banned.has(dest)) return { error: `${dest} n'est pas banni de "${groupName}"` };

    groupInfo.banned.delete(dest);
    this._recordState(groupInfo, {
      event: 'unban',
      actor: sender,
      target: dest,
      message: `${dest} a été débanni de ${groupName} par ${sender}`
    });

    const notification = messageBuilder.createGroupResponse(GROUP_ACTIONS.UNBAN, groupName, {
      event: NOTIFICATION_EVENTS.GROUP_EVENT,
      sender,
      dest,
      message: `${dest} n'est plus banni de ${groupName}`
    });

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.UNBAN, groupName, {
        dest,
        message: `${dest} a été débanni de ${groupName}`
      }),
      notifyTargets: [...Array.from(groupInfo.members).filter((u) => u !== sender), dest],
      notification
    };
  }

  listStates(groupName) {
    const groupInfo = this.groups.get(groupName);
    if (!groupInfo) return { error: `Le groupe "${groupName}" n'existe pas` };

    return {
      reply: messageBuilder.createGroupResponse(GROUP_ACTIONS.STATES, groupName, {
        states: [...groupInfo.states]
      })
    };
  }
}

module.exports = GroupManager;
