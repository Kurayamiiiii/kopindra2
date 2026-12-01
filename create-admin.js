'use strict';

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const readline = require('node:readline');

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
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined
});

function ask(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(prompt, (answer) => {
    rl.close();
    resolve(answer.trim());
  }));
}

function askPassword(prompt) {
  if (!process.stdin.isTTY) return ask(prompt);
  return new Promise((resolve) => {
    const input = process.stdin;
    let password = '';
    process.stdout.write(prompt);
    input.setRawMode(true);
    input.resume();
    function onData(chunk) {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') {
          input.setRawMode(false);
          input.pause();
          process.stdout.write('\n');
          process.exit(130);
        }
        if (char === '\r' || char === '\n') {
          input.setRawMode(false);
          input.pause();
          input.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(password);
          return;
        }
        if (char === '\u0008' || char === '\u007f') {
          password = password.slice(0, -1);
        } else if (char >= ' ') {
          password += char;
        }
      }
    }
    input.on('data', onData);
  });
}

async function main() {
  if (!process.env.DATABASE_URL &&
      (!process.env.DB_HOST || !process.env.DB_NAME || !process.env.DB_USER || !process.env.DB_PASSWORD)) {
    throw new Error('Set DATABASE_URL or DB_HOST, DB_NAME, DB_USER, and DB_PASSWORD before creating an admin.');
  }

  const email = (await ask('Email admin: ')).toLowerCase();
  const password = await askPassword('Kata sandi admin (minimal 12 karakter): ');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('Alamat email tidak valid.');
  }
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Kata sandi harus memiliki panjang 12-72 karakter.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    'INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)',
    [email, passwordHash]
  );
  console.log(`Admin ${email} berhasil dibuat.`);
}

main()
  .catch((error) => {
    console.error('Gagal membuat admin:', error.code === '23505' ? 'Email admin sudah terdaftar.' : error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
