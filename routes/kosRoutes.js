import express from 'express';
import pool, {
  calculateSphereDistanceKm,
  checkMysqlConnection,
  getFallbackStore,
} from '../config/db.js';
import { requireRole } from '../middleware/requireAuth.js';

const router = express.Router();

const VALID_TIPE_KAMAR = ['Putra', 'Putri', 'Campur'];
const VALID_KAMAR_MANDI = ['Dalam', 'Luar'];
const VALID_WIFI = ['Ada', 'Tidak Ada'];
const VALID_PARKIR = ['Motor', 'Mobil & Motor', 'Tidak Ada'];
const VALID_STATUS = ['Tersedia', 'Penuh'];

function summarizeReviews(reviews, kosId) {
  const matching = reviews.filter((review) => Number(review.kos_id) === Number(kosId));
  const average = matching.length
    ? matching.reduce((total, review) => total + Number(review.rating), 0) / matching.length
    : 0;
  return {
    rating_avg: Number(average.toFixed(1)),
    rating_count: matching.length,
  };
}

function latestReviewForKos(reviews, kosId) {
  return reviews
    .filter((review) => Number(review.kos_id) === Number(kosId))
    .sort((a, b) => (
      new Date(b.created_at) - new Date(a.created_at) ||
      Number(b.ulasan_id) - Number(a.ulasan_id)
    ))[0] || null;
}

function validateReviewPayload(body) {
  body = body && typeof body === 'object' ? body : {};
  const nama_pengulas = String(body.nama_pengulas || '').trim();
  const komentar = String(body.komentar || '').trim();
  const rating = Number(body.rating);
  const errors = [];
  if (!nama_pengulas || nama_pengulas.length > 100) {
    errors.push('Nama pengulas wajib diisi (maksimal 100 karakter).');
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    errors.push('Rating harus berupa bilangan bulat 1 sampai 5.');
  }
  if (!komentar || komentar.length > 1000) {
    errors.push('Komentar wajib diisi (maksimal 1000 karakter).');
  }
  return { errors, data: { nama_pengulas, rating, komentar } };
}

function normalizePhoneNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return '62' + digits.slice(1);
  }
  if (digits.startsWith('8')) {
    return '62' + digits;
  }
  return digits;
}

function validateKosPayload(body) {
  const errors = [];
  const nama_kos = String(body.nama_kos || '').trim();
  const harga_bulanan = Number(body.harga_bulanan);
  const tipe_kamar = String(body.tipe_kamar || '').trim();
  const kamar_mandi = String(body.kamar_mandi || '').trim();
  const wifi = String(body.wifi || 'Ada').trim();
  const parkir = String(body.parkir || 'Motor').trim();
  const alamat = String(body.alamat || '').trim();
  const status = String(body.status || 'Tersedia').trim();
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);

  if (!nama_kos || nama_kos.length > 100) {
    errors.push('Nama kos wajib diisi (maksimal 100 karakter).');
  }
  if (!Number.isFinite(harga_bulanan) || harga_bulanan <= 0) {
    errors.push('Harga bulanan harus berupa angka positif.');
  }
  if (!VALID_TIPE_KAMAR.includes(tipe_kamar)) {
    errors.push('Tipe kamar harus Putra, Putri, atau Campur.');
  }
  if (!VALID_KAMAR_MANDI.includes(kamar_mandi)) {
    errors.push('Kamar mandi harus Dalam atau Luar.');
  }
  if (!VALID_WIFI.includes(wifi)) {
    errors.push('Status WiFi harus Ada atau Tidak Ada.');
  }
  if (!VALID_PARKIR.includes(parkir)) {
    errors.push('Fasilitas parkir tidak valid.');
  }
  if (!alamat || alamat.length > 255) {
    errors.push('Alamat wajib diisi (maksimal 255 karakter).');
  }
  if (!VALID_STATUS.includes(status)) {
    errors.push('Status ketersediaan harus Tersedia atau Penuh.');
  }
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.push('Latitude tidak valid (-90 s.d. 90).');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.push('Longitude tidak valid (-180 s.d. 180).');
  }

  const pemilik_id = body.pemilik_id ? Number(body.pemilik_id) : null;
  const nama_pemilik = String(body.nama_pemilik || '').trim();
  const nomor_telepon = normalizePhoneNumber(body.nomor_telepon);

  if (!pemilik_id) {
    if (!nama_pemilik || nama_pemilik.length > 100) {
      errors.push('Pilih pemilik atau isi nama pemilik baru.');
    }
    if (!nomor_telepon || nomor_telepon.length < 9 || nomor_telepon.length > 15) {
      errors.push('Nomor WhatsApp pemilik harus 9-15 digit.');
    }
  }

  return {
    errors,
    data: {
      pemilik_id,
      nama_pemilik,
      nomor_telepon,
      nama_kos,
      harga_bulanan,
      tipe_kamar,
      kamar_mandi,
      wifi,
      parkir,
      alamat,
      status,
      latitude,
      longitude,
    },
  };
}

