# SMART ROOM BOOKING

Sistem tempahan bilik/fasiliti sekolah berasaskan **Google Apps Script + Google Sheets + Google Drive**, dibina mengikut `MASTER_PROMPT_SMART_ROOM_BOOKING_v1.3.md`.

Satu sekolah = satu salinan = satu database = satu deployment.

## Kandungan repo

| Laluan | Isi |
|---|---|
| `apps-script/` | Kod untuk projek Apps Script (salin ke editor atau `clasp push`) |
| `pwa/` | Frontend PWA (dijana, untuk GitHub Pages). Sekolah ubah `pwa/config.js` sahaja |
| `tools/build-pwa.js` | Jana `pwa/` daripada frontend Apps Script |
| `docs/PANDUAN_PEMASANGAN.md` | Langkah pasang untuk sekolah |
| `docs/PANDUAN_PWA.md` | Pasang versi PWA (boleh dipasang di telefon) |
| `docs/KEPUTUSAN_DAN_ANDAIAN.md` | Keputusan Lampiran A dan andaian pelaksanaan |
| `docs/SENARAI_UJIAN.md` | Status 36 ujian penerimaan |
| `tests/` | Mock Apps Script, ujian backend, pelayan pratonton, ujian UI |

## Struktur kod `apps-script/`

| Fail | Tanggungjawab |
|---|---|
| `Config.gs` | Pemalar, skema helaian, mesej ralat |
| `Utils.gs` | Tarikh/masa, validasi, kripto asas |
| `Db.gs` | Akses Sheets (teks sahaja), `withLock_`, SETTINGS |
| `Security.gs` | PBKDF2-HMAC-SHA256, sesi, rate limit, token |
| `Setup.gs` | First-Time Setup, helaian, folder, trigger, health check |
| `Auth.gs` | Daftar, sahkan emel, login, reset, jemputan |
| `Users.gs` | Profil, pengurusan pengguna, kawalan ADMIN terakhir |
| `Rooms.gs` | CRUD bilik |
| `Bookings.gs` | Slot, grid, cipta/edit/batal tempahan |
| `Blocks.gs` | Sekatan dan pembatalan pukal |
| `Notifications.gs` | In-app + emel, kuota, ringkasan |
| `Dashboard.gs`, `Reports.gs`, `Audit.gs`, `Backup.gs`, `Settings.gs`, `Files.gs` | Modul masing-masing |
| `Main.gs` | `doGet`, `doPost` (API JSON untuk PWA), `api` (router dengan semakan akses) |
| `Index.html`, `Styles.html`, `Js*.html` | Frontend SPA (vanilla JS) |

## Ujian

```bash
node tests/run-tests.js
```

```bash
node tests/ui-smoke.js screenshots
```

```bash
node tests/pwa-smoke.js screenshots
```

```bash
node tools/build-pwa.js --check
```

Keputusan semasa: 50 ujian backend lulus; ujian asap UI (telefon, tablet, desktop) dan PWA (manifest, service worker, offline, pautan emel) lulus. Beberapa perkara masih perlu diuji dalam Apps Script sebenar — lihat `docs/SENARAI_UJIAN.md`.
