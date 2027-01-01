/**
 * Titik masuk Web App: doGet (halaman) dan api (semua panggilan frontend).
 *
 * Frontend memanggil:  google.script.run.api(action, sessionToken, payload)
 * PWA (GitHub Pages)  :  POST /exec dengan badan JSON {action, token, payload} -> doPost
 * Setiap route menetapkan tahap akses yang disemak di backend:
 *   none    : boleh dipanggil bila-bila
 *   setup   : hanya sebelum setup selesai
 *   public  : selepas setup, tanpa login
 *   user    : mana-mana akaun ACTIVE
 *   admin   : role ADMIN
 *   profile : ADMIN dengan kebenaran MANAGE_SCHOOL_PROFILE
 * write: true -> ditolak semasa restore berjalan.
 */

const ROUTES = {
  'public.config': { auth: 'none', fn: getPublicConfig_ },
  'setup.status': { auth: 'none', fn: getSetupStatus_ },
  'setup.complete': { auth: 'setup', fn: completeSetup_, write: true },

  'auth.register': { auth: 'public', fn: register_, write: true },
  'auth.resendVerification': { auth: 'public', fn: resendVerification_, write: true },
  'auth.verifyEmail': { auth: 'public', fn: verifyEmail_, write: true },
  'auth.login': { auth: 'public', fn: login_ },
  'auth.forgot': { auth: 'public', fn: forgotPassword_, write: true },
  'auth.resetPassword': { auth: 'public', fn: resetPassword_, write: true },
  'auth.acceptInvite': { auth: 'public', fn: acceptInvite_, write: true },
  'auth.tokenPreview': { auth: 'none', fn: tokenPreviewApi_ },
  'auth.logout': { auth: 'user', fn: logout_ },

  'me.get': { auth: 'user', fn: meGet_ },
  'me.update': { auth: 'user', fn: meUpdate_, write: true },
  'me.changePassword': { auth: 'user', fn: meChangePassword_, write: true },
  'me.resendVerification': { auth: 'user', fn: meResendVerification_, write: true },
  'home.summary': { auth: 'user', fn: userHome_ },

  'rooms.listActive': { auth: 'user', fn: roomsListActive_ },
  'rooms.image': { auth: 'user', fn: roomsImage_ },
  'grid.day': { auth: 'user', fn: gridDay_ },
  'grid.month': { auth: 'user', fn: gridMonth_ },

  'bookings.create': { auth: 'user', fn: bookingsCreate_, write: true },
  'bookings.mine': { auth: 'user', fn: bookingsMine_ },
  'bookings.get': { auth: 'user', fn: bookingsGet_ },
  'bookings.cancel': { auth: 'user', fn: bookingsCancel_, write: true },

  'notifications.list': { auth: 'user', fn: notificationsList_ },
  'notifications.markRead': { auth: 'user', fn: notificationsMarkRead_ },

  'admin.dashboard': { auth: 'admin', fn: adminDashboard_ },
  'admin.bookings': { auth: 'admin', fn: adminBookingsList_ },
  'bookings.update': { auth: 'admin', fn: bookingsUpdate_, write: true },

  'rooms.listAll': { auth: 'admin', fn: roomsListAll_ },
  'rooms.save': { auth: 'admin', fn: roomsSave_, write: true },
  'rooms.setStatus': { auth: 'admin', fn: roomsSetStatus_, write: true },

  'users.list': { auth: 'admin', fn: usersList_ },
  'users.get': { auth: 'admin', fn: usersGet_ },
  'users.update': { auth: 'admin', fn: usersUpdate_, write: true },
  'users.setStatus': { auth: 'admin', fn: usersSetStatus_, write: true },
  'users.setRole': { auth: 'admin', fn: usersSetRole_, write: true },
  'users.setProfilePermission': { auth: 'admin', fn: usersSetProfilePermission_, write: true },
  'users.create': { auth: 'admin', fn: usersCreate_, write: true },
  'users.resendInvite': { auth: 'admin', fn: usersResendInvite_, write: true },

  'blocks.list': { auth: 'admin', fn: blocksList_ },
  'blocks.preview': { auth: 'admin', fn: blocksPreview_ },
  'blocks.save': { auth: 'admin', fn: blocksSave_, write: true },
  'blocks.remove': { auth: 'admin', fn: blocksRemove_, write: true },

  'reports.get': { auth: 'admin', fn: reportsGet_ },
  'reports.pdf': { auth: 'admin', fn: reportsPdf_ },
  'reports.xlsx': { auth: 'admin', fn: reportsXlsx_ },

  'audit.list': { auth: 'admin', fn: auditList_ },

  'backup.list': { auth: 'admin', fn: backupList_ },
  'backup.runNow': { auth: 'admin', fn: backupRunNow_, write: true },
  'backup.restoreStart': { auth: 'admin', fn: backupRestoreStart_, write: true },
  'backup.restoreContinue': { auth: 'admin', fn: backupRestoreContinue_ },

  'settings.get': { auth: 'admin', fn: settingsGet_ },
  'settings.updateHours': { auth: 'admin', fn: settingsUpdateHours_, write: true },
  'settings.updateSchool': { auth: 'profile', fn: settingsUpdateSchool_, write: true },
  'settings.updateDomains': { auth: 'profile', fn: settingsUpdateDomains_, write: true },
  'settings.updateResetMinutes': { auth: 'profile', fn: settingsUpdateResetMinutes_, write: true },
  'settings.updatePwaUrl': { auth: 'profile', fn: settingsUpdatePwaUrl_, write: true },
  'health.check': { auth: 'admin', fn: healthCheckApi_ }
};

