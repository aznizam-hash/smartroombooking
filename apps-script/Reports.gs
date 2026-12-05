/**
 * Laporan ringkas: harian, mingguan, bulanan, julat; eksport PDF dan XLSX
 * (Seksyen 16).
 */

const STATUS_LABEL_ = { CONFIRMED: 'Disahkan', CANCELLED: 'Dibatalkan' };

function reportRange_(p) {
  const period = cleanText_(p.period) || 'daily';
  const date = cleanText_(p.date) || todayStr_();
  if (!isValidDate_(date)) throw appError_('Tarikh laporan tidak sah.', 'VALIDATION');
  if (period === 'daily') return { from: date, to: date, label: 'Laporan Harian: ' + displayDateLong_(date) };
  if (period === 'weekly') {
    const dow = dayOfWeek_(date);
    const monday = addDays_(date, dow === 0 ? -6 : 1 - dow);
    const sunday = addDays_(monday, 6);
    return { from: monday, to: sunday, label: 'Laporan Mingguan: ' + displayDate_(monday) + ' – ' + displayDate_(sunday) };
  }
  if (period === 'monthly') {
    const first = date.slice(0, 8) + '01';
    const nextMonth = addDays_(first, 32).slice(0, 8) + '01';
    const last = addDays_(nextMonth, -1);
    return { from: first, to: last, label: 'Laporan Bulanan: ' + MONTHS_MS_[Number(date.slice(5, 7)) - 1] + ' ' + date.slice(0, 4) };
  }
  if (period === 'custom') {
    const from = cleanText_(p.from), to = cleanText_(p.to);
    if (!isValidDate_(from) || !isValidDate_(to) || to < from) throw appError_('Julat tarikh tidak sah.', 'VALIDATION');
    if (daysBetween_(from, to) + 1 > APP.MAX_REPORT_DAYS) throw appError_('Julat maksimum ' + APP.MAX_REPORT_DAYS + ' hari.', 'VALIDATION');
    return { from: from, to: to, label: 'Laporan: ' + displayDate_(from) + ' – ' + displayDate_(to) };
  }
  throw appError_('Jenis laporan tidak sah.', 'VALIDATION');
}

function reportData_(p) {
  const range = reportRange_(p);
  const roomId = cleanText_(p.roomId);
  const status = cleanText_(p.status);
  const rooms = roomsMap_();
  const rows = readAll_('BOOKINGS').filter(function (b) {
    return b.BookingDate >= range.from && b.BookingDate <= range.to && (!roomId || b.RoomID === roomId) && (!status || b.Status === status);
  }).sort(bookingSortAsc_).map(function (b) {
    return {
      date: b.BookingDate, roomName: (rooms[b.RoomID] || {}).RoomName || '-', programName: b.ProgramName,
      applicantName: b.ApplicantNameSnapshot, start: b.StartTime, end: b.EndTime, status: b.Status,
      statusLabel: STATUS_LABEL_[b.Status] || b.Status
    };
  });
  const filters = [];
  if (roomId) filters.push('Bilik: ' + ((rooms[roomId] || {}).RoomName || roomId));
  if (status) filters.push('Status: ' + (STATUS_LABEL_[status] || status));
  return {
    title: range.label, from: range.from, to: range.to, filters: filters.join(' · '),
    school: publicSchool_(), systemName: APP.SYSTEM_NAME, generatedAt: nowStr_(),
    summary: {
      total: rows.length,
      confirmed: rows.filter(function (r) { return r.status === 'CONFIRMED'; }).length,
      cancelled: rows.filter(function (r) { return r.status === 'CANCELLED'; }).length
    },
    rows: rows
  };
}

function reportsGet_(p) { return reportData_(p); }

function reportFileBase_(d) {
  return 'Laporan_Tempahan_' + d.from.replace(/-/g, '') + (d.to !== d.from ? '-' + d.to.replace(/-/g, '') : '');
}

