import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';
process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/guestlog';

const { createApp } = await import('../dist/app.js');
const { env } = await import('../dist/config/env.js');
const {
  assertLoginNotRateLimited,
  recordLoginFailure,
  resetAllLoginRateLimits,
} = await import('../dist/middleware/rateLimit.js');

const app = createApp();

function makeAccessToken(id, role) {
  return jwt.sign({ sub: String(id), role, tokenType: 'access' }, env.jwtAccessSecret, {
    expiresIn: '15m',
  });
}

function makeRefreshToken(id) {
  return jwt.sign({ sub: String(id), jti: 'test-jti', tokenType: 'refresh' }, env.jwtRefreshSecret, {
    expiresIn: '7d',
  });
}

test('GET /health returns 200 ok', async () => {
  const res = await request(app).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { data: { status: 'ok' } });
});

test('T-10: Staff endpoint without token returns 401', async () => {
  const res = await request(app).get('/api/panitia/acara');
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'UNAUTHORIZED');
});

test('T-07: Refresh token cannot be used on data endpoints (401)', async () => {
  const refreshToken = makeRefreshToken(1);
  const res = await request(app)
    .get('/api/panitia/acara')
    .set('Authorization', `Bearer ${refreshToken}`);
  assert.equal(res.status, 401);
});

test('T-11: MEMPELAI token on /api/panitia/* returns 403', async () => {
  const mempelaiToken = makeAccessToken(2, 'MEMPELAI');
  const res = await request(app)
    .get('/api/panitia/acara')
    .set('Authorization', `Bearer ${mempelaiToken}`);
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('T-02: Register with password < 8 chars returns 400', async () => {
  const res = await request(app).post('/api/auth/register').send({
    nama: 'Budi & Ani',
    email: 'budi@example.com',
    password: '123',
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
});

test('T-12: Create acara with past date returns 400', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const res = await request(app)
    .post('/api/panitia/acara')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({
      kategoriId: 1,
      mempelaiId: 2,
      namaAcara: 'Resepsi',
      namaMempelai: 'Budi & Ani',
      tanggal: '2020-01-01',
      waktu: '10:00',
      lokasi: 'Gedung Serbaguna',
      alamat: 'Baciro, Kec. Gondokusuman, Kota Yogyakarta, Daerah Istimewa Yogyakarta',
    });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_DATE');
});

test('T-20: Upload bukti > 2 MB returns 400', async () => {
  const bigBuffer = Buffer.alloc(2 * 1024 * 1024 + 10, 0xff);
  const res = await request(app)
    .post('/api/public/kehadiran')
    .field('acaraId', '1')
    .field('namaTamu', 'Tamu Besar')
    .field('statusHadir', 'HADIR')
    .field('jumlahOrang', '2')
    .attach('bukti', bigBuffer, 'oversized.jpg');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'FILE_TOO_LARGE');
});

test('T-27: Panitia reject without alasan returns 400', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const res = await request(app)
    .put('/api/panitia/kehadiran/1')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({ statusVerifikasi: 'DITOLAK', alasan: '' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
});

test('T-32: Ucapan empty or > 500 chars returns 400', async () => {
  const emptyRes = await request(app)
    .put('/api/public/kehadiran/ABCD1234/ucapan')
    .send({ ucapan: '   ' });
  assert.equal(emptyRes.status, 400);

  const longRes = await request(app)
    .put('/api/public/kehadiran/ABCD1234/ucapan')
    .send({ ucapan: 'a'.repeat(501) });
  assert.equal(longRes.status, 400);
});

test('T-05: 6th failed login for same email is rate-limited (429)', () => {
  resetAllLoginRateLimits();
  const email = 'rate@example.com';
  for (let i = 0; i < 5; i += 1) {
    assertLoginNotRateLimited(email);
    recordLoginFailure(email);
  }
  assert.throws(() => assertLoginNotRateLimited(email), (err) => err.statusCode === 429);
  resetAllLoginRateLimits();
});

test('Reject numeric-only name and numeric-only email local-part on register (400)', async () => {
  const numericRes = await request(app).post('/api/auth/register').send({
    nama: '111',
    email: '111@example.com',
    password: 'password123',
  });
  assert.equal(numericRes.status, 400);
  assert.equal(numericRes.body.error.code, 'VALIDATION_ERROR');
  assert.ok(numericRes.body.error.fields.nama);
  assert.ok(numericRes.body.error.fields.email);

  const mixedNameRes = await request(app).post('/api/auth/register').send({
    nama: 'Budi 123',
    email: 'budi@example.com',
    password: 'password123',
  });
  assert.equal(mixedNameRes.status, 400);
  assert.ok(mixedNameRes.body.error.fields.nama);
});

test('Reject numeric guest name on public attendance submit (400)', async () => {
  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const res = await request(app)
    .post('/api/public/kehadiran')
    .field('acaraId', '1')
    .field('namaTamu', '12345')
    .field('statusHadir', 'HADIR')
    .field('jumlahOrang', '1')
    .attach('bukti', jpegBytes, 'proof.jpg');
  assert.equal(res.status, 400);
  assert.ok(res.body.error.fields.namaTamu);
});

test('Reject impossible calendar date and 24h time on create acara (400)', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const res = await request(app)
    .post('/api/panitia/acara')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({
      kategoriId: 1,
      mempelaiId: 2,
      namaAcara: 'Resepsi Utama',
      namaMempelai: 'Alya & Raka',
      tanggal: '2027-02-31',
      waktu: '25:99',
      lokasi: 'Gedung Kartika',
      alamat: 'Baciro, Kec. Gondokusuman, Kota Yogyakarta, Daerah Istimewa Yogyakarta',
    });
  assert.equal(res.status, 400);
  assert.ok(res.body.error.fields.tanggal);
  assert.ok(res.body.error.fields.waktu);
});

test('Reject invalid tanggal query on GET /api/panitia/acara (400)', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const res = await request(app)
    .get('/api/panitia/acara?tanggal=abc')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_DATE');
});

test('Panitia cannot deactivate/update or delete own account (403)', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const putRes = await request(app)
    .put('/api/panitia/pengguna/1')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({ status: 'NONAKTIF' });
  assert.equal(putRes.status, 403);
  assert.equal(putRes.body.error.code, 'FORBIDDEN');

  const delRes = await request(app)
    .delete('/api/panitia/pengguna/1')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(delRes.status, 403);
  assert.equal(delRes.body.error.code, 'FORBIDDEN');
});

