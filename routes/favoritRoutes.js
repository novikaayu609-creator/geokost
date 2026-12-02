import express from 'express';
import pool, { checkMysqlConnection } from '../config/db.js';
import { requireRole } from '../middleware/requireAuth.js';

const router = express.Router();
const requireMahasiswa = requireRole('mahasiswa');

router.get('/', requireMahasiswa, async (req, res) => {
  try {
    if (!(await checkMysqlConnection())) {
      return res.status(503).json({
        success: false,
        message: 'Database favorit tidak tersedia. Pastikan MySQL aktif.',
      });
    }

    const [rows] = await pool.query(
      'SELECT kos_id FROM favorit_kos WHERE user_id = ? ORDER BY created_at DESC',
      [req.session.user.user_id]
    );
    return res.json({ success: true, data: rows.map((row) => Number(row.kos_id)) });
  } catch (error) {
    console.error('Error GET /api/favorit:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil daftar favorit.' });
  }
});

router.post('/toggle', requireMahasiswa, async (req, res) => {
  const kosId = Number(req.body?.kos_id);
  if (!Number.isInteger(kosId) || kosId <= 0) {
    return res.status(400).json({ success: false, message: 'ID kos tidak valid.' });
  }

  let connection;
  try {
    if (!(await checkMysqlConnection())) {
      return res.status(503).json({
        success: false,
        message: 'Database favorit tidak tersedia. Pastikan MySQL aktif.',
      });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [existing] = await connection.query(
      'SELECT favorit_id FROM favorit_kos WHERE user_id = ? AND kos_id = ? FOR UPDATE',
      [req.session.user.user_id, kosId]
    );

    let isFavorite;
    if (existing.length) {
      await connection.query(
        'DELETE FROM favorit_kos WHERE user_id = ? AND kos_id = ?',
        [req.session.user.user_id, kosId]
      );
      isFavorite = false;
    } else {
      await connection.query(
        'INSERT INTO favorit_kos (user_id, kos_id) VALUES (?, ?)',
        [req.session.user.user_id, kosId]
      );
      isFavorite = true;
    }

    const [rows] = await connection.query(
      'SELECT kos_id FROM favorit_kos WHERE user_id = ? ORDER BY created_at DESC',
      [req.session.user.user_id]
    );
    await connection.commit();
    return res.json({
      success: true,
      is_favorite: isFavorite,
      data: rows.map((row) => Number(row.kos_id)),
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Rollback favorit gagal:', rollbackError);
      }
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return res.status(404).json({ success: false, message: 'Data kos tidak ditemukan.' });
    }
    console.error('Error POST /api/favorit/toggle:', error);
    return res.status(500).json({ success: false, message: 'Gagal memperbarui favorit.' });
  } finally {
    if (connection) connection.release();
  }
});

export default router;
