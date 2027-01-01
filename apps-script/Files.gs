/**
 * Fail Google Drive: logo sekolah dan gambar bilik.
 * Fail kekal peribadi (tidak dikongsi awam). Backend membaca fail dan
 * menghantar data base64 kepada frontend (Seksyen 7, [v1.3]).
 */

/** upload = { name, mimeType, base64 } */
function validateUpload_(upload, maxBytes) {
  if (!upload || typeof upload.base64 !== 'string') throw appError_('Fail tidak sah.', 'VALIDATION');
  const mime = String(upload.mimeType || '').toLowerCase();
  if (APP.ALLOWED_IMAGE_TYPES.indexOf(mime) < 0) throw appError_('Jenis fail tidak dibenarkan. Guna PNG, JPG, WEBP atau GIF.', 'VALIDATION');
  // Anggaran saiz sebelum decode untuk elak memproses data terlalu besar.
  if (upload.base64.length > Math.ceil(maxBytes * 4 / 3) + 8) {
    throw appError_('Saiz fail melebihi had ' + Math.round(maxBytes / 1024) + ' KB.', 'VALIDATION');
  }
  let bytes;
  try { bytes = Utilities.base64Decode(upload.base64); } catch (e) { throw appError_('Fail tidak dapat dibaca.', 'VALIDATION'); }
  if (bytes.length > maxBytes) throw appError_('Saiz fail melebihi had ' + Math.round(maxBytes / 1024) + ' KB.', 'VALIDATION');
  return { bytes: bytes, mime: mime };
}

function saveUpload_(upload, folder, maxBytes, prefix) {
  const v = validateUpload_(upload, maxBytes);
  const ext = v.mime.split('/')[1].replace('jpeg', 'jpg');
  const name = prefix + '_' + fmt_(new Date(), 'yyyyMMdd_HHmmss') + '.' + ext;
  const file = folder.createFile(Utilities.newBlob(v.bytes, v.mime, name));
  return file.getId();
}

function assetsFolder_() {
  const f = getFolderSafe_(getSetting_('AssetsFolderId'));
  if (f) return f;
  return ensureFolders_().assets;
}

/** Data URI untuk imej, atau null jika tiada/terlalu besar. */
function fileDataUri_(fileId, maxBytes) {
  if (!fileId) return null;
  try {
    const blob = DriveApp.getFileById(fileId).getBlob();
    const bytes = blob.getBytes();
    if (bytes.length > maxBytes) return null;
    return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(bytes);
  } catch (e) {
    console.warn('Gagal membaca fail ' + fileId + ': ' + e);
    return null;
  }
}

function trashFileQuietly_(fileId) {
  if (!fileId) return;
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { console.warn('Gagal buang fail ' + fileId); }
}

/** Logo di-cache dalam CacheService jika kecil (had nilai cache 100 KB). */
function schoolLogoDataUri_() {
  const profile = getSchoolProfile_();
  if (!profile.SchoolLogoFileId) return null;
  const cache = CacheService.getScriptCache();
  const key = 'LOGO:' + profile.SchoolLogoFileId;
  const hit = cache.get(key);
  if (hit) return hit;
  const uri = fileDataUri_(profile.SchoolLogoFileId, APP.MAX_LOGO_BYTES);
  if (uri && uri.length < 95000) cache.put(key, uri, 21600);
  return uri;
}

function schoolLogoBlob_() {
  const profile = getSchoolProfile_();
  if (!profile.SchoolLogoFileId) return null;
  try { return DriveApp.getFileById(profile.SchoolLogoFileId).getBlob(); } catch (e) { return null; }
}
