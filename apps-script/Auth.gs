/**
 * Pengesahan: daftar, sahkan emel, login, logout, lupa/reset kata laluan,
 * terima jemputan (Seksyen 4.1, 4.2, 4.5).
 */

function sendVerificationEmail_(user, reason) {
  const token = issueToken_(TOKEN_TYPES.VERIFY, user, user.Email, APP.VERIFY_HOURS * 3600 * 1000);
  return notify_(user, 'EMAIL_VERIFICATION_SENT', 'Sahkan alamat emel anda',
    'Hai ' + user.FullName + ',\n' +
    (reason === 'CHANGE' ? 'Anda telah menukar alamat emel akaun anda. ' : 'Terima kasih kerana mendaftar. ') +
    'Klik butang di bawah untuk mengesahkan alamat emel ini. Pautan sah selama ' + APP.VERIFY_HOURS + ' jam dan hanya boleh digunakan sekali.',
    user.UserID, { emailTo: user.Email, priority: true, link: { url: tokenLink_('verify', token), label: 'Sahkan Emel' } });
}

function sendInviteEmail_(user, admin) {
  const token = issueToken_(TOKEN_TYPES.INVITE, user, user.Email, APP.INVITE_HOURS * 3600 * 1000);
  const school = getSchoolProfile_();
  return notify_(user, 'ACCOUNT_INVITE_SENT', 'Jemputan akaun ' + APP.SYSTEM_NAME,
    'Hai ' + user.FullName + ',\n' + (admin ? admin.FullName : 'Pentadbir') + ' telah mencipta akaun untuk anda di ' +
    APP.SYSTEM_NAME + ' ' + (school.SchoolName || '') + '. Klik butang di bawah untuk menetapkan kata laluan. ' +
    'Pautan sah selama ' + APP.INVITE_HOURS + ' jam dan hanya boleh digunakan sekali.',
    user.UserID, {
      emailTo: user.Email, priority: true,
      lines: [['ID login (nombor telefon)', user.Phone]],
      link: { url: tokenLink_('invite', token), label: 'Tetapkan Kata Laluan' }
    });
}

function register_(p) {
  const fullName = reqStr_(p.fullName, 'Nama penuh', 100);
  const phone = normalizePhone_(p.phone);
  const email = normalizeEmail_(p.email);
  const password = validatePassword_(p.password, p.confirm);
  assertDomainAllowed_(email);

  rateGuard_('reg:global', 60, 3600, 'Terlalu banyak pendaftaran dalam tempoh singkat. Sila cuba sebentar lagi.');
  rateGuard_('reg:email:' + email, 3, 3600, 'Terlalu banyak cubaan pendaftaran. Sila cuba semula selepas 1 jam.');
  rateGuard_('reg:phone:' + phone, 3, 3600, 'Terlalu banyak cubaan pendaftaran. Sila cuba semula selepas 1 jam.');

  const pw = hashPassword_(password);
  const user = withLock_(function () {
    const users = readAll_('USERS');
    const clash = users.some(function (u) { return u.Phone === phone || String(u.Email).toLowerCase() === email; });
    if (clash) throw appError_(MSG.REGISTER_GENERIC, 'REGISTER_REJECTED');
    const now = nowStr_();
    return insert_('USERS', {
      UserID: newId_('USR'), FullName: fullName, Phone: phone, Email: email, EmailVerifiedAt: '',
      PasswordHash: pw.hash, PasswordSalt: pw.salt, Role: ROLES.USER, AccountStatus: ACCOUNT_STATUS.PENDING,
      ManageSchoolProfile: 'FALSE', CreatedAt: now, UpdatedAt: now, LastLogin: '', CreatedByUserID: ''
    });
  });
  const n = sendVerificationEmail_(user, 'REGISTER');
  audit_(user, 'USER_REGISTERED', 'USER', user.UserID, 'Pendaftaran awam. Emel pengesahan: ' + (n ? n.EmailStatus : '-'));
  return {
    message: 'Pendaftaran diterima. Sila semak emel ' + email + ' dan klik pautan pengesahan sebelum log masuk.',
    emailStatus: n ? n.EmailStatus : 'FAILED'
  };
}

/** Hantar semula pautan pengesahan. Respons sentiasa generik. */
function resendVerification_(p) {
  let email;
  try { email = normalizeEmail_(p.email); } catch (e) { throw e; }
  rateGuard_('resend:global', 100, 3600, MSG.BUSY);
  rateGuard_('resend:' + email, 3, 3600, 'Terlalu banyak permintaan. Sila cuba semula selepas 1 jam.');
  const user = findUserByEmail_(email);
  if (user && !user.EmailVerifiedAt) {
    if (user.AccountStatus === ACCOUNT_STATUS.PENDING && !user.PasswordHash) sendInviteEmail_(user, null);
    else if (user.AccountStatus === ACCOUNT_STATUS.PENDING || user.AccountStatus === ACCOUNT_STATUS.ACTIVE) sendVerificationEmail_(user, 'RESEND');
  }
  return { message: 'Jika alamat emel ini berdaftar dan belum disahkan, pautan pengesahan baharu telah dihantar.' };
}

