/**
 * Profil sekolah dan tetapan sistem (Seksyen 6, 20.8).
 */

function getSchoolProfile_() {
  if (!sheetExists_('SCHOOL_PROFILE')) return {};
  return readAll_('SCHOOL_PROFILE')[0] || {};
}

function opHours_() {
  return {
    start: getSetting_('OperatingStartTime', APP.DEFAULT_START),
    end: getSetting_('OperatingEndTime', APP.DEFAULT_END)
  };
}

function allowedDomains_() {
  return parseDomains_(getSetting_('ALLOWED_EMAIL_DOMAINS', ''));
}

function assertDomainAllowed_(email) {
  const list = allowedDomains_();
  if (list.length && list.indexOf(emailDomain_(email)) < 0) throw appError_(MSG.DOMAIN_NOT_ALLOWED, 'DOMAIN_NOT_ALLOWED');
}

function publicSchool_() {
  const p = getSchoolProfile_();
  return {
    name: p.SchoolName || '',
    address: p.SchoolAddress || '',
    district: p.District || '',
    state: p.State || '',
    phone: p.SchoolPhone || '',
    email: p.SchoolEmail || '',
    motto: p.SchoolMotto || '',
    hasLogo: !!p.SchoolLogoFileId
  };
}

/** Konfigurasi awam untuk halaman login/daftar/header. Tiada rahsia. */
function getPublicConfig_() {
  const done = isSetupCompleted_();
  const out = {
    systemName: APP.SYSTEM_NAME,
    version: APP.VERSION,
    setupCompleted: done,
    today: todayStr_(),
    nowHm: nowHm_(),
    slotMinutes: APP.SLOT_MINUTES,
    passwordMin: APP.PASSWORD_MIN_LENGTH,
    maintenance: isMaintenance_(),
    pwaUrl: done ? getSetting_('PwaUrl', '') : ''
  };
  if (!done) {
    out.setupCodeConfigured = !!props_().getProperty('SETUP_CODE');
    out.defaults = { opStart: APP.DEFAULT_START, opEnd: APP.DEFAULT_END, facilities: APP.DEFAULT_FACILITIES };
    return out;
  }
  const h = opHours_();
  out.school = publicSchool_();
  out.logo = schoolLogoDataUri_();
  out.opStart = h.start;
  out.opEnd = h.end;
  out.allowedDomains = allowedDomains_();
  out.facilities = APP.DEFAULT_FACILITIES;
  return out;
}

/** Tetapan penuh untuk modul Tetapan ADMIN. */
function settingsGet_(p, ctx) {
  const m = settingsMap_();
  const h = opHours_();
  const prof = getSchoolProfile_();
  return {
    school: publicSchool_(),
    schoolUpdatedAt: prof.UpdatedAt || '',
    logo: schoolLogoDataUri_(),
    opStart: h.start,
    opEnd: h.end,
    slotMinutes: APP.SLOT_MINUTES,
    allowedDomains: allowedDomains_().join(', '),
    resetMinutes: resetTokenMinutes_(),
    pwaUrl: getSetting_('PwaUrl', ''),
    webAppUrl: webAppUrl_(),
    lastBackupAt: m.LastBackupAt || '',
    lastBackupStatus: m.LastBackupStatus || '',
    systemVersion: m.SystemVersion || APP.VERSION,
    canManageProfile: bool_(ctx.user.ManageSchoolProfile)
  };
}

function settingsUpdateSchool_(p, ctx) {
  const school = validateSchoolInput_(p.school);
  if (p.logo && p.logo.base64) validateUpload_(p.logo, APP.MAX_LOGO_BYTES);
  const profile = getSchoolProfile_();
  const before = Object.assign({}, profile);
  let logoId = profile.SchoolLogoFileId || '';
  let oldLogo = '';
  if (p.logo && p.logo.base64) {
    oldLogo = logoId;
    logoId = saveUpload_(p.logo, assetsFolder_(), APP.MAX_LOGO_BYTES, 'logo');
  } else if (p.removeLogo) {
    oldLogo = logoId;
    logoId = '';
  }
  withLock_(function () {
    const row = readAll_('SCHOOL_PROFILE')[0];
    const fields = Object.assign({}, school, {
      SchoolLogoFileId: logoId, SystemName: APP.SYSTEM_NAME, UpdatedAt: nowStr_(), UpdatedBy: ctx.user.UserID
    });
    if (row) patch_('SCHOOL_PROFILE', row, fields);
    else insert_('SCHOOL_PROFILE', Object.assign({ SchoolID: newId_('SCH') }, fields));
  });
  if (oldLogo) trashFileQuietly_(oldLogo);
  const changes = Object.keys(school).filter(function (k) { return String(before[k] || '') !== school[k]; });
  if (oldLogo || (p.logo && p.logo.base64)) changes.push('Logo');
  audit_(ctx.user, 'SCHOOL_PROFILE_UPDATED', 'SCHOOL_PROFILE', profile.SchoolID || '', 'Medan dikemas kini: ' + (changes.join(', ') || 'tiada perubahan'));
  return settingsGet_(p, ctx);
}