test('Reject numeric-only ucapan and confirm category CRUD endpoints are disabled (404)', async () => {
  const ucapanRes = await request(app)
    .put('/api/public/kehadiran/ABCD1234/ucapan')
    .send({ ucapan: '111' });
  assert.equal(ucapanRes.status, 400);

  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const postKatRes = await request(app)
    .post('/api/panitia/kategori')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({ namaKategori: 'Pengajian' });
  assert.equal(postKatRes.status, 404);
  assert.equal(postKatRes.body.error.code, 'NOT_FOUND');

  const putKatRes = await request(app)
    .put('/api/panitia/kategori/1')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({ namaKategori: 'Lamaran' });
  assert.equal(putKatRes.status, 404);
  assert.equal(putKatRes.body.error.code, 'NOT_FOUND');

  const delKatRes = await request(app)
    .delete('/api/panitia/kategori/1')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(delKatRes.status, 404);
  assert.equal(delKatRes.body.error.code, 'NOT_FOUND');
});

test('GET /api/panitia/pengguna rejects invalid status filter (400 INVALID_STATUS)', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const res = await request(app)
    .get('/api/panitia/pengguna?status=INVALID')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_STATUS');
});

test('Reject whitespace-only password, punctuation-wrapped name, numeric domain, and allow valid subdomains', async () => {
  const spacePwRes = await request(app).post('/api/auth/register').send({
    nama: 'Nadya Pratiwi',
    email: 'nadya@mail2.uad.ac.id',
    password: '        ',
  });
  assert.equal(spacePwRes.status, 400);
  assert.ok(spacePwRes.body.error.fields.password);
  assert.equal(spacePwRes.body.error.fields.email, undefined);

  const subDomainRes = await request(app).post('/api/auth/register').send({
    nama: '....aa',
    email: 'user@sub-domain.co.id',
    password: 'password123',
  });
  assert.equal(subDomainRes.status, 400);
  assert.ok(subDomainRes.body.error.fields.nama);
  assert.equal(subDomainRes.body.error.fields.email, undefined);

  const trailingAmpRes = await request(app).post('/api/auth/register').send({
    nama: 'Alya &',
    email: 'a@111.com',
    password: 'password123',
  });
  assert.equal(trailingAmpRes.status, 400);
  assert.ok(trailingAmpRes.body.error.fields.nama);
  assert.ok(trailingAmpRes.body.error.fields.email);
});

