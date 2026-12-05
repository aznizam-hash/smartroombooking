/**
 * Notifikasi dalam sistem dan emel (Seksyen 14).
 *
 * Prinsip:
 * - Rekod in-app sentiasa disimpan walaupun emel gagal.
 * - Kegagalan emel tidak membatalkan transaksi.
 * - Pautan pengesahan/jemputan/reset diberi keutamaan kuota.
 * - Apabila kuota rendah, notifikasi ADMIN digabung dalam emel ringkasan harian.
 */

/**
 * @param {Object|string} userOrId
 * @param {Object} opts { email:boolean, emailTo:string, priority:boolean,
 *                        digestable:boolean, link:{url,label}, lines:[[label,value]] }
 */
function notify_(userOrId, eventType, title, message, relatedId, opts) {
  opts = opts || {};
  const user = typeof userOrId === 'string' ? findUserById_(userOrId) : userOrId;
  if (!user) return null;
  const row = {
    NotificationID: newId_('NT'),
    UserID: user.UserID,
    EventType: eventType,
    Title: title,
    Message: message,
    RelatedRecordID: relatedId || '',
    IsRead: 'FALSE',
    CreatedAt: nowStr_(),
    EmailStatus: '',
    EmailSentAt: '',
    EmailError: ''
  };
  if (opts.email === false) {
    row.EmailStatus = 'NOT_REQUIRED';
  } else {
    const to = opts.emailTo || (user.EmailVerifiedAt ? user.Email : '');
    if (!to) {
      row.EmailStatus = 'FAILED';
      row.EmailError = 'Emel pengguna belum disahkan';
    } else {
      const res = sendSystemEmail_(to, title, message, opts);
      row.EmailStatus = res.status;
      row.EmailSentAt = res.sentAt || '';
      row.EmailError = res.error || '';
    }
  }
  try {
    insert_('NOTIFICATIONS', row);
  } catch (e) {
    console.error('Gagal simpan notifikasi: ' + e);
  }
  return row;
}

function activeAdmins_() {
  return readAll_('USERS').filter(function (u) { return u.Role === ROLES.ADMIN && u.AccountStatus === ACCOUNT_STATUS.ACTIVE; });
}

function notifyAdmins_(eventType, title, message, relatedId, opts) {
  activeAdmins_().forEach(function (a) {
    notify_(a, eventType, title, message, relatedId, Object.assign({ digestable: true }, opts || {}));
  });
}

/** Hantar emel. Pulangkan { status: SENT|FAILED|QUEUED, sentAt, error }. */
function sendSystemEmail_(to, subject, message, opts) {
  opts = opts || {};
  try {
    const remaining = MailApp.getRemainingDailyQuota();
    if (remaining <= 0) return { status: 'FAILED', error: 'Kuota emel harian telah habis' };
    if (!opts.priority && remaining <= APP.EMAIL_RESERVE) {
      if (opts.digestable) return { status: 'QUEUED', error: 'Kuota rendah: dihantar dalam emel ringkasan' };
      return { status: 'FAILED', error: 'Kuota emel rendah; baki dikhaskan untuk pautan pengesahan' };
    }
    const tpl = emailTemplate_(subject, message, opts);
    const mail = {
      to: to,
      subject: '[' + APP.SYSTEM_NAME + '] ' + subject,
      htmlBody: tpl.html,
      body: tpl.text,
      name: APP.SYSTEM_NAME
    };
    if (tpl.inlineImages) mail.inlineImages = tpl.inlineImages;
    MailApp.sendEmail(mail);
    return { status: 'SENT', sentAt: nowStr_() };
  } catch (e) {
    console.error('Emel gagal ke ' + to + ': ' + e);
    return { status: 'FAILED', error: String(e && e.message || e).slice(0, 200) };
  }
}

