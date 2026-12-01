import express from 'express';
import pool, { checkMysqlConnection, getFallbackStore } from '../config/db.js';

const router = express.Router();

// GET /api/pemilik - Mengambil daftar semua pemilik kos
router.get('/', async (req, res) => {
  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      return res.json({
        success: true,
        data: [...store.pemilik].sort((a, b) =>
          a.nama_pemilik.localeCompare(b.nama_pemilik)
        ),
      });
    }

    const [rows] = await pool.query(
      'SELECT pemilik_id, nama_pemilik, nomor_telepon, created_at FROM pemilik ORDER BY nama_pemilik ASC'
    );

    return res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    console.error('Error GET /api/pemilik:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil daftar pemilik kos.',
    });
  }
});

export default router;
