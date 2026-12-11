// src/server/authDb.js
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3');
const bcrypt = require('bcrypt');

const SALT_ROUNDS = 10;

class AuthDB {
  constructor(dbPath = path.join(__dirname, '../../data/td5_users.sqlite')) {
    this.dbPath = dbPath;
    this.db = null;
  }

  init() {
    return new Promise((resolve, reject) => {
      if (this.dbPath !== ':memory:') {
        fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
      }
      this.db = new sqlite3.Database(this.dbPath, (err) => {
        if (err) return reject(err);
        this.db.run(
          `CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`,
          (tableErr) => {
            if (tableErr) reject(tableErr);
            else resolve();
          }
        );
      });
    });
  }

  getUser(username) {
    return new Promise((resolve, reject) => {
      this.db.get('SELECT id, username, password_hash, created_at FROM users WHERE username = ?', [username], (err, row) => {
        if (err) reject(err);
        else resolve(row || null);
      });
    });
  }

  async registerUser(username, password) {
    if (!username || !password) {
      return { ok: false, error: 'Nom d\'utilisateur et mot de passe requis' };
    }
    const existing = await this.getUser(username);
    if (existing) {
      return { ok: false, error: `L'utilisateur "${username}" existe déjà` };
    }
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const createdAt = new Date().toISOString();

    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)',
        [username, passwordHash, createdAt],
        function (err) {
          if (err) return reject(err);
          resolve({ ok: true, user: { id: this.lastID, username, created_at: createdAt } });
        }
      );
    });
  }

  async authenticateUser(username, password) {
    if (!username || !password) {
      return { ok: false, error: 'Nom d\'utilisateur et mot de passe requis' };
    }
    const user = await this.getUser(username);
    if (!user) {
      return { ok: false, error: 'Utilisateur inconnu' };
    }
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return { ok: false, error: 'Mot de passe incorrect' };
    }
    return { ok: true, user: { id: user.id, username: user.username, created_at: user.created_at } };
  }

  close() {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve();
      this.db.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

module.exports = AuthDB;