// GET /api/kos - List kos dengan JOIN pemilik + hitung jarak spasial + filter
router.get('/', async (req, res) => {
  try {
    const {
      max_harga,
      tipe_kamar,
      kamar_mandi,
      wifi,
      parkir,
      status,
      max_jarak,
      search,
    } = req.query;

    const isMysql = await checkMysqlConnection();

    if (!isMysql) {
      const store = getFallbackStore();
      const kampus = store.kampus[0];
      let results = store.kos.map((item) => {
        const owner = store.pemilik.find((p) => p.pemilik_id === item.pemilik_id);
        const latestReview = latestReviewForKos(store.ulasan_kos, item.kos_id);
        const jarak_km = calculateSphereDistanceKm(
          item.latitude,
          item.longitude,
          kampus.latitude,
          kampus.longitude
        );
        return {
          ...item,
          nama_pemilik: owner ? owner.nama_pemilik : 'Pemilik Kos',
          nomor_telepon: owner ? owner.nomor_telepon : '',
          jarak_km,
          ...summarizeReviews(store.ulasan_kos, item.kos_id),
          latest_review_name: latestReview?.nama_pengulas || '',
          latest_review_rating: latestReview?.rating || 0,
          latest_review_comment: latestReview?.komentar || '',
        };
      });

      if (max_harga !== undefined && max_harga !== '') {
        const val = Number(max_harga);
        if (Number.isFinite(val)) {
          results = results.filter((k) => Number(k.harga_bulanan) <= val);
        }
      }
      if (tipe_kamar && tipe_kamar !== 'Semua') {
        results = results.filter((k) => k.tipe_kamar === tipe_kamar);
      }
      if (kamar_mandi && kamar_mandi !== 'Semua') {
        results = results.filter((k) => k.kamar_mandi === kamar_mandi);
      }
      if (wifi && wifi !== 'Semua') {
        results = results.filter((k) => k.wifi === wifi);
      }
      if (parkir && parkir !== 'Semua') {
        results = results.filter((k) => k.parkir === parkir);
      }
      if (status && status !== 'Semua') {
        results = results.filter((k) => k.status === status);
      }
      if (max_jarak !== undefined && max_jarak !== '') {
        const dist = Number(max_jarak);
        if (Number.isFinite(dist)) {
          results = results.filter((k) => k.jarak_km <= dist);
        }
      }
      if (search && String(search).trim() !== '') {
        const q = String(search).trim().toLowerCase();
        results = results.filter(
          (k) =>
            k.nama_kos.toLowerCase().includes(q) ||
            k.alamat.toLowerCase().includes(q)
        );
      }

      results.sort((a, b) => a.jarak_km - b.jarak_km);
      return res.json({ success: true, count: results.length, data: results });
    }

    // Parameterized MySQL 8.4 Query menggunakan ST_Distance_Sphere
    const conditions = [];
    const params = [];

    if (max_harga !== undefined && max_harga !== '') {
      const maxHargaNum = Number(max_harga);
      if (Number.isFinite(maxHargaNum)) {
        conditions.push('k.harga_bulanan <= ?');
        params.push(maxHargaNum);
      }
    }
    if (tipe_kamar && tipe_kamar !== 'Semua') {
      conditions.push('k.tipe_kamar = ?');
      params.push(String(tipe_kamar));
    }
    if (kamar_mandi && kamar_mandi !== 'Semua') {
      conditions.push('k.kamar_mandi = ?');
      params.push(String(kamar_mandi));
    }
    if (wifi && wifi !== 'Semua') {
      conditions.push('k.wifi = ?');
      params.push(String(wifi));
    }
    if (parkir && parkir !== 'Semua') {
      conditions.push('k.parkir = ?');
      params.push(String(parkir));
    }
    if (status && status !== 'Semua') {
      conditions.push('k.status = ?');
      params.push(String(status));
    }
    if (search && String(search).trim() !== '') {
      const keyword = `%${String(search).trim()}%`;
      conditions.push('(k.nama_kos LIKE ? OR k.alamat LIKE ?)');
      params.push(keyword, keyword);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    let havingClause = '';
    if (max_jarak !== undefined && max_jarak !== '') {
      const maxJarakNum = Number(max_jarak);
      if (Number.isFinite(maxJarakNum)) {
        havingClause = 'HAVING jarak_km <= ?';
        params.push(maxJarakNum);
      }
    }

    const sql = `
      SELECT
        k.kos_id,
        k.pemilik_id,
        k.nama_kos,
        CAST(k.harga_bulanan AS DOUBLE) AS harga_bulanan,
        k.tipe_kamar,
        k.kamar_mandi,
        k.wifi,
        k.parkir,
        k.alamat,
        k.status,
        CAST(k.latitude AS DOUBLE) AS latitude,
        CAST(k.longitude AS DOUBLE) AS longitude,
        p.nama_pemilik,
        p.nomor_telepon,
        COALESCE(review_summary.rating_avg, 0) AS rating_avg,
        COALESCE(review_summary.rating_count, 0) AS rating_count,
        latest_review.nama_pengulas AS latest_review_name,
        latest_review.rating AS latest_review_rating,
        latest_review.komentar AS latest_review_comment,
        ROUND(
          ST_Distance_Sphere(
            POINT(k.longitude, k.latitude),
            POINT(c.longitude, c.latitude)
          ) / 1000,
          2
        ) AS jarak_km
      FROM kos k
      INNER JOIN pemilik p ON k.pemilik_id = p.pemilik_id
      CROSS JOIN (
        SELECT latitude, longitude FROM kampus ORDER BY kampus_id ASC LIMIT 1
      ) c
      LEFT JOIN (
        SELECT kos_id, ROUND(AVG(rating), 1) AS rating_avg, COUNT(*) AS rating_count
        FROM ulasan_kos
        GROUP BY kos_id
      ) review_summary ON review_summary.kos_id = k.kos_id
      LEFT JOIN ulasan_kos latest_review
        ON latest_review.ulasan_id = (
          SELECT review.ulasan_id
          FROM ulasan_kos review
          WHERE review.kos_id = k.kos_id
          ORDER BY review.created_at DESC, review.ulasan_id DESC
          LIMIT 1
        )
      ${whereClause}
      ${havingClause}
      ORDER BY jarak_km ASC, k.harga_bulanan ASC
    `;

    const [rows] = await pool.query(sql, params);
    return res.json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (error) {
    console.error('Error GET /api/kos:', error);
    return res.status(500).json({
      success: false,
      message: 'Gagal memuat data kos.',
    });
  }
});

// GET /api/kos/:id/ulasan - Daftar ulasan serta rata-rata rating sebuah kos
router.get('/:id/ulasan', async (req, res) => {
  const kosId = Number(req.params.id);
  if (!Number.isInteger(kosId) || kosId <= 0) {
    return res.status(400).json({ success: false, message: 'ID kos tidak valid.' });
  }

  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      if (!store.kos.some((kos) => Number(kos.kos_id) === kosId)) {
        return res.status(404).json({ success: false, message: 'Data kos tidak ditemukan.' });
      }
      const data = store.ulasan_kos
        .filter((review) => Number(review.kos_id) === kosId)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return res.json({
        success: true,
        data,
        summary: summarizeReviews(data, kosId),
      });
    }

    const [kosRows] = await pool.query('SELECT kos_id FROM kos WHERE kos_id = ?', [kosId]);
    if (!kosRows.length) {
      return res.status(404).json({ success: false, message: 'Data kos tidak ditemukan.' });
    }
    const [rows] = await pool.query(
      `SELECT ulasan_id, kos_id, nama_pengulas, rating, komentar, created_at
       FROM ulasan_kos WHERE kos_id = ? ORDER BY created_at DESC, ulasan_id DESC`,
      [kosId]
    );
    const [summaryRows] = await pool.query(
      `SELECT COALESCE(ROUND(AVG(rating), 1), 0) AS rating_avg, COUNT(*) AS rating_count
       FROM ulasan_kos WHERE kos_id = ?`,
      [kosId]
    );
    return res.json({ success: true, data: rows, summary: summaryRows[0] });
  } catch (error) {
    console.error('Error GET /api/kos/:id/ulasan:', error);
    return res.status(500).json({ success: false, message: 'Gagal mengambil ulasan kos.' });
  }
});

