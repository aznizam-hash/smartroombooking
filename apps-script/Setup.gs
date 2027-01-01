/**
 * First-Time Setup, struktur database, folder Drive, trigger dan health check
 * (Seksyen 2, 5).
 */

function isSetupCompleted_() {
  try {
    return getSetting_('SetupCompleted') === 'TRUE';
  } catch (e) {
    return false;
  }
}

/**
 * Cipta atau sahkan semua helaian. Idempotent: tidak mencipta pendua jika
 * diulang selepas ralat separa. Jika helaian lama kekurangan medan di
 * hujung (versi terdahulu), medan itu ditambah.
 */
function ensureSheets_() {
  const s = ss_();
  const report = [];
  Object.keys(SCHEMA).forEach(function (name) {
    const headers = SCHEMA[name];
    let sheet = s.getSheetByName(name);
    if (!sheet) {
      sheet = s.insertSheet(name);
      report.push(name + ': dicipta');
    }
    if (sheet.getMaxColumns() < headers.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    }
    const current = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
    for (let i = 0; i < headers.length; i++) {
      if (current[i] !== '' && current[i] !== headers[i]) {
        throw appError_('Struktur helaian ' + name + ' tidak sepadan pada kolum ' + (i + 1) +
          ' (dijumpai "' + current[i] + '", dijangka "' + headers[i] + '").', 'SCHEMA_MISMATCH');
      }
    }
    if (current.join('') !== headers.join('')) {
      const hr = sheet.getRange(1, 1, 1, headers.length);
      hr.setNumberFormat('@').setValues([headers]).setFontWeight('bold');
      sheet.setFrozenRows(1);
      report.push(name + ': header ditetapkan');
    }
    sheet.getRange(1, 1, sheet.getMaxRows(), headers.length).setNumberFormat('@');
  });
  resetRequestState_();
  return report;
}

function getFolderSafe_(id) {
  if (!id) return null;
  try { return DriveApp.getFolderById(id); } catch (e) { return null; }
}

/** Folder Drive sekolah: root, Aset dan Backup. Semua kekal peribadi. */
function ensureFolders_() {
  let root = getFolderSafe_(getSetting_('RootFolderId'));
  if (!root) {
    root = DriveApp.createFolder(APP.SYSTEM_NAME + ' - Data');
    setSetting_('RootFolderId', root.getId(), 'SYSTEM');
  }
  let assets = getFolderSafe_(getSetting_('AssetsFolderId'));
  if (!assets) {
    assets = root.createFolder('Aset');
    setSetting_('AssetsFolderId', assets.getId(), 'SYSTEM');
  }
  let backup = getFolderSafe_(getSetting_('BackupFolderId'));
  if (!backup) {
    backup = root.createFolder('Backup');
    setSetting_('BackupFolderId', backup.getId(), 'SYSTEM');
  }
  return { root: root, assets: assets, backup: backup };
}

/** Pasang trigger backup harian tepat sekali (Seksyen 18.1). */
function ensureBackupTrigger_() {
  const existing = ScriptApp.getProjectTriggers().filter(function (t) {
    return t.getHandlerFunction() === APP.BACKUP_TRIGGER_FN;
  });
  if (existing.length === 1) return 'sedia ada';
  existing.forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger(APP.BACKUP_TRIGGER_FN).timeBased().atHour(0).nearMinute(0).everyDays(1)
    .inTimezone(APP.TIMEZONE).create();
  return existing.length ? 'dipasang semula (pendua dibuang)' : 'dipasang';
}

function validateOperatingHours_(start, end) {
  const s = timeToMin_(start), e = timeToMin_(end);
  if (isNaN(s) || isNaN(e)) throw appError_('Format waktu operasi tidak sah (HH:MM).', 'VALIDATION');
  if (s % APP.SLOT_MINUTES || e % APP.SLOT_MINUTES) throw appError_('Waktu operasi mesti pada gandaan 30 minit.', 'VALIDATION');
  if (e > timeToMin_(APP.LATEST_END)) throw appError_('Waktu tamat paling lewat ialah ' + APP.LATEST_END + '.', 'VALIDATION');
  if (e - s < APP.SLOT_MINUTES) throw appError_('Waktu tamat mesti selepas waktu mula.', 'VALIDATION');
  return { start: start, end: end };
}

function validateSchoolInput_(p) {
  p = p || {};
  const email = cleanText_(p.schoolEmail);
  return {
    SchoolName: reqStr_(p.schoolName, 'Nama sekolah', 150),
    SchoolAddress: optStr_(p.schoolAddress, 'Alamat sekolah', 300),
    District: optStr_(p.district, 'Daerah', 100),
    State: optStr_(p.state, 'Negeri', 100),
    SchoolPhone: optStr_(p.schoolPhone, 'Nombor telefon sekolah', 30),
    SchoolEmail: email ? normalizeEmail_(email) : '',
    SchoolMotto: optStr_(p.schoolMotto, 'Motto', 200)
  };
}

