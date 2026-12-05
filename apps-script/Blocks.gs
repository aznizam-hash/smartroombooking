/**
 * Sekatan bilik dan slot (Seksyen 11).
 *
 * Model:
 * - "Seluruh hari" (satu atau beberapa hari berturutan): SATU rekod dari
 *   "<tarikh mula> 00:00" hingga "<tarikh akhir> 23:59".
 * - "Julat masa" pada satu atau beberapa tarikh: SATU rekod setiap tarikh,
 *   dikumpul dengan GroupID yang sama.
 */

function buildBlockIntervals_(p) {
  const roomId = cleanText_(p.roomId);
  const room = findOne_('ROOMS', 'RoomID', roomId);
  if (!room) throw appError_('Bilik tidak ditemui.', 'NOT_FOUND');
  const startDate = cleanText_(p.startDate);
  const endDate = cleanText_(p.endDate) || startDate;
  if (!isValidDate_(startDate) || !isValidDate_(endDate)) throw appError_('Tarikh sekatan tidak sah.', 'VALIDATION');
  if (endDate < startDate) throw appError_('Tarikh akhir mesti sama atau selepas tarikh mula.', 'VALIDATION');
  if (startDate < todayStr_()) throw appError_('Sekatan tidak boleh bermula pada tarikh lampau.', 'PAST_DATE');
  const days = daysBetween_(startDate, endDate) + 1;
  if (days > APP.MAX_BLOCK_DAYS) throw appError_('Julat sekatan maksimum ' + APP.MAX_BLOCK_DAYS + ' hari.', 'VALIDATION');
  const wholeDay = bool_(p.wholeDay);
  const intervals = [];
  if (wholeDay) {
    intervals.push({ start: startDate + ' 00:00', end: endDate + ' 23:59' });
  } else {
    const st = cleanText_(p.start), et = cleanText_(p.end);
    const s = timeToMin_(st), e = timeToMin_(et);
    if (isNaN(s) || isNaN(e) || s % APP.SLOT_MINUTES || e % APP.SLOT_MINUTES || e <= s) throw appError_(MSG.INVALID_TIME, 'INVALID_TIME');
    for (let d = startDate; d <= endDate; d = addDays_(d, 1)) intervals.push({ start: d + ' ' + st, end: d + ' ' + et });
  }
  return { room: room, intervals: intervals, wholeDay: wholeDay, startDate: startDate, endDate: endDate, days: days };
}

/** Tempahan CONFIRMED yang bertindih dan belum tamat. */
function blockConflicts_(roomId, intervals) {
  const nowK = nowKey_();
  return readAll_('BOOKINGS').filter(function (b) {
    if (b.RoomID !== roomId || b.Status !== BOOKING_STATUS.CONFIRMED) return false;
    const r = bookingKeyRange_(b);
    if (r.end <= nowK) return false;
    return intervals.some(function (iv) { return overlaps_(r.start, r.end, iv.start, iv.end); });
  }).sort(bookingSortAsc_);
}

function blocksPreview_(p, ctx) {
  const spec = buildBlockIntervals_(p);
  const rooms = roomsMap_();
  return {
    roomName: spec.room.RoomName,
    days: spec.days,
    intervals: spec.intervals.length,
    conflicts: blockConflicts_(spec.room.RoomID, spec.intervals).map(function (b) { return bookingView_(b, rooms, ctx.user); })
  };
}

/**
 * Simpan sekatan. ADMIN memilih tempahan bertindih untuk dibatalkan
 * (cancelAll atau cancelBookingIds). Pembatalan yang dipilih dilaksanakan;
 * sekatan hanya disimpan jika tiada lagi konflik. Semua dalam satu lock.
 */
