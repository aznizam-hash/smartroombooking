/**
 * Keselamatan: hash kata laluan (PBKDF2-HMAC-SHA256), sesi, token,
 * kawalan cubaan (rate limiting) dan semakan pemilik skrip.
 */

// ---------------------------------------------------------------- PBKDF2

function pbkdf2Iterations_() {
  const v = Number(props_().getProperty('PBKDF2_ITERATIONS'));
  return v && v >= 1000 ? Math.floor(v) : APP.PBKDF2_DEFAULT_ITERATIONS;
}

/**
 * PBKDF2-HMAC-SHA256 (RFC 8018) dengan satu blok output (32 bait).
 * Utilities.computeHmacSha256Signature(value, key) memulangkan bait bertanda
 * (-128..127); XOR antara dua nilai bertanda kekal dalam julat yang sama.
 */
function pbkdf2_(password, saltBytes, iterations) {
  const key = Utilities.newBlob(String(password)).getBytes();
  let u = Utilities.computeHmacSha256Signature(saltBytes.concat([0, 0, 0, 1]), key);
  const t = u.slice();
  for (let i = 1; i < iterations; i++) {
    u = Utilities.computeHmacSha256Signature(u, key);
    for (let j = 0; j < t.length; j++) t[j] ^= u[j];
  }
  return t;
}

/** Pulangkan { hash: 'pbkdf2_sha256$<iter>$<b64>', salt: '<b64>' } */
function hashPassword_(password) {
  const salt = randomBytes_(16);
  const iter = pbkdf2Iterations_();
  const dk = pbkdf2_(password, salt, iter);
  return {
    hash: 'pbkdf2_sha256$' + iter + '$' + Utilities.base64Encode(dk),
    salt: Utilities.base64Encode(salt)
  };
}

/** Pulangkan { ok, needsRehash }. */
function verifyPassword_(password, user) {
  const parts = String(user.PasswordHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2_sha256' || !user.PasswordSalt) return { ok: false };
  const iter = Number(parts[1]);
  if (!iter || iter < 1) return { ok: false };
  const salt = Utilities.base64Decode(user.PasswordSalt);
  const dk = Utilities.base64Encode(pbkdf2_(password, salt, iter));
  const ok = safeEqual_(dk, parts[2]);
  return { ok: ok, needsRehash: ok && iter < pbkdf2Iterations_() };
}

function validatePassword_(pw, confirm) {
  pw = pw === null || pw === undefined ? '' : String(pw);
  if (pw.length < APP.PASSWORD_MIN_LENGTH) {
    throw appError_('Kata laluan mesti sekurang-kurangnya ' + APP.PASSWORD_MIN_LENGTH + ' aksara.', 'VALIDATION');
  }
  if (pw.length > 128) throw appError_('Kata laluan terlalu panjang.', 'VALIDATION');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
    throw appError_('Kata laluan mesti mengandungi huruf dan nombor.', 'VALIDATION');
  }
  if (confirm !== undefined && pw !== String(confirm)) {
    throw appError_('Pengesahan kata laluan tidak sepadan.', 'VALIDATION');
  }
  return pw;
}

/**
 * Jalankan dari editor Apps Script (pemilik sahaja) untuk menetapkan
 * bilangan iterasi PBKDF2 berdasarkan ukuran sebenar. Sasaran ~1 saat
 * supaya login kekal bawah 2 saat (Seksyen 21).
 */
function benchmarkPbkdf2(targetMs) {
  assertOwner_();
  targetMs = Number(targetMs) || 1000;
  const sample = 2000;
  const t0 = Date.now();
  pbkdf2_('benchmark-Password1', randomBytes_(16), sample);
  const elapsed = Math.max(1, Date.now() - t0);
  const perIter = elapsed / sample;
  const recommended = Math.max(1000, Math.floor(targetMs / perIter / 500) * 500);
  props_().setProperty('PBKDF2_ITERATIONS', String(recommended));
  const msg = 'PBKDF2: ' + sample + ' iterasi = ' + elapsed + ' ms (' + perIter.toFixed(3) +
    ' ms/iterasi). PBKDF2_ITERATIONS ditetapkan kepada ' + recommended + '.';
  console.log(msg);
  return msg;
}

/** Hanya pemilik skrip yang menjalankan dari editor. */
function assertOwner_() {
  let active = '', effective = '';
  try { active = Session.getActiveUser().getEmail(); } catch (e) { active = ''; }
  try { effective = Session.getEffectiveUser().getEmail(); } catch (e) { effective = ''; }
  if (!active || !effective || active.toLowerCase() !== effective.toLowerCase()) {
    throw new Error('Fungsi ini hanya boleh dijalankan oleh pemilik skrip dari editor Apps Script.');
  }
}

// ---------------------------------------------------------------- Sesi

function sessionKey_(token) { return 'SESS:' + sha256Hex_(token); }
function pwStamp_(user) { return sha256Hex_(String(user.PasswordHash || '')).slice(0, 16); }

function createSession_(user) {
  const token = randomToken_();
  const data = { uid: user.UserID, iat: Date.now(), stamp: pwStamp_(user) };
  CacheService.getScriptCache().put(sessionKey_(token), JSON.stringify(data), APP.SESSION_IDLE_SECONDS);
  return token;
}

function destroySession_(token) {
  if (token && typeof token === 'string') CacheService.getScriptCache().remove(sessionKey_(token));
}

/**
 * Sahkan token sesi. Status akaun dibaca semula setiap permintaan, jadi
 * akaun yang digantung serta-merta hilang akses. Sesi juga tamat apabila
 * kata laluan ditukar (stamp berubah).
 */
