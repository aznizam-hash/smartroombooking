/**
 * Slot, grid tempahan, cipta/edit/batal tempahan (Seksyen 8, 9, 10, 12, 13).
 *
 * Masa disimpan sebagai teks "HH:mm" dan tarikh "yyyy-MM-dd". Gabungan
 * "yyyy-MM-dd HH:mm" boleh dibanding secara leksikografi, jadi semakan
 * pertindihan tidak bergantung pada zon masa pelayar.
 */

function generateSlots_(start, end) {
  const s = timeToMin_(start), e = timeToMin_(end);
  const out = [];
  for (let m = s; m + APP.SLOT_MINUTES <= e; m += APP.SLOT_MINUTES) {
    out.push({ start: minToTime_(m), end: minToTime_(m + APP.SLOT_MINUTES) });
  }
  return out;
}

/** Selang [aStart, aEnd) bertindih dengan [bStart, bEnd)? (rentetan boleh banding) */
function overlaps_(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}

function bookingKeyRange_(b) {
  return { start: b.BookingDate + ' ' + b.StartTime, end: b.BookingDate + ' ' + b.EndTime };
}

function bookingSortAsc_(a, b) {
  return (a.BookingDate + a.StartTime).localeCompare(b.BookingDate + b.StartTime);
}
function bookingSortDesc_(a, b) { return -bookingSortAsc_(a, b); }

/**
 * Cari konflik untuk bilik/tarikh/masa. excludeId untuk edit tempahan.
 * @return {{bookings:Object[], blocks:Object[]}}
 */
function findConflicts_(roomId, date, start, end, excludeId) {
  const s = date + ' ' + start, e = date + ' ' + end;
  return {
    bookings: readAll_('BOOKINGS').filter(function (b) {
      return b.RoomID === roomId && b.Status === BOOKING_STATUS.CONFIRMED && b.BookingID !== excludeId &&
        b.BookingDate === date && overlaps_(s, e, date + ' ' + b.StartTime, date + ' ' + b.EndTime);
    }),
    blocks: readAll_('BLOCKED_SLOTS').filter(function (k) {
      return k.RoomID === roomId && k.Status === 'ACTIVE' && overlaps_(s, e, k.StartDateTime, k.EndDateTime);
    })
  };
}

/**
 * Validasi input tempahan (Seksyen 8). Lampiran A #5: slot hari ini yang
 * masa mulanya sudah lepas TIDAK boleh ditempah.
 */
function validateBookingInput_(p) {
  const roomId = cleanText_(p.roomId);
  const room = findOne_('ROOMS', 'RoomID', roomId);
  if (!room) throw appError_('Bilik tidak ditemui.', 'NOT_FOUND');
  if (room.Status !== 'ACTIVE') throw appError_(MSG.ROOM_INACTIVE, 'ROOM_INACTIVE');
  const date = cleanText_(p.date);
  if (!isValidDate_(date)) throw appError_('Tarikh tidak sah.', 'VALIDATION');
  const start = cleanText_(p.start), end = cleanText_(p.end);
  const s = timeToMin_(start), e = timeToMin_(end);
  if (isNaN(s) || isNaN(e) || s % APP.SLOT_MINUTES || e % APP.SLOT_MINUTES) throw appError_(MSG.INVALID_TIME, 'INVALID_TIME');
  if (e <= s) throw appError_('Masa tamat mesti selepas masa mula. Tempahan merentasi tengah malam tidak dibenarkan.', 'INVALID_TIME');
  const h = opHours_();
  if (s < timeToMin_(h.start) || e > timeToMin_(h.end)) {
    throw appError_('Masa mesti dalam waktu operasi ' + h.start + '–' + h.end + '.', 'INVALID_TIME');
  }
  if (date < todayStr_() || (date + ' ' + start) <= nowKey_()) throw appError_(MSG.PAST_DATE, 'PAST_DATE');
  return {
    room: room, date: date, start: start, end: end,
    programName: reqStr_(p.programName, 'Nama program/aktiviti', 150),
    purpose: reqStr_(p.purpose, 'Tujuan penggunaan', 500)
  };
}

