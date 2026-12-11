# Analyse de sécurité TD5 (Question 3)

## Est-ce que `bcrypt` + `SQLite` + `ECDH` + `AES-256-CBC` suffisent pour se protéger contre Max ?

**Non.** Bien que ce dispositif protège les mots de passe au repos (via `bcrypt`) et chiffre les échanges contre une écoute passive (sniffing Wireshark), il reste vulnérable à une attaque **Man-in-the-Middle (MITM)** active si l'échange de clés **ECDH n'est pas authentifié**.

### Pourquoi ?
1. Lors du handshake initial, Théo envoie sa clé publique ECDH $P_T$ en clair vers le serveur.
2. Si **Max** se place sur le réseau entre Théo et le serveur :
   - Max intercepte $P_T$ et envoie **sa propre clé publique** $P_{M1}$ au serveur.
   - Max intercepte la clé publique du serveur $P_S$ et renvoie **sa propre clé publique** $P_{M2}$ à Théo.
3. Théo calcule un secret partagé avec Max ($K_{TM}$), et le serveur calcule un secret partagé avec Max ($K_{MS}$).
4. Max peut désormais déchiffrer tous les messages de Théo (y compris son mot de passe lors du login), les lire ou les modifier, puis les rechiffrer vers le serveur sans que ni Théo ni le serveur ne s'en aperçoivent.
5. De plus, `AES-256-CBC` seul fournit la confidentialité mais pas l'authenticité/intégrité des messages (risque d'altération ou d'attaque par oracle de padding sans MAC).

### Solutions recommandées
1. **Authentifier l'échange ECDH** :
   - Faire signer par le serveur sa clé publique éphémère ECDH avec une clé privée de signature à long terme (ECDSA/RSA) accompagnée d'un **certificat X.509** vérifié par le client (c'est exactement le principe de **TLS 1.3** avec `ECDHE`), ou via **key pinning** de la clé publique du serveur.
2. **Utiliser un chiffrement authentifié (AEAD)** :
   - Remplacer `aes-256-cbc` par **`aes-256-gcm`** (ou ajouter un **HMAC-SHA256** sur `iv || ciphertext`) pour garantir à la fois la confidentialité et l'intégrité des messages.