/** Status ringkas untuk halaman setup (tiada rahsia didedahkan). */
function getSetupStatus_() {
  return {
    setupCompleted: isSetupCompleted_(),
    setupCodeConfigured: !!props_().getProperty('SETUP_CODE')
  };
}

/**
 * Lengkapkan First-Time Setup dan cipta ADMIN pertama (Seksyen 5).
 */
function completeSetup_(p) {
  const props = props_();
  const fails = JSON.parse(props.getProperty('SETUP_FAILS') || '{}');
  if (fails.lockUntil && Date.now() < fails.lockUntil) {
    throw appError_('Terlalu banyak cubaan kod setup yang gagal. Cuba semula selepas 1 jam.', 'RATE_LIMIT');
  }
  const code = props.getProperty('SETUP_CODE');
  if (!code) throw appError_(MSG.SETUP_CODE_INVALID, 'SETUP_CODE_INVALID');
  if (!safeEqual_(sha256Hex_(String(p.setupCode || '')), sha256Hex_(code))) {
    const count = (fails.count || 0) + 1;
    const next = count >= 5 ? { count: 0, lockUntil: Date.now() + 3600 * 1000 } : { count: count };
    props.setProperty('SETUP_FAILS', JSON.stringify(next));
    console.warn('Cubaan kod setup gagal #' + count + (next.lockUntil ? ' — setup dikunci 1 jam' : ''));
    if (next.lockUntil && sheetExists_('AUDIT_LOG')) {
      audit_(null, 'SETUP_CODE_LOCKOUT', 'SYSTEM', '', '5 cubaan kod setup gagal berturut-turut. Setup dikunci 1 jam.');
    }
    throw appError_(MSG.SETUP_CODE_INVALID, 'SETUP_CODE_INVALID');
  }

  // Validasi semua input sebelum sebarang tulisan.
  const school = validateSchoolInput_(p.school);
  const hours = validateOperatingHours_(cleanText_(p.opStart) || APP.DEFAULT_START, cleanText_(p.opEnd) || APP.DEFAULT_END);
  const domains = parseDomains_(p.allowedDomains);
  const a = p.admin || {};
  const admin = {
    fullName: reqStr_(a.fullName, 'Nama penuh ADMIN', 100),
    phone: normalizePhone_(a.phone),
    email: normalizeEmail_(a.email),
    password: validatePassword_(a.password, a.confirm)
  };
  if (domains.length && domains.indexOf(emailDomain_(admin.email)) < 0) throw appError_(MSG.DOMAIN_NOT_ALLOWED, 'DOMAIN_NOT_ALLOWED');
  const rooms = (Array.isArray(p.initialRooms) ? p.initialRooms : []).map(function (r) { return optStr_(r, 'Nama bilik', 100); })
    .filter(function (r) { return r; }).slice(0, 30);
  if (p.logo && p.logo.base64) validateUpload_(p.logo, APP.MAX_LOGO_BYTES);
  const pw = hashPassword_(admin.password);

  return withLock_(function () {
    if (isSetupCompleted_()) throw appError_('Setup telah selesai dan tidak boleh diulang.', 'SETUP_DONE');
    ensureSheets_();

    const users = readAll_('USERS');
    const otherAdmin = users.filter(function (u) { return u.Role === ROLES.ADMIN && u.Phone !== admin.phone; })[0];
    if (otherAdmin) throw appError_('Database ini sudah mempunyai ADMIN. Gunakan salinan template yang bersih.', 'SETUP_DIRTY');

    const folders = ensureFolders_();
    const now = nowStr_();

    // Profil sekolah (satu baris sahaja)
    let logoId = '';
    if (p.logo && p.logo.base64) logoId = saveUpload_(p.logo, folders.assets, APP.MAX_LOGO_BYTES, 'logo');
    const existingProfile = readAll_('SCHOOL_PROFILE')[0];
    const profile = Object.assign({
      SchoolID: existingProfile ? existingProfile.SchoolID : newId_('SCH'),
      SchoolLogoFileId: logoId || (existingProfile ? existingProfile.SchoolLogoFileId : ''),
      SystemName: APP.SYSTEM_NAME,
      UpdatedAt: now,
      UpdatedBy: 'SETUP'
    }, school);
    if (existingProfile) patch_('SCHOOL_PROFILE', existingProfile, profile);
    else insert_('SCHOOL_PROFILE', profile);

    // Tetapan
    setSetting_('OperatingStartTime', hours.start, 'SETUP');
    setSetting_('OperatingEndTime', hours.end, 'SETUP');
    setSetting_('SlotDurationMinutes', APP.SLOT_MINUTES, 'SETUP');
    setSetting_('OperatingDays', 'SETIAP_HARI', 'SETUP');
    setSetting_('SystemVersion', APP.VERSION, 'SETUP');
    setSetting_('ALLOWED_EMAIL_DOMAINS', domains.join(','), 'SETUP');
    setSettingIfMissing_('ResetTokenMinutes', APP.RESET_DEFAULT_MINUTES);
    setSettingIfMissing_('LastBackupAt', '');
    setSettingIfMissing_('LastBackupStatus', '');

    // Bilik permulaan (hanya jika tiada bilik lagi)
    if (!readAll_('ROOMS').length && rooms.length) {
      insertMany_('ROOMS', rooms.map(function (r) {
        return { RoomID: newId_('RM'), RoomName: r, Location: '', Capacity: '', Facilities: '', ImageFileId: '', Status: 'ACTIVE', CreatedAt: now, UpdatedAt: now };
      }));
    }

    const trigger = ensureBackupTrigger_();

    // ADMIN pertama — dibuat paling akhir supaya ulangan selepas ralat separa selamat.
    let adminRow = users.filter(function (u) { return u.Phone === admin.phone; })[0];
    const adminFields = {
      FullName: admin.fullName, Phone: admin.phone, Email: admin.email, EmailVerifiedAt: now,
      PasswordHash: pw.hash, PasswordSalt: pw.salt, Role: ROLES.ADMIN, AccountStatus: ACCOUNT_STATUS.ACTIVE,
      ManageSchoolProfile: 'TRUE', UpdatedAt: now, LastLogin: '', CreatedByUserID: ''
    };
    if (adminRow) patch_('USERS', adminRow, adminFields);
    else adminRow = insert_('USERS', Object.assign({ UserID: newId_('USR'), CreatedAt: now }, adminFields));

    setSetting_('SetupCompleted', 'TRUE', adminRow.UserID);
    setSetting_('SetupCompletedAt', now, adminRow.UserID);
    props.deleteProperty('SETUP_CODE');
    props.deleteProperty('SETUP_FAILS');

    audit_(adminRow, 'SETUP_COMPLETED', 'SYSTEM', profile.SchoolID,
      'First-Time Setup selesai. ADMIN pertama dicipta. Trigger backup: ' + trigger + '. Domain dibenarkan: ' + (domains.join(', ') || 'semua'));

    return { health: runHealthCheck_() };
  });
}