function bookingView_(b, rooms, viewer) {
  const room = rooms[b.RoomID] || {};
  const nowK = nowKey_();
  const isOwner = viewer && b.ApplicantUserID === viewer.UserID;
  const isAdmin = viewer && viewer.Role === ROLES.ADMIN;
  const confirmed = b.Status === BOOKING_STATUS.CONFIRMED;
  const v = {
    bookingId: b.BookingID,
    roomId: b.RoomID,
    roomName: room.RoomName || '(bilik dipadam)',
    roomLocation: room.Location || '',
    date: b.BookingDate,
    start: b.StartTime,
    end: b.EndTime,
    programName: b.ProgramName,
    purpose: b.Purpose,
    status: b.Status,
    applicantUserId: b.ApplicantUserID,
    applicantName: b.ApplicantNameSnapshot,
    createdAt: b.CreatedAt,
    updatedAt: b.UpdatedAt,
    cancelledAt: b.CancelledAt,
    cancelReason: b.CancelReason,
    onBehalf: !!b.CreatedByUserID && b.CreatedByUserID !== b.ApplicantUserID,
    upcoming: (b.BookingDate + ' ' + b.EndTime) > nowK,
    started: (b.BookingDate + ' ' + b.StartTime) <= nowK,
    canCancel: confirmed && (isAdmin || (isOwner && (b.BookingDate + ' ' + b.StartTime) > nowK)),
    canEdit: confirmed && !!isAdmin
  };
  if (isAdmin) {
    const creator = b.CreatedByUserID ? findUserById_(b.CreatedByUserID) : null;
    const canceller = b.CancelledByUserID ? findUserById_(b.CancelledByUserID) : null;
    v.createdByName = creator ? creator.FullName : '';
    v.cancelledByName = canceller ? canceller.FullName : '';
  }
  return v;
}

function bookingLines_(b, roomName) {
  return [
    ['Program', b.ProgramName],
    ['Bilik', roomName],
    ['Tarikh', displayDateLong_(b.BookingDate)],
    ['Masa', b.StartTime + ' – ' + b.EndTime],
    ['Pemohon', b.ApplicantNameSnapshot],
    ['ID Tempahan', b.BookingID]
  ];
}

// ---------------------------------------------------------------- Grid

/** Status slot setiap bilik aktif pada satu tarikh (Seksyen 13). */
function gridDay_(p, ctx) {
  const date = cleanText_(p.date);
  if (!isValidDate_(date)) throw appError_('Tarikh tidak sah.', 'VALIDATION');
  const isAdmin = ctx.user.Role === ROLES.ADMIN;
  const excludeId = isAdmin ? cleanText_(p.excludeBookingId) : '';
  const h = opHours_();
  const slots = generateSlots_(h.start, h.end);
  const nowK = nowKey_();
  const bookings = readAll_('BOOKINGS').filter(function (b) {
    return b.BookingDate === date && b.Status === BOOKING_STATUS.CONFIRMED && b.BookingID !== excludeId;
  });
  const dayStart = date + ' 00:00', dayEnd = date + ' 23:59';
  const blocks = readAll_('BLOCKED_SLOTS').filter(function (k) {
    return k.Status === 'ACTIVE' && overlaps_(dayStart, dayEnd, k.StartDateTime, k.EndDateTime);
  });
  const rooms = roomsListActive_().map(function (room) {
    const rb = bookings.filter(function (b) { return b.RoomID === room.roomId; });
    const rk = blocks.filter(function (k) { return k.RoomID === room.roomId; });
    let available = 0;
    room.slots = slots.map(function (s) {
      const s1 = date + ' ' + s.start, s2 = date + ' ' + s.end;
      const blk = rk.filter(function (k) { return overlaps_(s1, s2, k.StartDateTime, k.EndDateTime); })[0];
      if (blk) return { start: s.start, end: s.end, status: 'BLOCKED', label: blk.Reason };
      const bk = rb.filter(function (b) { return overlaps_(s1, s2, date + ' ' + b.StartTime, date + ' ' + b.EndTime); })[0];
      if (bk) {
        const mine = bk.ApplicantUserID === ctx.user.UserID;
        return {
          start: s.start, end: s.end, status: 'BOOKED', mine: mine,
          label: bk.ProgramName,
          applicant: isAdmin ? bk.ApplicantNameSnapshot : '',
          bookingId: (isAdmin || mine) ? bk.BookingID : ''
        };
      }
      if (s1 <= nowK) return { start: s.start, end: s.end, status: 'PAST' };
      available++;
      return { start: s.start, end: s.end, status: 'AVAILABLE' };
    });
    room.available = available;
    return room;
  });
  return { date: date, opStart: h.start, opEnd: h.end, slots: slots, rooms: rooms, today: todayStr_(), nowHm: nowHm_() };
}