function verifyEmail_(p) {
  const token = String(p.token || '');
  rateGuard_('verify:global', 200, 3600, MSG.BUSY);
  const result = withLock_(function () {
    const c = checkToken_(TOKEN_TYPES.VERIFY, token);
    if (c.error) throw appError_(c.error, c.code);
    const user = findUserById_(c.row.UserID);
    if (!user || String(user.Email).toLowerCase() !== c.row.Email) {
      consumeToken_(c.row);
      throw appError_(MSG.TOKEN_INVALID, 'TOKEN_INVALID');
    }
    const fields = { EmailVerifiedAt: nowStr_(), UpdatedAt: nowStr_() };
    if (user.AccountStatus === ACCOUNT_STATUS.PENDING) fields.AccountStatus = ACCOUNT_STATUS.ACTIVE;
    patch_('USERS', user, fields);
    consumeToken_(c.row);
    return user;
  });
  audit_(result, 'EMAIL_VERIFIED', 'USER', result.UserID, 'Emel disahkan: ' + result.Email);
  return {
    message: result.AccountStatus === ACCOUNT_STATUS.ACTIVE
      ? 'Emel anda telah disahkan. Anda boleh log masuk sekarang.'
      : 'Emel anda telah disahkan.'
  };
}

function login_(p) {
  let phone;
  try { phone = normalizePhone_(p.phone); } catch (e) { throw appError_(MSG.LOGIN_FAILED, 'LOGIN_FAILED'); }
  const limitKey = 'login:' + phone;
  if (rateLimited_(limitKey, 5)) {
    throw appError_('Terlalu banyak cubaan log masuk yang gagal. Sila cuba semula selepas 15 minit.', 'RATE_LIMIT');
  }
  const password = p.password === undefined || p.password === null ? '' : String(p.password);
  const user = findUserByPhone_(phone);
  if (!user || !user.PasswordHash || password.length > 128) {
    rateHit_(limitKey, 900);
    throw appError_(MSG.LOGIN_FAILED, 'LOGIN_FAILED');
  }
  const v = verifyPassword_(password, user);
  if (!v.ok) {
    rateHit_(limitKey, 900);
    throw appError_(MSG.LOGIN_FAILED, 'LOGIN_FAILED');
  }
  // Status disemak selepas kata laluan sah supaya status akaun tidak didedahkan kepada orang lain.
  if (user.AccountStatus === ACCOUNT_STATUS.PENDING) throw appError_(MSG.ACCOUNT_UNVERIFIED, 'ACCOUNT_UNVERIFIED', { email: user.Email });
  if (user.AccountStatus === ACCOUNT_STATUS.SUSPENDED) throw appError_(MSG.ACCOUNT_SUSPENDED, 'ACCOUNT_SUSPENDED');
  if (user.AccountStatus !== ACCOUNT_STATUS.ACTIVE) throw appError_(MSG.ACCOUNT_INACTIVE, 'ACCOUNT_INACTIVE');
  rateClear_(limitKey);

  const fields = { LastLogin: nowStr_() };
  if (v.needsRehash) {
    const pw = hashPassword_(password);
    fields.PasswordHash = pw.hash;
    fields.PasswordSalt = pw.salt;
  }
  withLock_(function () {
    const fresh = findUserById_(user.UserID);
    patch_('USERS', fresh, fields);
  });
  const fresh = findUserById_(user.UserID);
  if (fresh.Role === ROLES.ADMIN) audit_(fresh, 'ADMIN_LOGIN', 'USER', fresh.UserID, 'Log masuk ADMIN');
  return { token: createSession_(fresh), user: publicUser_(fresh) };
}

function logout_(p, ctx) {
  destroySession_(ctx.token);
  return { message: 'Anda telah log keluar.' };
}

/** Lupa kata laluan. Respons sentiasa generik (Seksyen 4.5). */
function forgotPassword_(p) {
  const email = normalizeEmail_(p.email);
  rateGuard_('forgot:global', 60, 3600, MSG.BUSY);
  rateGuard_('forgot:' + email, 3, 3600, 'Terlalu banyak permintaan reset. Sila cuba semula selepas 1 jam.');
  const user = findUserByEmail_(email);
  if (user && user.AccountStatus === ACCOUNT_STATUS.ACTIVE && user.EmailVerifiedAt) {
    const minutes = resetTokenMinutes_();
    const token = issueToken_(TOKEN_TYPES.RESET, user, user.Email, minutes * 60 * 1000);
    notify_(user, 'PASSWORD_RESET_REQUESTED', 'Permintaan reset kata laluan',
      'Kami menerima permintaan untuk reset kata laluan akaun anda. Klik butang di bawah untuk menetapkan kata laluan baharu. ' +
      'Pautan sah selama ' + minutes + ' minit dan hanya boleh digunakan sekali. Abaikan emel ini jika anda tidak membuat permintaan.',
      user.UserID, { priority: true, link: { url: tokenLink_('reset', token), label: 'Reset Kata Laluan' } });
    audit_(user, 'PASSWORD_RESET_REQUESTED', 'USER', user.UserID, 'Pautan reset dihantar');
  }
  return { message: 'Jika alamat emel ini berdaftar dan telah disahkan, pautan reset kata laluan telah dihantar.' };
}