test('Reject digit-dominated namaAcara, HTML tags, TIDAK_HADIR > 1, and decimal pagination (400)', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');
  const badAcaraRes = await request(app)
    .post('/api/panitia/acara')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({
      kategoriId: 1,
      mempelaiId: 2,
      namaAcara: '111111aa',
      namaMempelai: '---ab---',
      tanggal: '2027-06-15',
      waktu: '10:00',
      lokasi: '<script>aa</script>',
      alamat: 'Baciro, Kec. Gondokusuman, Kota Yogyakarta, Daerah Istimewa Yogyakarta',
    });
  assert.equal(badAcaraRes.status, 400);
  assert.ok(badAcaraRes.body.error.fields.namaAcara);
  assert.ok(badAcaraRes.body.error.fields.namaMempelai);
  assert.ok(badAcaraRes.body.error.fields.lokasi);

  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const absentRes = await request(app)
    .post('/api/public/kehadiran')
    .field('acaraId', '1')
    .field('namaTamu', 'Budi Santoso')
    .field('statusHadir', 'TIDAK_HADIR')
    .field('jumlahOrang', '5')
    .attach('bukti', jpegBytes, 'proof.jpg');
  assert.equal(absentRes.status, 400);
  assert.ok(absentRes.body.error.fields.jumlahOrang);

  const pageRes = await request(app)
    .get('/api/panitia/acara?page=1.5')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(pageRes.status, 400);
  assert.equal(pageRes.body.error.code, 'VALIDATION_ERROR');
});

test('Invalid path IDs return 400 INVALID_ID via parsePositiveId', async () => {
  const panitiaToken = makeAccessToken(1, 'PANITIA');

  const acaraRes = await request(app)
    .get('/api/panitia/acara/abc')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(acaraRes.status, 400);
  assert.equal(acaraRes.body.error.code, 'INVALID_ID');

  const katRes = await request(app)
    .get('/api/panitia/kategori/0')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(katRes.status, 400);
  assert.equal(katRes.body.error.code, 'INVALID_ID');

  const kehRes = await request(app)
    .get('/api/panitia/kehadiran/-1')
    .set('Authorization', `Bearer ${panitiaToken}`);
  assert.equal(kehRes.status, 400);
  assert.equal(kehRes.body.error.code, 'INVALID_ID');
});

test('normalizeSpaces collapses repeated internal ASCII spaces and still rejects tabs', async () => {
  const { personNameSchema, structuredTitleSchema } = await import(
    '../dist/utils/validators.js'
  );

  assert.equal(personNameSchema('Nama', 2, 60).parse('  Budi    Santoso  '), 'Budi Santoso');
  assert.equal(structuredTitleSchema('Lokasi', 3, 100).parse('  Gedung   Kartika  '), 'Gedung Kartika');

  const tabResult = personNameSchema('Nama', 2, 60).safeParse('Budi\tSantoso');
  assert.equal(tabResult.success, false);
});

test('Malformed JSON body returns 400 INVALID_JSON', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .set('Content-Type', 'application/json')
    .send('{bad-json');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_JSON');
});