/** Bilangan tempahan dan sekatan bagi setiap tarikh dalam sebulan. */
function gridMonth_(p) {
  const month = cleanText_(p.month);
  if (!/^\d{4}-\d{2}$/.test(month)) throw appError_('Bulan tidak sah.', 'VALIDATION');
  const roomId = cleanText_(p.roomId);
  const counts = {}, blocked = {};
  readAll_('BOOKINGS').forEach(function (b) {
    if (b.Status !== BOOKING_STATUS.CONFIRMED || b.BookingDate.slice(0, 7) !== month) return;
    if (roomId && b.RoomID !== roomId) return;
    counts[b.BookingDate] = (counts[b.BookingDate] || 0) + 1;
  });
  readAll_('BLOCKED_SLOTS').forEach(function (k) {
    if (k.Status !== 'ACTIVE' || (roomId && k.RoomID !== roomId)) return;
    let d = k.StartDateTime.slice(0, 10);
    const last = k.EndDateTime.slice(0, 10);
    for (let i = 0; d <= last && i < 400; i++, d = addDays_(d, 1)) if (d.slice(0, 7) === month) blocked[d] = true;
  });
  return { month: month, counts: counts, blocked: blocked };
}

// ---------------------------------------------------------------- Cipta

function bookingsCreate_(p, ctx) {
  const isAdmin = ctx.user.Role === ROLES.ADMIN;
  let applicant = ctx.user;
  const applicantId = cleanText_(p.applicantUserId);
  if (applicantId && applicantId !== ctx.user.UserID) {
    if (!isAdmin) throw appError_(MSG.FORBIDDEN, 'FORBIDDEN');
    applicant = findUserById_(applicantId);
    if (!applicant || applicant.AccountStatus !== ACCOUNT_STATUS.ACTIVE) throw appError_('Pemohon tidak ditemui atau tidak aktif.', 'VALIDATION');
  }
  const v = validateBookingInput_(p);

  // Seksyen 8.6: lock -> baca semula -> semak konflik -> simpan -> lepas lock
  const booking = withLock_(function () {
    const room = findOne_('ROOMS', 'RoomID', v.room.RoomID);
    if (!room || room.Status !== 'ACTIVE') throw appError_(MSG.ROOM_INACTIVE, 'ROOM_INACTIVE');
    const c = findConflicts_(v.room.RoomID, v.date, v.start, v.end, '');
    if (c.blocks.length) throw appError_(MSG.SLOT_BLOCKED + ' Sebab: ' + c.blocks[0].Reason, 'SLOT_BLOCKED');
    if (c.bookings.length) throw appError_(MSG.SLOT_TAKEN, 'SLOT_TAKEN');
    const now = nowStr_();
    return insert_('BOOKINGS', {
      BookingID: newId_('BK'), ApplicantUserID: applicant.UserID, ApplicantNameSnapshot: applicant.FullName,
      RoomID: v.room.RoomID, BookingDate: v.date, StartTime: v.start, EndTime: v.end,
      ProgramName: v.programName, Purpose: v.purpose, Status: BOOKING_STATUS.CONFIRMED,
      CreatedByUserID: ctx.user.UserID, CreatedAt: now, UpdatedAt: now,
      CancelledByUserID: '', CancelledAt: '', CancelReason: ''
    });
  });

  const onBehalf = applicant.UserID !== ctx.user.UserID;
  notify_(applicant, 'BOOKING_CONFIRMED', 'Tempahan berjaya',
    (onBehalf ? ctx.user.FullName + ' (pentadbir) telah membuat tempahan bagi pihak anda. ' : 'Tempahan anda telah disahkan secara automatik. ') +
    v.room.RoomName + ', ' + displayDateLong_(v.date) + ', ' + v.start + '–' + v.end + '.',
    booking.BookingID, { lines: bookingLines_(booking, v.room.RoomName) });
  audit_(ctx.user, onBehalf ? 'BOOKING_CREATED_ON_BEHALF' : 'BOOKING_CREATED', 'BOOKING', booking.BookingID,
    v.room.RoomName + ' ' + v.date + ' ' + v.start + '–' + v.end + ' "' + v.programName + '"' +
    (onBehalf ? ' bagi pihak ' + applicant.FullName : ''));
  return bookingView_(booking, roomsMap_(), ctx.user);
}

