import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';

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
