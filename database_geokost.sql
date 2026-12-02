-- =====================================================================
-- GeoKost Database Schema & Initial Seed Data
-- Target DBMS: MySQL 8.4 (Laragon / phpMyAdmin)
-- =====================================================================

CREATE DATABASE IF NOT EXISTS geokost_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE geokost_db;

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  nama_lengkap VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  role ENUM('admin', 'mahasiswa') NOT NULL DEFAULT 'mahasiswa'
) ENGINE=InnoDB;

SET @geokost_role_type = (
  SELECT COLUMN_TYPE
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
);
SET @geokost_migration_sql = IF(
  @geokost_role_type NOT LIKE '%mahasiswa%',
  'ALTER TABLE users MODIFY role ENUM(''admin'', ''pemilik'', ''mahasiswa'') NOT NULL DEFAULT ''mahasiswa''',
  'SELECT 1'
);
PREPARE geokost_migration_stmt FROM @geokost_migration_sql;
EXECUTE geokost_migration_stmt;
DEALLOCATE PREPARE geokost_migration_stmt;

SET @geokost_role_type = (
  SELECT COLUMN_TYPE
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
);
SET @geokost_migration_sql = IF(
  @geokost_role_type LIKE '%pemilik%',
  'UPDATE users SET role = ''mahasiswa'' WHERE role = ''pemilik''',
  'SELECT 1'
);
PREPARE geokost_migration_stmt FROM @geokost_migration_sql;
EXECUTE geokost_migration_stmt;
DEALLOCATE PREPARE geokost_migration_stmt;

SET @geokost_role_type = (
  SELECT COLUMN_TYPE
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
);
SET @geokost_migration_sql = IF(
  @geokost_role_type LIKE '%pemilik%',
  'ALTER TABLE users MODIFY role ENUM(''admin'', ''mahasiswa'') NOT NULL DEFAULT ''mahasiswa''',
  'SELECT 1'
);
PREPARE geokost_migration_stmt FROM @geokost_migration_sql;
EXECUTE geokost_migration_stmt;
DEALLOCATE PREPARE geokost_migration_stmt;

INSERT IGNORE INTO users (nama_lengkap, username, `password`, role)
VALUES (
  'Administrator GeoKost',
  'admin',
  '$2b$12$57FLgIiMeDEA5fbmVjSpge4VJqo3h05dZYVFHvoOCP8QyfPQqHlIO',
  'admin'
);
UPDATE users SET role = 'admin' WHERE username = 'admin';
INSERT INTO users (nama_lengkap, username, `password`, role)
VALUES (
  'Budi Mahasiswa UBB',
  'mahasiswa',
  '$2b$12$57FLgIiMeDEA5fbmVjSpge4VJqo3h05dZYVFHvoOCP8QyfPQqHlIO',
  'mahasiswa'
)
ON DUPLICATE KEY UPDATE
  nama_lengkap = VALUES(nama_lengkap),
  `password` = VALUES(`password`),
  role = 'mahasiswa';

DROP TABLE IF EXISTS ulasan_kos;
DROP TABLE IF EXISTS favorit_kos;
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

-- 4. Tabel Favorit Mahasiswa
CREATE TABLE favorit_kos (
  favorit_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  kos_id INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_favorit_kos_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE,
  CONSTRAINT fk_favorit_kos_kos
    FOREIGN KEY (kos_id) REFERENCES kos(kos_id)
    ON DELETE CASCADE,
  UNIQUE KEY uq_favorit_user_kos (user_id, kos_id)
) ENGINE=InnoDB;

-- 5. Tabel Ulasan Kos
CREATE TABLE ulasan_kos (
  ulasan_id INT AUTO_INCREMENT PRIMARY KEY,
  kos_id INT NOT NULL,
  nama_pengulas VARCHAR(100) NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  komentar TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ulasan_kos
    FOREIGN KEY (kos_id) REFERENCES kos(kos_id)
    ON DELETE CASCADE,
  CONSTRAINT chk_ulasan_rating CHECK (rating BETWEEN 1 AND 5),
  INDEX idx_ulasan_kos_created (kos_id, created_at)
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

INSERT INTO ulasan_kos (kos_id, nama_pengulas, rating, komentar, created_at) VALUES
(1, 'Nadia Putri', 5, 'Kamar bersih dan suasananya tenang, cocok untuk belajar.', '2026-10-12 08:00:00'),
(1, 'Ayu Lestari', 4, 'Lokasinya dekat kampus dan pemiliknya ramah.', '2026-10-18 08:00:00'),
(2, 'Rizky Pratama', 4, 'Fasilitas sesuai deskripsi, area parkir cukup luas.', '2026-10-20 08:00:00'),
(3, 'Fajar Ramadhan', 4, 'Harga terjangkau dan akses ke kampus mudah.', '2026-10-22 08:00:00'),
(3, 'Dimas Saputra', 3, 'Cukup nyaman, semoga area kamar mandi lebih rutin dibersihkan.', '2026-10-27 08:00:00'),
(4, 'Maya Anggraini', 5, 'Kamar nyaman dan fasilitasnya lengkap.', '2026-11-02 08:00:00'),
(5, 'Putri Maharani', 4, 'Pilihan hemat untuk mahasiswa, lingkungan cukup tenang.', '2026-11-06 08:00:00'),
(6, 'Andika Putra', 4, 'Bangunan bagus dan akses jalan mudah ditemukan.', '2026-11-11 08:00:00');
