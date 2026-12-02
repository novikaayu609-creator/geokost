import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import session from 'express-session';
import path from 'path';
import { fileURLToPath } from 'url';

import kampusRoutes from './routes/kampusRoutes.js';
import pemilikRoutes from './routes/pemilikRoutes.js';
import kosRoutes from './routes/kosRoutes.js';
import authRoutes from './routes/authRoutes.js';
import favoritRoutes from './routes/favoritRoutes.js';
import { requireRole } from './middleware/requireAuth.js';
import { checkMysqlConnection } from './config/db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET belum dikonfigurasi di file .env.');
}

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: 'geokost.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 8,
  },
}));

// Protect both dashboard URL forms before static middleware can serve the HTML.
app.get(['/admin.html', '/admin'], requireRole('admin'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// REST API Routes
app.use('/api', authRoutes);
app.use('/api/favorit', favoritRoutes);
app.use('/api/kampus', kampusRoutes);
app.use('/api/pemilik', pemilikRoutes);
app.use('/api/kos', kosRoutes);

// Public static assets and pages.
app.use(express.static(path.join(__dirname, 'public')));
app.use('/src/assets', express.static(path.join(__dirname, 'src', 'assets')));

// Health check
app.get('/api/health', async (req, res) => {
  const mysqlReady = await checkMysqlConnection();
  res.json({
    status: 'ok',
    database: mysqlReady ? 'mysql' : 'fallback',
  });
});

// Fallback halaman utama
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', async () => {
  const mysqlReady = await checkMysqlConnection();
  console.log(`GeoKost server berjalan di http://localhost:${PORT}`);
  console.log(
    `Mode database: ${mysqlReady ? 'MySQL 8.4 (geokost_db)' : 'Store Lokal Sementara (MySQL belum aktif)'}`
  );
});
