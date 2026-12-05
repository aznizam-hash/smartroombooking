/**
 * Backup automatik dan restore (Seksyen 18).
 *
 * Backup: spreadsheet baharu dalam folder Backup yang mengandungi salinan
 * helaian data (BACKUP_SHEETS). Projek Apps Script TIDAK disalin.
 *
 * Restore [v1.3]: tulis semula kandungan ke dalam spreadsheet yang SAMA.
 * - Mod penyelenggaraan (Script Property RESTORE_JOB) menghalang semua tulisan lain.
 * - Backup pra-restore dibuat sebelum sebarang tulisan.
 * - Diproses helaian demi helaian; jika melebihi bajet masa, frontend
 *   memanggil "backup.restoreContinue" untuk sambung.
 * - Jika gagal, data dipulihkan daripada backup pra-restore.
 */

let __restoreContext = false;

function backupFolder_() {
  return getFolderSafe_(getSetting_('BackupFolderId')) || ensureFolders_().backup;
}

function createBackup_(type) {
  const folder = backupFolder_();
  const name = APP.BACKUP_PREFIX + fmt_(new Date(), 'yyyyMMdd_HHmmss') + '_' + type;
  const dest = SpreadsheetApp.create(name);
  const src = ss_();
  BACKUP_SHEETS.forEach(function (n) {
    const s = src.getSheetByName(n);
    if (s) s.copyTo(dest).setName(n);
  });
  dest.getSheets().forEach(function (s) { if (BACKUP_SHEETS.indexOf(s.getName()) < 0) dest.deleteSheet(s); });
  const file = DriveApp.getFileById(dest.getId());
  file.moveTo(folder);
  file.setDescription(JSON.stringify({ system: APP.SYSTEM_NAME, type: type, createdAt: nowStr_(), version: APP.VERSION }));
  return { fileId: dest.getId(), name: name };
}

function backupTypeFromName_(name) {
  const m = String(name).match(/_(AUTO|MANUAL|PRERESTORE)$/);
  return m ? m[1] : 'LAIN';
}

function listBackupFiles_() {
  const folder = backupFolder_();
  const it = folder.getFiles();
  const out = [];
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed() || f.getName().indexOf(APP.BACKUP_PREFIX) !== 0) continue;
    out.push({ file: f, name: f.getName(), created: f.getDateCreated() });
  }
  return out.sort(function (a, b) { return b.created.getTime() - a.created.getTime(); });
}

/** Simpan 30 backup AUTO terkini; buang backup lain yang melebihi 30 hari. */
function applyRetention_() {
  const files = listBackupFiles_();
  const cutoff = Date.now() - APP.BACKUP_MAX_AGE_DAYS * 86400000;
  let autoCount = 0, removed = 0;
  files.forEach(function (x) {
    const type = backupTypeFromName_(x.name);
    let remove = false;
    if (type === 'AUTO') { autoCount++; remove = autoCount > APP.BACKUP_KEEP_AUTO; }
    else remove = x.created.getTime() < cutoff;
    if (remove) { x.file.setTrashed(true); removed++; }
  });
  return removed;
}

/** Fungsi trigger harian 12:00 tengah malam. Juga hantar emel ringkasan tertangguh. */
function runDailyBackup() {
  resetRequestState_();
  if (!isSetupCompleted_() || isMaintenance_()) return 'skip';
  const props = props_();
  // Elak backup berulang jika fungsi ini dipanggil semula (contoh: dari frontend).
  const last = Number(props.getProperty('LAST_AUTO_BACKUP_MS')) || 0;
  if (Date.now() - last < 20 * 3600 * 1000) return 'skip';
  props.setProperty('LAST_AUTO_BACKUP_MS', String(Date.now()));
  try {
    const b = createBackup_('AUTO');
    const removed = applyRetention_();
    setSetting_('LastBackupAt', nowStr_(), 'SYSTEM');
    setSetting_('LastBackupStatus', 'SUCCESS', 'SYSTEM');
    audit_(null, 'BACKUP_SUCCESS', 'BACKUP', b.fileId, 'Backup automatik: ' + b.name + (removed ? '. ' + removed + ' backup lama dibuang.' : ''));
  } catch (err) {
    console.error('Backup automatik gagal: ' + (err && err.stack || err));
    try {
      setSetting_('LastBackupStatus', 'FAILED', 'SYSTEM');
      audit_(null, 'BACKUP_FAILED', 'BACKUP', '', 'Backup automatik gagal: ' + String(err && err.message || err).slice(0, 300));
      notifyAdmins_('BACKUP_FAILED', 'Backup automatik gagal', MSG.BACKUP_FAILED + ' Masa: ' + nowStr_(), '', { digestable: false });
    } catch (e2) { console.error(e2); }
  }
  try { sendQueuedDigests_(); } catch (e) { console.error('Digest gagal: ' + e); }
  return 'ok';
}

