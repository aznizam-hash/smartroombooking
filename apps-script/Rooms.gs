/**
 * Pengurusan bilik (Seksyen 7).
 */

function roomsMap_() {
  const m = {};
  readAll_('ROOMS').forEach(function (r) { m[r.RoomID] = r; });
  return m;
}

function roomView_(r) {
  return {
    roomId: r.RoomID,
    name: r.RoomName,
    location: r.Location,
    capacity: r.Capacity,
    facilities: r.Facilities ? r.Facilities.split(',').map(function (f) { return f.trim(); }).filter(String) : [],
    hasImage: !!r.ImageFileId,
    status: r.Status,
    updatedAt: r.UpdatedAt
  };
}

function roomsListActive_() {
  return readAll_('ROOMS').filter(function (r) { return r.Status === 'ACTIVE'; })
    .sort(function (a, b) { return a.RoomName.localeCompare(b.RoomName); }).map(roomView_);
}

function roomsListAll_() {
  return readAll_('ROOMS').slice().sort(function (a, b) {
    if (a.Status !== b.Status) return a.Status === 'ACTIVE' ? -1 : 1;
    return a.RoomName.localeCompare(b.RoomName);
  }).map(roomView_);
}

function roomsImage_(p) {
  const r = findOne_('ROOMS', 'RoomID', String(p.roomId || ''));
  if (!r || !r.ImageFileId) return { image: null };
  return { image: fileDataUri_(r.ImageFileId, APP.MAX_ROOM_IMAGE_BYTES) };
}

function roomsSave_(p, ctx) {
  const name = reqStr_(p.name, 'Nama bilik', 100);
  const location = optStr_(p.location, 'Lokasi', 150);
  const capRaw = cleanText_(p.capacity);
  let capacity = '';
  if (capRaw) {
    const c = Number(capRaw);
    if (!Number.isInteger(c) || c < 0 || c > 10000) throw appError_('Kapasiti mesti nombor bulat antara 0 dan 10000.', 'VALIDATION');
    capacity = String(c);
  }
  const facilities = (Array.isArray(p.facilities) ? p.facilities : []).map(function (f) {
    const s = optStr_(f, 'Kemudahan', 40).replace(/,/g, ' ');
    return s;
  }).filter(String);
  if (facilities.length > 20) throw appError_('Maksimum 20 kemudahan.', 'VALIDATION');
  const status = p.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
  if (p.image && p.image.base64) validateUpload_(p.image, APP.MAX_ROOM_IMAGE_BYTES);

  const isNew = !p.roomId;
  let existing = isNew ? null : findOne_('ROOMS', 'RoomID', String(p.roomId));
  if (!isNew && !existing) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');

  let imageId = existing ? existing.ImageFileId : '';
  let oldImage = '';
  if (p.image && p.image.base64) {
    oldImage = imageId;
    imageId = saveUpload_(p.image, assetsFolder_(), APP.MAX_ROOM_IMAGE_BYTES, 'bilik');
  } else if (p.removeImage) {
    oldImage = imageId;
    imageId = '';
  }

  const room = withLock_(function () {
    const clash = readAll_('ROOMS').some(function (r) {
      return r.RoomName.toLowerCase() === name.toLowerCase() && (isNew || r.RoomID !== existing.RoomID);
    });
    if (clash) throw appError_('Nama bilik ini telah wujud.', 'VALIDATION');
    const now = nowStr_();
    const fields = {
      RoomName: name, Location: location, Capacity: capacity, Facilities: facilities.join(', '),
      ImageFileId: imageId, Status: status, UpdatedAt: now
    };
    if (isNew) return insert_('ROOMS', Object.assign({ RoomID: newId_('RM'), CreatedAt: now }, fields));
    const fresh = findOne_('ROOMS', 'RoomID', existing.RoomID);
    const oldStatus = fresh.Status;
    patch_('ROOMS', fresh, fields);
    fresh._oldStatus = oldStatus;
    return fresh;
  });
  if (oldImage) trashFileQuietly_(oldImage);
  if (isNew) audit_(ctx.user, 'ROOM_CREATED', 'ROOM', room.RoomID, 'Bilik ditambah: ' + name);
  else {
    audit_(ctx.user, 'ROOM_UPDATED', 'ROOM', room.RoomID, 'Bilik dikemas kini: ' + name);
    if (room._oldStatus !== status) {
      audit_(ctx.user, status === 'ACTIVE' ? 'ROOM_ACTIVATED' : 'ROOM_DEACTIVATED', 'ROOM', room.RoomID, name);
    }
  }
  return roomView_(room);
}

function roomsSetStatus_(p, ctx) {
  const status = p.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
  const room = withLock_(function () {
    const r = findOne_('ROOMS', 'RoomID', String(p.roomId || ''));
    if (!r) throw appError_(MSG.NOT_FOUND, 'NOT_FOUND');
    return patch_('ROOMS', r, { Status: status, UpdatedAt: nowStr_() });
  });
  audit_(ctx.user, status === 'ACTIVE' ? 'ROOM_ACTIVATED' : 'ROOM_DEACTIVATED', 'ROOM', room.RoomID, room.RoomName);
  const upcoming = status === 'INACTIVE' ? readAll_('BOOKINGS').filter(function (b) {
    return b.RoomID === room.RoomID && b.Status === BOOKING_STATUS.CONFIRMED && (b.BookingDate + ' ' + b.EndTime) > nowKey_();
  }).length : 0;
  const out = roomView_(room);
  out.upcomingBookings = upcoming;
  return out;
}
