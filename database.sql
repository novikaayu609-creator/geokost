-- =====================================================================
-- GeoKost Database Schema & Initial Seed Data
-- Target DBMS: MySQL 8.4 (Laragon / phpMyAdmin)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS geokost_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE geokost_db;

DROP TABLE IF EXISTS kos;
DROP TABLE IF EXISTS pemilik;
DROP TABLE IF EXISTS kampus;

-- 1. Tabel Kampus
CREATE TABLE kampus (
  kampus_id INT AUTO_INCREMENT PRIMARY KEY,
  nama_kampus VARCHAR(100) NOT NULL,
  alamat VARCHAR(255),
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL
) ENGINE=InnoDB;

-- 2. Tabel Pemilik Kos
CREATE TABLE pemilik (
  pemilik_id INT AUTO_INCREMENT PRIMARY KEY,
  nama_pemilik VARCHAR(100) NOT NULL,
  nomor_telepon VARCHAR(15) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Tabel Kos
CREATE TABLE kos (
  kos_id INT AUTO_INCREMENT PRIMARY KEY,
  pemilik_id INT NOT NULL,
  nama_kos VARCHAR(100) NOT NULL,
  harga_bulanan DECIMAL(10, 2) NOT NULL,
  tipe_kamar VARCHAR(50) NOT NULL,
  kamar_mandi VARCHAR(50) NOT NULL,
  wifi ENUM('Ada', 'Tidak Ada') DEFAULT 'Ada',
  parkir ENUM('Motor', 'Mobil & Motor', 'Tidak Ada') DEFAULT 'Motor',
  alamat VARCHAR(255) NOT NULL,
  status ENUM('Tersedia', 'Penuh') DEFAULT 'Tersedia',
  latitude DECIMAL(10, 8) NOT NULL,
  longitude DECIMAL(11, 8) NOT NULL,
  CONSTRAINT fk_kos_pemilik
    FOREIGN KEY (pemilik_id) REFERENCES pemilik(pemilik_id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB;

-- =====================================================================
-- Data Awal (Dummy Data)
-- =====================================================================

-- 1 Data Kampus Utama
INSERT INTO kampus (nama_kampus, alamat, latitude, longitude) VALUES
(
  'Universitas Bangka Belitung (Kampus Terpadu Balunijuk)',
  'Jl. Raya Balunijuk, Merawang, Kab. Bangka',
  -2.07361100,
  106.07722200
);

-- 4 Data Pemilik Kos (Format WhatsApp Indonesia 62812...)
INSERT INTO pemilik (nama_pemilik, nomor_telepon) VALUES
('Hendra Wijaya', '6281271104401'),
('Ibu Kartini', '6281278902234'),
('Bapak Darmawan', '6281273458890'),
('Siti Rahmawati', '6281275561123');

-- 6 Data Kos Realistis di Sekitar Desa Balunijuk (Radius ~0.3 km - 2.5 km dari UBB)
INSERT INTO kos (
  pemilik_id, nama_kos, harga_bulanan, tipe_kamar, kamar_mandi,
  wifi, parkir, alamat, status, latitude, longitude
) VALUES
(
  1,
  'Kos Melati Asri Balunijuk',
  750000.00,
  'Putri',
  'Dalam',
  'Ada',
  'Motor',
  'Jl. Gang Melati No. 12, Desa Balunijuk, Merawang',
  'Tersedia',
  -2.07120000,
  106.07910000
),
(
  2,
  'Wisma Mahasiswa Mandiri UBB',
  950000.00,
  'Putra',
  'Dalam',
  'Ada',
  'Mobil & Motor',
  'Jl. Raya Balunijuk KM 1, Merawang, Kab. Bangka',
  'Tersedia',
  -2.07890000,
  106.07540000
),
(
  3,
  'Pondok Timah Jaya',
  550000.00,
  'Putra',
  'Luar',
  'Ada',
  'Motor',
  'Jl. Depati Amir Gg. Damai No. 5, Balunijuk',
  'Tersedia',
  -2.06740000,
  106.07280000
),
(
  4,
  'Kos Cendekia Residence',
  1200000.00,
  'Campur',
  'Dalam',
  'Ada',
  'Mobil & Motor',
  'Jl. Lingkungan Kampus Blok B4, Balunijuk',
  'Penuh',
  -2.07520000,
  106.08250000
),
(
  2,
  'Kos Serumpun Sederhana',
  450000.00,
  'Putri',
  'Luar',
  'Tidak Ada',
  'Motor',
  'Dusun Balunijuk Lama RT 03, Kec. Merawang',
  'Tersedia',
  -2.08480000,
  106.06890000
),
(
  1,
  'Griya Merawang Eksklusif',
  1100000.00,
  'Campur',
  'Dalam',
  'Ada',
  'Mobil & Motor',
  'Jl. Raya Merawang - Balunijuk No. 88',
  'Penuh',
  -2.06150000,
  106.09100000
);