// ---------------------------------------------------------------- API

function backupList_() {
  return {
    lastBackupAt: getSetting_('LastBackupAt', ''),
    lastBackupStatus: getSetting_('LastBackupStatus', ''),
    restoreInProgress: isMaintenance_(),
    items: listBackupFiles_().map(function (x) {
      return { fileId: x.file.getId(), name: x.name, type: backupTypeFromName_(x.name), createdAt: fmt_(x.created, 'yyyy-MM-dd HH:mm:ss') };
    })
  };
}

function backupRunNow_(p, ctx) {
  rateGuard_('backupnow', 6, 3600, 'Terlalu banyak backup manual. Cuba semula kemudian.');
  try {
    const b = createBackup_('MANUAL');
    applyRetention_();
    setSetting_('LastBackupAt', nowStr_(), ctx.user.UserID);
    setSetting_('LastBackupStatus', 'SUCCESS', ctx.user.UserID);
    audit_(ctx.user, 'BACKUP_SUCCESS', 'BACKUP', b.fileId, 'Backup manual: ' + b.name);
    return backupList_();
  } catch (err) {
    console.error('Backup manual gagal: ' + (err && err.stack || err));
    audit_(ctx.user, 'BACKUP_FAILED', 'BACKUP', '', 'Backup manual gagal: ' + String(err && err.message || err).slice(0, 300));
    throw appError_(MSG.BACKUP_FAILED, 'BACKUP_FAILED');
  }
}

/** Pastikan fail ialah backup sah dalam folder Backup sekolah ini. */
function openValidBackup_(fileId) {
  const folder = backupFolder_();
  let file;
  try { file = DriveApp.getFileById(String(fileId || '')); } catch (e) { throw appError_('Fail backup tidak ditemui.', 'NOT_FOUND'); }
  let inFolder = false;
  const parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === folder.getId()) inFolder = true;
  if (!inFolder || file.getName().indexOf(APP.BACKUP_PREFIX) !== 0 || file.isTrashed()) throw appError_('Fail ini bukan backup sistem yang sah.', 'VALIDATION');
  const bss = SpreadsheetApp.openById(file.getId());
  RESTORE_SHEETS.forEach(function (n) {
    const s = bss.getSheetByName(n);
    if (!s) throw appError_('Fail backup tidak lengkap: helaian ' + n + ' tiada.', 'VALIDATION');
    const header = s.getRange(1, 1, 1, Math.max(1, s.getLastColumn())).getDisplayValues()[0];
    if (header[0] !== SCHEMA[n][0]) throw appError_('Struktur helaian ' + n + ' dalam backup tidak sah.', 'VALIDATION');
  });
  return { file: file, ss: bss };
}

/** Salin data satu helaian dari spreadsheet sumber, dipetakan mengikut nama medan. */
function copySheetData_(srcSs, name) {
  const src = srcSs.getSheetByName(name);
  const vals = src.getDataRange().getDisplayValues();
  const header = vals[0] || [];
  const idx = SCHEMA[name].map(function (h) { return header.indexOf(h); });
  const rows = vals.slice(1).filter(function (r) { return r.some(function (c) { return c !== ''; }); })
    .map(function (r) { return idx.map(function (i) { return i >= 0 ? r[i] : ''; }); });
  const target = sh_(name);
  const n = SCHEMA[name].length;
  const last = target.getLastRow();
  if (last >= 2) target.getRange(2, 1, last - 1, Math.max(n, target.getLastColumn())).clearContent();
  if (rows.length) {
    ensureRows_(target, rows.length + 1);
    const range = target.getRange(2, 1, rows.length, n);
    range.setNumberFormat('@');
    range.setValues(rows);
  }
  delete __memo[name];
  return rows.length;
}

function readJob_() {
  const raw = props_().getProperty('RESTORE_JOB');
  return raw ? JSON.parse(raw) : null;
}
function saveJob_(job) { props_().setProperty('RESTORE_JOB', JSON.stringify(job)); }
function clearJob_() { props_().deleteProperty('RESTORE_JOB'); }

