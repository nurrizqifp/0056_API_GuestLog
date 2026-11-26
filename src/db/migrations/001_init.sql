CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  nama          VARCHAR(60)  NOT NULL,
  email         VARCHAR(100) NOT NULL UNIQUE,
  password_hash CHAR(60)     NOT NULL,
  role          VARCHAR(8)   NOT NULL CHECK (role IN ('PANITIA','MEMPELAI')),
  status        VARCHAR(17)  NOT NULL CHECK (status IN ('MENUNGGU_AKTIVASI','AKTIF','NONAKTIF')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id         SERIAL PRIMARY KEY,
  user_id    INT         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64)    NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kategori_acara (
  id            SMALLSERIAL PRIMARY KEY,
  nama_kategori VARCHAR(30) NOT NULL UNIQUE,
  deskripsi     VARCHAR(150) NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS acara_pernikahan (
  id            SERIAL PRIMARY KEY,
  kategori_id   SMALLINT NOT NULL REFERENCES kategori_acara(id) ON DELETE RESTRICT,
  mempelai_id   INT      NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  nama_acara    VARCHAR(80)  NOT NULL,
  nama_mempelai VARCHAR(100) NOT NULL,
  tanggal       DATE NOT NULL,
  waktu         TIME NOT NULL,
  lokasi        VARCHAR(100) NOT NULL,
  alamat        VARCHAR(200) NULL,
  deskripsi     VARCHAR(250) NULL,
  status        VARCHAR(5) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF','ARSIP')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kehadiran_tamu (
  id                   SERIAL PRIMARY KEY,
  verified_by          INT NULL REFERENCES users(id) ON DELETE SET NULL,
  acara_id             INT NOT NULL REFERENCES acara_pernikahan(id) ON DELETE RESTRICT,
  kode_konfirmasi_hash CHAR(60) NULL UNIQUE,
  nama_tamu            VARCHAR(60) NOT NULL,
  status_hadir         VARCHAR(11) NOT NULL CHECK (status_hadir IN ('HADIR','TIDAK_HADIR')),
  jumlah_orang         SMALLINT NOT NULL CHECK (jumlah_orang BETWEEN 1 AND 10),
  status_verifikasi    VARCHAR(13) NOT NULL DEFAULT 'MENUNGGU'
                       CHECK (status_verifikasi IN ('MENUNGGU','TERVERIFIKASI','DITOLAK')),
  alasan               VARCHAR(200) NULL,
  bukti_path           VARCHAR(100) NULL,
  ucapan               VARCHAR(500) NULL,
  verified_at          TIMESTAMPTZ NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acara_status ON acara_pernikahan(status);
CREATE INDEX IF NOT EXISTS idx_acara_mempelai ON acara_pernikahan(mempelai_id);
CREATE INDEX IF NOT EXISTS idx_kehadiran_acara_status ON kehadiran_tamu(acara_id, status_verifikasi);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active ON refresh_tokens(user_id) WHERE revoked_at IS NULL;
