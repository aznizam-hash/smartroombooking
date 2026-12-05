/**
 * Profil pengguna dan pengurusan pengguna oleh ADMIN (Seksyen 4.3, 4.4).
 */

function findUserById_(id) { return id ? findOne_('USERS', 'UserID', String(id)) : null; }
function findUserByPhone_(phone) { return findOne_('USERS', 'Phone', phone); }
function findUserByEmail_(email) {
  const e = String(email).toLowerCase();
  return readAll_('USERS').filter(function (u) { return String(u.Email).toLowerCase() === e; })[0] || null;
}

function publicUser_(u) {
  return {
    userId: u.UserID,
    fullName: u.FullName,
    phone: u.Phone,
    email: u.Email,
    emailVerified: !!u.EmailVerifiedAt,
    role: u.Role,
    status: u.AccountStatus,
    manageSchoolProfile: bool_(u.ManageSchoolProfile),
    createdAt: u.CreatedAt,
    lastLogin: u.LastLogin,
    createdByAdmin: !!u.CreatedByUserID,
    hasPassword: !!u.PasswordHash
  };
}

// ---------------------------------------------------------------- Profil sendiri

function meGet_(p, ctx) {
  const out = publicUser_(ctx.user);
  out.unread = unreadCount_(ctx.user.UserID);
  return out;
}

function meUpdate_(p, ctx) {
  const fullName = reqStr_(p.fullName, 'Nama penuh', 100);
  const email = normalizeEmail_(p.email);
  const changedEmail = email !== String(ctx.user.Email).toLowerCase();
  if (changedEmail) {
    assertDomainAllowed_(email);
    rateGuard_('emailchange:' + ctx.user.UserID, 5, 3600, 'Terlalu banyak pertukaran emel. Sila cuba semula kemudian.');
  }
  const user = withLock_(function () {
    const u = findUserById_(ctx.user.UserID);
    if (changedEmail && readAll_('USERS').some(function (x) { return x.UserID !== u.UserID && String(x.Email).toLowerCase() === email; })) {
      throw appError_('Alamat emel ini tidak boleh digunakan. Sila guna alamat emel lain.', 'EMAIL_UNAVAILABLE');
    }
    const fields = { FullName: fullName, UpdatedAt: nowStr_() };
    if (changedEmail) { fields.Email = email; fields.EmailVerifiedAt = ''; }
    return patch_('USERS', u, fields);
  });
  if (changedEmail) {
    sendVerificationEmail_(user, 'CHANGE');
    audit_(user, 'EMAIL_CHANGED', 'USER', user.UserID, 'Emel ditukar; menunggu pengesahan semula');
  } else {
    audit_(user, 'PROFILE_UPDATED', 'USER', user.UserID, 'Nama dikemas kini');
  }
  return meGet_(p, { user: user });
}

function meChangePassword_(p, ctx) {
  rateGuard_('pwchange:' + ctx.user.UserID, 5, 900, 'Terlalu banyak cubaan. Sila cuba semula selepas 15 minit.');
  if (!verifyPassword_(String(p.current || ''), ctx.user).ok) throw appError_('Kata laluan semasa tidak betul.', 'VALIDATION');
  const pw = hashPassword_(validatePassword_(p.password, p.confirm));
  const user = withLock_(function () {
    return patch_('USERS', findUserById_(ctx.user.UserID), { PasswordHash: pw.hash, PasswordSalt: pw.salt, UpdatedAt: nowStr_() });
  });
  destroySession_(ctx.token);
  rateClear_('pwchange:' + user.UserID);
  notify_(user, 'PASSWORD_CHANGED', 'Kata laluan telah ditukar',
    'Kata laluan akaun anda telah ditukar. Hubungi pentadbir sekolah jika ini bukan tindakan anda.', user.UserID);
  audit_(user, 'PASSWORD_CHANGED', 'USER', user.UserID, 'Kata laluan ditukar oleh pengguna');
  // Sesi lain tamat kerana stamp kata laluan berubah; sesi baharu diberi kepada peranti ini.
  return { token: createSession_(user), message: 'Kata laluan berjaya ditukar.' };
}