/** Satu-satunya pintu masuk API untuk frontend. */
function api(action, token, payload) {
  resetRequestState_();
  action = String(action || '');
  try {
    const route = Object.prototype.hasOwnProperty.call(ROUTES, action) ? ROUTES[action] : null;
    if (!route) throw appError_('Permintaan tidak sah.', 'BAD_ACTION');
    payload = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    const ctx = { token: typeof token === 'string' ? token : '', user: null };

    if (route.auth !== 'none') {
      const done = isSetupCompleted_();
      if (route.auth === 'setup') {
        if (done) throw appError_('Setup telah selesai dan tidak boleh diulang.', 'SETUP_DONE');
      } else if (!done) {
        throw appError_(MSG.SETUP_INCOMPLETE, 'SETUP_INCOMPLETE');
      }
    }
    if (route.auth === 'user' || route.auth === 'admin' || route.auth === 'profile') {
      const s = resolveSession_(ctx.token);
      if (!s.user) throw appError_(s.error, s.code);
      ctx.user = s.user;
      if (route.auth !== 'user' && ctx.user.Role !== ROLES.ADMIN) throw appError_(MSG.FORBIDDEN, 'FORBIDDEN');
      if (route.auth === 'profile' && !bool_(ctx.user.ManageSchoolProfile)) {
        throw appError_('Anda memerlukan kebenaran MANAGE_SCHOOL_PROFILE untuk tindakan ini.', 'FORBIDDEN');
      }
    }
    if (route.write && action !== 'backup.restoreStart' && isMaintenance_()) throw appError_(MSG.MAINTENANCE, 'MAINTENANCE');

    const data = route.fn(payload, ctx);
    return { ok: true, data: data === undefined ? null : data };
  } catch (err) {
    if (err && err.userMessage) {
      return { ok: false, error: err.userMessage, code: err.code || 'ERROR', details: err.details || null };
    }
    console.error('API [' + action + '] ' + (err && err.stack || err));
    return { ok: false, error: MSG.INTERNAL, code: 'INTERNAL' };
  }
}

/** Halaman Web App. Parameter ?action=verify|reset|invite&token=... untuk pautan emel. */
function doGet(e) {
  resetRequestState_();
  const p = (e && e.parameter) || {};
  const boot = {};
  const action = String(p.action || '');
  if (['verify', 'reset', 'invite'].indexOf(action) >= 0 && p.token) {
    const token = String(p.token).slice(0, 128);
    boot.tokenAction = action;
    boot.token = token;
    try {
      boot.tokenInfo = tokenPreview_(action, token);
    } catch (err) {
      console.error('tokenPreview: ' + err);
      boot.tokenInfo = { valid: false, message: MSG.TOKEN_INVALID };
    }
  }
  const t = HtmlService.createTemplateFromFile('Index');
  t.bootJson = jsonForScript_(boot);
  return t.evaluate()
    .setTitle(APP.SYSTEM_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/**
 * API JSON untuk frontend PWA yang dihoskan di luar Apps Script.
 * Klien menghantar Content-Type text/plain (elak CORS preflight).
 * Token sesi dihantar dalam badan, bukan cookie, jadi tiada risiko CSRF.
 */
function doPost(e) {
  let out;
  try {
    const raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (raw.length > APP.MAX_POST_CHARS) {
      out = { ok: false, error: 'Permintaan terlalu besar.', code: 'TOO_LARGE' };
    } else {
      const body = JSON.parse(raw || '{}');
      out = api(body.action, body.token, body.payload);
    }
  } catch (err) {
    out = { ok: false, error: 'Permintaan tidak sah.', code: 'BAD_REQUEST' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Digunakan dalam templat Index.html sahaja (dijalankan di server). */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}
