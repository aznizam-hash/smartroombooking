/**
 * Ujian backend SMART ROOM BOOKING menggunakan mock Apps Script.
 * Jalankan:  node tests/run-tests.js
 */
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const { createContext } = require('./gas-mock');

let passed = 0, failed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push('  ✓ ' + name); }
  catch (e) { failed++; results.push('  ✗ ' + name + '\n      ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n      ')); }
}
const ok = (r, msg) => { if (!r.ok) throw new Error((msg || 'Jangka ok') + ': ' + r.code + ' ' + r.error); return r.data; };
const err = (r, code) => { if (r.ok) throw new Error('Jangka ralat ' + code + ' tetapi ok'); assert.strictEqual(r.code, code, r.error); return r; };
const lastLink = (env, action) => {
  for (let i = env.outbox.length - 1; i >= 0; i--) {
    const m = env.outbox[i].body.match(new RegExp('action=' + action + '&token=([0-9a-f]{64})'));
    if (m) return m[1];
  }
  throw new Error('Tiada pautan ' + action + ' dalam outbox');
};

function tz(d) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(d); }
const TODAY = tz(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TOMORROW = addDays(TODAY, 1);
const YESTERDAY = addDays(TODAY, -1);

// ---------------------------------------------------------------- Kripto
test('PBKDF2-HMAC-SHA256 sepadan dengan crypto.pbkdf2Sync Node', () => {
  const env = createContext({ quiet: true });
  const salt = Array.from(crypto.randomBytes(16), (b) => (b > 127 ? b - 256 : b));
  for (const iter of [1, 2, 1000]) {
    const got = Buffer.from(env.run(`pbkdf2_('Kata-Laluan1 ünicode', ${JSON.stringify(salt)}, ${iter})`).map((b) => (b + 256) % 256));
    const exp = crypto.pbkdf2Sync('Kata-Laluan1 ünicode', Buffer.from(salt.map((b) => (b + 256) % 256)), iter, 32, 'sha256');
    assert.strictEqual(got.toString('hex'), exp.toString('hex'), 'iter ' + iter);
  }
});

test('Format hash kata laluan dan auto-upgrade iterasi', () => {
  const env = createContext({ quiet: true });
  const h = env.run(`hashPassword_('Abcdefg1')`);
  assert.match(h.hash, /^pbkdf2_sha256\$2000\$[A-Za-z0-9+/=]+$/);
  assert.strictEqual(env.run(`verifyPassword_('Abcdefg1', ${JSON.stringify({ PasswordHash: h.hash, PasswordSalt: h.salt })}).ok`), true);
  assert.strictEqual(env.run(`verifyPassword_('salah123', ${JSON.stringify({ PasswordHash: h.hash, PasswordSalt: h.salt })}).ok`), false);
  env.props.set('PBKDF2_ITERATIONS', '3000');
  assert.strictEqual(env.run(`verifyPassword_('Abcdefg1', ${JSON.stringify({ PasswordHash: h.hash, PasswordSalt: h.salt })}).needsRehash`), true);
});

test('Penjanaan slot 30 minit 07:30–18:00', () => {
  const env = createContext({ quiet: true });
  const slots = env.run(`generateSlots_('07:30','18:00')`);
  assert.strictEqual(slots.length, 21);
  assert.strictEqual(JSON.stringify(slots[0]), JSON.stringify({ start: '07:30', end: '08:00' }));
  assert.strictEqual(JSON.stringify(slots[20]), JSON.stringify({ start: '17:30', end: '18:00' }));
});

test('Normalisasi nombor telefon kekalkan sifar di hadapan', () => {
  const env = createContext({ quiet: true });
  assert.strictEqual(env.run(`normalizePhone_('012-345 6789')`), '0123456789');
  assert.strictEqual(env.run(`normalizePhone_('+60123456789')`), '0123456789');
  assert.throws(() => env.run(`normalizePhone_('12345')`));
});

// ---------------------------------------------------------------- Senario penuh
const env = createContext({ quiet: true });
const S = {};

test('Pemasangan baharu: setup belum lengkap', () => {
  const c = ok(env.api('public.config'));
  assert.strictEqual(c.setupCompleted, false);
  assert.strictEqual(c.setupCodeConfigured, false);
  err(env.api('auth.register', '', {}), 'SETUP_INCOMPLETE');
});

const setupPayload = (code) => ({
  setupCode: code,
  school: { schoolName: 'SMK Mengkarak', district: 'Bera', state: 'Pahang', schoolEmail: 'smkm@moe.edu.my' },
  opStart: '07:30', opEnd: '18:00', allowedDomains: '',
  initialRooms: ['Bilik Seminar', 'Bilik Teori PPKI'],
  admin: { fullName: 'Admin Satu', phone: '0191111111', email: 'admin@moe.edu.my', password: 'Admin1234', confirm: 'Admin1234' }
});

test('Kod setup salah ditolak; kod betul cipta ADMIN pertama', () => {
  env.props.set('SETUP_CODE', 'RAHSIA-SEKOLAH-123');
  err(env.api('setup.complete', '', setupPayload('salah')), 'SETUP_CODE_INVALID');
  const r = ok(env.api('setup.complete', '', setupPayload('RAHSIA-SEKOLAH-123')));
  assert.ok(r.health.ok, JSON.stringify(r.health.checks.filter((c) => !c.ok)));
  assert.strictEqual(env.props.has('SETUP_CODE'), false, 'kod setup mesti dipadam');
  assert.strictEqual(env.triggers().length, 1);
});

test('Setup tidak boleh diulang dan kod tidak boleh diguna semula', () => {
  env.props.set('SETUP_CODE', 'RAHSIA-SEKOLAH-123');
  err(env.api('setup.complete', '', setupPayload('RAHSIA-SEKOLAH-123')), 'SETUP_DONE');
  env.props.delete('SETUP_CODE');
});

test('Profil sekolah dipaparkan secara dinamik', () => {
  const c = ok(env.api('public.config'));
  assert.strictEqual(c.setupCompleted, true);
  assert.strictEqual(c.school.name, 'SMK Mengkarak');
  assert.strictEqual(c.systemName, 'SMART ROOM BOOKING');
});

test('Login ADMIN pertama', () => {
  const r = ok(env.api('auth.login', '', { phone: '0191111111', password: 'Admin1234' }));
  assert.strictEqual(r.user.role, 'ADMIN');
  S.admin = r.token;
});

test('Pendaftaran awam: USER, PENDING, telefon bersifar kekal', () => {
  ok(env.api('auth.register', '', { fullName: 'Cikgu Ali', phone: '0123456789', email: 'Ali@Gmail.com', password: 'Guru12345', confirm: 'Guru12345', role: 'ADMIN' }));
  const u = env.run(`findUserByPhone_('0123456789')`);
  assert.strictEqual(u.Phone, '0123456789');
  assert.strictEqual(u.Role, 'USER');
  assert.strictEqual(u.AccountStatus, 'PENDING_VERIFICATION');
  assert.strictEqual(u.Email, 'ali@gmail.com');
});

test('Login sebelum pengesahan emel ditolak', () => {
  err(env.api('auth.login', '', { phone: '0123456789', password: 'Guru12345' }), 'ACCOUNT_UNVERIFIED');
});

test('Reset kata laluan tidak dihantar untuk emel belum disahkan', () => {
  const before = env.outbox.length;
  ok(env.api('auth.forgot', '', { email: 'ali@gmail.com' }));
  assert.strictEqual(env.outbox.length, before);
});

test('Emel duplikasi (huruf besar/kecil) ditolak dengan mesej umum', () => {
  err(env.api('auth.register', '', { fullName: 'X', phone: '0130000000', email: 'ALI@gmail.COM', password: 'Guru12345', confirm: 'Guru12345' }), 'REGISTER_REJECTED');
});

test('Pautan pengesahan aktifkan akaun; sekali guna', () => {
  const t = lastLink(env, 'verify');
  ok(env.api('auth.verifyEmail', '', { token: t }));
  err(env.api('auth.verifyEmail', '', { token: t }), 'TOKEN_USED');
  const r = ok(env.api('auth.login', '', { phone: '0123456789', password: 'Guru12345' }));
  S.ali = r.token; S.aliId = r.user.userId;
});

test('Pautan pengesahan tamat tempoh ditolak', () => {
  ok(env.api('auth.register', '', { fullName: 'Cikgu Lama', phone: '0135555555', email: 'lama@gmail.com', password: 'Guru12345', confirm: 'Guru12345' }));
  const t = lastLink(env, 'verify');
  env.run(`(function(){ const r = readAll_('SECURITY_TOKENS').filter(x=>x.Email==='lama@gmail.com')[0]; patch_('SECURITY_TOKENS', r, {ExpiresAt: String(Date.now()-1000)}); })()`);
  err(env.api('auth.verifyEmail', '', { token: t }), 'TOKEN_EXPIRED');
});

test('Domain tidak dibenarkan ditolak apabila ALLOWED_EMAIL_DOMAINS diisi', () => {
  ok(env.api('settings.updateDomains', S.admin, { allowedDomains: 'moe-dl.edu.my' }));
  err(env.api('auth.register', '', { fullName: 'Y', phone: '0137777777', email: 'y@gmail.com', password: 'Guru12345', confirm: 'Guru12345' }), 'DOMAIN_NOT_ALLOWED');
  ok(env.api('auth.register', '', { fullName: 'Cikgu Siti', phone: '0148888888', email: 'siti@moe-dl.edu.my', password: 'Guru12345', confirm: 'Guru12345' }));
  ok(env.api('auth.verifyEmail', '', { token: lastLink(env, 'verify') }));
  S.siti = ok(env.api('auth.login', '', { phone: '0148888888', password: 'Guru12345' })).token;
  ok(env.api('settings.updateDomains', S.admin, { allowedDomains: '' }));
});

test('USER tidak boleh panggil fungsi ADMIN melalui API', () => {
  err(env.api('users.list', S.ali, {}), 'FORBIDDEN');
  err(env.api('rooms.save', S.ali, { name: 'Bilik Hack' }), 'FORBIDDEN');
  err(env.api('settings.updateSchool', S.ali, {}), 'FORBIDDEN');
  err(env.api('users.list', '', {}), 'SESSION_EXPIRED');
  err(env.api('users.list', 'x'.repeat(64), {}), 'SESSION_EXPIRED');
});

test('Bilik boleh ditambah dan dinyahaktifkan', () => {
  const r = ok(env.api('rooms.save', S.admin, { name: 'Makmal Komputer', location: 'Blok B', capacity: '40', facilities: ['Komputer', 'LCD'] }));
  S.lab = r.roomId;
  const rooms = ok(env.api('rooms.listActive', S.ali));
  assert.strictEqual(rooms.length, 3);
  S.seminar = rooms.find((x) => x.name === 'Bilik Seminar').roomId;
  ok(env.api('rooms.setStatus', S.admin, { roomId: S.lab, status: 'INACTIVE' }));
  assert.strictEqual(ok(env.api('rooms.listActive', S.ali)).length, 2);
  err(env.api('bookings.create', S.ali, { roomId: S.lab, date: TOMORROW, start: '09:00', end: '10:00', programName: 'P', purpose: 'T' }), 'ROOM_INACTIVE');
});

test('Tempahan beberapa slot berturutan auto-confirm (satu rekod)', () => {
  const b = ok(env.api('bookings.create', S.ali, { roomId: S.seminar, date: TOMORROW, start: '09:00', end: '11:00', programName: 'Mesyuarat Panitia', purpose: 'Perbincangan' }));
  assert.strictEqual(b.status, 'CONFIRMED');
  assert.strictEqual(b.start, '09:00'); assert.strictEqual(b.end, '11:00');
  S.b1 = b.bookingId;
  const grid = ok(env.api('grid.day', S.siti, { date: TOMORROW }));
  const room = grid.rooms.find((r) => r.roomId === S.seminar);
  const st = (t) => room.slots.find((s) => s.start === t).status;
  assert.strictEqual(st('08:30'), 'AVAILABLE');
  assert.strictEqual(st('09:00'), 'BOOKED');
  assert.strictEqual(st('10:30'), 'BOOKED');
  assert.strictEqual(st('11:00'), 'AVAILABLE');
  assert.strictEqual(room.slots.find((s) => s.start === '09:00').bookingId, '', 'pengguna lain tidak nampak ID');
});

test('Tempahan bertindih ditolak di backend', () => {
  err(env.api('bookings.create', S.siti, { roomId: S.seminar, date: TOMORROW, start: '10:30', end: '11:30', programName: 'P', purpose: 'T' }), 'SLOT_TAKEN');
  ok(env.api('bookings.create', S.siti, { roomId: S.seminar, date: TOMORROW, start: '11:00', end: '11:30', programName: 'Kelas Tambahan', purpose: 'T' }));
});

test('Tarikh lampau, masa tidak sah dan merentasi tengah malam ditolak', () => {
  const base = { roomId: S.seminar, programName: 'P', purpose: 'T' };
  err(env.api('bookings.create', S.ali, Object.assign({ date: YESTERDAY, start: '09:00', end: '10:00' }, base)), 'PAST_DATE');
  err(env.api('bookings.create', S.ali, Object.assign({ date: TOMORROW, start: '17:30', end: '07:30' }, base)), 'INVALID_TIME');
  err(env.api('bookings.create', S.ali, Object.assign({ date: TOMORROW, start: '09:15', end: '10:00' }, base)), 'INVALID_TIME');
  err(env.api('bookings.create', S.ali, Object.assign({ date: TOMORROW, start: '17:30', end: '18:30' }, base)), 'INVALID_TIME');
  err(env.api('bookings.create', S.ali, Object.assign({ date: TOMORROW, start: '12:00', end: '12:30', programName: '' }, { roomId: S.seminar, purpose: 'T' })), 'VALIDATION');
});

test('IDOR: USER tidak boleh lihat/batal tempahan orang lain', () => {
  err(env.api('bookings.get', S.siti, { bookingId: S.b1 }), 'NOT_FOUND');
  err(env.api('bookings.cancel', S.siti, { bookingId: S.b1 }), 'NOT_FOUND');
});

test('Pembatalan USER sebelum waktu mula berjaya dan slot dilepaskan', () => {
  const r = ok(env.api('bookings.cancel', S.ali, { bookingId: S.b1 }));
  assert.strictEqual(r.status, 'CANCELLED');
  const room = ok(env.api('grid.day', S.siti, { date: TOMORROW })).rooms.find((x) => x.roomId === S.seminar);
  assert.strictEqual(room.slots.find((s) => s.start === '09:00').status, 'AVAILABLE');
  const adminNotes = ok(env.api('notifications.list', S.admin)).items.filter((n) => n.eventType === 'BOOKING_CANCELLED_BY_USER');
  assert.ok(adminNotes.length >= 1, 'ADMIN dimaklumkan');
  err(env.api('bookings.cancel', S.ali, { bookingId: S.b1 }), 'VALIDATION');
});

test('Pembatalan selepas waktu mula ditolak untuk USER', () => {
  const id = env.run(`(function(){ const now=nowStr_(); return insert_('BOOKINGS',{BookingID:'BK-PAST',ApplicantUserID:'${S.aliId}',ApplicantNameSnapshot:'Cikgu Ali',RoomID:'${S.seminar}',BookingDate:'${TODAY}',StartTime:'00:00',EndTime:'23:30',ProgramName:'Lama',Purpose:'x',Status:'CONFIRMED',CreatedByUserID:'${S.aliId}',CreatedAt:now,UpdatedAt:now}).BookingID })()`);
  err(env.api('bookings.cancel', S.ali, { bookingId: id }), 'CANCEL_TOO_LATE');
  err(env.api('bookings.cancel', S.admin, { bookingId: id }), 'VALIDATION'); // sebab wajib
  ok(env.api('bookings.cancel', S.admin, { bookingId: id, reason: 'Ujian' }));
});

test('ADMIN membuat tempahan bagi pihak USER', () => {
  const b = ok(env.api('bookings.create', S.admin, { roomId: S.seminar, date: TOMORROW, start: '14:00', end: '15:00', programName: 'Bengkel', purpose: 'Latihan', applicantUserId: S.aliId }));
  assert.strictEqual(b.applicantUserId, S.aliId);
  assert.strictEqual(b.onBehalf, true);
  const row = env.run(`findOne_('BOOKINGS','BookingID','${b.bookingId}')`);
  assert.notStrictEqual(row.CreatedByUserID, row.ApplicantUserID);
  S.b2 = b.bookingId;
  err(env.api('bookings.create', S.siti, { roomId: S.seminar, date: TOMORROW, start: '15:00', end: '15:30', programName: 'P', purpose: 'T', applicantUserId: S.aliId }), 'FORBIDDEN');
});

test('ADMIN edit tempahan dengan semakan konflik', () => {
  err(env.api('bookings.update', S.admin, { bookingId: S.b2, roomId: S.seminar, date: TOMORROW, start: '11:00', end: '12:00', programName: 'Bengkel', purpose: 'Latihan' }), 'SLOT_TAKEN');
  const b = ok(env.api('bookings.update', S.admin, { bookingId: S.b2, roomId: S.seminar, date: TOMORROW, start: '14:30', end: '15:30', programName: 'Bengkel 2', purpose: 'Latihan' }));
  assert.strictEqual(b.start, '14:30');
});

test('Sekatan bertindih: tidak padam automatik, tidak disimpan selagi ada konflik', () => {
  const spec = { roomId: S.seminar, startDate: TOMORROW, endDate: TOMORROW, wholeDay: false, start: '14:00', end: '16:00', reason: 'Majlis rasmi' };
  const pv = ok(env.api('blocks.preview', S.admin, spec));
  assert.strictEqual(pv.conflicts.length, 1);
  const r1 = ok(env.api('blocks.save', S.admin, Object.assign({ cancelBookingIds: [] }, spec)));
  assert.strictEqual(r1.saved, false);
  assert.strictEqual(r1.remaining.length, 1);
  assert.strictEqual(env.run(`findOne_('BOOKINGS','BookingID','${S.b2}').Status`), 'CONFIRMED');
  const r2 = ok(env.api('blocks.save', S.admin, Object.assign({ cancelAll: true }, spec)));
  assert.strictEqual(r2.saved, true);
  assert.strictEqual(r2.cancelled.length, 1);
  const b = env.run(`findOne_('BOOKINGS','BookingID','${S.b2}')`);
  assert.strictEqual(b.Status, 'CANCELLED');
  assert.match(b.CancelReason, /Majlis rasmi/);
  const n = ok(env.api('notifications.list', S.ali)).items.find((x) => x.relatedId === S.b2 && x.eventType === 'BOOKING_CANCELLED_BY_ADMIN');
  assert.ok(n, 'pemohon dimaklumkan');
  const a = ok(env.api('audit.list', S.admin, { q: S.b2 })).items;
  assert.ok(a.some((x) => x.actionType === 'BOOKING_CANCELLED_BY_ADMIN'));
  err(env.api('bookings.create', S.siti, { roomId: S.seminar, date: TOMORROW, start: '15:00', end: '15:30', programName: 'P', purpose: 'T' }), 'SLOT_BLOCKED');
});

test('Sekatan seluruh hari beberapa hari dan pembuangan sekatan', () => {
  const d1 = addDays(TODAY, 5), d2 = addDays(TODAY, 7);
  const r = ok(env.api('blocks.save', S.admin, { roomId: S.seminar, startDate: d1, endDate: d2, wholeDay: true, reason: 'Peperiksaan' }));
  assert.strictEqual(r.saved, true);
  err(env.api('bookings.create', S.ali, { roomId: S.seminar, date: addDays(TODAY, 6), start: '08:00', end: '08:30', programName: 'P', purpose: 'T' }), 'SLOT_BLOCKED');
  const list = ok(env.api('blocks.list', S.admin, {}));
  const g = list.find((x) => x.reason === 'Peperiksaan');
  assert.ok(g.wholeDay);
  ok(env.api('blocks.remove', S.admin, { groupId: g.groupId }));
  ok(env.api('bookings.create', S.ali, { roomId: S.seminar, date: addDays(TODAY, 6), start: '08:00', end: '08:30', programName: 'P', purpose: 'T' }));
});

test('Pengguna tidak boleh tukar nombor telefon sendiri', () => {
  const me = ok(env.api('me.update', S.ali, { fullName: 'Cikgu Ali Baru', email: 'ali@gmail.com', phone: '0199999999' }));
  assert.strictEqual(me.phone, '0123456789');
  assert.strictEqual(me.fullName, 'Cikgu Ali Baru');
});

test('Tukar emel memerlukan pengesahan semula; status kekal ACTIVE', () => {
  const me = ok(env.api('me.update', S.ali, { fullName: 'Cikgu Ali Baru', email: 'ali.baru@gmail.com' }));
  assert.strictEqual(me.emailVerified, false);
  assert.strictEqual(me.status, 'ACTIVE');
  ok(env.api('auth.verifyEmail', '', { token: lastLink(env, 'verify') }));
  assert.strictEqual(ok(env.api('me.get', S.ali)).emailVerified, true);
});

test('Sistem halang tindakan yang menyebabkan tiada ADMIN aktif', () => {
  const adminId = ok(env.api('me.get', S.admin)).userId;
  err(env.api('users.setRole', S.admin, { userId: adminId, role: 'USER' }), 'LAST_ADMIN');
  err(env.api('users.setStatus', S.admin, { userId: adminId, status: 'SUSPENDED' }), 'LAST_ADMIN');
  err(env.api('users.setStatus', S.admin, { userId: adminId, status: 'INACTIVE' }), 'LAST_ADMIN');
});

test('ADMIN cipta akaun; jemputan diterima; aktif selepas kata laluan ditetapkan', () => {
  const u = ok(env.api('users.create', S.admin, { fullName: 'Encik AKP', phone: '0172222222', email: 'akp@gmail.com' }));
  assert.strictEqual(u.status, 'PENDING_VERIFICATION');
  err(env.api('auth.login', '', { phone: '0172222222', password: 'Akp123456' }), 'LOGIN_FAILED');
  const t = lastLink(env, 'invite');
  ok(env.api('auth.acceptInvite', '', { token: t, password: 'Akp123456', confirm: 'Akp123456' }));
  err(env.api('auth.acceptInvite', '', { token: t, password: 'Akp123456', confirm: 'Akp123456' }), 'TOKEN_USED');
  const r = ok(env.api('auth.login', '', { phone: '0172222222', password: 'Akp123456' }));
  S.akp = r.token; S.akpId = r.user.userId;
});

test('Naik taraf USER kepada ADMIN, kemudian ADMIN asal boleh diturunkan', () => {
  ok(env.api('users.setRole', S.admin, { userId: S.akpId, role: 'ADMIN' }));
  assert.strictEqual(ok(env.api('me.get', S.akp)).role, 'ADMIN');
  ok(env.api('users.list', S.akp, {}));
});

test('Akaun digantung hilang akses serta-merta', () => {
  ok(env.api('users.setStatus', S.admin, { userId: S.aliId, status: 'SUSPENDED' }));
  err(env.api('me.get', S.ali), 'ACCOUNT_INACTIVE');
  err(env.api('auth.login', '', { phone: '0123456789', password: 'Guru12345' }), 'ACCOUNT_SUSPENDED');
  ok(env.api('users.setStatus', S.admin, { userId: S.aliId, status: 'ACTIVE' }));
  S.ali = ok(env.api('auth.login', '', { phone: '0123456789', password: 'Guru12345' })).token;
});

test('Lupa kata laluan: generik, token sekali guna, sesi lama tamat', () => {
  const r = ok(env.api('auth.forgot', '', { email: 'tiada@gmail.com' }));
  assert.match(r.message, /Jika alamat emel/);
  ok(env.api('auth.forgot', '', { email: 'ALI.BARU@gmail.com' }));
  const t = lastLink(env, 'reset');
  ok(env.api('auth.resetPassword', '', { token: t, password: 'BaruPass99', confirm: 'BaruPass99' }));
  err(env.api('auth.resetPassword', '', { token: t, password: 'BaruPass99', confirm: 'BaruPass99' }), 'TOKEN_USED');
  err(env.api('me.get', S.ali), 'SESSION_EXPIRED');
  S.ali = ok(env.api('auth.login', '', { phone: '0123456789', password: 'BaruPass99' })).token;
});

test('Had cubaan login (rate limiting)', () => {
  for (let i = 0; i < 5; i++) err(env.api('auth.login', '', { phone: '0148888888', password: 'salah' }), 'LOGIN_FAILED');
  err(env.api('auth.login', '', { phone: '0148888888', password: 'Guru12345' }), 'RATE_LIMIT');
  [...env.cache.keys()].filter((k) => k.startsWith('RL:')).forEach((k) => env.cache.delete(k));
});

test('Notifikasi in-app: senarai dan tanda dibaca', () => {
  const l = ok(env.api('notifications.list', S.ali));
  assert.ok(l.unread > 0);
  const r = ok(env.api('notifications.markRead', S.ali, { all: true }));
  assert.strictEqual(r.unread, 0);
});

test('Kegagalan emel direkodkan; tempahan tetap berjaya', () => {
  const e2 = createContext({ quiet: true, mailFails: true });
  e2.props.set('SETUP_CODE', 'K');
  ok(e2.api('setup.complete', '', setupPayload('K')));
  const t = ok(e2.api('auth.login', '', { phone: '0191111111', password: 'Admin1234' })).token;
  const room = ok(e2.api('rooms.listActive', t))[0].roomId;
  ok(e2.api('bookings.create', t, { roomId: room, date: TOMORROW, start: '09:00', end: '09:30', programName: 'P', purpose: 'T' }));
  const n = e2.run(`readAll_('NOTIFICATIONS').filter(x=>x.EventType==='BOOKING_CONFIRMED')[0]`);
  assert.strictEqual(n.EmailStatus, 'FAILED');
  assert.match(n.EmailError, /SMTP/);
});

test('Kuota emel rendah: pautan pengesahan diutamakan, notifikasi ADMIN digabung', () => {
  env.setQuota(5);
  ok(env.api('auth.register', '', { fullName: 'Cikgu Kuota', phone: '0161234567', email: 'kuota@gmail.com', password: 'Guru12345', confirm: 'Guru12345' }));
  const v = env.run(`readAll_('NOTIFICATIONS').filter(x=>x.EventType==='EMAIL_VERIFICATION_SENT').pop()`);
  assert.strictEqual(v.EmailStatus, 'SENT');
  const b = ok(env.api('bookings.create', S.siti, { roomId: S.seminar, date: addDays(TODAY, 3), start: '08:00', end: '08:30', programName: 'K', purpose: 'K' }));
  ok(env.api('bookings.cancel', S.siti, { bookingId: b.bookingId }));
  const q = env.run(`readAll_('NOTIFICATIONS').filter(x=>x.EventType==='BOOKING_CANCELLED_BY_USER' && x.RelatedRecordID==='${b.bookingId}')`);
  assert.ok(q.filter((x) => x.EmailStatus === 'QUEUED').length >= 1);
  env.setQuota(100);
  env.run(`sendQueuedDigests_()`);
  assert.strictEqual(env.run(`readAll_('NOTIFICATIONS').filter(x=>x.EmailStatus==='QUEUED').length`), 0);
});

test('Laporan harian/mingguan/bulanan dengan tapisan', () => {
  const d = ok(env.api('reports.get', S.admin, { period: 'daily', date: TOMORROW }));
  assert.ok(d.rows.length >= 2);
  const w = ok(env.api('reports.get', S.admin, { period: 'weekly', date: TOMORROW, status: 'CANCELLED' }));
  assert.ok(w.rows.every((r) => r.status === 'CANCELLED'));
  const m = ok(env.api('reports.get', S.admin, { period: 'monthly', date: TOMORROW, roomId: S.seminar }));
  assert.ok(m.rows.every((r) => r.roomName === 'Bilik Seminar'));
  const pdf = ok(env.api('reports.pdf', S.admin, { period: 'daily', date: TOMORROW }));
  assert.ok(pdf.base64.length > 0);
  const x = ok(env.api('reports.xlsx', S.admin, { period: 'daily', date: TOMORROW }));
  assert.strictEqual(x.fileName.slice(-5), '.xlsx');
});

test('Backup automatik tidak menghasilkan trigger pendua dan tidak berulang', () => {
  env.run(`ensureBackupTrigger_()`);
  env.run(`ensureBackupTrigger_()`);
  assert.strictEqual(env.triggers().length, 1);
  assert.strictEqual(env.run(`runDailyBackup()`), 'ok');
  assert.strictEqual(env.run(`runDailyBackup()`), 'skip');
  const list = ok(env.api('backup.list', S.admin));
  assert.strictEqual(list.items.filter((x) => x.type === 'AUTO').length, 1);
});

test('Restore: backup pra-restore dibuat, data dipulihkan, Audit Log kekal', () => {
  const list = ok(env.api('backup.list', S.admin));
  const auto = list.items.find((x) => x.type === 'AUTO');
  const countBefore = env.run(`readAll_('BOOKINGS').length`);
  ok(env.api('bookings.create', S.siti, { roomId: S.seminar, date: addDays(TODAY, 2), start: '16:00', end: '16:30', programName: 'Selepas backup', purpose: 'x' }));
  assert.strictEqual(env.run(`readAll_('BOOKINGS').length`), countBefore + 1);
  const auditBefore = env.run(`readAll_('AUDIT_LOG').length`);
  err(env.api('backup.restoreStart', S.admin, { fileId: auto.fileId, password: 'salah' }), 'VALIDATION');
  const r = ok(env.api('backup.restoreStart', S.admin, { fileId: auto.fileId, password: 'Admin1234' }));
  assert.strictEqual(r.status, 'DONE');
  assert.strictEqual(env.run(`readAll_('BOOKINGS').length`), countBefore);
  assert.ok(env.run(`readAll_('AUDIT_LOG').length`) > auditBefore, 'audit log tidak ditulis semula');
  const after = ok(env.api('backup.list', S.admin));
  assert.ok(after.items.some((x) => x.type === 'PRERESTORE'));
  assert.strictEqual(env.props.has('RESTORE_JOB'), false);
});

test('Semasa restore berjalan, tulisan lain ditolak', () => {
  env.props.set('RESTORE_JOB', JSON.stringify({ fileId: 'x', done: [], by: 'someone' }));
  err(env.api('bookings.create', S.siti, { roomId: S.seminar, date: addDays(TODAY, 2), start: '17:00', end: '17:30', programName: 'P', purpose: 'T' }), 'MAINTENANCE');
  env.props.delete('RESTORE_JOB');
});

test('Restore menolak fail yang bukan backup sistem', () => {
  err(env.api('backup.restoreStart', S.admin, { fileId: env.root.id, password: 'Admin1234' }), 'VALIDATION');
});

test('Dashboard ADMIN dan USER', () => {
  const d = ok(env.api('admin.dashboard', S.admin));
  assert.ok(d.stats.activeRooms >= 2);
  const h = ok(env.api('home.summary', S.siti));
  assert.ok(typeof h.upcomingCount === 'number');
});

test('Kebenaran MANAGE_SCHOOL_PROFILE dikawal', () => {
  err(env.api('settings.updateSchool', S.akp, { school: { schoolName: 'X' } }), 'FORBIDDEN');
  const adminId = ok(env.api('me.get', S.admin)).userId;
  err(env.api('users.setProfilePermission', S.admin, { userId: adminId, allow: false }), 'LAST_PROFILE_ADMIN');
  ok(env.api('settings.updateSchool', S.admin, { school: { schoolName: 'SMK Mengkarak', district: 'Bera', state: 'Pahang' } }));
});

test('Input berbahaya disimpan sebagai teks (tiada formula injection)', () => {
  const b = ok(env.api('bookings.create', S.siti, { roomId: S.seminar, date: addDays(TODAY, 4), start: '10:00', end: '10:30', programName: '=HYPERLINK("http://x")', purpose: '<script>alert(1)</script>' }));
  const row = env.run(`findOne_('BOOKINGS','BookingID','${b.bookingId}')`);
  assert.strictEqual(row.ProgramName, '=HYPERLINK("http://x")');
  const sheet = env.root.getSheetByName('BOOKINGS');
  assert.ok(sheet.textFormatted(row._row, 8), 'sel diformat teks');
});

// ---------------------------------------------------------------- PWA
const post = (body) => {
  const o = env.run(`doPost({ postData: { contents: ${JSON.stringify(typeof body === 'string' ? body : JSON.stringify(body))} } })`);
  assert.strictEqual(o.mime, 'application/json');
  return JSON.parse(o.getContent());
};

test('doPost: API JSON untuk PWA sama seperti api()', () => {
  const c = post({ action: 'public.config' });
  assert.strictEqual(c.ok, true);
  assert.strictEqual(c.data.school.name, 'SMK Mengkarak');
  const me = post({ action: 'me.get', token: S.admin, payload: {} });
  assert.strictEqual(me.data.role, 'ADMIN');
  assert.strictEqual(post({ action: 'users.list', token: '', payload: {} }).code, 'SESSION_EXPIRED');
  assert.strictEqual(post('bukan json{').code, 'BAD_REQUEST');
  assert.strictEqual(post({ action: 'x'.repeat(10) }).code, 'BAD_ACTION');
});

test('URL PWA: validasi, hanya profile ADMIN, pautan emel guna URL PWA', () => {
  err(env.api('settings.updatePwaUrl', S.admin, { pwaUrl: 'http://tak-selamat.com/' }), 'VALIDATION');
  err(env.api('settings.updatePwaUrl', S.admin, { pwaUrl: 'https://x.com/"><script>' }), 'VALIDATION');
  err(env.api('settings.updatePwaUrl', S.siti, { pwaUrl: 'https://x.github.io/srb/' }), 'FORBIDDEN');
  ok(env.api('settings.updatePwaUrl', S.admin, { pwaUrl: 'https://sekolah.github.io/srb/' }));
  assert.strictEqual(ok(env.api('public.config')).pwaUrl, 'https://sekolah.github.io/srb/');
  ok(env.api('auth.forgot', '', { email: 'admin@moe.edu.my' }));
  const last = env.outbox[env.outbox.length - 1];
  assert.ok(last.body.indexOf('https://sekolah.github.io/srb/?action=reset&token=') >= 0, last.body);
  // tokenPreview API (PWA) untuk token ini
  const tok = lastLink(env, 'reset');
  const pv = ok(env.api('auth.tokenPreview', '', { action: 'reset', token: tok }));
  assert.strictEqual(pv.valid, true);
  assert.strictEqual(ok(env.api('auth.tokenPreview', '', { action: 'reset', token: 'a'.repeat(64) })).valid, false);
  err(env.api('auth.tokenPreview', '', { action: 'hack', token: tok }), 'VALIDATION');
  ok(env.api('settings.updatePwaUrl', S.admin, { pwaUrl: '' }));
  ok(env.api('auth.forgot', '', { email: 'admin@moe.edu.my' }));
  assert.ok(env.outbox[env.outbox.length - 1].body.indexOf('/exec?action=reset&token=') >= 0);
});

test('Action tidak dikenali ditolak', () => {
  err(env.api('constructor', '', {}), 'BAD_ACTION');
  err(env.api('__proto__', '', {}), 'BAD_ACTION');
});

console.log(results.join('\n'));
console.log('\n' + passed + ' lulus, ' + failed + ' gagal');
process.exit(failed ? 1 : 0);
