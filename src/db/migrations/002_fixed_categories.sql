INSERT INTO kategori_acara (nama_kategori, deskripsi)
VALUES
  ('Akad', 'Prosesi akad nikah'),
  ('Resepsi', 'Acara resepsi pernikahan')
ON CONFLICT (nama_kategori) DO NOTHING;

DELETE FROM kategori_acara
WHERE nama_kategori NOT IN ('Akad', 'Resepsi')
  AND id NOT IN (SELECT DISTINCT kategori_id FROM acara_pernikahan);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_kategori_fixed'
  ) AND NOT EXISTS (
    SELECT 1 FROM kategori_acara WHERE nama_kategori NOT IN ('Akad', 'Resepsi')
  ) THEN
    ALTER TABLE kategori_acara
      ADD CONSTRAINT chk_kategori_fixed CHECK (nama_kategori IN ('Akad', 'Resepsi'));
  END IF;
END $$;