function emailTemplate_(title, message, opts) {
  const school = getSchoolProfile_();
  const logo = schoolLogoBlob_();
  const lines = (opts.lines || []).map(function (l) {
    return '<tr><td style="padding:4px 12px 4px 0;color:#5b6b66;white-space:nowrap">' + escHtml_(l[0]) +
      '</td><td style="padding:4px 0;color:#203A32;font-weight:600">' + escHtml_(l[1]) + '</td></tr>';
  }).join('');
  const link = opts.link ? '<p style="margin:24px 0"><a href="' + escHtml_(opts.link.url) +
    '" style="background:#203A32;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">' +
    escHtml_(opts.link.label) + '</a></p><p style="font-size:12px;color:#5b6b66;word-break:break-all">Jika butang tidak berfungsi, salin pautan ini: ' +
    escHtml_(opts.link.url) + '</p>' : '';
  const html =
    '<div style="font-family:Arial,Helvetica,sans-serif;background:#f3f5f4;padding:24px">' +
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">' +
    '<div style="background:#203A32;padding:16px 24px;color:#ffffff">' +
    (logo ? '<img src="cid:schoollogo" alt="" style="height:40px;vertical-align:middle;margin-right:12px;background:#fff;border-radius:6px;padding:2px">' : '') +
    '<span style="font-size:16px;font-weight:700;vertical-align:middle">' + escHtml_(school.SchoolName || '') + '</span>' +
    '<div style="font-size:11px;letter-spacing:1px;color:#B9F36B;margin-top:4px">' + APP.SYSTEM_NAME + '</div></div>' +
    '<div style="padding:24px;color:#203A32;font-size:14px;line-height:1.6">' +
    '<h2 style="margin:0 0 12px;font-size:18px">' + escHtml_(title) + '</h2>' +
    '<p style="margin:0 0 12px">' + escHtml_(message).replace(/\n/g, '<br>') + '</p>' +
    (lines ? '<table style="border-collapse:collapse;margin:8px 0">' + lines + '</table>' : '') +
    link +
    '</div><div style="padding:12px 24px;background:#f3f5f4;font-size:11px;color:#5b6b66">' +
    'Emel ini dihantar secara automatik oleh ' + APP.SYSTEM_NAME + '. Jangan balas emel ini.</div></div></div>';
  const text = title + '\n\n' + message + '\n' +
    (opts.lines || []).map(function (l) { return l[0] + ': ' + l[1]; }).join('\n') +
    (opts.link ? '\n\n' + opts.link.label + ': ' + opts.link.url : '');
  return { html: html, text: text, inlineImages: logo ? { schoollogo: logo } : null };
}

/** Hantar emel ringkasan bagi notifikasi QUEUED (dipanggil oleh tugas harian). */
function sendQueuedDigests_() {
  const rows = readAll_('NOTIFICATIONS').filter(function (n) { return n.EmailStatus === 'QUEUED'; });
  if (!rows.length) return 0;
  const byUser = {};
  rows.forEach(function (n) { (byUser[n.UserID] = byUser[n.UserID] || []).push(n); });
  let sent = 0;
  Object.keys(byUser).forEach(function (uid) {
    const user = findUserById_(uid);
    const list = byUser[uid];
    let res;
    if (!user || !user.EmailVerifiedAt || user.AccountStatus !== ACCOUNT_STATUS.ACTIVE) {
      res = { status: 'FAILED', error: 'Penerima tidak aktif atau emel belum disahkan' };
    } else {
      const msg = 'Ringkasan ' + list.length + ' notifikasi yang ditangguhkan kerana kuota emel rendah:\n\n' +
        list.map(function (n) { return '• [' + n.CreatedAt + '] ' + n.Title + ' — ' + n.Message; }).join('\n');
      res = sendSystemEmail_(user.Email, 'Ringkasan notifikasi', msg, { priority: false, digestable: false });
    }
    if (res.status === 'SENT') sent++;
    withLock_(function () {
      list.forEach(function (n) {
        patch_('NOTIFICATIONS', n, { EmailStatus: res.status === 'SENT' ? 'SENT' : 'FAILED', EmailSentAt: res.sentAt || '', EmailError: res.error || '' });
      });
    });
  });
  return sent;
}

// ---------------------------------------------------------------- API

function notificationsList_(p, ctx) {
  const mine = readAll_('NOTIFICATIONS').filter(function (n) { return n.UserID === ctx.user.UserID; }).reverse();
  return {
    unread: mine.filter(function (n) { return n.IsRead !== 'TRUE'; }).length,
    items: mine.slice(0, 100).map(function (n) {
      return {
        id: n.NotificationID, eventType: n.EventType, title: n.Title, message: n.Message,
        relatedId: n.RelatedRecordID, read: n.IsRead === 'TRUE', at: n.CreatedAt, emailStatus: n.EmailStatus
      };
    })
  };
}

function notificationsMarkRead_(p, ctx) {
  const ids = Array.isArray(p.ids) ? p.ids.map(String) : [];
  withLock_(function () {
    readAll_('NOTIFICATIONS').forEach(function (n) {
      if (n.UserID !== ctx.user.UserID || n.IsRead === 'TRUE') return;
      if (p.all || ids.indexOf(n.NotificationID) >= 0) patch_('NOTIFICATIONS', n, { IsRead: 'TRUE' });
    });
  });
  return { unread: unreadCount_(ctx.user.UserID) };
}

function unreadCount_(userId) {
  return readAll_('NOTIFICATIONS').filter(function (n) { return n.UserID === userId && n.IsRead !== 'TRUE'; }).length;
}
