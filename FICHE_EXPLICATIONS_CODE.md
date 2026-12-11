# Fiche Complète — Explications du Code Implémenté (TD3 à TD6)

Ce document récapitule l'architecture, les notions clés et le fonctionnement détaillé du code implémenté pour les **4 TPs** du dépôt `estlc-MHK`.

---

## 1. Vue d'ensemble de la progression

```mermaid
flowchart LR
    TD3["TD3 (estlc-osi-main)\nTCP Sockets + JSON + CLI"] --> TD4["TD4 (estlc2-osi-main)\n12 Commandes de Groupes"]
    TD4 --> TD5["TD5 (estlc3-groupe9-osi-main)\nSQLite + bcrypt + ECDH + AES-256-CBC"]
    TD5 --> TD6["TD6 (estlc4-groupe9_osi-main)\nSQLite complet + Socket.IO + Web UI"]
```

---

## 2. TD3 — Chat TCP en temps réel (`estlc-osi-main`)

### Fichiers principaux
- `estlc-osi-main/src/shared/constants.js` : centralise les types de messages (`MESSAGE_TYPES`), notifications (`NOTIFICATION_EVENTS`), actions client (`CLIENT_ACTIONS`) et réponses serveur (`SERVER_ACTIONS`).
- `estlc-osi-main/src/shared/messageBuilder.js` : fabrique des objets JSON normalisés avec horodatage ISO (`timestamp`).
- `estlc-osi-main/src/server/server2.js` : serveur TCP (`net.createServer`) et gestion des connexions.
- `estlc-osi-main/src/client/client9.js` : client terminal (`net.Socket`, `readline`, `yargs`, `chalk`, `debug`, `dotenv`).

### Notions clés implémentées
1. **Framing TCP par saut de ligne (`\n`)** :
   - TCP est un flux d'octets continu (*stream*), pas un envoi de paquets JSON isolés : deux messages peuvent arriver collés dans un même `chunk`, ou un message peut arriver coupé en deux.
   - Dans `server2.js` et `client9.js`, on accumule les données dans `buffer += chunk.toString()`, puis `const lines = buffer.split('\n'); buffer = lines.pop();`. Chaque ligne complète est ensuite parsée avec `JSON.parse`.
2. **Protocole JSON & Compatibilité** :
   - Connexion : `{ sender, action: 'client-hello' }` → le serveur répond `server-hello` et diffuse `server-notify-join` aux autres clients.
   - Message privé (`s;dest;msg`) : `{ sender, dest, msg, action: 'client-send' }`.
   - Broadcast (`b;msg`) : `{ sender, msg, action: 'client-broadcast' }`.
   - Liste (`ls;`) : `{ sender, action: 'client-list-clients' }`.
   - Déconnexion (`q;`) : `{ sender, action: 'client-quit' }` → réponse `server-quit`, fermeture socket, et diffusion `server-notify-leave`.
3. **Configuration & Logs propres** :
   - `dotenv` lit `HOST` et `PORT` depuis `.env` (avec valeurs par défaut `127.0.0.1:8080`).
   - `debug` (`app:server`, `app:clients`, `app:messages`, `app:client`) remplace les `console.log` dispersés.

---

## 3. TD4 — Gestion des groupes interopérable (`estlc2-osi-main`)

### Fichiers principaux
- `estlc2-osi-main/src/shared/commands.js` : fonction `parseUserInput(rawInput, username)` qui traduit les commandes texte en requêtes JSON.
- `estlc2-osi-main/src/server/groupManager.js` : classe `GroupManager` isolant toute la logique métier des groupes.
- `estlc2-osi-main/src/server/server2.js` : route les actions TD3 + les 12 actions groupes vers `GroupManager`.
- `estlc2-osi-main/src/client/client9.js` : affichage coloré des réponses de groupes (`#groupe`, membres, historique, états).

### Fonctionnement de `GroupManager`
Chaque groupe stocké dans `this.groups` (`Map`) contient :
- `owner` : le créateur du groupe (seul autorisé à `kick`, `ban`, `unban`).
- `members` (`Set`) : membres actifs du groupe.
- `banned` (`Set`) : utilisateurs bannis définitivement jusqu'à `unban`.
- `invited` (`Set`) : utilisateurs invités.
- `messages` (`Array`) : historique des messages envoyés dans le groupe.
- `states` (`Array`) : journal chronologique de tous les événements (`created`, `join`, `leave`, `invite`, `kick`, `ban`, `unban`).

