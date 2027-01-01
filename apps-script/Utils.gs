/**
 * Utiliti umum: ralat, tarikh/masa, validasi input, kripto asas.
 */

/** Ralat yang mesejnya selamat dipaparkan kepada pengguna. */
function appError_(message, code, details) {
  const e = new Error(message);
  e.userMessage = message;
  e.code = code || 'ERROR';
  if (details) e.details = details;
  return e;
}

// ---------------------------------------------------------------- Tarikh/masa

function fmt_(date, pattern) {
  return Utilities.formatDate(date, APP.TIMEZONE, pattern);
}
function nowStr_() { return fmt_(new Date(), 'yyyy-MM-dd HH:mm:ss'); }
function todayStr_() { return fmt_(new Date(), 'yyyy-MM-dd'); }
function nowHm_() { return fmt_(new Date(), 'HH:mm'); }
/** "yyyy-MM-dd HH:mm" — boleh dibanding secara leksikografi. */
function nowKey_() { return fmt_(new Date(), 'yyyy-MM-dd HH:mm'); }

function isValidDate_(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = s.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}

function addDays_(s, n) {
  const p = s.split('-').map(Number);
  const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

function daysBetween_(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

/** 0 = Ahad ... 6 = Sabtu */
function dayOfWeek_(s) {
  const p = s.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

/** "HH:mm" -> minit sejak tengah malam, atau NaN jika tidak sah. */
function timeToMin_(t) {
  if (typeof t !== 'string' || !/^\d{2}:\d{2}$/.test(t)) return NaN;
  const h = Number(t.slice(0, 2)), m = Number(t.slice(3));
  if (h > 23 || m > 59) return NaN;
  return h * 60 + m;
}

function minToTime_(m) { return pad2_(Math.floor(m / 60)) + ':' + pad2_(m % 60); }

const MONTHS_MS_ = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
const DAYS_MS_ = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];

/** "2026-12-05" -> "05/12/2026" (format Malaysia DD/MM/YYYY) */
function displayDate_(s) {
  if (!isValidDate_(s)) return s || '';
  return s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
}

function displayDateLong_(s) {
  if (!isValidDate_(s)) return s || '';
  return DAYS_MS_[dayOfWeek_(s)] + ', ' + displayDate_(s);
}

// ---------------------------------------------------------------- Validasi

function reqStr_(v, label, max) {
  const s = cleanText_(v);
  if (!s) throw appError_(label + ' wajib diisi.', 'VALIDATION');
  if (max && s.length > max) throw appError_(label + ' terlalu panjang (maksimum ' + max + ' aksara).', 'VALIDATION');
  return s;
}

function optStr_(v, label, max) {
  const s = cleanText_(v);
  if (max && s.length > max) throw appError_(label + ' terlalu panjang (maksimum ' + max + ' aksara).', 'VALIDATION');
  return s;
}

/** Buang aksara kawalan dan ruang berlebihan. */
function cleanText_(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

/** Nombor telefon Malaysia disimpan sebagai teks bermula dengan 0. */
function normalizePhone_(v) {
  let s = cleanText_(v).replace(/[\s\-().]/g, '');
  if (s.indexOf('+60') === 0) s = '0' + s.slice(3);
  else if (/^60\d{9,10}$/.test(s)) s = '0' + s.slice(2);
  if (!/^0\d{8,10}$/.test(s)) {
    throw appError_('Nombor telefon tidak sah. Contoh format: 0123456789.', 'VALIDATION');
  }
  return s;
}

function normalizeEmail_(v) {
  const s = cleanText_(v).toLowerCase();
  if (!s || s.length > 254 || !/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z0-9-]{2,}$/.test(s)) {
    throw appError_('Alamat emel tidak sah.', 'VALIDATION');
  }
  return s;
}

function emailDomain_(email) { return String(email).split('@').pop().toLowerCase(); }

/** "a.edu.my, B.com" -> ["a.edu.my","b.com"] */
function parseDomains_(v) {
  const raw = cleanText_(v);
  if (!raw) return [];
  const list = raw.split(/[,\s]+/).map(function (d) { return d.trim().toLowerCase().replace(/^@/, ''); })
    .filter(function (d) { return d; });
  list.forEach(function (d) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) throw appError_('Domain tidak sah: ' + d, 'VALIDATION');
  });
  return list.filter(function (d, i) { return list.indexOf(d) === i; });
}

function bool_(v) { return v === true || v === 'TRUE' || v === 'true'; }

// ---------------------------------------------------------------- Kripto

function bytesToHex_(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = (bytes[i] + 256) % 256;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function sha256Hex_(s) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8));
}

/** Bait rawak daripada UUID (java.util.UUID / SecureRandom) yang di-hash. */
function randomBytes_(n) {
  let out = [];
  while (out.length < n) {
    out = out.concat(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
      Utilities.getUuid() + Utilities.getUuid() + Date.now(), Utilities.Charset.UTF_8));
  }
  return out.slice(0, n);
}

function randomToken_() { return bytesToHex_(randomBytes_(32)); }

/** Perbandingan masa tetap untuk rentetan. */
function safeEqual_(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function newId_(prefix) {
  return prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
}

/** Escape untuk HTML (emel dan laporan PDF yang dijana di backend). */
function escHtml_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** JSON yang selamat untuk disuntik ke dalam tag <script>. */
function jsonForScript_(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