function resolveSession_(token) {
  if (!token || typeof token !== 'string' || token.length > 128) {
    return { error: MSG.SESSION_EXPIRED, code: 'SESSION_EXPIRED' };
  }
  const cache = CacheService.getScriptCache();
  const key = sessionKey_(token);
  const raw = cache.get(key);
  if (!raw) return { error: MSG.SESSION_EXPIRED, code: 'SESSION_EXPIRED' };
  let data;
  try { data = JSON.parse(raw); } catch (e) { return { error: MSG.SESSION_EXPIRED, code: 'SESSION_EXPIRED' }; }
  if (Date.now() - Number(data.iat) > APP.SESSION_MAX_MS) {
    cache.remove(key);
    return { error: MSG.SESSION_EXPIRED, code: 'SESSION_EXPIRED' };
  }
  const user = findUserById_(data.uid);
  if (!user || pwStamp_(user) !== data.stamp) {
    cache.remove(key);
    return { error: MSG.SESSION_EXPIRED, code: 'SESSION_EXPIRED' };
  }
  if (user.AccountStatus !== ACCOUNT_STATUS.ACTIVE) {
    cache.remove(key);
    const msg = user.AccountStatus === ACCOUNT_STATUS.SUSPENDED ? MSG.ACCOUNT_SUSPENDED : MSG.ACCOUNT_INACTIVE;
    return { error: msg, code: 'ACCOUNT_INACTIVE' };
  }
  cache.put(key, raw, APP.SESSION_IDLE_SECONDS); // sliding expiry
  return { user: user };
}

// ---------------------------------------------------------------- Rate limit

function rlKey_(k) { return 'RL:' + sha256Hex_(k).slice(0, 40); }

function rateLimited_(k, max) {
  const v = CacheService.getScriptCache().get(rlKey_(k));
  return !!v && Number(v) >= max;
}

function rateHit_(k, windowSec) {
  const cache = CacheService.getScriptCache();
  const key = rlKey_(k);
  const n = Number(cache.get(key)) || 0;
  cache.put(key, String(n + 1), windowSec);
}

function rateClear_(k) { CacheService.getScriptCache().remove(rlKey_(k)); }

/** Semak dan kira satu cubaan. Lempar ralat jika had dicapai. */
function rateGuard_(k, max, windowSec, message) {
  if (rateLimited_(k, max)) throw appError_(message || 'Terlalu banyak cubaan. Sila cuba semula kemudian.', 'RATE_LIMIT');
  rateHit_(k, windowSec);
}

// ---------------------------------------------------------------- Token keselamatan

/**
 * Token disimpan dalam helaian SECURITY_TOKENS sebagai hash SHA-256 sahaja.
 * Sebab guna helaian (bukan CacheService): token INVITE hidup 72 jam,
 * melebihi had 6 jam CacheService, dan perlu rekod "UsedAt" yang kekal.
 * Helaian ini berada dalam spreadsheet yang hanya boleh dibuka pemilik.
 */
function issueToken_(type, user, email, ttlMs) {
  const token = randomToken_();
  withLock_(function () {
    // Batalkan token lama yang belum digunakan daripada jenis sama.
    readAll_('SECURITY_TOKENS').forEach(function (t) {
      if (t.TokenType === type && t.UserID === user.UserID && !t.UsedAt) patch_('SECURITY_TOKENS', t, { UsedAt: 'SUPERSEDED' });
    });
    insert_('SECURITY_TOKENS', {
      TokenID: newId_('TK'),
      TokenHash: sha256Hex_(token),
      TokenType: type,
      UserID: user.UserID,
      Email: String(email).toLowerCase(),
      ExpiresAt: String(Date.now() + ttlMs),
      UsedAt: '',
      CreatedAt: nowStr_()
    });
  });
  return token;
}

/** Pulangkan { row } jika sah, atau { error } dengan mesej yang sesuai. */
function checkToken_(type, raw) {
  if (!raw || typeof raw !== 'string' || !/^[0-9a-f]{64}$/.test(raw)) return { error: MSG.TOKEN_INVALID, code: 'TOKEN_INVALID' };
  const hash = sha256Hex_(raw);
  const row = readAll_('SECURITY_TOKENS').filter(function (t) { return t.TokenType === type && t.TokenHash === hash; })[0];
  if (!row) return { error: MSG.TOKEN_INVALID, code: 'TOKEN_INVALID' };
  if (row.UsedAt) return { error: row.UsedAt === 'SUPERSEDED' ? MSG.TOKEN_INVALID : MSG.TOKEN_USED, code: 'TOKEN_USED' };
  if (Number(row.ExpiresAt) < Date.now()) return { error: MSG.TOKEN_EXPIRED, code: 'TOKEN_EXPIRED' };
  return { row: row };
}

function consumeToken_(row) {
  patch_('SECURITY_TOKENS', row, { UsedAt: nowStr_() });
}

function resetTokenMinutes_() {
  const v = Number(getSetting_('ResetTokenMinutes', APP.RESET_DEFAULT_MINUTES));
  return v >= APP.RESET_MIN_MINUTES && v <= APP.RESET_MAX_MINUTES ? v : APP.RESET_DEFAULT_MINUTES;
}

function webAppUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

/** URL yang pengguna buka: URL PWA jika ditetapkan, jika tidak URL Web App. */
function appUrl_() {
  return getSetting_('PwaUrl', '') || webAppUrl_();
}

function tokenLink_(action, token) {
  const base = appUrl_();
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'action=' + action + '&token=' + token;
}