function meResendVerification_(p, ctx) {
  if (ctx.user.EmailVerifiedAt) return { message: 'Emel anda telah disahkan.' };
  rateGuard_('resend:' + ctx.user.Email, 3, 3600, 'Terlalu banyak permintaan. Sila cuba semula selepas 1 jam.');
  const n = sendVerificationEmail_(ctx.user, 'RESEND');
  return { message: 'Pautan pengesahan telah dihantar ke ' + ctx.user.Email + '.', emailStatus: n ? n.EmailStatus : '' };
}

// ---------------------------------------------------------------- ADMIN

function usersList_(p) {
  const q = cleanText_(p.q).toLowerCase();
  const status = cleanText_(p.status);
  const role = cleanText_(p.role);
  let users = readAll_('USERS');
  if (status) users = users.filter(function (u) { return u.AccountStatus === status; });
  if (role) users = users.filter(function (u) { return u.Role === role; });
  if (q) {
    users = users.filter(function (u) {
      return String(u.FullName).toLowerCase().indexOf(q) >= 0 || String(u.Phone).indexOf(q) >= 0 ||
        String(u.Email).toLowerCase().indexOf(q) >= 0;
    });
  }
  return users.slice().sort(function (a, b) { return String(a.FullName).localeCompare(String(b.FullName)); })
    .slice(0, 500).map(publicUser_);
}

function usersGet_(p) {
  const u = findUserById_(p.userId);
  if (!u) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
  const rooms = roomsMap_();
  const bookings = readAll_('BOOKINGS').filter(function (b) { return b.ApplicantUserID === u.UserID; })
    .sort(bookingSortDesc_).slice(0, 100).map(function (b) { return bookingView_(b, rooms, null); });
  const out = publicUser_(u);
  out.bookings = bookings;
  out.createdBy = u.CreatedByUserID ? (findUserById_(u.CreatedByUserID) || {}).FullName || '' : '';
  return out;
}

/** Halang keadaan tanpa ADMIN aktif (Seksyen 4.4 [v1.3]). */
function assertAdminRemains_(targetId, newRole, newStatus) {
  const left = readAll_('USERS').filter(function (u) {
    const role = u.UserID === targetId ? newRole : u.Role;
    const st = u.UserID === targetId ? newStatus : u.AccountStatus;
    return role === ROLES.ADMIN && st === ACCOUNT_STATUS.ACTIVE;
  });
  if (!left.length) {
    throw appError_('Tindakan ditolak: sistem mesti mempunyai sekurang-kurangnya seorang ADMIN aktif.', 'LAST_ADMIN');
  }
}

/** Halang keadaan tiada ADMIN aktif yang boleh mengurus profil sekolah. */
function assertProfileManagerRemains_(targetId, newRole, newStatus, newPerm) {
  const left = readAll_('USERS').filter(function (u) {
    const role = u.UserID === targetId ? newRole : u.Role;
    const st = u.UserID === targetId ? newStatus : u.AccountStatus;
    const perm = u.UserID === targetId ? newPerm : bool_(u.ManageSchoolProfile);
    return role === ROLES.ADMIN && st === ACCOUNT_STATUS.ACTIVE && perm;
  });
  if (!left.length) {
    throw appError_('Tindakan ditolak: sekurang-kurangnya seorang ADMIN aktif mesti mempunyai kebenaran MANAGE_SCHOOL_PROFILE.', 'LAST_PROFILE_ADMIN');
  }
}