// ---------------------------------------------------------------- Edit (ADMIN)

function bookingsUpdate_(p, ctx) {
  const v = validateBookingInput_(p);
  const result = withLock_(function () {
    const b = findOne_('BOOKINGS', 'BookingID', cleanText_(p.bookingId));
    if (!b) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
    if (b.Status !== BOOKING_STATUS.CONFIRMED) throw appError_('Tempahan yang dibatalkan tidak boleh diedit.', 'VALIDATION');
    const c = findConflicts_(v.room.RoomID, v.date, v.start, v.end, b.BookingID);
    if (c.blocks.length) throw appError_(MSG.SLOT_BLOCKED + ' Sebab: ' + c.blocks[0].Reason, 'SLOT_BLOCKED');
    if (c.bookings.length) throw appError_('Konflik tempahan: masa ini bertindih dengan tempahan lain.', 'SLOT_TAKEN');
    const rooms = roomsMap_();
    const before = (rooms[b.RoomID] || {}).RoomName + ' ' + b.BookingDate + ' ' + b.StartTime + '–' + b.EndTime + ' "' + b.ProgramName + '"';
    patch_('BOOKINGS', b, {
      RoomID: v.room.RoomID, BookingDate: v.date, StartTime: v.start, EndTime: v.end,
      ProgramName: v.programName, Purpose: v.purpose, UpdatedAt: nowStr_()
    });
    return { booking: b, before: before };
  });
  const b = result.booking;
  const after = v.room.RoomName + ' ' + v.date + ' ' + v.start + '–' + v.end + ' "' + v.programName + '"';
  notify_(b.ApplicantUserID, 'BOOKING_UPDATED', 'Tempahan dikemas kini oleh pentadbir',
    ctx.user.FullName + ' telah mengemas kini tempahan anda.\nSebelum: ' + result.before + '\nSelepas: ' + after,
    b.BookingID, { lines: bookingLines_(b, v.room.RoomName) });
  audit_(ctx.user, 'BOOKING_UPDATED', 'BOOKING', b.BookingID, result.before + ' → ' + after);
  return bookingView_(b, roomsMap_(), ctx.user);
}

// ---------------------------------------------------------------- Batal

/** Batal satu rekod (tanpa lock/notifikasi). Dipanggil di bawah lock. */
function cancelBookingRecord_(b, actor, reason) {
  patch_('BOOKINGS', b, {
    Status: BOOKING_STATUS.CANCELLED, CancelledByUserID: actor.UserID, CancelledAt: nowStr_(),
    CancelReason: reason || '', UpdatedAt: nowStr_()
  });
}