test('Unknown route returns 404 NOT_FOUND and echoes valid X-Request-Id header', async () => {
  const res = await request(app).get('/api/tidak-ada');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
  assert.ok(res.headers['x-request-id']);

  const customRes = await request(app)
    .get('/api/tidak-ada')
    .set('X-Request-Id', 'req-test-123');
  assert.equal(customRes.headers['x-request-id'], 'req-test-123');
});

test('validateRuntimeEnv validates required fields, port, DB scheme, and JWT secrets', async () => {
  const { validateRuntimeEnv } = await import('../dist/config/env.js');
  const validConfig = {
    port: 3000,
    nodeEnv: 'production',
    trustProxy: false,
    databaseUrl: 'postgres://user:pass@localhost:5432/guestlog',
    dbSsl: true,
    dbSslRejectUnauthorized: true,
    dbSslCaPath: undefined,
    jwtAccessSecret: 'a'.repeat(32),
    jwtRefreshSecret: 'b'.repeat(32),
    uploadDir: '/tmp/bukti',
  };

  assert.doesNotThrow(() => validateRuntimeEnv(validConfig));
  assert.throws(() => validateRuntimeEnv({ ...validConfig, databaseUrl: '' }), /DATABASE_URL/);
  assert.throws(() => validateRuntimeEnv({ ...validConfig, port: 0 }), /PORT/);
  assert.throws(() => validateRuntimeEnv({ ...validConfig, port: 99999 }), /PORT/);
  assert.throws(
    () => validateRuntimeEnv({ ...validConfig, databaseUrl: 'mysql://user:pass@localhost/db' }),
    /DATABASE_URL/,
  );
  assert.throws(() => validateRuntimeEnv({ ...validConfig, jwtAccessSecret: 'short' }), /32/);
  assert.throws(
    () => validateRuntimeEnv({ ...validConfig, jwtRefreshSecret: validConfig.jwtAccessSecret }),
    /different/,
  );
});

test('redactPath masks guest confirmation code and strips query string', async () => {
  const { redactPath } = await import('../dist/middleware/requestLogger.js');
  assert.equal(redactPath('/api/public/kehadiran/ABCD1234'), '/api/public/kehadiran/[REDACTED]');
  assert.equal(
    redactPath('/api/public/kehadiran/ABCD1234/ucapan?foo=1'),
    '/api/public/kehadiran/[REDACTED]/ucapan',
  );
  assert.equal(redactPath('/api/public/acara?q=budi'), '/api/public/acara');
});

test('sanitizeLogValue recursively redacts sensitive keys', async () => {
  const { sanitizeLogValue } = await import('../dist/utils/logger.js');
  const result = sanitizeLogValue({
    nama: 'Alya',
    password: 'secret',
    nested: {
      accessToken: 'abc',
      refreshToken: 'def',
      kodeKonfirmasi: 'ZXCV2345',
      status: 'AKTIF',
    },
    items: [{ token: 'xyz', ok: true }],
  });

  assert.deepEqual(result, {
    nama: 'Alya',
    password: '[REDACTED]',
    nested: {
      accessToken: '[REDACTED]',
      refreshToken: '[REDACTED]',
      kodeKonfirmasi: '[REDACTED]',
      status: 'AKTIF',
    },
    items: [{ token: '[REDACTED]', ok: true }],
  });
});

