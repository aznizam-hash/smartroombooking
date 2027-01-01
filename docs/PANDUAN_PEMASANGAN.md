# Panduan Pemasangan — SMART ROOM BOOKING

Prinsip: **ONE SCHOOL = ONE COPY = ONE DATABASE = ONE DEPLOYMENT.**
Setiap sekolah ada salinan Google Sheets, projek Apps Script, folder Drive dan URL Web App sendiri.

## A. Sediakan template (sekali sahaja, oleh pembangun)

1. Buka Google Sheets baharu. Namakan, contoh: `SMART ROOM BOOKING - Template`.
2. Menu **Extensions > Apps Script**. Ini mencipta projek Apps Script yang terikat (container-bound) pada spreadsheet.
3. Dalam editor Apps Script:
   - **Project Settings** (ikon gear) > tandakan *Show "appsscript.json" manifest file in editor*.
   - Salin kandungan setiap fail dalam folder `apps-script/` repo ini ke dalam projek:
     - Fail `.gs` → **Files > + > Script** (nama sama tanpa `.gs`, contoh `Config`).
     - Fail `.html` → **Files > + > HTML** (nama sama tanpa `.html`, contoh `Index`, `Styles`, `JsCore`, `JsAuth`, `JsUser`, `JsAdmin`).
     - Gantikan kandungan `appsscript.json` dengan fail dalam repo.
   - Padam fail `Code.gs` lalai jika masih ada.
4. **Jangan** jalankan setup pada template. Template mesti kekal bersih (tiada helaian data, tiada ADMIN).

> Alternatif untuk pembangun: guna [clasp](https://github.com/google/clasp) dengan `rootDir` = `apps-script`, kemudian `clasp push`.

## B. Pemasangan oleh setiap sekolah

### 1. MAKE A COPY
- Buka template Google Sheets > **File > Make a copy**. Projek Apps Script terikat ikut disalin.
- Guna akaun Google rasmi sekolah (akaun ini menjadi pemilik data dan penghantar emel).

### 2. Tetapkan kod setup rahsia
- Dalam salinan: **Extensions > Apps Script > Project Settings > Script Properties > Add script property**.
  - Property: `SETUP_CODE`
  - Value: kod rahsia unik sekolah anda (contoh: 16+ aksara rawak). Jangan guna kod yang sama dengan sekolah lain.
- Kod ini tidak pernah dihantar ke frontend dan akan **dipadam automatik** selepas ADMIN pertama dicipta.

### 3. (Disyorkan) Benchmark hash kata laluan
- Dalam editor, pilih fungsi `benchmarkPbkdf2` dan klik **Run**. Benarkan kebenaran (authorize) apabila diminta.
- Fungsi ini mengukur kelajuan dan menetapkan Script Property `PBKDF2_ITERATIONS` supaya login kekal bawah ~2 saat.
- Jika dilangkau, sistem guna nilai lalai 2000 iterasi (health check akan beri amaran).

### 4. DEPLOY WEB APP
- **Deploy > New deployment > Select type: Web app**.
  - Execute as: **Me** (pemilik skrip).
  - Who has access: **Anyone** (wajib, supaya pendaftaran awam boleh diakses tanpa akaun Google).
- Klik **Deploy**, benarkan kebenaran, salin **Web app URL** (berakhir dengan `/exec`).
- Kebenaran yang diminta: Sheets, Drive, hantar emel, trigger, sambungan luar (untuk eksport XLSX) dan emel pemilik (untuk semakan pemilik).

### 5. TETAPAN SEKOLAH (First-Time Setup)
- Buka Web app URL. Wizard 3 langkah dipaparkan:
  1. Profil sekolah (nama wajib, logo pilihan).
  2. Waktu operasi (lalai 07:30–18:00), domain emel dibenarkan (pilihan), bilik permulaan.
  3. ADMIN pertama + kod setup.
- Sistem mencipta helaian database, folder Drive (`SMART ROOM BOOKING - Data/Aset` dan `/Backup`), trigger backup harian, ADMIN pertama, kemudian memadam `SETUP_CODE` dan menjalankan health check.

### 6. SISTEM SEDIA DIGUNAKAN
- Log masuk sebagai ADMIN. Semak **Tetapan > Health check**.
- Kongsi Web app URL kepada guru, staf dan AKP untuk mendaftar.

### 7. (Pilihan) Versi PWA
Untuk aplikasi yang boleh dipasang di telefon (ikon skrin utama, tanpa banner Google), ikut `docs/PANDUAN_PWA.md`.

## C. Selepas pemasangan

| Perkara | Lokasi |
|---|---|
| Tukar waktu operasi | Tetapan (semua ADMIN) |
| Profil sekolah, logo, domain emel, tempoh pautan reset | Tetapan (ADMIN dengan kebenaran MANAGE_SCHOOL_PROFILE) |
| Backup manual / restore | Lain-lain > Backup & Restore |
| Kuota emel | Health check memaparkan baki kuota harian |

### Kemas kini kod selepas deploy
Selepas mengubah kod, **Deploy > Manage deployments > Edit (pensel) > Version: New version > Deploy**. URL kekal sama.

### Jangan lakukan
- Jangan kongsi spreadsheet database kepada pengguna. Semua akses melalui Web App.
- Jangan ubah nama atau susunan kolum helaian secara manual.
- Jangan padam baris dalam helaian. Gunakan fungsi dalam sistem (nyahaktif, batal).
- Jangan jadikan folder Drive awam.

## D. Penyelesaian masalah

| Simptom | Punca biasa |
|---|---|
| "Kod setup tidak sah atau telah digunakan" | `SETUP_CODE` tiada/salah, atau setup sudah selesai |
| Setup dikunci 1 jam | 5 cubaan kod salah berturut-turut |
| Emel tidak sampai | Kuota MailApp habis, semak folder spam, semak status emel dalam Notifikasi |
| "Struktur helaian ... tidak sepadan" | Header helaian diubah secara manual |
| Trigger backup > 1 | Jalankan Health check; setup/health akan melaporkan. Buang pendua di **Triggers** |
| Muat turun laporan tidak berlaku | Sesetengah pelayar menyekat muat turun dalam iframe Apps Script — cuba Chrome desktop |
