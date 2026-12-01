'use strict';

const fs = require('node:fs');
const path = require('node:path');
require('dotenv').config();

const bcrypt = require('bcryptjs');
const connectPgSimple = require('connect-pg-simple');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const session = require('express-session');
const helmet = require('helmet');
const { Pool } = require('pg');

const requiredEnvironment = process.env.DATABASE_URL
  ? ['SESSION_SECRET']
  : ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'SESSION_SECRET'];
const missingEnvironment = requiredEnvironment.filter((key) => !process.env[key]);
if (missingEnvironment.length) {
  throw new Error(`Missing required environment variables: ${missingEnvironment.join(', ')}`);
}
if (process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must be at least 32 characters long.');
}

const pool = new Pool({
  ...(process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 5432),
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD
      }),
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: 10,
  connectionTimeoutMillis: 5000
});

const app = express();
const PgSessionStore = connectPgSimple(session);
const sessionCookieName = 'sikopindra.sid';

app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '16kb' }));
app.use(session({
  name: sessionCookieName,
  store: new PgSessionStore({
    pool,
    tableName: 'user_sessions',
    createTableIfMissing: true
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.' }
});

function requireAdmin(req, res, next) {
  if (!req.session.adminId) {
    return res.status(401).json({ error: 'Sesi admin tidak ditemukan. Silakan masuk kembali.' });
  }
  pool.query('SELECT id, email FROM admin_users WHERE id = $1', [req.session.adminId])
    .then(({ rows }) => {
      if (!rows.length) {
        return req.session.destroy((error) => {
          if (error) return next(error);
          res.clearCookie(sessionCookieName);
          res.status(401).json({ error: 'Akun admin tidak lagi tersedia. Silakan masuk kembali.' });
        });
      }
      req.admin = rows[0];
      next();
    })
    .catch(next);
}

app.get('/api/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    next(error);
  }
});

app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password || email.length > 254 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
    }

    const { rows } = await pool.query(
      'SELECT id, email, password_hash FROM admin_users WHERE email = $1',
      [email]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ error: 'Email atau kata sandi salah.' });
    }

    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.adminId = rows[0].id;
      req.session.save((saveError) => {
        if (saveError) return next(saveError);
        res.json({ admin: { email: rows[0].email } });
      });
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/auth/session', (req, res, next) => {
  if (!req.session.adminId) return res.json({ admin: null });
  requireAdmin(req, res, next);
});

app.post('/api/auth/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie(sessionCookieName);
    res.status(204).end();
  });
});

app.get('/api/anggota', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT nomor_anggota, nama, fakultas, bergabung, status
       FROM anggota
       ORDER BY created_at DESC, id DESC`
    );
    res.json({ anggota: rows });
  } catch (error) {
    next(error);
  }
});

app.post('/api/anggota', requireAdmin, async (req, res, next) => {
  try {
    const { nomor_anggota, nama, fakultas, bergabung, status } = req.body || {};
    const validText = (value) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 200;
    if (!validText(nomor_anggota) || !validText(nama) || !validText(fakultas) ||
        typeof bergabung !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(bergabung) ||
        !['Aktif', 'Nonaktif'].includes(status)) {
      return res.status(400).json({ error: 'Data anggota tidak valid. Periksa kembali semua kolom.' });
    }

    const { rows } = await pool.query(
      `INSERT INTO anggota (nomor_anggota, nama, fakultas, bergabung, status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING nomor_anggota, nama, fakultas, bergabung, status`,
      [nomor_anggota.trim(), nama.trim(), fakultas.trim(), bergabung, status]
    );
    res.status(201).json({ anggota: rows[0] });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Nomor anggota tersebut sudah terdaftar.' });
    }
    if (error.code === '22008' || error.code === '22007') {
      return res.status(400).json({ error: 'Tanggal bergabung tidak valid.' });
    }
    next(error);
  }
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/index.html', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.use((req, res) => res.status(404).json({ error: 'Halaman tidak ditemukan.' }));
app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Terjadi kesalahan pada server. Periksa log server untuk detail.' });
});

async function start() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schema);
  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SIKOPINDRA server listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('Failed to start SIKOPINDRA:', error);
  process.exitCode = 1;
});

process.on('SIGTERM', () => pool.end().then(() => process.exit(0)));
process.on('SIGINT', () => pool.end().then(() => process.exit(0)));
