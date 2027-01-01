# Status Ujian Penerimaan (Seksyen 24)

Legenda:
- **Mock ✓** — lulus dalam `tests/run-tests.js` (backend dengan mock Apps Script)
- **UI ✓** — lulus dalam `tests/ui-smoke.js` (Playwright + backend mock)
- **Perlu uji GAS** — mesti diuji dalam Google Apps Script sebenar sebelum dianggap siap

| # | Ujian | Status |
|---|---|---|
| 1 | Make a Copy tanpa bergantung database asal | Perlu uji GAS |
| 2 | Deploy Web App sendiri | Perlu uji GAS |
| 3 | First-Time Setup muncul pada pemasangan baharu | Mock ✓ UI ✓ |
| 4 | Kod setup hanya membenarkan ADMIN pertama | Mock ✓ |
| 5 | Kod setup tidak boleh digunakan semula | Mock ✓ |
| 6 | Profil sekolah dipaparkan secara dinamik | Mock ✓ UI ✓ |
| 7 | Pendaftaran awam hanya menghasilkan USER | Mock ✓ |
| 8 | Telefon bersifar di hadapan kekal betul | Mock ✓ (mock mensimulasi penukaran nombor oleh Sheets) |
| 9 | Login dan reset hanya untuk emel yang disahkan | Mock ✓ |
| 10 | Pengguna tidak boleh ubah telefon sendiri | Mock ✓ |
| 11 | Bilik boleh ditambah dan dinyahaktifkan | Mock ✓ UI ✓ |
| 12 | Slot 30 minit dijana ikut waktu operasi | Mock ✓ |
| 13 | Tempahan beberapa slot berturutan | Mock ✓ UI ✓ |
| 14 | Tempahan bertindih ditolak di backend | Mock ✓ |
| 15 | Dua pengguna serentak tidak dapat slot sama | Logik LockService ada; **perlu uji GAS** dengan dua peranti |
| 16 | Tempahan kosong auto-confirm | Mock ✓ UI ✓ |
| 17 | Tarikh lampau / merentasi tengah malam ditolak | Mock ✓ |
| 18 | Pembatalan USER sebelum mula berjaya, slot dilepaskan | Mock ✓ |
| 19 | Pembatalan selepas mula ditolak | Mock ✓ |
| 20 | ADMIN tempah bagi pihak USER | Mock ✓ UI ✓ |
| 21 | Sekatan tidak padam tempahan secara automatik | Mock ✓ UI ✓ |
| 22 | In-app notification | Mock ✓ UI ✓ |
| 23 | Emel dihantar atau kegagalan direkod | Mock ✓ (MailApp sebenar perlu uji GAS) |
| 24 | Laporan PDF dan XLSX | Logik mock ✓; **penjanaan fail sebenar perlu uji GAS** |
| 25 | Audit Log rekod tindakan penting | Mock ✓ UI ✓ |
| 26 | Backup automatik tanpa trigger pendua | Mock ✓; trigger sebenar perlu uji GAS |
| 27 | ADMIN pilih backup dan restore | Mock ✓ |
| 28 | Restore buat backup keadaan semasa dahulu | Mock ✓ |
| 29 | USER tidak boleh akses fungsi ADMIN melalui API | Mock ✓ |
| 30 | Boleh guna pada telefon, tablet, desktop | UI ✓ (390px, 820px, 1366px) |
| 31 | Domain tidak dibenarkan ditolak | Mock ✓ |
| 32 | Pautan pengesahan sekali guna & tamat tempoh | Mock ✓ |
| 33 | Akaun dicipta ADMIN aktif selepas jemputan | Mock ✓ |
| 34 | Emel pendua (huruf besar/kecil) ditolak | Mock ✓ |
| 35 | Halang keadaan tiada ADMIN aktif | Mock ✓ |
| 36 | Sekatan bertindih tidak disimpan selagi ada konflik; notifikasi & audit | Mock ✓ UI ✓ |

## Tambahan: PWA

| Ujian | Status |
|---|---|
| `doPost` memulangkan respons sama seperti `api()`, tolak JSON rosak | Mock ✓ |
| URL PWA divalidasi (https sahaja), hanya ADMIN MANAGE_SCHOOL_PROFILE | Mock ✓ UI ✓ |
| Pautan emel menghala ke PWA bila URL PWA ditetapkan | Mock ✓ UI ✓ |
| Manifest + service worker; halaman dikawal SW | UI ✓ (Chromium) |
| Pautan reset dibuka dalam PWA; token dibuang dari URL | UI ✓ |
| Offline: app shell dari cache, bar offline, pulih bila dalam talian | UI ✓ |
| Tiada pelanggaran CSP / ralat konsol | UI ✓ |
| `fetch` ke `/exec` sebenar (CORS), pasang di iPhone/Android | Perlu uji GAS / peranti |

## Cara jalankan

```bash
node tests/run-tests.js
```

```bash
node tests/ui-smoke.js screenshots
```

```bash
node tests/pwa-smoke.js screenshots
```

Pratonton UI tempatan (backend mock, kod setup `KOD-UJIAN-123`):

```bash
node tests/preview-server.js 8787
```

PWA tempatan: `http://localhost:8787/pwa/` (config.js dihala ke `/exec` mock).
