import express from 'express';
import pool, { checkMysqlConnection, getFallbackStore } from '../config/db.js';

const router = express.Router();

// GET /api/kampus - Mengambil data titik koordinat kampus
router.get('/', async (req, res) => {
  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      return res.json({
        success: true,
        source: 'fallback',
        data: store.kampus,
      });
    }

    const [rows] = await pool.query(
      'SELECT kampus_id, nama_kampus, alamat, CAST(latitude AS DOUBLE) AS latitude, CAST(longitude AS DOUBLE) AS longitude FROM kampus ORDER BY kampus_id ASC'
    );

    return res.json({
      success: true,
      source: 'mysql',
      data: rows,
    });
  } catch (error) {
    console.error('Error GET /api/kampus:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal mengambil data kampus dari database.',
    });
  }
});

export default router;