function blocksSave_(p, ctx) {
  const reason = reqStr_(p.reason, 'Sebab sekatan', 300);
  const spec = buildBlockIntervals_(p);
  const ids = Array.isArray(p.cancelBookingIds) ? p.cancelBookingIds.map(String) : [];
  const cancelAll = bool_(p.cancelAll);

  const result = withLock_(function () {
    const conflicts = blockConflicts_(spec.room.RoomID, spec.intervals);
    const toCancel = conflicts.filter(function (b) { return cancelAll || ids.indexOf(b.BookingID) >= 0; });
    const remaining = conflicts.filter(function (b) { return toCancel.indexOf(b) < 0; });
    toCancel.forEach(function (b) { cancelBookingRecord_(b, ctx.user, 'Sekatan bilik: ' + reason); });
    if (remaining.length) return { saved: false, cancelled: toCancel, remaining: remaining };
    const groupId = newId_('BG');
    const now = nowStr_();
    const rows = insertMany_('BLOCKED_SLOTS', spec.intervals.map(function (iv) {
      return {
        BlockID: newId_('BL'), RoomID: spec.room.RoomID, StartDateTime: iv.start, EndDateTime: iv.end,
        Reason: reason, CreatedByUserID: ctx.user.UserID, CreatedAt: now, Status: 'ACTIVE', GroupID: groupId
      };
    }));
    return { saved: true, cancelled: toCancel, remaining: [], groupId: groupId, rows: rows };
  });

  // Notifikasi dan audit selepas lock dilepaskan.
  const roomName = spec.room.RoomName;
  result.cancelled.forEach(function (b) {
    notify_(b.ApplicantUserID, 'BOOKING_CANCELLED_BY_ADMIN', 'Tempahan dibatalkan kerana sekatan bilik',
      'Tempahan anda ' + b.ProgramName + ' (' + roomName + ', ' + displayDate_(b.BookingDate) + ' ' + b.StartTime + '–' + b.EndTime +
      ') telah dibatalkan oleh ' + ctx.user.FullName + ' kerana bilik disekat.\nSebab: ' + reason,
      b.BookingID, { lines: bookingLines_(b, roomName) });
    audit_(ctx.user, 'BOOKING_CANCELLED_BY_ADMIN', 'BOOKING', b.BookingID,
      roomName + ' ' + b.BookingDate + ' ' + b.StartTime + '–' + b.EndTime + ' | Sebab: Sekatan bilik: ' + reason);
  });
  const rooms = roomsMap_();
  if (result.saved) {
    audit_(ctx.user, 'BLOCK_CREATED', 'BLOCKED_SLOTS', result.groupId,
      roomName + ' ' + spec.startDate + (spec.endDate !== spec.startDate ? ' hingga ' + spec.endDate : '') +
      (spec.wholeDay ? ' (seluruh hari)' : ' ' + p.start + '–' + p.end) + ' | Sebab: ' + reason +
      (result.cancelled.length ? ' | ' + result.cancelled.length + ' tempahan dibatalkan' : ''));
  }
  return {
    saved: result.saved,
    groupId: result.groupId || '',
    cancelled: result.cancelled.map(function (b) { return bookingView_(b, rooms, ctx.user); }),
    remaining: result.remaining.map(function (b) { return bookingView_(b, rooms, ctx.user); })
  };
}

function blocksList_(p) {
  const includePast = bool_(p.includePast);
  const todayStart = todayStr_() + ' 00:00';
  const rooms = roomsMap_();
  const groups = {};
  readAll_('BLOCKED_SLOTS').forEach(function (k) {
    if (k.Status !== 'ACTIVE') return;
    if (!includePast && k.EndDateTime < todayStart) return;
    const gid = k.GroupID || k.BlockID;
    const g = groups[gid] || (groups[gid] = {
      groupId: gid, roomId: k.RoomID, roomName: (rooms[k.RoomID] || {}).RoomName || '-', reason: k.Reason,
      firstStart: k.StartDateTime, lastEnd: k.EndDateTime, count: 0, createdAt: k.CreatedAt,
      createdBy: (findUserById_(k.CreatedByUserID) || {}).FullName || ''
    });
    g.count++;
    if (k.StartDateTime < g.firstStart) g.firstStart = k.StartDateTime;
    if (k.EndDateTime > g.lastEnd) g.lastEnd = k.EndDateTime;
  });
  return Object.keys(groups).map(function (k) {
    const g = groups[k];
    g.startDate = g.firstStart.slice(0, 10);
    g.endDate = g.lastEnd.slice(0, 10);
    g.wholeDay = g.firstStart.slice(11) === '00:00' && g.lastEnd.slice(11) === '23:59';
    g.startTime = g.firstStart.slice(11);
    g.endTime = g.lastEnd.slice(11);
    return g;
  }).sort(function (a, b) { return a.firstStart.localeCompare(b.firstStart); });
}

function blocksRemove_(p, ctx) {
  const gid = cleanText_(p.groupId);
  const removed = withLock_(function () {
    const rows = readAll_('BLOCKED_SLOTS').filter(function (k) { return k.Status === 'ACTIVE' && (k.GroupID === gid || k.BlockID === gid); });
    if (!rows.length) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
    rows.forEach(function (k) { patch_('BLOCKED_SLOTS', k, { Status: 'REMOVED' }); });
    return rows;
  });
  const room = roomsMap_()[removed[0].RoomID] || {};
  audit_(ctx.user, 'BLOCK_REMOVED', 'BLOCKED_SLOTS', gid,
    (room.RoomName || '') + ' ' + removed[0].StartDateTime + ' hingga ' + removed[removed.length - 1].EndDateTime + ' | Sebab asal: ' + removed[0].Reason);
  return { removed: removed.length };
}