function settingsUpdateHours_(p, ctx) {
  const h = validateOperatingHours_(cleanText_(p.opStart), cleanText_(p.opEnd));
  const old = opHours_();
  setSetting_('OperatingStartTime', h.start, ctx.user.UserID);
  setSetting_('OperatingEndTime', h.end, ctx.user.UserID);
  // Tempahan akan datang di luar waktu baharu tidak dibatalkan; ADMIN dimaklumkan.
  const nowK = nowKey_();
  const outside = readAll_('BOOKINGS').filter(function (b) {
    return b.Status === BOOKING_STATUS.CONFIRMED && (b.BookingDate + ' ' + b.EndTime) > nowK &&
      (b.StartTime < h.start || b.EndTime > h.end);
  }).length;
  audit_(ctx.user, 'SETTINGS_UPDATED', 'SETTINGS', 'OperatingHours',
    'Waktu operasi ' + old.start + '–' + old.end + ' → ' + h.start + '–' + h.end);
  return { opStart: h.start, opEnd: h.end, bookingsOutside: outside };
}

function settingsUpdateDomains_(p, ctx) {
  const list = parseDomains_(p.allowedDomains);
  const old = getSetting_('ALLOWED_EMAIL_DOMAINS', '');
  setSetting_('ALLOWED_EMAIL_DOMAINS', list.join(','), ctx.user.UserID);
  audit_(ctx.user, 'ALLOWED_EMAIL_DOMAINS_UPDATED', 'SETTINGS', 'ALLOWED_EMAIL_DOMAINS',
    '"' + (old || 'semua') + '" → "' + (list.join(',') || 'semua') + '"');
  return { allowedDomains: list.join(', ') };
}

function settingsUpdateResetMinutes_(p, ctx) {
  const v = Math.floor(Number(p.minutes));
  if (!v || v < APP.RESET_MIN_MINUTES || v > APP.RESET_MAX_MINUTES) {
    throw appError_('Tempoh luput mesti antara ' + APP.RESET_MIN_MINUTES + ' dan ' + APP.RESET_MAX_MINUTES + ' minit.', 'VALIDATION');
  }
  const old = resetTokenMinutes_();
  setSetting_('ResetTokenMinutes', v, ctx.user.UserID);
  audit_(ctx.user, 'SETTINGS_UPDATED', 'SETTINGS', 'ResetTokenMinutes', old + ' → ' + v + ' minit');
  return { resetMinutes: v };
}

/** URL PWA (kosong = guna URL Web App). Mesti https, tanpa query/hash. */
function normalizePwaUrl_(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (v.length > 300 || !/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/i.test(v)) {
    throw appError_('URL PWA tidak sah. Contoh: https://sekolah.github.io/smartroombooking/', 'VALIDATION');
  }
  return v;
}

function settingsUpdatePwaUrl_(p, ctx) {
  const v = normalizePwaUrl_(p.pwaUrl);
  const old = getSetting_('PwaUrl', '');
  setSetting_('PwaUrl', v, ctx.user.UserID);
  audit_(ctx.user, 'SETTINGS_UPDATED', 'SETTINGS', 'PwaUrl', (old || '-') + ' → ' + (v || '-'));
  return { pwaUrl: v };
}

function healthCheckApi_(p, ctx) {
  const r = runHealthCheck_();
  audit_(ctx.user, 'HEALTH_CHECK', 'SYSTEM', '', r.ok ? 'Health check: OK' : 'Health check: ada isu');
  return r;
}