function backupRestoreStart_(p, ctx) {
  if (isMaintenance_()) throw appError_('Restore lain sedang berjalan.', 'MAINTENANCE');
  rateGuard_('restorepw:' + ctx.user.UserID, 5, 900, 'Terlalu banyak cubaan. Sila cuba semula selepas 15 minit.');
  if (!verifyPassword_(String(p.password || ''), ctx.user).ok) throw appError_('Kata laluan tidak betul. Restore dibatalkan.', 'VALIDATION');
  const backup = openValidBackup_(p.fileId);

  __restoreContext = true;
  try {
    withLock_(function () {
      saveJob_({ fileId: backup.file.getId(), fileName: backup.file.getName(), preId: '', done: [], by: ctx.user.UserID, startedAt: Date.now() });
      let pre;
      try {
        pre = createBackup_('PRERESTORE');
      } catch (e) {
        clearJob_();
        console.error('Backup pra-restore gagal: ' + e);
        throw appError_('Backup keadaan semasa gagal. Restore dibatalkan dan tiada data diubah.', 'RESTORE_FAILED');
      }
      const job = readJob_();
      job.preId = pre.fileId;
      saveJob_(job);
    });
  } finally {
    __restoreContext = false;
  }
  audit_(ctx.user, 'RESTORE_STARTED', 'BACKUP', backup.file.getId(), 'Restore dimulakan daripada ' + backup.file.getName());
  return restoreStep_(ctx);
}

function backupRestoreContinue_(p, ctx) {
  const job = readJob_();
  if (!job) return { status: 'IDLE' };
  if (job.by !== ctx.user.UserID) throw appError_('Restore sedang dijalankan oleh ADMIN lain.', 'MAINTENANCE');
  return restoreStep_(ctx);
}

function restoreStep_(ctx) {
  const t0 = Date.now();
  const job = readJob_();
  __restoreContext = true;
  try {
    const result = withLock_(function () {
      const src = SpreadsheetApp.openById(job.fileId);
      for (let i = 0; i < RESTORE_SHEETS.length; i++) {
        const name = RESTORE_SHEETS[i];
        if (job.done.indexOf(name) >= 0) continue;
        copySheetData_(src, name);
        job.done.push(name);
        saveJob_(job);
        if (Date.now() - t0 > APP.RESTORE_TIME_BUDGET_MS && job.done.length < RESTORE_SHEETS.length) {
          return { status: 'CONTINUE', done: job.done.length, total: RESTORE_SHEETS.length };
        }
      }
      // Pengesahan: bilangan rekod mesti sama dengan backup.
      SpreadsheetApp.flush();
      resetRequestState_();
      RESTORE_SHEETS.forEach(function (name) {
        const s = src.getSheetByName(name);
        const expected = s.getDataRange().getDisplayValues().slice(1).filter(function (r) { return r.some(function (c) { return c !== ''; }); }).length;
        const actual = readAll_(name).length;
        if (expected !== actual) throw new Error('Pengesahan gagal untuk ' + name + ': ' + actual + '/' + expected);
      });
      clearJob_();
      return { status: 'DONE' };
    });
    if (result.status === 'DONE') {
      __restoreContext = false;
      setSetting_('LastRestoreAt', nowStr_(), ctx.user.UserID);
      audit_(ctx.user, 'RESTORE_SUCCESS', 'BACKUP', job.fileId,
        'Restore berjaya daripada ' + job.fileName + '. Backup pra-restore: ' + job.preId);
      result.message = 'Restore berjaya. Data telah dipulihkan daripada ' + job.fileName + '.';
    }
    return result;
  } catch (err) {
    console.error('Restore gagal: ' + (err && err.stack || err));
    let rolledBack = false;
    try {
      withLock_(function () {
        const pre = SpreadsheetApp.openById(job.preId);
        RESTORE_SHEETS.forEach(function (name) { copySheetData_(pre, name); });
      });
      rolledBack = true;
    } catch (e2) {
      console.error('Rollback gagal: ' + (e2 && e2.stack || e2));
    }
    clearJob_();
    __restoreContext = false;
    audit_(ctx.user, rolledBack ? 'RESTORE_FAILED' : 'RESTORE_ROLLBACK_FAILED', 'BACKUP', job.fileId,
      'Restore gagal: ' + String(err && err.message || err).slice(0, 300) +
      (rolledBack ? '. Data dipulihkan daripada backup pra-restore.' : '. Rollback gagal — pulihkan secara manual daripada ' + job.preId));
    throw appError_(rolledBack ? MSG.RESTORE_FAILED
      : 'Restore gagal dan pemulihan automatik juga gagal. Sila restore secara manual daripada backup PRERESTORE terkini.', 'RESTORE_FAILED');
  } finally {
    __restoreContext = false;
  }
}
