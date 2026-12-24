const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../db/pool');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

async function seedDefaultStaff() {
  const defaults = [
    { username: 'barista', pinOrPass: '7777', role: 'barista' },
    { username: 'admin', pinOrPass: '9999', role: 'admin' },
  ];

  for (const acc of defaults) {
    const { rows } = await pool.query('SELECT id FROM users WHERE username = $1', [acc.username]);
    if (rows.length === 0) {
      const hash = await bcrypt.hash(acc.pinOrPass, 10);
      await pool.query(
        'INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3)',
        [acc.username, hash, acc.role]
      );
    }
  }
}

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ message: 'Вкажіть логін і пароль/PIN' });
  }

  try {
    const { rows } = await pool.query(
      'SELECT id, username, password_hash, role FROM users WHERE username = $1',
      [String(username).trim()]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ message: 'Невірні облікові дані' });
    }

    const ok = await bcrypt.compare(String(password), user.password_hash);
    if (!ok) {
      return res.status(401).json({ message: 'Невірні облікові дані' });
    }

    const token = jwt.sign(
      { sub: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.json({
      token,
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (err) {
    return res.status(500).json({ message: err.message || 'Помилка входу' });
  }
});

module.exports = { authRouter: router, seedDefaultStaff };