function usersUpdate_(p, ctx) {
  const fullName = reqStr_(p.fullName, 'Nama penuh', 100);
  const phone = normalizePhone_(p.phone);
  const email = normalizeEmail_(p.email);
  let target = findUserById_(p.userId);
  if (!target) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
  const emailChanged = email !== String(target.Email).toLowerCase();
  if (emailChanged) assertDomainAllowed_(email);
  const before = { FullName: target.FullName, Phone: target.Phone, Email: target.Email };
  target = withLock_(function () {
    const u = findUserById_(p.userId);
    const others = readAll_('USERS').filter(function (x) { return x.UserID !== u.UserID; });
    if (others.some(function (x) { return x.Phone === phone; })) throw appError_('Nombor telefon ini telah digunakan oleh akaun lain.', 'VALIDATION');
    if (others.some(function (x) { return String(x.Email).toLowerCase() === email; })) throw appError_('Alamat emel ini telah digunakan oleh akaun lain.', 'VALIDATION');
    const fields = { FullName: fullName, Phone: phone, Email: email, UpdatedAt: nowStr_() };
    if (emailChanged) fields.EmailVerifiedAt = '';
    return patch_('USERS', u, fields);
  });
  if (emailChanged) {
    if (target.AccountStatus === ACCOUNT_STATUS.PENDING && !target.PasswordHash) sendInviteEmail_(target, ctx.user);
    else sendVerificationEmail_(target, 'CHANGE');
  }
  const changes = Object.keys(before).filter(function (k) { return String(before[k]) !== String(target[k]); })
    .map(function (k) { return k + ': "' + before[k] + '" → "' + target[k] + '"'; });
  audit_(ctx.user, 'USER_UPDATED', 'USER', target.UserID, changes.join('; ') || 'Tiada perubahan');
  if (changes.length) {
    notify_(target, 'ACCOUNT_UPDATED', 'Maklumat akaun dikemas kini',
      'Maklumat akaun anda telah dikemas kini oleh pentadbir.' + (before.Phone !== phone ? ' ID login (nombor telefon) baharu anda ialah ' + phone + '.' : ''),
      target.UserID);
  }
  return usersGet_({ userId: target.UserID });
}

function usersSetStatus_(p, ctx) {
  const status = cleanText_(p.status);
  if ([ACCOUNT_STATUS.ACTIVE, ACCOUNT_STATUS.INACTIVE, ACCOUNT_STATUS.SUSPENDED].indexOf(status) < 0) {
    throw appError_('Status tidak sah.', 'VALIDATION');
  }
  const target = withLock_(function () {
    const u = findUserById_(p.userId);
    if (!u) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
    if (status === ACCOUNT_STATUS.ACTIVE && (!u.EmailVerifiedAt || !u.PasswordHash)) {
      throw appError_('Akaun ini belum mengesahkan emel. Hantar semula pautan pengesahan/jemputan kepada pengguna.', 'VALIDATION');
    }
    assertAdminRemains_(u.UserID, u.Role, status);
    assertProfileManagerRemains_(u.UserID, u.Role, status, bool_(u.ManageSchoolProfile));
    const old = u.AccountStatus;
    patch_('USERS', u, { AccountStatus: status, UpdatedAt: nowStr_() });
    u._old = old;
    return u;
  });
  audit_(ctx.user, 'USER_STATUS_CHANGED', 'USER', target.UserID, target.FullName + ': ' + target._old + ' → ' + status);
  const label = { ACTIVE: 'diaktifkan', INACTIVE: 'dinyahaktifkan', SUSPENDED: 'digantung' }[status];
  notify_(target, 'ACCOUNT_STATUS_CHANGED', 'Status akaun dikemas kini', 'Akaun anda telah ' + label + ' oleh pentadbir.', target.UserID);
  return usersGet_({ userId: target.UserID });
}

function usersSetRole_(p, ctx) {
  const role = cleanText_(p.role);
  if ([ROLES.USER, ROLES.ADMIN].indexOf(role) < 0) throw appError_('Role tidak sah.', 'VALIDATION');
  const target = withLock_(function () {
    const u = findUserById_(p.userId);
    if (!u) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
    if (role === ROLES.ADMIN && u.AccountStatus !== ACCOUNT_STATUS.ACTIVE) throw appError_('Hanya akaun ACTIVE boleh dijadikan ADMIN.', 'VALIDATION');
    assertAdminRemains_(u.UserID, role, u.AccountStatus);
    const perm = role === ROLES.ADMIN ? bool_(u.ManageSchoolProfile) : false;
    assertProfileManagerRemains_(u.UserID, role, u.AccountStatus, perm);
    const old = u.Role;
    patch_('USERS', u, { Role: role, ManageSchoolProfile: perm ? 'TRUE' : 'FALSE', UpdatedAt: nowStr_() });
    u._old = old;
    return u;
  });
  audit_(ctx.user, 'ROLE_CHANGED', 'USER', target.UserID, target.FullName + ': ' + target._old + ' → ' + role);
  notify_(target, 'ACCOUNT_ROLE_CHANGED', 'Role akaun dikemas kini', 'Role akaun anda kini ' + role + '.', target.UserID);
  return usersGet_({ userId: target.UserID });
}