function resetPassword_(p) {
  const password = validatePassword_(p.password, p.confirm);
  rateGuard_('reset:global', 100, 3600, MSG.BUSY);
  const c0 = checkToken_(TOKEN_TYPES.RESET, String(p.token || ''));
  if (c0.error) throw appError_(c0.error, c0.code);
  const pw = hashPassword_(password);
  const user = withLock_(function () {
    const c = checkToken_(TOKEN_TYPES.RESET, String(p.token || ''));
    if (c.error) throw appError_(c.error, c.code);
    const u = findUserById_(c.row.UserID);
    consumeToken_(c.row);
    if (!u || u.AccountStatus !== ACCOUNT_STATUS.ACTIVE || String(u.Email).toLowerCase() !== c.row.Email || !u.EmailVerifiedAt) {
      throw appError_(MSG.TOKEN_INVALID, 'TOKEN_INVALID');
    }
    patch_('USERS', u, { PasswordHash: pw.hash, PasswordSalt: pw.salt, UpdatedAt: nowStr_() });
    return u;
  });
  rateClear_('login:' + user.Phone);
  notify_(user, 'PASSWORD_CHANGED', 'Kata laluan telah ditukar',
    'Kata laluan akaun anda telah ditukar melalui pautan reset. Hubungi pentadbir sekolah jika ini bukan tindakan anda.', user.UserID);
  audit_(user, 'PASSWORD_RESET', 'USER', user.UserID, 'Kata laluan ditetapkan semula melalui pautan reset');
  return { message: 'Kata laluan baharu telah ditetapkan. Sila log masuk.' };
}

function acceptInvite_(p) {
  const password = validatePassword_(p.password, p.confirm);
  rateGuard_('invite:global', 100, 3600, MSG.BUSY);
  const c0 = checkToken_(TOKEN_TYPES.INVITE, String(p.token || ''));
  if (c0.error) throw appError_(c0.error, c0.code);
  const pw = hashPassword_(password);
  const user = withLock_(function () {
    const c = checkToken_(TOKEN_TYPES.INVITE, String(p.token || ''));
    if (c.error) throw appError_(c.error, c.code);
    const u = findUserById_(c.row.UserID);
    consumeToken_(c.row);
    if (!u || u.AccountStatus !== ACCOUNT_STATUS.PENDING || String(u.Email).toLowerCase() !== c.row.Email) {
      throw appError_(MSG.TOKEN_INVALID, 'TOKEN_INVALID');
    }
    const now = nowStr_();
    patch_('USERS', u, { PasswordHash: pw.hash, PasswordSalt: pw.salt, EmailVerifiedAt: now, AccountStatus: ACCOUNT_STATUS.ACTIVE, UpdatedAt: now });
    return u;
  });
  audit_(user, 'INVITE_ACCEPTED', 'USER', user.UserID, 'Jemputan diterima; emel disahkan dan akaun diaktifkan');
  return { message: 'Akaun anda telah aktif. Log masuk menggunakan nombor telefon ' + user.Phone + '.' };
}

/** Semakan token untuk doGet (tidak menggunakan token). */
/** Versi API untuk PWA (halaman PWA tidak dijana server, jadi semak token melalui API). */
function tokenPreviewApi_(p) {
  const action = ['verify', 'reset', 'invite'].indexOf(String(p.action)) >= 0 ? String(p.action) : '';
  if (!action) throw appError_('Permintaan tidak sah.', 'VALIDATION');
  rateGuard_('preview:global', 300, 3600, MSG.BUSY);
  return tokenPreview_(action, String(p.token || '').slice(0, 128));
}

function tokenPreview_(action, raw) {
  const type = action === 'reset' ? TOKEN_TYPES.RESET : action === 'invite' ? TOKEN_TYPES.INVITE : TOKEN_TYPES.VERIFY;
  if (!isSetupCompleted_()) return { valid: false, message: MSG.SETUP_INCOMPLETE };
  const c = checkToken_(type, raw);
  if (c.error) return { valid: false, message: c.error };
  const u = findUserById_(c.row.UserID);
  return { valid: true, name: u ? u.FullName : '', phone: action === 'invite' && u ? u.Phone : '' };
}