test('sanitizeCsvCell and buildAttendanceCsv neutralize CSV injection and quote special chars', async () => {
  const { sanitizeCsvCell, buildAttendanceCsv } = await import(
    '../dist/modules/mempelai/mempelai.service.js'
  );
  assert.equal(sanitizeCsvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(sanitizeCsvCell('+cmd'), "'+cmd");
  assert.equal(sanitizeCsvCell('-1+1'), "'-1+1");
  assert.equal(sanitizeCsvCell('@eval'), "'@eval");
  assert.equal(sanitizeCsvCell('Budi, "VIP"'), '"Budi, ""VIP"""');
  assert.equal(sanitizeCsvCell('Baris1\nBaris2'), '"Baris1\nBaris2"');

  const csv = buildAttendanceCsv([
    {
      namaTamu: '=Evil, Guest',
      jumlahOrang: 2,
      statusHadir: 'HADIR',
      statusVerifikasi: 'TERVERIFIKASI',
      verifiedAt: '2026-12-30T10:00:00.000Z',
    },
  ]);
  assert.equal(
    csv,
    'nama_tamu,jumlah_orang,status_hadir,status_verifikasi,verified_at\r\n"\'=Evil, Guest",2,HADIR,TERVERIFIKASI,2026-12-30T10:00:00.000Z',
  );
});

test('generateKodeKonfirmasi and hashKodeKonfirmasi follow safe 8-char format', async () => {
  const { generateKodeKonfirmasi, hashKodeKonfirmasi } = await import(
    '../dist/utils/kodeKonfirmasi.js'
  );
  const code = generateKodeKonfirmasi();
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  const hash = await hashKodeKonfirmasi(code);
  assert.notEqual(hash, code);
  assert.ok(hash.startsWith('$2'));
});

test('errorHandler maps PostgreSQL error codes 23505, 23503, and 22P02', async () => {
  const { errorHandler } = await import('../dist/middleware/errorHandler.js');
  const makeMockRes = () => {
    const out = { statusCode: 0, body: null };
    return {
      out,
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return this;
      },
    };
  };

  for (const [pgCode, expectedStatus, expectedCode] of [
    ['23505', 409, 'CONFLICT'],
    ['23503', 409, 'CONFLICT'],
    ['22P02', 400, 'VALIDATION_ERROR'],
  ]) {
    const res = makeMockRes();
    errorHandler({ code: pgCode }, {}, res, () => {});
    assert.equal(res.out.statusCode, expectedStatus);
    assert.equal(res.out.body.error.code, expectedCode);
  }
});

test('Require structured 4-level Indonesian alamat on create acara and support comma village names', async () => {
  const { isStructuredIndonesianAddress } = await import('../dist/utils/validators.js');
  const panitiaToken = makeAccessToken(1, 'PANITIA');

  const missingRes = await request(app)
    .post('/api/panitia/acara')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({
      kategoriId: 2,
      mempelaiId: 2,
      namaAcara: 'Akad Nikah',
      namaMempelai: 'Alya & Raka',
      tanggal: '2027-06-15',
      waktu: '09:00',
      lokasi: 'Gedung Serbaguna Kartika',
    });
  assert.equal(missingRes.status, 400);
  assert.equal(missingRes.body.error.code, 'VALIDATION_ERROR');
  assert.ok(missingRes.body.error.fields.alamat);

  const freeTextRes = await request(app)
    .post('/api/panitia/acara')
    .set('Authorization', `Bearer ${panitiaToken}`)
    .send({
      kategoriId: 2,
      mempelaiId: 2,
      namaAcara: 'Akad Nikah',
      namaMempelai: 'Alya & Raka',
      tanggal: '2027-06-15',
      waktu: '09:00',
      lokasi: 'Gedung Serbaguna Kartika',
      alamat: 'Jl. Sudirman No. 12',
    });
  assert.equal(freeTextRes.status, 400);
  assert.equal(freeTextRes.body.error.code, 'VALIDATION_ERROR');
  assert.ok(freeTextRes.body.error.fields.alamat);

  assert.equal(
    isStructuredIndonesianAddress(
      'Baciro, Kec. Gondokusuman, Kota Yogyakarta, Daerah Istimewa Yogyakarta',
    ),
    true,
  );
  assert.equal(
    isStructuredIndonesianAddress(
      'Lubuk Pakam I,II, Kec. Lubuk Pakam, Kabupaten Deli Serdang, Sumatera Utara',
    ),
    true,
  );
  assert.equal(isStructuredIndonesianAddress('Jl. Sudirman No. 12'), false);
});
