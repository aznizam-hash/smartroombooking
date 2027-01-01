/**
 * Dashboard USER dan ADMIN (Seksyen 15).
 */

function userHome_(p, ctx) {
  const rooms = roomsMap_();
  const nowK = nowKey_();
  const today = todayStr_();
  const mine = readAll_('BOOKINGS').filter(function (b) {
    return b.ApplicantUserID === ctx.user.UserID && b.Status === BOOKING_STATUS.CONFIRMED && (b.BookingDate + ' ' + b.EndTime) > nowK;
  }).sort(bookingSortAsc_);
  return {
    today: today,
    upcomingCount: mine.length,
    todayCount: mine.filter(function (b) { return b.BookingDate === today; }).length,
    next: mine.slice(0, 3).map(function (b) { return bookingView_(b, rooms, ctx.user); }),
    activeRooms: roomsListActive_().length,
    unread: unreadCount_(ctx.user.UserID),
    emailVerified: !!ctx.user.EmailVerifiedAt
  };
}

function adminDashboard_(p, ctx) {
  const rooms = roomsMap_();
  const today = todayStr_();
  const month = today.slice(0, 7);
  const nowK = nowKey_();
  const all = readAll_('BOOKINGS');
  const confirmed = all.filter(function (b) { return b.Status === BOOKING_STATUS.CONFIRMED; });
  const todayList = confirmed.filter(function (b) { return b.BookingDate === today; }).sort(bookingSortAsc_);
  const recent = all.slice().sort(function (a, b) { return String(b.CreatedAt).localeCompare(String(a.CreatedAt)); }).slice(0, 10);
  return {
    today: today,
    stats: {
      todayBookings: todayList.length,
      activeRooms: readAll_('ROOMS').filter(function (r) { return r.Status === 'ACTIVE'; }).length,
      upcoming: confirmed.filter(function (b) { return (b.BookingDate + ' ' + b.StartTime) > nowK; }).length,
      thisMonth: confirmed.filter(function (b) { return b.BookingDate.slice(0, 7) === month; }).length,
      pendingUsers: readAll_('USERS').filter(function (u) { return u.AccountStatus === ACCOUNT_STATUS.PENDING; }).length
    },
    todayList: todayList.map(function (b) { return bookingView_(b, rooms, ctx.user); }),
    recent: recent.map(function (b) { return bookingView_(b, rooms, ctx.user); }),
    lastBackupAt: getSetting_('LastBackupAt', ''),
    lastBackupStatus: getSetting_('LastBackupStatus', ''),
    unread: unreadCount_(ctx.user.UserID)
  };
}