function usersSetProfilePermission_(p, ctx) {
  const allow = bool_(p.allow);
  const target = withLock_(function () {
    const u = findUserById_(p.userId);
    if (!u) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
    if (allow && u.Role !== ROLES.ADMIN) throw appError_('Kebenaran ini hanya untuk ADMIN.', 'VALIDATION');
    assertProfileManagerRemains_(u.UserID, u.Role, u.AccountStatus, allow);
    patch_('USERS', u, { ManageSchoolProfile: allow ? 'TRUE' : 'FALSE', UpdatedAt: nowStr_() });
    return u;
  });
  audit_(ctx.user, 'PERMISSION_CHANGED', 'USER', target.UserID,
    target.FullName + ': MANAGE_SCHOOL_PROFILE ' + (allow ? 'diberikan' : 'ditarik balik'));
  return usersGet_({ userId: target.UserID });
}

/** ADMIN cipta akaun USER dan hantar jemputan (Seksyen 4.4 [v1.3]). */
function usersCreate_(p, ctx) {
  const fullName = reqStr_(p.fullName, 'Nama penuh', 100);
  const phone = normalizePhone_(p.phone);
  const email = normalizeEmail_(p.email);
  assertDomainAllowed_(email);
  const user = withLock_(function () {
    const users = readAll_('USERS');
    if (users.some(function (x) { return x.Phone === phone; })) throw appError_('Nombor telefon ini telah digunakan oleh akaun lain.', 'VALIDATION');
    if (users.some(function (x) { return String(x.Email).toLowerCase() === email; })) throw appError_('Alamat emel ini telah digunakan oleh akaun lain.', 'VALIDATION');
    const now = nowStr_();
    return insert_('USERS', {
      UserID: newId_('USR'), FullName: fullName, Phone: phone, Email: email, EmailVerifiedAt: '',
      PasswordHash: '', PasswordSalt: '', Role: ROLES.USER, AccountStatus: ACCOUNT_STATUS.PENDING,
      ManageSchoolProfile: 'FALSE', CreatedAt: now, UpdatedAt: now, LastLogin: '', CreatedByUserID: ctx.user.UserID
    });
  });
  const n = sendInviteEmail_(user, ctx.user);
  audit_(ctx.user, 'USER_CREATED_BY_ADMIN', 'USER', user.UserID,
    'Akaun dicipta untuk ' + fullName + ' (' + phone + '). Jemputan: ' + (n ? n.EmailStatus : '-'));
  const out = usersGet_({ userId: user.UserID });
  out.emailStatus = n ? n.EmailStatus : 'FAILED';
  return out;
}

function usersResendInvite_(p, ctx) {
  const u = findUserById_(p.userId);
  if (!u) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
  rateGuard_('adminresend:' + u.UserID, 5, 3600, 'Terlalu banyak penghantaran semula untuk pengguna ini. Cuba semula kemudian.');
  let n;
  if (u.AccountStatus === ACCOUNT_STATUS.PENDING && !u.PasswordHash) n = sendInviteEmail_(u, ctx.user);
  else if (!u.EmailVerifiedAt && (u.AccountStatus === ACCOUNT_STATUS.PENDING || u.AccountStatus === ACCOUNT_STATUS.ACTIVE)) n = sendVerificationEmail_(u, 'RESEND');
  else throw appError_('Emel pengguna ini telah disahkan.', 'VALIDATION');
  audit_(ctx.user, 'VERIFICATION_RESENT', 'USER', u.UserID, (n.EventType === 'ACCOUNT_INVITE_SENT' ? 'Jemputan' : 'Pautan pengesahan') + ' dihantar semula: ' + n.EmailStatus);
  return { message: 'Pautan telah dihantar semula ke ' + u.Email + '.', emailStatus: n.EmailStatus };
}