// POST /api/kos/:id/ulasan - Menambahkan ulasan penghuni
router.post('/:id/ulasan', async (req, res) => {
  const kosId = Number(req.params.id);
  if (!Number.isInteger(kosId) || kosId <= 0) {
    return res.status(400).json({ success: false, message: 'ID kos tidak valid.' });
  }
  const reviewPayload = { ...req.body };
  if (req.session?.user?.role === 'mahasiswa') {
    reviewPayload.nama_pengulas = req.session.user.nama_lengkap;
  }
  const { errors, data } = validateReviewPayload(reviewPayload);
  if (errors.length) {
    return res.status(400).json({ success: false, message: errors[0], errors });
  }

  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      if (!store.kos.some((kos) => Number(kos.kos_id) === kosId)) {
        return res.status(404).json({ success: false, message: 'Data kos tidak ditemukan.' });
      }
      const review = {
        ulasan_id: store.nextUlasanId++,
        kos_id: kosId,
        ...data,
        created_at: new Date().toISOString(),
      };
      store.ulasan_kos.push(review);
      return res.status(201).json({
        success: true,
        message: 'Ulasan berhasil dikirim.',
        data: review,
      });
    }

    const [result] = await pool.query(
      `INSERT INTO ulasan_kos (kos_id, nama_pengulas, rating, komentar)
       SELECT kos_id, ?, ?, ? FROM kos WHERE kos_id = ?`,
      [data.nama_pengulas, data.rating, data.komentar, kosId]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ success: false, message: 'Data kos tidak ditemukan.' });
    }
    const [rows] = await pool.query(
      `SELECT ulasan_id, kos_id, nama_pengulas, rating, komentar, created_at
       FROM ulasan_kos WHERE ulasan_id = ?`,
      [result.insertId]
    );
    return res.status(201).json({
      success: true,
      message: 'Ulasan berhasil dikirim.',
      data: rows[0],
    });
  } catch (error) {
    console.error('Error POST /api/kos/:id/ulasan:', error);
    return res.status(500).json({ success: false, message: 'Gagal menyimpan ulasan kos.' });
  }
});

