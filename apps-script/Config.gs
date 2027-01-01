/**
 * SMART ROOM BOOKING — Konfigurasi berpusat.
 *
 * Semua nilai tetap sistem dikumpul di sini. Maklumat sekolah TIDAK
 * dihardcode; ia dibaca daripada helaian SCHOOL_PROFILE dan SETTINGS.
 *
 * Konvensyen penting:
 * - Fungsi yang berakhir dengan "_" ialah fungsi dalaman. Apps Script tidak
 *   membenarkan google.script.run memanggil fungsi sebegini dari frontend.
 * - Fungsi awam (tanpa "_") hanya: doGet, api, runDailyBackup, benchmarkPbkdf2.
 */

const APP = {
  SYSTEM_NAME: 'SMART ROOM BOOKING',
  VERSION: '1.1.0',
  TIMEZONE: 'Asia/Kuala_Lumpur',

  // Waktu dan slot (Seksyen 5.3, 8.1)
  SLOT_MINUTES: 30,
  MAX_POST_CHARS: 8 * 1024 * 1024,
  DEFAULT_START: '07:30',
  DEFAULT_END: '18:00',
  LATEST_END: '23:30', // tempahan tidak boleh merentasi tengah malam

  // Sesi (Lampiran A #4): token rawak dalam CacheService, idle 2 jam, maksimum 12 jam
  SESSION_IDLE_SECONDS: 2 * 60 * 60,
  SESSION_MAX_MS: 12 * 60 * 60 * 1000,

  // Token keselamatan (Seksyen 20.9)
  VERIFY_HOURS: 24,
  INVITE_HOURS: 72,
  RESET_DEFAULT_MINUTES: 30,
  RESET_MIN_MINUTES: 10,
  RESET_MAX_MINUTES: 1440,

  // Kata laluan (Seksyen 21). Nilai sebenar diambil daripada Script Property
  // PBKDF2_ITERATIONS selepas benchmark. Nilai ini hanya lalai sementara.
  PBKDF2_DEFAULT_ITERATIONS: 2000,
  PASSWORD_MIN_LENGTH: 8,

  // Had fail
  MAX_LOGO_BYTES: 500 * 1024,
  MAX_ROOM_IMAGE_BYTES: 2 * 1024 * 1024,
  ALLOWED_IMAGE_TYPES: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],

  // Emel (Seksyen 14.3): simpanan kuota untuk pautan pengesahan/jemputan/reset
  EMAIL_RESERVE: 20,

  // Backup (Seksyen 18)
  BACKUP_PREFIX: 'SRB_BACKUP_',
  BACKUP_KEEP_AUTO: 30,
  BACKUP_MAX_AGE_DAYS: 30,
  BACKUP_TRIGGER_FN: 'runDailyBackup',

  // Concurrency
  LOCK_WAIT_MS: 20000,
  RESTORE_TIME_BUDGET_MS: 4 * 60 * 1000,

  // Sekatan
  MAX_BLOCK_DAYS: 366,
  MAX_REPORT_DAYS: 366,

  DEFAULT_FACILITIES: ['LCD', 'Projektor', 'Komputer', 'Papan putih', 'Penghawa dingin', 'Sistem audio']
};

/**
 * Struktur helaian (Seksyen 20). Susunan medan adalah rasmi.
 * Tambahan yang diperlukan untuk integriti:
 *  - BOOKINGS.CancelReason   : sebab pembatalan (Seksyen 9, 11)
 *  - BLOCKED_SLOTS.GroupID   : kumpulkan sekatan berbilang tarikh
 *  - SETTINGS                : format Key/Value
 *  - SECURITY_TOKENS         : token VERIFY/INVITE/RESET (hash sahaja)
 */
const SCHEMA = {
  SCHOOL_PROFILE: ['SchoolID', 'SchoolName', 'SchoolLogoFileId', 'SchoolAddress', 'District', 'State',
    'SchoolPhone', 'SchoolEmail', 'SchoolMotto', 'SystemName', 'UpdatedAt', 'UpdatedBy'],
  USERS: ['UserID', 'FullName', 'Phone', 'Email', 'EmailVerifiedAt', 'PasswordHash', 'PasswordSalt', 'Role',
    'AccountStatus', 'ManageSchoolProfile', 'CreatedAt', 'UpdatedAt', 'LastLogin', 'CreatedByUserID'],
  ROOMS: ['RoomID', 'RoomName', 'Location', 'Capacity', 'Facilities', 'ImageFileId', 'Status', 'CreatedAt', 'UpdatedAt'],
  BOOKINGS: ['BookingID', 'ApplicantUserID', 'ApplicantNameSnapshot', 'RoomID', 'BookingDate', 'StartTime', 'EndTime',
    'ProgramName', 'Purpose', 'Status', 'CreatedByUserID', 'CreatedAt', 'UpdatedAt', 'CancelledByUserID', 'CancelledAt',
    'CancelReason'],
  BLOCKED_SLOTS: ['BlockID', 'RoomID', 'StartDateTime', 'EndDateTime', 'Reason', 'CreatedByUserID', 'CreatedAt', 'Status',
    'GroupID'],
  NOTIFICATIONS: ['NotificationID', 'UserID', 'EventType', 'Title', 'Message', 'RelatedRecordID', 'IsRead', 'CreatedAt',
    'EmailStatus', 'EmailSentAt', 'EmailError'],
  AUDIT_LOG: ['AuditID', 'ActorUserID', 'ActorName', 'ActionType', 'EntityType', 'EntityID', 'Description', 'CreatedAt'],
  SETTINGS: ['Key', 'Value', 'UpdatedAt', 'UpdatedBy'],
  SECURITY_TOKENS: ['TokenID', 'TokenHash', 'TokenType', 'UserID', 'Email', 'ExpiresAt', 'UsedAt', 'CreatedAt']
};

