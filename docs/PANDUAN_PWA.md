# Panduan PWA — SMART ROOM BOOKING

PWA = versi aplikasi yang boleh **dipasang** di telefon/komputer (ikon di skrin utama, buka skrin penuh tanpa bar pelayar dan tanpa banner Google).

## Kenapa perlu hosting berasingan

Apps Script (HtmlService) menghidangkan halaman dalam iframe Google dan tidak boleh mendaftar service worker atau manifest. Jadi:

| Bahagian | Di mana |
|---|---|
| Backend + database | Apps Script + Google Sheets (tiada perubahan) |
| Frontend PWA | Fail statik dalam folder `pwa/` (GitHub Pages atau mana-mana hosting HTTPS) |
| Sambungan | PWA memanggil `POST <URL /exec>` (fungsi `doPost`) |

UI asal di URL `/exec` **kekal berfungsi**. PWA adalah pilihan tambahan.

Prinsip ONE SCHOOL = ONE COPY kekal: setiap sekolah ada salinan PWA sendiri yang menghala ke URL `/exec` sekolah itu.

## Langkah pemasangan (selepas Web App sudah deploy)

### 1. Salin URL Web App
Log masuk sebagai ADMIN > **Tetapan > Aplikasi (PWA)**. Salin URL Web App (`https://script.google.com/macros/s/.../exec`).

### 2. Isi `pwa/config.js`
```js
window.SRB_CONFIG = {
  apiUrl: 'https://script.google.com/macros/s/XXXX/exec'
};
```
Ini satu-satunya fail yang perlu diubah.

### 3. Hoskan folder `pwa/`

**Pilihan A — GitHub Pages (disyorkan)**
1. Fork/salin repo ini ke akaun GitHub sekolah.
2. Edit `pwa/config.js` (langkah 2) dan commit ke default branch.
3. **Settings > Pages > Build and deployment > Source: GitHub Actions**.
4. Tab **Actions** > **PWA ke GitHub Pages** > **Run workflow** (pilih default branch). Deploy hanya berlaku bila butang ini ditekan; setiap push cuma menjalankan ujian. URL: `https://<akaun>.github.io/<repo>/`.

**Pilihan B — hosting statik lain** (Netlify, Cloudflare Pages, pelayan sekolah)
Muat naik kandungan folder `pwa/` sahaja. Wajib HTTPS.

### 4. Daftar URL PWA dalam sistem
**Tetapan > Aplikasi (PWA) > URL PWA sekolah**, contoh `https://sekolah.github.io/smartroombooking/`. Simpan.

Kesan:
- Pautan dalam emel (pengesahan, jemputan, reset kata laluan) akan dibuka dalam PWA.
- UI di `/exec` memaparkan butang "Buka versi aplikasi".

Kosongkan medan ini untuk kembali ke pautan `/exec`.

### 5. Pasang di peranti
- **Android (Chrome):** butang **Pasang aplikasi** di halaman log masuk/Profil, atau menu ⋮ > *Install app*.
- **iPhone/iPad (Safari):** butang Kongsi > *Add to Home Screen*.
- **Komputer (Chrome/Edge):** ikon pasang di bar alamat.

## Tingkah laku offline
- Antara muka (HTML/CSS/JS/ikon) dicache, jadi aplikasi dibuka laju dan tetap terbuka tanpa internet.
- Tanpa internet: bar kuning "Tiada sambungan internet" dan mesej cuba lagi. **Tiada data disimpan offline** dan tempahan tidak boleh dibuat offline (elak tempahan bertindih).

## Kemas kini kod
Frontend PWA **dijana** daripada `apps-script/Styles.html` dan `Js*.html`:
```bash
node tools/build-pwa.js
```
Jangan ubah `pwa/app.js`, `pwa/app.css` atau `pwa/index.html` secara manual. Workflow CI gagal jika `pwa/` tidak sepadan dengan sumber (`--check`). Selepas ubah frontend, jalankan semula **Run workflow** untuk deploy versi baharu. Versi service worker bertukar automatik, jadi pengguna dapat versi baharu pada pembukaan seterusnya.

Jika backend (`.gs`) berubah, deploy semula Web App seperti biasa (Manage deployments > New version). URL `/exec` kekal, jadi `config.js` tidak perlu diubah.

## Keselamatan
- Token sesi dihantar dalam badan permintaan (bukan cookie), jadi tiada risiko CSRF.
- Semakan akses tetap di backend (router `api()` yang sama).
- CSP dalam `index.html`: skrip hanya dari domain PWA; sambungan hanya ke `script.google.com` / `script.googleusercontent.com`.
- Token dalam pautan emel dibuang dari bar alamat sebaik dibaca.
- Sesi disimpan dalam `sessionStorage` (ikut Seksyen 3). Dalam aplikasi yang dipasang, **menutup aplikasi = log keluar**.

## Belum diuji dalam persekitaran sebenar
1. Panggilan `fetch` dari GitHub Pages ke `/exec` (CORS selepas redirect ke `script.googleusercontent.com`). Pola ini lazim digunakan untuk Web App "Anyone", tetapi perlu disahkan pada deployment anda.
2. Had saiz/masa `doPost` untuk muat naik gambar bilik 2 MB.
3. Pemasangan sebenar di iPhone (Safari) dan Android.
