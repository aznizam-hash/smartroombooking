/**
 * Lapisan akses Google Sheets.
 *
 * - Semua nilai disimpan sebagai TEKS (format "@") supaya nombor telefon
 *   bersifar, tarikh dan masa tidak ditukar oleh Sheets, dan rentetan yang
 *   bermula dengan "=" tidak dianggap formula (formula injection).
 * - Baris tidak pernah dipadam (kecuali restore), jadi nombor baris stabil.
 * - Semua tulisan berlaku di bawah LockService melalui withLock_().
 */

let __ss = null;
let __memo = {};
let __lockDepth = 0;

function ss_() {
  if (__ss) return __ss;
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  __ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!__ss) throw new Error('Spreadsheet database tidak ditemui.');
  return __ss;
}

function resetRequestState_() {
  __memo = {};
}

function sheetExists_(name) {
  return !!ss_().getSheetByName(name);
}

function sh_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw appError_(MSG.SETUP_INCOMPLETE, 'SETUP_INCOMPLETE');
  return s;
}

/**
 * Baca semua rekod sebagai objek. Hasil di-cache dalam satu permintaan
 * dan dibuang apabila helaian ditulis atau lock diperoleh.
 */
function readAll_(name) {
  if (__memo[name]) return __memo[name];
  const sheet = sh_(name);
  const headers = SCHEMA[name];
  const last = sheet.getLastRow();
  const out = [];
  if (last >= 2) {
    const vals = sheet.getRange(2, 1, last - 1, headers.length).getDisplayValues();
    for (let i = 0; i < vals.length; i++) {
      const row = vals[i];
      let empty = true;
      for (let j = 0; j < row.length; j++) if (row[j] !== '') { empty = false; break; }
      if (empty) continue;
      const obj = { _row: i + 2 };
      for (let j = 0; j < headers.length; j++) obj[headers[j]] = row[j];
      out.push(obj);
    }
  }
  __memo[name] = out;
  return out;
}

function rowFrom_(name, obj) {
  return SCHEMA[name].map(function (h) {
    const v = obj[h];
    return v === null || v === undefined ? '' : String(v);
  });
}

function ensureRows_(sheet, lastNeeded) {
  const max = sheet.getMaxRows();
  if (lastNeeded > max) sheet.insertRowsAfter(max, Math.max(100, lastNeeded - max));
}

/** Tambah satu rekod. */
function insert_(name, obj) {
  return insertMany_(name, [obj])[0];
}

/** Tambah beberapa rekod sekaligus. */
function insertMany_(name, objs) {
  if (!objs.length) return [];
  return withLock_(function () {
    const sheet = sh_(name);
    const n = SCHEMA[name].length;
    const start = sheet.getLastRow() + 1;
    ensureRows_(sheet, start + objs.length - 1);
    const range = sheet.getRange(start, 1, objs.length, n);
    range.setNumberFormat('@');
    range.setValues(objs.map(function (o) { return rowFrom_(name, o); }));
    delete __memo[name];
    return objs.map(function (o, i) { o._row = start + i; return o; });
  });
}

/** Tulis semula satu rekod sedia ada (memerlukan obj._row). */
function update_(name, obj) {
  if (!obj || !obj._row) throw new Error('update_ memerlukan _row');
  return withLock_(function () {
    const sheet = sh_(name);
    const range = sheet.getRange(obj._row, 1, 1, SCHEMA[name].length);
    range.setNumberFormat('@');
    range.setValues([rowFrom_(name, obj)]);
    delete __memo[name];
    return obj;
  });
}

function patch_(name, obj, fields) {
  Object.keys(fields).forEach(function (k) { obj[k] = fields[k]; });
  return update_(name, obj);
}

function findOne_(name, field, value) {
  const rows = readAll_(name);
  for (let i = 0; i < rows.length; i++) if (rows[i][field] === value) return rows[i];
  return null;
}

/**
 * Jalankan fn di bawah ScriptLock. Lock bersarang dikira supaya fungsi
 * dalaman boleh memanggil withLock_ tanpa deadlock. Cache baca dibuang
 * apabila lock diperoleh supaya semakan dibuat terhadap data terkini.
 */
function withLock_(fn) {
  if (__lockDepth > 0) {
    __lockDepth++;
    try { return fn(); } finally { __lockDepth--; }
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(APP.LOCK_WAIT_MS)) throw appError_(MSG.BUSY, 'BUSY');
  __lockDepth = 1;
  __memo = {};
  try {
    // Semasa restore, hanya proses restore dibenarkan menulis (Seksyen 18.2).
    if (!__restoreContext && isMaintenance_()) throw appError_(MSG.MAINTENANCE, 'MAINTENANCE');
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    __lockDepth = 0;
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- SETTINGS

function settingsMap_() {
  if (!sheetExists_('SETTINGS')) return {};
  const map = {};
  readAll_('SETTINGS').forEach(function (r) { map[r.Key] = r.Value; });
  return map;
}

function getSetting_(key, def) {
  const m = settingsMap_();
  return Object.prototype.hasOwnProperty.call(m, key) && m[key] !== '' ? m[key] : (def === undefined ? '' : def);
}

function setSetting_(key, value, actorId) {
  return withLock_(function () {
    const row = findOne_('SETTINGS', 'Key', key);
    const fields = { Key: key, Value: String(value === null || value === undefined ? '' : value), UpdatedAt: nowStr_(), UpdatedBy: actorId || 'SYSTEM' };
    if (row) patch_('SETTINGS', row, fields);
    else insert_('SETTINGS', fields);
  });
}

/** Tetapkan hanya jika kunci belum wujud (untuk setup berulang). */
function setSettingIfMissing_(key, value) {
  if (!findOne_('SETTINGS', 'Key', key)) setSetting_(key, value, 'SYSTEM');
}

function props_() { return PropertiesService.getScriptProperties(); }

function isMaintenance_() {
  return !!props_().getProperty('RESTORE_JOB');
}