/** Helaian yang disalin ke dalam fail backup. */
const BACKUP_SHEETS = ['SCHOOL_PROFILE', 'USERS', 'ROOMS', 'BOOKINGS', 'BLOCKED_SLOTS', 'NOTIFICATIONS', 'AUDIT_LOG', 'SETTINGS'];

/**
 * Helaian yang ditulis semula semasa restore.
 * AUDIT_LOG tidak ditulis semula (rekod audit tidak boleh hilang),
 * SETTINGS dikekalkan (ID folder, waktu operasi semasa),
 * SECURITY_TOKENS dikekalkan (token lama tidak dihidupkan semula).
 */
const RESTORE_SHEETS = ['SCHOOL_PROFILE', 'USERS', 'ROOMS', 'BOOKINGS', 'BLOCKED_SLOTS', 'NOTIFICATIONS'];

const ROLES = { USER: 'USER', ADMIN: 'ADMIN' };
const ACCOUNT_STATUS = {
  PENDING: 'PENDING_VERIFICATION',
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUSPENDED: 'SUSPENDED'
};
const BOOKING_STATUS = { CONFIRMED: 'CONFIRMED', CANCELLED: 'CANCELLED' };
const TOKEN_TYPES = { VERIFY: 'VERIFY', INVITE: 'INVITE', RESET: 'RESET' };

/** Mesej ralat standard (Seksyen 22). */
const MSG = {
  LOGIN_FAILED: 'Nombor telefon atau kata laluan tidak betul.',
  ACCOUNT_INACTIVE: 'Akaun anda tidak aktif. Sila hubungi pentadbir sekolah.',
  ACCOUNT_SUSPENDED: 'Akaun anda telah digantung. Sila hubungi pentadbir sekolah.',
  ACCOUNT_UNVERIFIED: 'Akaun anda belum disahkan. Sila klik pautan pengesahan yang dihantar ke emel anda.',
  DOMAIN_NOT_ALLOWED: 'Domain emel ini tidak dibenarkan oleh sekolah. Sila guna emel rasmi yang dibenarkan.',
  TOKEN_INVALID: 'Pautan tidak sah.',
  TOKEN_USED: 'Pautan ini telah digunakan.',
  TOKEN_EXPIRED: 'Pautan ini telah tamat tempoh. Sila mohon pautan baharu.',
  SESSION_EXPIRED: 'Sesi anda telah tamat. Sila log masuk semula.',
  SLOT_TAKEN: 'Slot ini sudah ditempah oleh pengguna lain. Sila pilih slot lain.',
  ROOM_INACTIVE: 'Bilik ini tidak aktif dan tidak boleh ditempah.',
  SLOT_BLOCKED: 'Slot ini telah disekat oleh pentadbir.',
  PAST_DATE: 'Tarikh atau masa yang telah lepas tidak boleh ditempah.',
  INVALID_TIME: 'Masa tidak sah. Pilih slot 30 minit dalam waktu operasi.',
  EMAIL_FAILED: 'Emel gagal dihantar. Rekod dalam sistem tetap disimpan.',
  BACKUP_FAILED: 'Backup gagal. Sila cuba lagi atau semak log.',
  RESTORE_FAILED: 'Restore gagal. Data telah dipulihkan semula kepada keadaan sebelum restore.',
  SETUP_INCOMPLETE: 'Setup sistem belum lengkap. Sila hubungi pentadbir sekolah.',
  SETUP_CODE_INVALID: 'Kod setup tidak sah atau telah digunakan.',
  FORBIDDEN: 'Anda tidak mempunyai kebenaran untuk tindakan ini.',
  NOT_FOUND: 'Rekod tidak ditemui.',
  BUSY: 'Sistem sedang sibuk. Sila cuba sebentar lagi.',
  MAINTENANCE: 'Sistem sedang menjalankan restore data. Sila cuba sebentar lagi.',
  REGISTER_GENERIC: 'Pendaftaran tidak dapat diproses dengan maklumat ini. Jika anda sudah mempunyai akaun, sila log masuk atau guna "Lupa Kata Laluan".',
  INTERNAL: 'Ralat sistem berlaku. Sila cuba lagi atau hubungi pentadbir sekolah.'
};