/** Health check sistem (Seksyen 5.4). */
function runHealthCheck_() {
  const checks = [];
  function add(name, ok, detail, critical) { checks.push({ name: name, ok: !!ok, detail: detail || '', critical: critical !== false }); }

  Object.keys(SCHEMA).forEach(function (name) {
    const sheet = ss_().getSheetByName(name);
    if (!sheet) return add('Helaian ' + name, false, 'Tiada');
    const h = sheet.getRange(1, 1, 1, SCHEMA[name].length).getDisplayValues()[0];
    add('Helaian ' + name, h.join('|') === SCHEMA[name].join('|'), h.join('|') === SCHEMA[name].join('|') ? 'OK' : 'Header tidak sepadan');
  });

  ['RootFolderId', 'AssetsFolderId', 'BackupFolderId'].forEach(function (k) {
    const f = getFolderSafe_(getSetting_(k));
    add('Folder Drive (' + k + ')', !!f, f ? f.getName() : 'Tidak boleh diakses');
  });

  const profile = sheetExists_('SCHOOL_PROFILE') ? readAll_('SCHOOL_PROFILE')[0] : null;
  add('Profil sekolah', profile && profile.SchoolName, profile ? profile.SchoolName : 'Tiada');
  add('Nama sistem', profile && profile.SystemName === APP.SYSTEM_NAME, profile ? profile.SystemName : '-');

  const admins = sheetExists_('USERS') ? readAll_('USERS').filter(function (u) {
    return u.Role === ROLES.ADMIN && u.AccountStatus === ACCOUNT_STATUS.ACTIVE;
  }) : [];
  add('ADMIN aktif', admins.length > 0, admins.length + ' ADMIN aktif');

  const triggers = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === APP.BACKUP_TRIGGER_FN; });
  add('Trigger backup harian', triggers.length === 1, triggers.length + ' trigger (mesti tepat 1)');

  const setupDone = isSetupCompleted_();
  add('Kod setup dipadam', !setupDone || !props_().getProperty('SETUP_CODE'), setupDone ? 'Kod setup tiada dalam Script Properties' : 'Setup belum selesai');

  const iter = props_().getProperty('PBKDF2_ITERATIONS');
  add('PBKDF2_ITERATIONS', !!iter, iter ? iter + ' iterasi' : 'Belum ditetapkan — guna lalai ' + APP.PBKDF2_DEFAULT_ITERATIONS + '. Jalankan benchmarkPbkdf2() dari editor.', false);

  const m = settingsMap_();
  ['OperatingStartTime', 'OperatingEndTime', 'SlotDurationMinutes', 'ALLOWED_EMAIL_DOMAINS', 'ResetTokenMinutes'].forEach(function (k) {
    add('Tetapan ' + k, Object.prototype.hasOwnProperty.call(m, k), Object.prototype.hasOwnProperty.call(m, k) ? (m[k] || '(kosong)') : 'Tiada');
  });

  let quota = '-';
  try { quota = String(MailApp.getRemainingDailyQuota()); } catch (e) { quota = 'Tidak dapat dibaca'; }
  add('Baki kuota emel hari ini', true, quota, false);

  return { ok: checks.every(function (c) { return c.ok || !c.critical; }), checks: checks, checkedAt: nowStr_() };
}