### Tableau des 12 commandes implémentées

| Commande CLI | `action` JSON | Rôle & règle métier |
|---|---|---|
| `cg;wob` | `cgroupe` | Crée le groupe `wob`, le créateur devient `owner` et membre. |
| `j;wob` | `join` | Rejoint `wob` (refusé si l'utilisateur est dans `banned`). |
| `bg;wob;hello` | `gbroadcast` | Diffuse le message aux membres et l'ajoute à `messages`. |
| `members;wob` | `members` | Retourne la liste des membres et le `owner`. |
| `messages;wob` | `msgs` | Retourne l'historique des messages du groupe. |
| `groups;` | `groups` | Liste tous les groupes avec propriétaire et nombre de membres. |
| `leave;wob` | `leave` | Retire l'utilisateur des membres et notifie le groupe. |
| `invite;wob;dest` | `invite` | Enregistre l'invitation et notifie `dest`. |
| `kick;wob;dest;raison` | `kick` | Expulsion temporaire (réservée au `owner`) : `dest` peut re-joindre ensuite. |
| `ban;wob;dest;raison` | `ban` | Exclusion définitive (réservée au `owner`) : bloque `join`. |
| `unban;wob;dest` | `unban` | Lève le bannissement (réservée au `owner`). |
| `states;wob` | `states` | Retourne l'historique complet des événements du groupe. |

---

## 4. TD5 — Authentification & Chiffrement (`estlc3-groupe9-osi-main`)

### Fichiers principaux
- `estlc3-groupe9-osi-main/src/server/authDb.js` : classe `AuthDB` utilisant `sqlite3` et `bcrypt`.
- `estlc3-groupe9-osi-main/src/shared/cryptoUtils.js` : module `crypto` (ECDH + AES-256-CBC).
- `estlc3-groupe9-osi-main/src/server/server10.js` : serveur TCP sécurisé.
- `estlc3-groupe9-osi-main/src/client/client13.js` : client CLI sécurisé (`--name`, `--password`, `--register`).
- `estlc3-groupe9-osi-main/SECURITY_TD5.md` : analyse de sécurité face à l'attaquant Max.

### Séquence complète d'une connexion TD5

```mermaid
sequenceDiagram
    participant C as Client (Théo)
    participant S as Serveur (server10.js)
    C->>S: ecdh-client-key (clé publique ECDH client)
    S-->>C: ecdh-server-key (clé publique ECDH serveur)
    Note over C,S: Calcul du secret partagé ECDH -> SHA-256 -> clé AES 256 bits
    C->>S: AES-256-CBC(IV aléatoire, client-register / client-login + password)
    S->>S: bcrypt.hash / bcrypt.compare dans SQLite
    S-->>C: AES-256-CBC(IV aléatoire, auth-success)
    C->>S: AES-256-CBC(IV aléatoire, commandes TD3/TD4)
```

### Notions clés expliquées
1. **Hachage `bcrypt` (`authDb.js`)** :
   - Lors de l'inscription (`registerUser`), `bcrypt.hash(password, 10)` génère un sel aléatoire et produit un hash irréversible (`$2b$10$...`) stocké dans SQLite (`users.password_hash`).
   - Lors de la connexion (`authenticateUser`), `bcrypt.compare(password, user.password_hash)` vérifie le mot de passe sans jamais stocker ni déchiffrer le mot de passe original.
2. **Échange de clés ECDH (`cryptoUtils.js`)** :
   - Client et serveur créent chacun une paire éphémère sur la courbe elliptique `prime256v1` (`crypto.createECDH('prime256v1')`).
   - Ils échangent uniquement leurs **clés publiques** ; les clés privées ne quittent jamais leur machine.
   - `ecdh.computeSecret(peerPubKey)` donne le même secret partagé des deux côtés, haché en SHA-256 pour obtenir exactement 32 octets (`256 bits`) pour AES-256.
3. **Chiffrement symétrique AES-256-CBC + IV unique** :
   - À chaque appel à `encryptJson(payload, aesKey)`, on génère `crypto.randomBytes(16)` (un **vecteur d'initialisation `iv` différent** à chaque message) afin que deux messages identiques ne produisent jamais le même texte chiffré.
   - Le message transite sous la forme `{ encrypted: true, iv: "<hex>", data: "<hex>" }`.
4. **Limite face à Max (Question 3)** :
   - Sans authentification de la clé publique ECDH du serveur (certificat X.509 / signature ECDSA / clé épinglée), Max peut faire une attaque **Man-in-the-Middle** en interceptant et remplaçant les clés publiques au handshake.
   - Pour une protection complète en production : authentifier l'échange (TLS/PKI) et utiliser un chiffrement authentifié (`aes-256-gcm`).

---

## 5. TD6 — SQLite, Socket.IO & Interface Web (`estlc4-groupe9_osi-main`)

### Fichiers principaux
- `estlc4-groupe9_osi-main/websocket/server/db.js` : couche SQLite (`ChatDB`) avec 8 tables (`users`, `messages`, `groups`, `group_members`, `group_invitations`, `group_banned`, `group_events`, `sessions`).
- `estlc4-groupe9_osi-main/SCHEMA_TD6.md` : schéma Entité-Association complet.
- `estlc4-groupe9_osi-main/websocket/server/server.js` : serveur HTTP statique + Socket.IO sur le port `3636`.
- `estlc4-groupe9_osi-main/websocket/client/client.js` : client CLI `socket.io-client` complet.
- `estlc4-groupe9_osi-main/websocket/web/` : interface Web (`index.html`, `styles.css`, `logger.js`, `app.js`).

### Notions clés implémentées
1. **Groupes publics vs privés (`db.js`)** :
   - `groups.is_private` vaut `0` (public) ou `1` (privé).
   - Dans `joinGroup`, si `grp.is_private` vaut `1`, le serveur vérifie la présence d'une ligne dans `group_invitations`. Sans invitation préalable (`invite`), l'accès est refusé.
   - `listVisibleGroups(username)` ne révèle les groupes privés qu'aux membres et aux utilisateurs invités.
2. **Persistance & Restauration de session** :
   - Chaque message (`broadcast`, `private`, `group`) est inséré dans `messages`.
   - À la reconnexion (`client-hello`), `getUserSessionData(username)` recharge les groupes, invitations en attente et messages pertinents pour restaurer l'état exact de l'utilisateur.
   - Commandes dédiées : `save;` (`session-save` → snapshot dans `sessions`), `download;` (`session-download` → export JSON téléchargeable côté Web), `delsession;` (`session-delete`).
3. **Interface Web & Logger (`websocket/web/`)** :
   - `server.js` sert directement `index.html` sur `http://localhost:3636` et expose `/socket.io/socket.io.js`.
   - `logger.js` fournit `ChatLogger.debug(...)` activable via la case `DEBUG` (`localStorage.DEBUG='true'` ou `?debug=true`).
   - L'UI inclut : écran de login, indicateur `Online`/`Offline`, compteur d'utilisateurs, liste connectée auto-actualisée + bouton `Rafraîchir`, envoi broadcast / privé / groupe, gestion des groupes publics/privés + invitations, boutons de session, toasts de notification (`server-notify-join` / `server-notify-leave`), et scroll automatique.

---

## 6. Commandes pour lancer et tester chaque TP

### Lancer les tests automatisés de tous les TPs
```bash
# TD3
cd estlc-osi-main && npm test

# TD4
cd estlc2-osi-main && npm test

# TD5
cd estlc3-groupe9-osi-main && npm test

# TD6
cd estlc4-groupe9_osi-main/websocket/server && npm test
```

### Lancer en mode interactif (2 terminaux)
- **TD3** : `cd estlc-osi-main && npm start` puis `npm run client -- --name david`
- **TD4** : `cd estlc2-osi-main && npm start` puis `npm run client -- --name alice`
- **TD5** : `cd estlc3-groupe9-osi-main && npm start` puis `npm run client -- --name theo --password secret --register`
- **TD6** : `cd estlc4-groupe9_osi-main/websocket/server && npm start`, puis :
  - Navigateur : ouvrir `http://localhost:3636`
  - Terminal CLI : `cd estlc4-groupe9_osi-main/websocket/client && node client.js --name alice`
