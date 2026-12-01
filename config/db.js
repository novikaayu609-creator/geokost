import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'geokost_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

const pool = mysql.createPool(dbConfig);

let mysqlAvailable = null;

/**
 * In-memory fallback dataset mirroring database.sql strictly for environments
 * where MySQL 8.4 (Laragon) is not running locally.
 */
const fallbackStore = {
  kampus: [
    {
      kampus_id: 1,
      nama_kampus: 'Universitas Bangka Belitung (Kampus Terpadu Balunijuk)',
      alamat: 'Jl. Raya Balunijuk, Merawang, Kab. Bangka',
      latitude: -2.073611,
      longitude: 106.077222,
    },
  ],
  pemilik: [
    {
      pemilik_id: 1,
      nama_pemilik: 'Hendra Wijaya',
      nomor_telepon: '6281271104401',
      created_at: new Date().toISOString(),
    },
    {
      pemilik_id: 2,
      nama_pemilik: 'Ibu Kartini',
      nomor_telepon: '6281278902234',
      created_at: new Date().toISOString(),
    },
    {
      pemilik_id: 3,
      nama_pemilik: 'Bapak Darmawan',
      nomor_telepon: '6281273458890',
      created_at: new Date().toISOString(),
    },
    {
      pemilik_id: 4,
      nama_pemilik: 'Siti Rahmawati',
      nomor_telepon: '6281275561123',
      created_at: new Date().toISOString(),
    },
  ],
  kos: [
    {
      kos_id: 1,
      pemilik_id: 1,
      nama_kos: 'Kos Melati Asri Balunijuk',
      harga_bulanan: 750000,
      tipe_kamar: 'Putri',
      kamar_mandi: 'Dalam',
      wifi: 'Ada',
      parkir: 'Motor',
      alamat: 'Jl. Gang Melati No. 12, Desa Balunijuk, Merawang',
      status: 'Tersedia',
      latitude: -2.0712,
      longitude: 106.0791,
    },
    {
      kos_id: 2,
      pemilik_id: 2,
      nama_kos: 'Wisma Mahasiswa Mandiri UBB',
      harga_bulanan: 950000,
      tipe_kamar: 'Putra',
      kamar_mandi: 'Dalam',
      wifi: 'Ada',
      parkir: 'Mobil & Motor',
      alamat: 'Jl. Raya Balunijuk KM 1, Merawang, Kab. Bangka',
      status: 'Tersedia',
      latitude: -2.0789,
      longitude: 106.0754,
    },
    {
      kos_id: 3,
      pemilik_id: 3,
      nama_kos: 'Pondok Timah Jaya',
      harga_bulanan: 550000,
      tipe_kamar: 'Putra',
      kamar_mandi: 'Luar',
      wifi: 'Ada',
      parkir: 'Motor',
      alamat: 'Jl. Depati Amir Gg. Damai No. 5, Balunijuk',
      status: 'Tersedia',
      latitude: -2.0674,
      longitude: 106.0728,
    },
    {
      kos_id: 4,
      pemilik_id: 4,
      nama_kos: 'Kos Cendekia Residence',
      harga_bulanan: 1200000,
      tipe_kamar: 'Campur',
      kamar_mandi: 'Dalam',
      wifi: 'Ada',
      parkir: 'Mobil & Motor',
      alamat: 'Jl. Lingkungan Kampus Blok B4, Balunijuk',
      status: 'Penuh',
      latitude: -2.0752,
      longitude: 106.0825,
    },
    {
      kos_id: 5,
      pemilik_id: 2,
      nama_kos: 'Kos Serumpun Sederhana',
      harga_bulanan: 450000,
      tipe_kamar: 'Putri',
      kamar_mandi: 'Luar',
      wifi: 'Tidak Ada',
      parkir: 'Motor',
      alamat: 'Dusun Balunijuk Lama RT 03, Kec. Merawang',
      status: 'Tersedia',
      latitude: -2.0848,
      longitude: 106.0689,
    },
    {
      kos_id: 6,
      pemilik_id: 1,
      nama_kos: 'Griya Merawang Eksklusif',
      harga_bulanan: 1100000,
      tipe_kamar: 'Campur',
      kamar_mandi: 'Dalam',
      wifi: 'Ada',
      parkir: 'Mobil & Motor',
      alamat: 'Jl. Raya Merawang - Balunijuk No. 88',
      status: 'Penuh',
      latitude: -2.0615,
      longitude: 106.091,
    },
  ],
  nextPemilikId: 5,
  nextKosId: 7,
};

export function calculateSphereDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6370.986; // Earth radius matching MySQL ST_Distance_Sphere
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export async function checkMysqlConnection() {
  if (mysqlAvailable !== null) return mysqlAvailable;
  try {
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
    mysqlAvailable = true;
    return true;
  } catch (err) {
    mysqlAvailable = false;
    console.warn(
      `[GeoKost DB] MySQL tidak terdeteksi (${err.code || err.message}). Menggunakan store lokal sementara sesuai schema database.sql.`
    );
    return false;
  }
}

export function getFallbackStore() {
  return fallbackStore;
}

export default pool;
