import express from 'express';
import bcrypt from 'bcryptjs';
import pool, { checkMysqlConnection } from '../config/db.js';

const router = express.Router();

function sessionUser(user) {
  return {
    user_id: Number(user.user_id),
    nama_lengkap: user.nama_lengkap,
    username: user.username,
    role: user.role,
  };
}

router.post('/login', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const requiredRole = body.required_role === 'admin' ? 'admin' : null;

  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Username dan password wajib diisi.' });
  }
  if (username.length > 50 || password.length > 256) {
    return res.status(400).json({ success: false, message: 'Username atau password tidak valid.' });
  }

  try {
    if (!(await checkMysqlConnection())) {
      return res.status(503).json({
        success: false,
        message: 'Database autentikasi tidak tersedia. Pastikan MySQL aktif.',
      });
    }

    const [rows] = await pool.query(
      'SELECT user_id, nama_lengkap, username, password, role FROM users WHERE username = ? LIMIT 1',
      [username]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ success: false, message: 'Username atau password salah.' });
    }
    if (requiredRole && user.role !== requiredRole) {
      return res.status(403).json({
        success: false,
        message: 'Login ini hanya tersedia untuk akun administrator.',
      });
    }

    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    req.session.user = sessionUser(user);
    await new Promise((resolve, reject) => {
      req.session.save((error) => (error ? reject(error) : resolve()));
    });

    return res.json({
      success: true,
      message: 'Login berhasil.',
      user: req.session.user,
      redirect_url: req.session.user.role === 'admin' ? '/admin.html' : '/',
    });
  } catch (error) {
    console.error('Error POST /api/login:', error);
    return res.status(500).json({ success: false, message: 'Gagal memproses login.' });
  }
});

router.post('/register', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const namaLengkap = typeof body.nama_lengkap === 'string' ? body.nama_lengkap.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const passwordConfirm = typeof body.password_confirm === 'string'
    ? body.password_confirm
    : '';

  if (!namaLengkap || namaLengkap.length > 100) {
    return res.status(400).json({ success: false, message: 'Nama lengkap wajib diisi (maksimal 100 karakter).' });
  }
  if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username)) {
    return res.status(400).json({
      success: false,
      message: 'Username harus 3–50 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
    });
  }
  if (password.length < 8 || password.length > 256) {
    return res.status(400).json({ success: false, message: 'Password harus terdiri dari 8–256 karakter.' });
  }
  if (password !== passwordConfirm) {
    return res.status(400).json({ success: false, message: 'Konfirmasi password tidak cocok.' });
  }

  try {
    if (!(await checkMysqlConnection())) {
      return res.status(503).json({
        success: false,
        message: 'Database pendaftaran tidak tersedia. Pastikan MySQL aktif.',
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const [result] = await pool.query(
      'INSERT INTO users (nama_lengkap, username, `password`, role) VALUES (?, ?, ?, ?)',
      [namaLengkap, username, hashedPassword, 'mahasiswa']
    );
    return res.status(201).json({
      success: true,
      message: 'Pendaftaran berhasil. Silakan masuk dengan akun Anda.',
      user: {
        user_id: Number(result.insertId),
        nama_lengkap: namaLengkap,
        username,
        role: 'mahasiswa',
      },
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'Username sudah digunakan.' });
    }
    console.error('Error POST /api/register:', error);
    return res.status(500).json({ success: false, message: 'Gagal membuat akun mahasiswa.' });
  }
});

router.post('/logout', (req, res) => {
  if (!req.session) return res.json({ success: true, message: 'Sesi telah berakhir.' });
  req.session.destroy((error) => {
    if (error) {
      console.error('Error POST /api/logout:', error);
      return res.status(500).json({ success: false, message: 'Gagal mengakhiri sesi.' });
    }
    res.clearCookie('geokost.sid', { path: '/' });
    return res.json({ success: true, message: 'Logout berhasil.' });
  });
});

router.get('/auth/check', (req, res) => {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ success: false, authenticated: false });
  }
  return res.json({ success: true, authenticated: true, user: req.session.user });
});

export default router;