// GET /api/kos/:id - Detail 1 kos beserta info pemilik dan jarak
router.get('/:id', async (req, res) => {
  const kosId = Number(req.params.id);
  if (!Number.isInteger(kosId) || kosId <= 0) {
    return res.status(400).json({
      success: false,
      message: 'ID kos tidak valid.',
    });
  }

  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      const item = store.kos.find((k) => k.kos_id === kosId);
      if (!item) {
        return res
          .status(404)
          .json({ success: false, message: 'Data kos tidak ditemukan.' });
      }
      const owner = store.pemilik.find((p) => p.pemilik_id === item.pemilik_id);
      const kampus = store.kampus[0];
      return res.json({
        success: true,
        data: {
          ...item,
          nama_pemilik: owner ? owner.nama_pemilik : 'Pemilik Kos',
          nomor_telepon: owner ? owner.nomor_telepon : '',
          jarak_km: calculateSphereDistanceKm(
            item.latitude,
            item.longitude,
            kampus.latitude,
            kampus.longitude
          ),
          ...summarizeReviews(store.ulasan_kos, item.kos_id),
        },
      });
    }

    const [rows] = await pool.query(
      `
      SELECT
        k.kos_id,
        k.pemilik_id,
        k.nama_kos,
        CAST(k.harga_bulanan AS DOUBLE) AS harga_bulanan,
        k.tipe_kamar,
        k.kamar_mandi,
        k.wifi,
        k.parkir,
        k.alamat,
        k.status,
        CAST(k.latitude AS DOUBLE) AS latitude,
        CAST(k.longitude AS DOUBLE) AS longitude,
        p.nama_pemilik,
        p.nomor_telepon,
        COALESCE(review_summary.rating_avg, 0) AS rating_avg,
        COALESCE(review_summary.rating_count, 0) AS rating_count,
        ROUND(
          ST_Distance_Sphere(
            POINT(k.longitude, k.latitude),
            POINT(c.longitude, c.latitude)
          ) / 1000,
          2
        ) AS jarak_km
      FROM kos k
      INNER JOIN pemilik p ON k.pemilik_id = p.pemilik_id
      CROSS JOIN (
        SELECT latitude, longitude FROM kampus ORDER BY kampus_id ASC LIMIT 1
      ) c
      LEFT JOIN (
        SELECT kos_id, ROUND(AVG(rating), 1) AS rating_avg, COUNT(*) AS rating_count
        FROM ulasan_kos
        GROUP BY kos_id
      ) review_summary ON review_summary.kos_id = k.kos_id
      WHERE k.kos_id = ?
      `,
      [kosId]
    );

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'Data kos tidak ditemukan.' });
    }

    return res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error GET /api/kos/:id:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Gagal mengambil detail kos.' });
  }
});