function reportsPdf_(p, ctx) {
  const d = reportData_(p);
  const logo = schoolLogoDataUri_();
  const s = d.school;
  const rowsHtml = d.rows.map(function (r, i) {
    return '<tr><td>' + (i + 1) + '</td><td>' + escHtml_(displayDate_(r.date)) + '</td><td>' + escHtml_(r.roomName) +
      '</td><td>' + escHtml_(r.programName) + '</td><td>' + escHtml_(r.applicantName) + '</td><td>' +
      escHtml_(r.start + ' – ' + r.end) + '</td><td>' + escHtml_(r.statusLabel) + '</td></tr>';
  }).join('') || '<tr><td colspan="7" style="text-align:center;color:#666">Tiada rekod</td></tr>';
  const html = '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,sans-serif;font-size:10px;color:#203A32;margin:24px}' +
    '.hd{display:flex;align-items:center;border-bottom:3px solid #203A32;padding-bottom:8px;margin-bottom:12px}' +
    '.hd img{height:56px;margin-right:12px}.sn{font-size:16px;font-weight:bold}.sy{font-size:9px;letter-spacing:1px;color:#555}' +
    'h1{font-size:14px;margin:8px 0 4px}table{width:100%;border-collapse:collapse;margin-top:8px}' +
    'th{background:#203A32;color:#fff;text-align:left;padding:5px}td{border-bottom:1px solid #ddd;padding:5px;vertical-align:top}' +
    '.meta{color:#555;font-size:9px}.sum{margin-top:6px}</style></head><body>' +
    '<div class="hd">' + (logo ? '<img src="' + logo + '">' : '') + '<div><div class="sn">' + escHtml_(s.name) + '</div>' +
    '<div class="meta">' + escHtml_([s.address, s.district, s.state].filter(String).join(', ')) + '</div>' +
    '<div class="sy">' + APP.SYSTEM_NAME + '</div></div></div>' +
    '<h1>' + escHtml_(d.title) + '</h1>' +
    (d.filters ? '<div class="meta">' + escHtml_(d.filters) + '</div>' : '') +
    '<div class="sum">Jumlah: ' + d.summary.total + ' | Disahkan: ' + d.summary.confirmed + ' | Dibatalkan: ' + d.summary.cancelled + '</div>' +
    '<table><thead><tr><th>#</th><th>Tarikh</th><th>Bilik</th><th>Program/Aktiviti</th><th>Pemohon</th><th>Masa</th><th>Status</th></tr></thead>' +
    '<tbody>' + rowsHtml + '</tbody></table>' +
    '<p class="meta">Dijana oleh ' + escHtml_(ctx.user.FullName) + ' pada ' + escHtml_(d.generatedAt) + '</p></body></html>';
  const pdf = Utilities.newBlob(html, 'text/html', 'laporan.html').getAs('application/pdf');
  audit_(ctx.user, 'REPORT_EXPORTED', 'REPORT', 'PDF', d.title + (d.filters ? ' (' + d.filters + ')' : ''));
  return { fileName: reportFileBase_(d) + '.pdf', mimeType: 'application/pdf', base64: Utilities.base64Encode(pdf.getBytes()) };
}

function reportsXlsx_(p, ctx) {
  const d = reportData_(p);
  const tmp = SpreadsheetApp.create('SRB_TMP_' + reportFileBase_(d));
  const id = tmp.getId();
  try {
    const sh = tmp.getSheets()[0];
    sh.setName('Laporan');
    const header = [
      [d.school.name, '', '', '', '', '', ''],
      [APP.SYSTEM_NAME, '', '', '', '', '', ''],
      [d.title, '', '', '', '', '', ''],
      [d.filters || 'Semua bilik dan status', '', '', '', '', '', ''],
      ['Jumlah: ' + d.summary.total + ' | Disahkan: ' + d.summary.confirmed + ' | Dibatalkan: ' + d.summary.cancelled, '', '', '', '', '', ''],
      ['', '', '', '', '', '', ''],
      ['Tarikh', 'Nama Bilik', 'Program/Aktiviti', 'Pemohon', 'Masa Mula', 'Masa Tamat', 'Status']
    ];
    const body = d.rows.map(function (r) { return [displayDate_(r.date), r.roomName, r.programName, r.applicantName, r.start, r.end, r.statusLabel]; });
    const all = header.concat(body);
    const range = sh.getRange(1, 1, all.length, 7);
    range.setNumberFormat('@');
    range.setValues(all);
    sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
    sh.getRange(7, 1, 1, 7).setFontWeight('bold').setBackground('#203A32').setFontColor('#FFFFFF');
    sh.setFrozenRows(7);
    sh.autoResizeColumns(1, 7);
    SpreadsheetApp.flush();
    const url = 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx';
    const resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) throw new Error('Eksport XLSX gagal: HTTP ' + resp.getResponseCode());
    audit_(ctx.user, 'REPORT_EXPORTED', 'REPORT', 'XLSX', d.title + (d.filters ? ' (' + d.filters + ')' : ''));
    return {
      fileName: reportFileBase_(d) + '.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: Utilities.base64Encode(resp.getBlob().getBytes())
    };
  } finally {
    trashFileQuietly_(id);
  }
}
