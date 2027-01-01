# Keputusan Pelaksanaan dan Andaian

Dokumen ini merekod keputusan yang dibuat semasa pembinaan berdasarkan spec v1.3, termasuk item Lampiran A yang belum diputuskan. Semua boleh diubah — sila sahkan.

## Lampiran A — keputusan sementara

| # | Perkara | Keputusan dalam kod | Lokasi |
|---|---|---|---|
| 3 | Pepper kata laluan | **Tiada pepper** (ikut v1.3). Format hash `pbkdf2_sha256$<iter>$<hash>` membolehkan tambahan kemudian. | `Security.gs` |
| 4 | Sesi frontend | Token rawak 256-bit disimpan dalam **sessionStorage** (hilang bila tab ditutup), dihantar sebagai parameter kedua setiap panggilan `api()`. Server simpan hash token dalam CacheService: tamat selepas 2 jam tidak aktif, maksimum 12 jam. Tukar kata laluan menamatkan semua sesi lain. | `Security.gs`, `JsCore.html` |
| 5 | Slot hari ini yang sudah lepas | **Tidak boleh ditempah.** Dipaparkan kelabu "Telah lepas". | `Bookings.gs` |
| 6 | Kod setup | **Dipadam** daripada Script Properties. | `Setup.gs` |
| 7 | Kuota emel | Semak `MailApp.getRemainingDailyQuota()` setiap hantaran. Baki ≤ 20 dikhaskan untuk pautan pengesahan/jemputan/reset. Notifikasi ADMIN ditangguh (`QUEUED`) dan dihantar sebagai satu emel ringkasan semasa tugas harian. Had sebenar perlu disemak untuk jenis akaun sekolah. | `Notifications.gs` |
| 8 | Tempoh luput reset | Lalai 30 minit; **boleh diubah** (10–1440 minit) oleh ADMIN dengan MANAGE_SCHOOL_PROFILE. | `Settings.gs` |

## Keputusan lain

- **Medan tambahan** (dibenarkan Seksyen 20 untuk integriti):
  - `BOOKINGS.CancelReason` — sebab pembatalan ADMIN/sekatan.
  - `BLOCKED_SLOTS.GroupID` — kumpulkan sekatan berbilang tarikh.
- **Model sekatan:** "seluruh hari" = satu rekod `D1 00:00` hingga `Dn 23:59`. "Julat masa" = satu rekod setiap tarikh dengan GroupID sama. Sekatan dibuang dengan status `REMOVED` (rekod kekal).
- **Pembatalan sebahagian semasa sekatan:** tempahan yang dipilih dibatalkan serta-merta; sekatan hanya disimpan apabila tiada lagi konflik. Baki konflik perlu diselesaikan (contoh: ADMIN edit tempahan ke masa/bilik lain).
- **Waktu operasi:** mesti gandaan 30 minit, waktu tamat paling lewat 23:30.
- **Tukar emel sendiri:** emel baharu terus disimpan dengan `EmailVerifiedAt` kosong. Notifikasi emel dan reset kata laluan tidak berfungsi sehingga disahkan. Login tetap boleh.
- **ADMIN pertama:** emel dianggap disahkan semasa setup (dimasukkan oleh pemilik salinan).
- **Pendua telefon/emel semasa daftar awam:** mesej generik yang sama untuk kedua-dua kes.
- **Restore:** helaian `AUDIT_LOG`, `SETTINGS` dan `SECURITY_TOKENS` **tidak** ditulis semula — Audit Log kekal lengkap, ID folder/waktu operasi kekal, token lama tidak dihidupkan semula. Helaian lain ditulis semula dalam spreadsheet yang sama.
- **Retention backup:** 30 backup `AUTO` terkini disimpan; backup `MANUAL`/`PRERESTORE` dibuang selepas 30 hari.
- **Kebenaran MANAGE_SCHOOL_PROFILE:** sistem juga menghalang keadaan tiada ADMIN aktif yang mempunyai kebenaran ini (tambahan kecil supaya profil sekolah sentiasa boleh diurus).
- **Menu ADMIN:** "Tempah Bilik" dan "Profil Saya" ditambah dalam Lain-lain kerana ADMIN juga perlu menempah dan menukar kata laluan.
- **Mod gelap:** ikut tetapan peranti; boleh ditukar (disimpan dalam sessionStorage sahaja).
- **Paparan slot ditempah:** semua pengguna nampak nama program; hanya ADMIN nampak nama pemohon.

## PWA

- Frontend PWA dihoskan berasingan (GitHub Pages) dan memanggil `doPost` kerana HtmlService tidak menyokong service worker/manifest. UI `/exec` kekal sebagai sandaran.
- Satu sumber kod frontend: `pwa/` dijana oleh `tools/build-pwa.js`.
- Offline: app shell sahaja. Tiada data dicache dalam peranti; tempahan memerlukan internet.
- Sesi kekal dalam `sessionStorage` (Seksyen 3), jadi menutup aplikasi yang dipasang = log keluar. Boleh ditukar kepada `localStorage` jika sekolah mahu kekal log masuk, dengan risiko peranti dikongsi.
- `SETTINGS.PwaUrl`: jika diisi, pautan emel ke PWA. Hanya `https://`, tanpa query.

## Perkara yang perlu disahkan dalam Apps Script sebenar

Kod diuji dengan mock Node.js (48 ujian backend) dan ujian UI Playwright. Perkara berikut **belum** diuji dalam persekitaran Google sebenar:

1. Kelajuan PBKDF2 sebenar (jalankan `benchmarkPbkdf2`).
2. Penukaran PDF (`Blob.getAs('application/pdf')`) termasuk logo data-URI.
3. Eksport XLSX melalui `UrlFetchApp` + OAuth token.
4. Muat turun fail dari iframe HtmlService pada pelayar telefon.
5. `window.print()` dalam iframe HtmlService.
6. Trigger harian `atHour(0)` — Google menjalankannya dalam julat 00:00–01:00, bukan tepat 12:00.
7. Konflik tempahan serentak sebenar (LockService) — logik betul, tetapi ujian serentak perlu dibuat dengan dua peranti.
8. Had kuota MailApp untuk akaun sekolah anda.
9. PWA: `fetch` dari GitHub Pages ke `/exec` (CORS selepas redirect) dan muat naik gambar melalui `doPost`.