function bookingsCancel_(p, ctx) {
  const isAdmin = ctx.user.Role === ROLES.ADMIN;
  const reason = optStr_(p.reason, 'Sebab pembatalan', 300);
  const b = withLock_(function () {
    const b = findOne_('BOOKINGS', 'BookingID', cleanText_(p.bookingId));
    // IDOR: USER hanya boleh melihat/batal tempahan sendiri.
    if (!b || (!isAdmin && b.ApplicantUserID !== ctx.user.UserID)) throw appError_('Tempahan tidak ditemui.', 'NOT_FOUND');
    if (b.Status !== BOOKING_STATUS.CONFIRMED) throw appError_('Tempahan ini telah dibatalkan.', 'VALIDATION');
    const ownBooking = b.ApplicantUserID === ctx.user.UserID;
    if (!isAdmin && (b.BookingDate + ' ' + b.StartTime) <= nowKey_()) {
      throw appError_('Tempahan yang telah bermula tidak boleh dibatalkan.', 'CANCEL_TOO_LATE');
    }
    if (isAdmin && !ownBooking && !reason) throw appError_('Sebab pembatalan wajib diisi oleh pentadbir.', 'VALIDATION');
    cancelBookingRecord_(b, ctx.user, reason);
    return b;
  });
  const room = roomsMap_()[b.RoomID] || {};
  const lines = bookingLines_(b, room.RoomName);
  const byOwner = b.ApplicantUserID === ctx.user.UserID;
  if (byOwner) {
    notify_(ctx.user, 'BOOKING_CANCELLED_BY_USER', 'Tempahan dibatalkan',
      'Anda telah membatalkan tempahan ' + b.ProgramName + ' (' + room.RoomName + ', ' + displayDate_(b.BookingDate) + ' ' + b.StartTime + '–' + b.EndTime + ').',
      b.BookingID, { lines: lines });
    activeAdmins_().filter(function (a) { return a.UserID !== ctx.user.UserID; }).forEach(function (a) {
      notify_(a, 'BOOKING_CANCELLED_BY_USER', 'Tempahan dibatalkan oleh pengguna',
        ctx.user.FullName + ' telah membatalkan tempahan ' + b.ProgramName + ' (' + room.RoomName + ', ' +
        displayDate_(b.BookingDate) + ' ' + b.StartTime + '–' + b.EndTime + '). Slot kini dibuka semula.',
        b.BookingID, { lines: lines, digestable: true });
    });
  } else {
    notify_(b.ApplicantUserID, 'BOOKING_CANCELLED_BY_ADMIN', 'Tempahan dibatalkan oleh pentadbir',
      'Tempahan anda ' + b.ProgramName + ' (' + room.RoomName + ', ' + displayDate_(b.BookingDate) + ' ' + b.StartTime + '–' + b.EndTime +
      ') telah dibatalkan oleh ' + ctx.user.FullName + '.\nSebab: ' + reason, b.BookingID, { lines: lines });
  }
  audit_(ctx.user, byOwner ? 'BOOKING_CANCELLED' : 'BOOKING_CANCELLED_BY_ADMIN', 'BOOKING', b.BookingID,
    (room.RoomName || '') + ' ' + b.BookingDate + ' ' + b.StartTime + '–' + b.EndTime + (reason ? ' | Sebab: ' + reason : ''));
  return bookingView_(b, roomsMap_(), ctx.user);
}

// ---------------------------------------------------------------- Senarai

function bookingsMine_(p, ctx) {
  const rooms = roomsMap_();
  const nowK = nowKey_();
  const mine = readAll_('BOOKINGS').filter(function (b) { return b.ApplicantUserID === ctx.user.UserID; });
  const upcoming = mine.filter(function (b) { return b.Status === BOOKING_STATUS.CONFIRMED && (b.BookingDate + ' ' + b.EndTime) > nowK; })
    .sort(bookingSortAsc_);
  const history = mine.filter(function (b) { return upcoming.indexOf(b) < 0; }).sort(bookingSortDesc_).slice(0, 200);
  return {
    upcoming: upcoming.map(function (b) { return bookingView_(b, rooms, ctx.user); }),
    history: history.map(function (b) { return bookingView_(b, rooms, ctx.user); })
  };
}

function bookingsGet_(p, ctx) {
  const b = findOne_('BOOKINGS', 'BookingID', cleanText_(p.bookingId));
  if (!b || (ctx.user.Role !== ROLES.ADMIN && b.ApplicantUserID !== ctx.user.UserID)) throw appError_('Tempahan tidak ditemui.', 'NOT_FOUND');
  return bookingView_(b, roomsMap_(), ctx.user);
}

/** Senarai semua tempahan untuk ADMIN dengan tapisan. */
function adminBookingsList_(p, ctx) {
  const from = cleanText_(p.from), to = cleanText_(p.to);
  const roomId = cleanText_(p.roomId), status = cleanText_(p.status);
  const q = cleanText_(p.q).toLowerCase();
  let rows = readAll_('BOOKINGS');
  if (from && isValidDate_(from)) rows = rows.filter(function (b) { return b.BookingDate >= from; });
  if (to && isValidDate_(to)) rows = rows.filter(function (b) { return b.BookingDate <= to; });
  if (roomId) rows = rows.filter(function (b) { return b.RoomID === roomId; });
  if (status) rows = rows.filter(function (b) { return b.Status === status; });
  if (q) rows = rows.filter(function (b) {
    return (b.ProgramName + ' ' + b.ApplicantNameSnapshot + ' ' + b.BookingID + ' ' + b.Purpose).toLowerCase().indexOf(q) >= 0;
  });
  const rooms = roomsMap_();
  const sorted = rows.slice().sort(p.order === 'desc' ? bookingSortDesc_ : bookingSortAsc_);
  return {
    total: sorted.length,
    items: sorted.slice(0, 300).map(function (b) { return bookingView_(b, rooms, ctx.user); })
  };
}