// POST /api/kos - Tambah data kos baru (pemilik lama atau baru)
router.post('/', requireRole('admin'), async (req, res) => {
  const { errors, data } = validateKosPayload(req.body);
  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: errors[0],
      errors,
    });
  }

  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      let finalPemilikId = data.pemilik_id;

      if (finalPemilikId) {
        const exists = store.pemilik.find((p) => p.pemilik_id === finalPemilikId);
        if (!exists) {
          return res
            .status(400)
            .json({ success: false, message: 'Pemilik tidak ditemukan.' });
        }
      } else {
        finalPemilikId = store.nextPemilikId++;
        store.pemilik.push({
          pemilik_id: finalPemilikId,
          nama_pemilik: data.nama_pemilik,
          nomor_telepon: data.nomor_telepon,
          created_at: new Date().toISOString(),
        });
      }

      const newKos = {
        kos_id: store.nextKosId++,
        pemilik_id: finalPemilikId,
        nama_kos: data.nama_kos,
        harga_bulanan: data.harga_bulanan,
        tipe_kamar: data.tipe_kamar,
        kamar_mandi: data.kamar_mandi,
        wifi: data.wifi,
        parkir: data.parkir,
        alamat: data.alamat,
        status: data.status,
        latitude: data.latitude,
        longitude: data.longitude,
      };
      store.kos.push(newKos);

      return res.status(201).json({
        success: true,
        message: 'Data kos berhasil ditambahkan.',
        data: newKos,
      });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      let finalPemilikId = data.pemilik_id;
      if (finalPemilikId) {
        const [ownerRows] = await conn.query(
          'SELECT pemilik_id FROM pemilik WHERE pemilik_id = ?',
          [finalPemilikId]
        );
        if (ownerRows.length === 0) {
          await conn.rollback();
          return res
            .status(400)
            .json({ success: false, message: 'Pemilik kos tidak ditemukan.' });
        }
      } else {
        const [ownerResult] = await conn.query(
          'INSERT INTO pemilik (nama_pemilik, nomor_telepon) VALUES (?, ?)',
          [data.nama_pemilik, data.nomor_telepon]
        );
        finalPemilikId = ownerResult.insertId;
      }

      const [kosResult] = await conn.query(
        `INSERT INTO kos (
          pemilik_id, nama_kos, harga_bulanan, tipe_kamar, kamar_mandi,
          wifi, parkir, alamat, status, latitude, longitude
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          finalPemilikId,
          data.nama_kos,
          data.harga_bulanan,
          data.tipe_kamar,
          data.kamar_mandi,
          data.wifi,
          data.parkir,
          data.alamat,
          data.status,
          data.latitude,
          data.longitude,
        ]
      );

      await conn.commit();
      return res.status(201).json({
        success: true,
        message: 'Data kos berhasil ditambahkan.',
        data: { kos_id: kosResult.insertId, pemilik_id: finalPemilikId },
      });
    } catch (txError) {
      await conn.rollback();
      throw txError;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error('Error POST /api/kos:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Gagal menambahkan data kos.' });
  }
});

// PUT /api/kos/:id - Update data kos (mendukung update penuh maupun ubah status cepat)
router.put('/:id', requireRole('admin'), async (req, res) => {
  const kosId = Number(req.params.id);
  if (!Number.isInteger(kosId) || kosId <= 0) {
    return res.status(400).json({ success: false, message: 'ID kos tidak valid.' });
  }

  // Dukungan patch status cepat dari tabel admin
  const isQuickStatusOnly =
    Object.keys(req.body).length === 1 && req.body.status !== undefined;

  if (isQuickStatusOnly) {
    const newStatus = String(req.body.status).trim();
    if (!VALID_STATUS.includes(newStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Status harus Tersedia atau Penuh.',
      });
    }

    try {
      const isMysql = await checkMysqlConnection();
      if (!isMysql) {
        const store = getFallbackStore();
        const idx = store.kos.findIndex((k) => k.kos_id === kosId);
        if (idx === -1) {
          return res
            .status(404)
            .json({ success: false, message: 'Data kos tidak ditemukan.' });
        }
        store.kos[idx].status = newStatus;
        return res.json({
          success: true,
          message: `Status kos diperbarui menjadi ${newStatus}.`,
        });
      }

      const [result] = await pool.query(
        'UPDATE kos SET status = ? WHERE kos_id = ?',
        [newStatus, kosId]
      );
      if (result.affectedRows === 0) {
        return res
          .status(404)
          .json({ success: false, message: 'Data kos tidak ditemukan.' });
      }
      return res.json({
        success: true,
        message: `Status kos diperbarui menjadi ${newStatus}.`,
      });
    } catch (error) {
      console.error('Error quick status PUT /api/kos/:id:', error);
      return res
        .status(500)
        .json({ success: false, message: 'Gagal memperbarui status kos.' });
    }
  }

  const { errors, data } = validateKosPayload(req.body);
  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: errors[0],
      errors,
    });
  }

  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      const idx = store.kos.findIndex((k) => k.kos_id === kosId);
      if (idx === -1) {
        return res
          .status(404)
          .json({ success: false, message: 'Data kos tidak ditemukan.' });
      }

      let finalPemilikId = data.pemilik_id;
      if (!finalPemilikId) {
        finalPemilikId = store.nextPemilikId++;
        store.pemilik.push({
          pemilik_id: finalPemilikId,
          nama_pemilik: data.nama_pemilik,
          nomor_telepon: data.nomor_telepon,
          created_at: new Date().toISOString(),
        });
      }

      store.kos[idx] = {
        ...store.kos[idx],
        pemilik_id: finalPemilikId,
        nama_kos: data.nama_kos,
        harga_bulanan: data.harga_bulanan,
        tipe_kamar: data.tipe_kamar,
        kamar_mandi: data.kamar_mandi,
        wifi: data.wifi,
        parkir: data.parkir,
        alamat: data.alamat,
        status: data.status,
        latitude: data.latitude,
        longitude: data.longitude,
      };

      return res.json({
        success: true,
        message: 'Data kos berhasil diperbarui.',
      });
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      let finalPemilikId = data.pemilik_id;
      if (!finalPemilikId) {
        const [ownerResult] = await conn.query(
          'INSERT INTO pemilik (nama_pemilik, nomor_telepon) VALUES (?, ?)',
          [data.nama_pemilik, data.nomor_telepon]
        );
        finalPemilikId = ownerResult.insertId;
      }

      const [result] = await conn.query(
        `UPDATE kos SET
          pemilik_id = ?,
          nama_kos = ?,
          harga_bulanan = ?,
          tipe_kamar = ?,
          kamar_mandi = ?,
          wifi = ?,
          parkir = ?,
          alamat = ?,
          status = ?,
          latitude = ?,
          longitude = ?
        WHERE kos_id = ?`,
        [
          finalPemilikId,
          data.nama_kos,
          data.harga_bulanan,
          data.tipe_kamar,
          data.kamar_mandi,
          data.wifi,
          data.parkir,
          data.alamat,
          data.status,
          data.latitude,
          data.longitude,
          kosId,
        ]
      );

      if (result.affectedRows === 0) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: 'Data kos tidak ditemukan.' });
      }

      await conn.commit();
      return res.json({
        success: true,
        message: 'Data kos berhasil diperbarui.',
      });
    } catch (txError) {
      await conn.rollback();
      throw txError;
    } finally {
      conn.release();
    }
  } catch (error) {
    console.error('Error PUT /api/kos/:id:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Gagal memperbarui data kos.' });
  }
});

// DELETE /api/kos/:id - Hapus data kos
router.delete('/:id', requireRole('admin'), async (req, res) => {
  const kosId = Number(req.params.id);
  if (!Number.isInteger(kosId) || kosId <= 0) {
    return res.status(400).json({ success: false, message: 'ID kos tidak valid.' });
  }

  try {
    const isMysql = await checkMysqlConnection();
    if (!isMysql) {
      const store = getFallbackStore();
      const idx = store.kos.findIndex((k) => k.kos_id === kosId);
      if (idx === -1) {
        return res
          .status(404)
          .json({ success: false, message: 'Data kos tidak ditemukan.' });
      }
      store.kos.splice(idx, 1);
      return res.json({
        success: true,
        message: 'Data kos berhasil dihapus.',
      });
    }

    const [result] = await pool.query('DELETE FROM kos WHERE kos_id = ?', [
      kosId,
    ]);
    if (result.affectedRows === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'Data kos tidak ditemukan.' });
    }

    return res.json({
      success: true,
      message: 'Data kos berhasil dihapus.',
    });
  } catch (error) {
    console.error('Error DELETE /api/kos/:id:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Gagal menghapus data kos.' });
  }
});

export default router;
