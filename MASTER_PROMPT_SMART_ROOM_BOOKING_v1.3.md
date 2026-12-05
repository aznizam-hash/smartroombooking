# MASTER PROMPT — SMART ROOM BOOKING
## Arahan pembangunan untuk Gemini dan Claude

**Versi dokumen:** 1.3
**Status:** Spesifikasi induk untuk pembangunan (draf untuk semakan)
**Teknologi sasaran:** Google Apps Script + Google Sheets + Google Drive
**Antara muka:** HTML, CSS dan JavaScript melalui Apps Script HtmlService
**Nama sistem:** SMART ROOM BOOKING

---

## Rekod perubahan v1.2 → v1.3

Perubahan ini ditandakan dengan **[v1.3]** dalam teks.

1. **Pendaftaran USER dibuka kepada semua alamat emel** (Seksyen 4.1). Sekolah boleh mengehadkan domain melalui tetapan `ALLOWED_EMAIL_DOMAINS` (Seksyen 20.8).
2. **Emel mesti disahkan sebelum akaun aktif** (Seksyen 4.1, 4.2, 4.5). Peraturan "akaun berjaya mendaftar diaktifkan secara automatik" dibatalkan.
3. **ADMIN boleh mencipta akaun USER** untuk staf yang tidak mendaftar sendiri (Seksyen 4.4).
4. Status akaun baharu `PENDING_VERIFICATION` (Seksyen 4.4, 20.2).
5. Alamat emel mesti unik (Seksyen 4.1, 20.2). Ini tambahan kecil untuk integriti data.
6. Jenis token baharu dalam `SECURITY_TOKENS`: `VERIFY`, `RESET`, `INVITE` (Seksyen 20.9).
7. Mesej ralat dan ujian penerimaan dikemas kini (Seksyen 22, 24).
8. Konflik sekatan dengan tempahan `CONFIRMED` diselesaikan melalui senarai pembatalan pukal dengan sebab wajib dan notifikasi (Seksyen 11). Ujian penerimaan 36 ditambah.
9. Kaedah restore ditetapkan: tulis semula dalam spreadsheet sedia ada, ID kekal (Seksyen 18.2).
10. Kaedah hash kata laluan ditetapkan: PBKDF2-HMAC-SHA256 dengan format hash berparameter (Seksyen 20.2, 21).

Perkara lain dalam semakan v1.2 yang belum diputuskan dikekalkan dalam **Lampiran A**.

---

# 1. PERANAN ANDA

Anda bertindak sebagai **Senior Software Architect, Full-Stack Developer, UI/UX Designer dan Security Engineer** yang berpengalaman membina aplikasi web sekolah menggunakan Google Apps Script.

Tugas anda ialah membantu membina sistem **SMART ROOM BOOKING** berdasarkan spesifikasi dalam dokumen ini.

Sistem ini ialah aplikasi tempahan bilik/fasiliti sekolah yang:

- Mesra telefon pintar, tablet dan komputer.
- Menggunakan Google Sheets sebagai pangkalan data.
- Menggunakan Google Apps Script sebagai backend dan API.
- Menggunakan HTML, CSS dan JavaScript sebagai frontend.
- Dihoskan sebagai Google Apps Script Web App.
- Menggunakan Google Drive untuk logo sekolah, gambar bilik dan backup.
- Boleh disalin dan dipasang oleh sekolah lain melalui proses pemasangan sendiri.

**Jangan mereka-reka fungsi yang bercanggah dengan spesifikasi ini. Jangan buang fungsi yang telah ditetapkan. Jika ada perkara teknikal yang belum jelas, nyatakan andaian dan dapatkan pengesahan sebelum membuat perubahan besar.**

# 2. PRINSIP UTAMA SISTEM

Sistem mesti dibina sebagai templat yang boleh digunakan oleh banyak sekolah melalui salinan pemasangan berasingan.

## Prinsip pemasangan

**ONE SCHOOL = ONE COPY = ONE DATABASE = ONE DEPLOYMENT**

Setiap sekolah mempunyai:

- Salinan Google Sheets sendiri.
- Salinan projek Google Apps Script sendiri.
- Database sendiri.
- Folder Google Drive sendiri untuk aset dan backup.
- Profil sekolah sendiri.
- Pengguna dan pentadbir sendiri.
- Rekod tempahan sendiri.
- URL Web App sendiri.

**Jangan bina sistem multi-tenant dalam satu database.** Data sekolah berlainan tidak boleh bercampur.

## Urutan pemasangan rasmi

1. **MAKE A COPY** — sekolah membuat salinan template Google Sheets dan projek Apps Script.
2. **DEPLOY WEB APP** — sekolah deploy salinan tersebut sebagai Google Apps Script Web App menggunakan akaun Google rasmi sekolah.
3. **TETAPAN SEKOLAH** — selepas Web App dibuka kali pertama, paparkan First-Time Setup untuk memasukkan maklumat sekolah.
4. **SETUP ADMIN & DATABASE** — cipta ADMIN pertama melalui kod setup rahsia, lengkapkan struktur database dan jalankan pemeriksaan kesihatan sistem.
5. **SISTEM SEDIA DIGUNAKAN** — ADMIN boleh mengurus bilik dan pengguna; guru, staf dan AKP boleh mendaftar sebagai USER.

Sebelum deployment, pemilik salinan perlu menetapkan kod setup rahsia dalam **Apps Script Project Settings > Script Properties**. Kod ini tidak boleh dihantar kepada frontend atau dipaparkan kepada pengguna awam.

Selepas deployment, pengguna awam yang membuka sistem sebelum setup selesai hanya boleh melihat halaman First-Time Setup yang dilindungi. Dashboard dan pendaftaran USER biasa belum boleh digunakan sehingga setup selesai.

**[v1.3]** Semasa setup, sistem memasang trigger backup dan memasukkan nilai lalai `ALLOWED_EMAIL_DOMAINS` (kosong). Trigger dan Script Properties tidak dianggap disalin daripada template. Setup mesti mengesahkan kedua-duanya.

# 3. TEKNOLOGI DAN ARKITEKTUR

Gunakan seni bina berikut:

- **Frontend:** HTML5, CSS3 dan JavaScript.
- **Backend:** Google Apps Script.
- **Database:** Google Sheets.
- **Hosting:** Google Apps Script Web App menggunakan HtmlService.
- **Fail aset:** Google Drive.
- **Email:** MailApp atau GmailApp melalui Apps Script, tertakluk pada kuota Google.
- **Backup:** Salinan fail Google Sheets disimpan dalam Google Drive.

Gemini Canvas atau Claude boleh digunakan untuk menghasilkan dan menyemak kod serta reka bentuk. Walau bagaimanapun, sistem produksi mesti dipindahkan dan dijalankan melalui Google Apps Script Web App. Jangan menganggap Gemini Canvas atau Claude sebagai hosting produksi.

**[v1.3] Tetapan deployment Web App:** Akses mesti **"Anyone"** kerana pendaftaran awam perlu boleh diakses tanpa akaun Google. Pelaksanaan (Execute as) ditetapkan kepada pemilik skrip. Semua keselamatan kekal dikawal di backend (Seksyen 21).

## Prinsip pembangunan

- Semua operasi database dibuat melalui backend Apps Script.
- Frontend tidak boleh membaca atau mengubah Google Sheets secara terus.
- Semua kebenaran pengguna disahkan di backend bagi setiap operasi.
- Jangan gunakan `localStorage` sebagai database, penyimpanan login atau sumber data kekal.
- Jangan simpan kata laluan dalam teks biasa.
- Jangan letakkan rahsia, token, kod setup atau maklumat sensitif dalam HTML/JavaScript frontend.
- Elakkan pergantungan kepada library luaran yang tidak perlu.
- Kod perlu modular, konsisten, mudah diuji dan mudah diselenggara.
- Gunakan nama fungsi, pemboleh ubah dan medan yang konsisten.
- Sediakan komen kod untuk bahagian penting.
- Gunakan konfigurasi berpusat, bukan hardcode maklumat sekolah dalam frontend.

# 4. PERANAN DAN PENGGUNA

Hanya terdapat dua role:

- `USER`
- `ADMIN`

Semua ADMIN mempunyai kuasa pentadbiran yang sama untuk fungsi pengurusan biasa. Tiada role SUPER ADMIN.

## 4.1 Pendaftaran USER

Pendaftaran awam dibenarkan selepas First-Time Setup selesai.

**[v1.3]** Pendaftaran dibuka kepada **semua alamat emel**, termasuk emel peribadi seperti Gmail. Jika `ALLOWED_EMAIL_DOMAINS` diisi, hanya emel dengan domain yang tersenarai dibenarkan. Nilai kosong bermaksud semua domain dibenarkan.

Semua pendaftaran awam mesti diberikan role `USER` secara automatik. Pengguna tidak boleh memilih atau menetapkan role ADMIN sendiri.

Medan pendaftaran hanya:

1. Nama penuh.
2. Nombor telefon.
3. Alamat emel.
4. Kata laluan.
5. Pengesahan kata laluan.

**Jangan tambah medan jawatan, jabatan, unit atau panitia.**

**[v1.3]** Selepas pendaftaran berjaya:

- Akaun dicipta dengan status `PENDING_VERIFICATION`.
- Sistem menghantar pautan pengesahan ke alamat emel tersebut.
- Pautan pengesahan ialah token rawak, sekali guna, dan mempunyai tempoh luput (cadangan: 24 jam).
- Apabila pautan diklik, akaun bertukar kepada `ACTIVE`.
- Sebelum pengesahan, pengguna tidak boleh login dan boleh memohon hantar semula pautan.

**[v1.3]** Alamat emel mesti unik (tidak sensitif huruf besar/kecil). Pendaftaran dengan emel yang sudah wujud mesti ditolak dengan mesej umum yang tidak mendedahkan maklumat akaun.

Nombor telefon mesti disimpan sebagai teks dalam Google Sheets supaya angka sifar di hadapan tidak hilang. Nombor telefon ialah ID login dan mesti unik.

## 4.2 Login

Login menggunakan:

- Nombor telefon.
- Kata laluan.

Pengguna yang berstatus `PENDING_VERIFICATION`, `INACTIVE` atau `SUSPENDED` tidak boleh login.

## 4.3 Profil pengguna

Pengguna boleh mengubah sendiri:

- Nama penuh.
- Alamat emel.

**[v1.3]** Jika alamat emel ditukar, emel baharu mesti disahkan semula melalui pautan pengesahan sebelum digunakan untuk reset kata laluan dan notifikasi. Status akaun kekal `ACTIVE` sementara itu.

Pengguna tidak boleh mengubah nombor telefon sendiri kerana nombor telefon ialah ID login.

Pengguna boleh menukar kata laluan melalui fungsi keselamatan akaun.

ADMIN boleh mengubah maklumat pengguna melalui modul pengurusan pengguna.

## 4.4 Pengurusan pengguna oleh ADMIN

ADMIN boleh:

- Melihat senarai pengguna.
- Mencari pengguna melalui nama atau nombor telefon.
- Melihat butiran pengguna.
- Mengedit maklumat pengguna.
- Mengaktifkan akaun.
- Menyahaktifkan akaun.
- Menggantung akaun.
- Menukar role `USER` kepada `ADMIN` atau sebaliknya.
- Melihat sejarah tempahan pengguna.
- **[v1.3] Mencipta akaun USER baharu** untuk staf yang tidak mendaftar sendiri.

**[v1.3] Aliran cipta akaun oleh ADMIN:**

1. ADMIN mengisi nama penuh, nombor telefon dan alamat emel.
2. Sistem mencipta akaun dengan status `PENDING_VERIFICATION` dan menghantar pautan `INVITE` ke emel tersebut.
3. Pengguna membuka pautan, menetapkan kata laluan sendiri, dan pada masa yang sama emel disahkan.
4. Akaun bertukar kepada `ACTIVE`.
5. Pautan `INVITE` sekali guna dan mempunyai tempoh luput (cadangan: 72 jam). ADMIN boleh menghantar semula pautan.
6. Peraturan domain `ALLOWED_EMAIL_DOMAINS` juga berlaku untuk akaun yang dicipta ADMIN.

Status akaun:

- `PENDING_VERIFICATION` **[v1.3]**
- `ACTIVE`
- `INACTIVE`
- `SUSPENDED`

**[v1.3] Kawalan ADMIN:** Sistem mesti menghalang tindakan yang menyebabkan tiada ADMIN `ACTIVE` yang tinggal. Ini termasuk menyahaktifkan, menggantung atau menurunkan role ADMIN terakhir.

Akaun tidak dipadam secara kekal melalui dashboard. Kekalkan rekod dan sejarah tempahan.

## 4.5 Reset kata laluan

Reset kata laluan dibuat melalui pautan pengesahan ke alamat emel berdaftar.

**[v1.3]** Reset hanya dihantar ke emel yang sudah disahkan (`ACTIVE`).

Aliran:

1. Pengguna memilih "Lupa Kata Laluan".
2. Pengguna memasukkan alamat emel.
3. Sistem menghantar pautan reset jika akaun sepadan wujud dan sudah disahkan.
4. Pengguna membuka pautan dan menetapkan kata laluan baharu.
5. Pautan hanya boleh digunakan sekali dan mempunyai tempoh luput.
6. Sistem tidak mendedahkan sama ada alamat emel tertentu berdaftar atau tidak.

Gunakan token reset yang rawak, selamat, mempunyai expiry dan disimpan dalam bentuk yang tidak membolehkan token asal didedahkan.

# 5. FIRST-TIME SETUP DAN ADMIN PERTAMA

Selepas Make a Copy dan Deploy, sistem mesti mengesan bahawa pemasangan belum dikonfigurasi.

Paparkan **First-Time Setup Wizard**. Jangan paparkan dashboard biasa sebelum setup lengkap.

## 5.1 Maklumat profil sekolah

Medan profil sekolah:

- Nama sekolah — wajib.
- Logo sekolah — pilihan, boleh dimuat naik.
- Alamat sekolah.
- Daerah.
- Negeri.
- Nombor telefon sekolah.
- Emel sekolah.
- Motto/slogan sekolah — pilihan.

Nama sistem mesti kekal **SMART ROOM BOOKING** untuk semua sekolah. Jangan benarkan nama sistem ditukar.

Logo disimpan dalam Google Drive sekolah. Simpan ID fail dan maklumat rujukan yang diperlukan dalam database. Jangan bergantung pada URL sementara.

**[v1.3]** Semasa setup, sekolah juga menetapkan `ALLOWED_EMAIL_DOMAINS` (pilihan, boleh dikosongkan).

## 5.2 Kod setup rahsia — Pilihan A

ADMIN pertama diwujudkan menggunakan **kod setup rahsia**.

Keperluan keselamatan:

- Kod ditetapkan oleh pemilik salinan dalam Apps Script Script Properties.
- Kod tidak boleh dipaparkan atau dihantar ke frontend.
- Semakan kod dilakukan sepenuhnya di backend.
- Hadkan cubaan yang gagal dan rekod cubaan mencurigakan.
- Kod hanya sah untuk pendaftaran ADMIN pertama.
- **[v1.3]** Selepas ADMIN pertama berjaya diwujudkan, kod setup **dipadam** daripada Script Properties oleh backend.
- Endpoint setup mesti menolak permintaan selepas setup selesai.
- Setup tidak boleh dimulakan semula melalui URL awam atau manipulasi frontend.
- Akaun ADMIN pertama mempunyai role `ADMIN` dan status `ACTIVE`.

Jangan gunakan kata laluan atau kod setup yang sama untuk semua sekolah. Setiap salinan mesti mempunyai kod setup tersendiri.

## 5.3 Tetapan waktu operasi semasa setup

Waktu operasi boleh ditetapkan oleh sekolah. Nilai lalai:

- Mula: 07:30.
- Tamat: 18:00.
- Tempoh slot: tetap 30 minit.
- Hari operasi: setiap hari.

ADMIN boleh mengubah waktu mula dan tamat selepas setup. Tempoh slot kekal 30 minit dan hari operasi kekal setiap hari. Tiada tetapan waktu rehat khas.

## 5.4 Database setup dan health check

Sistem perlu:

- Mencipta atau mengesahkan semua helaian database.
- Menyemak nama dan susunan medan penting.
- Menyemak akses Google Drive.
- Mengesahkan profil sekolah.
- Mengesahkan akaun ADMIN pertama.
- **[v1.3]** Mengesahkan trigger backup dipasang tepat sekali dan Script Properties yang diperlukan wujud.
- Menjalankan health check.
- Memaparkan status setup berjaya atau ralat yang boleh difahami.

Sediakan perlindungan supaya setup tidak mencipta helaian pendua apabila proses diulang selepas ralat separa.

# 6. PROFIL SEKOLAH DAN TETAPAN

Maklumat sekolah dipaparkan secara dinamik pada:

- Halaman login.
- Halaman pendaftaran.
- Header sistem.
- Dashboard USER.
- Dashboard ADMIN.
- Emel notifikasi.
- Laporan PDF.
- Laporan Excel.
- Rekod tempahan yang dicetak.

Jangan hardcode nama sekolah atau logo sekolah dalam frontend.

Semua ADMIN boleh melihat profil sekolah. Hak mengubah profil sekolah memerlukan kebenaran khas `MANAGE_SCHOOL_PROFILE`.

- ADMIN yang mempunyai kebenaran tersebut boleh mengubah profil sekolah.
- Kebenaran boleh diberikan atau ditarik balik melalui pengurusan pengguna oleh ADMIN.
- Perubahan profil sekolah direkodkan dalam Audit Log.

Nama sistem kekal `SMART ROOM BOOKING`.

# 7. PENGURUSAN BILIK

ADMIN boleh menambah bilik tanpa had tetap, mengedit, mengaktifkan dan menyahaktifkan bilik.

Medan bilik:

- Nama bilik — wajib.
- Lokasi.
- Kapasiti.
- Kemudahan — pilihan berbilang.
- Gambar bilik — pilihan.
- Status aktif/tidak aktif.

Contoh kemudahan:

- LCD.
- Projektor.
- Komputer.
- Papan putih.
- Penghawa dingin.
- Sistem audio.

Gambar bilik disimpan dalam Google Drive. Simpan ID fail dan metadata berkaitan dalam database.

**[v1.3]** Gambar bilik tidak dipaparkan melalui pautan Drive awam. Backend mengambil fail dan menghantarnya kepada frontend dalam bentuk yang selamat (contoh: data terenkod base64 dengan had saiz). Kaedah ini perlu disahkan semasa pembinaan.

Bilik yang dinyahaktifkan tidak boleh menerima tempahan baharu. Sejarah tempahan bilik mesti dikekalkan.

Untuk pemasangan asal SMK Mengkarak, bilik permulaan ialah:

- Bilik Seminar.
- Bilik Teori PPKI.

Sekolah lain boleh menukar senarai bilik mengikut keperluan masing-masing.

# 8. PERATURAN TEMPAHAN

## 8.1 Waktu dan slot

- Tempoh setiap slot ialah 30 minit.
- Waktu mula dan tamat operasi boleh diubah oleh ADMIN.
- Nilai lalai ialah 07:30 hingga 18:00.
- Operasi setiap hari.
- Slot dijana secara dinamik berdasarkan waktu mula dan tamat.
- Tiada waktu rehat khas.
- Tempahan yang merentasi tengah malam tidak dibenarkan.

Contoh slot bagi waktu operasi lalai:

07:30–08:00, 08:00–08:30, 08:30–09:00 dan seterusnya sehingga 17:30–18:00.

## 8.2 Pemilihan slot

Pengguna boleh:

- Memilih bilik.
- Memilih tarikh.
- Melihat slot tersedia.
- Memilih satu slot atau beberapa slot 30 minit yang berturutan.
- Membuat satu tempahan yang merangkumi keseluruhan julat masa tersebut.

Contoh: pengguna memilih slot berturutan 09:00 hingga 11:00. Sistem menyimpan satu rekod tempahan dengan masa mula 09:00 dan masa tamat 11:00.

Jangan benarkan pilihan slot yang tidak berturutan dalam satu tempahan.

## 8.3 Had tarikh

- Tiada had maksimum tempahan awal.
- Tarikh lampau tidak dibenarkan.
- Tempahan merentasi tengah malam tidak dibenarkan.

## 8.4 Maklumat borang tempahan

Medan wajib:

- Nama pemohon — diambil secara automatik daripada profil pengguna.
- Nama program/aktiviti.
- Tujuan penggunaan.
- Bilik.
- Tarikh.
- Masa mula.
- Masa tamat.

Jangan tambah medan bilangan peserta atau catatan tambahan.

## 8.5 Pengesahan automatik

Tempahan adalah **AUTO-CONFIRM** jika slot masih kosong dan semua validasi berjaya.

Tiada kelulusan ADMIN diperlukan untuk tempahan biasa.

Status tempahan:

- `CONFIRMED`
- `CANCELLED`

Jangan gunakan status `CANCELLATION_PENDING` kerana pembatalan oleh USER adalah serta-merta.

## 8.6 Semakan pertindihan

Semua semakan konflik wajib dilakukan di backend sebelum rekod disimpan.

Gunakan `LockService` dan proses yang selamat untuk mengelakkan dua pengguna menempah slot sama pada masa hampir serentak.

Aliran minimum:

1. Terima permintaan tempahan.
2. Sahkan sesi dan role.
3. Sahkan bilik aktif, tarikh, masa dan medan wajib.
4. Dapatkan lock.
5. Baca semula rekod tempahan dan sekatan terkini.
6. Semak konflik.
7. Simpan tempahan jika tiada konflik.
8. Lepaskan lock.
9. Hantar notifikasi dan rekod audit.

Jangan bergantung pada semakan frontend sahaja.

# 9. PEMBATALAN TEMPAHAN

USER boleh membatalkan tempahan sendiri secara terus tanpa kelulusan ADMIN.

Peraturan:

- Pembatalan dibenarkan sebelum waktu mula tempahan.
- Selepas waktu tempahan bermula, USER tidak boleh membatalkannya.
- Pengguna perlu mengesahkan tindakan pembatalan.
- Status bertukar kepada `CANCELLED`.
- Slot terus dibuka semula.
- Rekod asal tidak dipadam.
- Notifikasi dalam sistem dan emel dihantar kepada pengguna serta ADMIN.
- Tindakan direkodkan dalam Audit Log.

ADMIN boleh membatalkan mana-mana tempahan. Jika ADMIN membatalkan, sebab atau maklumat tindakan perlu direkodkan dan notifikasi dihantar kepada pemohon.

# 10. TEMPAHAN OLEH ADMIN

ADMIN boleh:

- Membuat tempahan bagi pihak USER.
- Mengedit tempahan.
- Membatalkan tempahan.
- Melihat semua tempahan.

Apabila ADMIN membuat tempahan bagi pihak USER, rekod mesti membezakan:

- Pemohon/pemilik tempahan.
- ADMIN yang melaksanakan tempahan.

Semua perubahan perlu disahkan di backend dan disemak semula untuk konflik slot.

# 11. SEKATAN BILIK DAN SLOT

ADMIN boleh menyekat:

- Satu slot.
- Beberapa slot berturutan.
- Seluruh bilik untuk satu hari.
- Seluruh bilik untuk beberapa hari.
- Julat masa tertentu pada satu atau beberapa tarikh.

Sebab sekatan adalah wajib.

Jika sekatan bertindih dengan tempahan `CONFIRMED`:

- **[v1.3]** Sistem memaparkan senarai semua tempahan `CONFIRMED` yang bertindih, lengkap dengan nama pemohon, bilik, tarikh dan masa.
- Jangan padam atau batalkan tempahan secara automatik.
- **[v1.3]** ADMIN memasukkan sebab sekatan (wajib) sekali sahaja, kemudian memilih sama ada:
  - Batal semua tempahan bertindih, atau
  - Batal tempahan tertentu sahaja. Tempahan yang tinggal mesti diselesaikan sebelum sekatan boleh disimpan.
- **[v1.3]** Setiap tempahan yang dibatalkan melalui aliran ini menggunakan peraturan pembatalan ADMIN (Seksyen 9): sebab direkodkan, notifikasi dihantar kepada pemohon, dan tindakan dicatat dalam Audit Log.
- **[v1.3]** Sekatan hanya disimpan selepas tiada lagi tempahan `CONFIRMED` yang bertindih. Jika tiada konflik, sekatan disimpan terus.
- **[v1.3]** Sekatan dan semua pembatalan berkaitan dilakukan dalam satu proses backend yang menggunakan `LockService`, supaya tiada tempahan baharu diterima antara semakan dan simpan.

Sekatan yang telah disimpan mesti menghalang tempahan baharu pada masa berkenaan.

# 12. PAPARAN TEMPAHAN USER

Menu `TEMPAHAN SAYA` menggunakan paparan kad.

Setiap kad menunjukkan:

- Nama program/aktiviti.
- Nama bilik.
- Tarikh.
- Masa mula dan tamat.
- Status tempahan.
- Butang lihat butiran.
- Butang batalkan tempahan jika masih dibenarkan.

Susun tempahan akan datang dahulu. Pengguna boleh melihat rekod tempahan terdahulu.

# 13. PAPARAN KALENDAR DAN GRID

Paparan utama tempahan menggunakan gabungan **Kalendar + Grid Jadual**.

## 13.1 Pemilihan tarikh

Sediakan kedua-dua cara:

- Kalendar bulanan.
- Pilihan tarikh horizontal untuk tarikh berdekatan.

Pengguna boleh menggunakan salah satu cara tersebut.

## 13.2 Paparan mengikut peranti

**Smartphone**
- Kalendar ringkas atau tarikh horizontal.
- Pilihan bilik dalam bentuk kad atau pilihan yang jelas.
- Grid slot yang mudah disentuh.
- Susun slot dalam 2 atau 3 kolum mengikut lebar skrin.
- Paparkan butiran pilihan dan tindakan tempahan dengan jelas.
- Utamakan navigasi mudah dan elakkan jadual terlalu lebar.

**Tablet**
- Kalendar dan grid yang lebih luas.
- Boleh menunjukkan lebih banyak slot pada satu paparan.

**Desktop**
- Kalendar dan grid boleh dipaparkan serentak.
- Boleh menunjukkan lebih banyak bilik dan slot.

Gunakan responsive/adaptive UI. Jangan sekadar mengecilkan paparan desktop untuk telefon.

## 13.3 Status slot

Status mesti menggunakan warna bersama label teks dan ikon. Jangan bergantung pada warna sahaja.

- Hijau + ikon + `Tersedia`.
- Merah + ikon + `Ditempah`.
- Kuning + ikon + `Disekat`.
- Biru + ikon + `Dipilih`.

Status pembatalan tidak perlu dipaparkan sebagai pending kerana pembatalan USER adalah serta-merta.

Slot yang ditempah atau disekat tidak boleh dipilih.

# 14. NOTIFIKASI DALAM SISTEM DAN EMEL

Gunakan kedua-dua:

1. In-App Notification.
2. Email Notification.

Alamat emel diperlukan semasa pendaftaran dan mesti disahkan sebelum akaun aktif **[v1.3]**.

## 14.1 Peristiwa notifikasi

Hantar notifikasi apabila:

- Tempahan berjaya.
- Tempahan dibatalkan oleh USER.
- Tempahan dibatalkan atau diubah oleh ADMIN.
- Maklumat tempahan berubah.
- Akaun atau perkara penting berkaitan pengguna berubah jika sesuai.
- Reset kata laluan diminta.
- **[v1.3]** Pautan pengesahan emel dihantar (pendaftaran, tukar emel, atau hantar semula).
- **[v1.3]** Jemputan akaun dihantar oleh ADMIN.

Untuk pembatalan oleh USER, maklumkan pemohon dan ADMIN.

## 14.2 In-App Notification

Sediakan:

- Ikon loceng.
- Bilangan notifikasi belum dibaca.
- Senarai notifikasi.
- Tarikh dan masa.
- Status dibaca/belum dibaca.
- Sejarah notifikasi.

## 14.3 Email Notification

Gunakan `MailApp` atau `GmailApp` dalam Apps Script.

Emel perlu:

- Menggunakan nama sistem SMART ROOM BOOKING.
- Memaparkan nama sekolah dan logo jika sesuai.
- Mengandungi maklumat transaksi yang jelas.
- Menggunakan bahasa yang profesional dan ringkas.
- Menghantar kepada alamat emel pengguna yang berkaitan.
- Menghantar kepada ADMIN bagi peristiwa pentadbiran yang berkaitan.

Sediakan rekod status penghantaran emel, contohnya `SENT` atau `FAILED`, dan mesej ralat yang sesuai untuk troubleshooting.

Jika penghantaran emel gagal, rekod in-app tetap mesti disimpan. Kegagalan emel tidak boleh membatalkan tempahan yang telah berjaya disimpan.

Ambil kira kuota penghantaran emel Google Apps Script. Sediakan pengendalian ralat dan jangan membuat gelung penghantaran tanpa had.

**[v1.3]** Pautan pengesahan dan jemputan mempunyai keutamaan tertinggi dalam kuota emel. Notifikasi pembatalan kepada ADMIN boleh digabungkan (satu emel ringkasan) jika kuota menjadi kritikal.

# 15. DASHBOARD ADMIN

Dashboard ADMIN mesti ringkas dan menggabungkan statistik asas dengan senarai tempahan terkini.

## Statistik ringkas

Contoh kad statistik:

- Tempahan hari ini.
- Jumlah bilik aktif.
- Tempahan akan datang.
- Jumlah tempahan bulan ini atau statistik ringkas lain yang benar-benar berguna.

Jangan paparkan statistik pembatalan tertangguh kerana tiada proses kelulusan pembatalan.

## Senarai tempahan terkini

Paparkan maklumat ringkas:

- Nama program.
- Bilik.
- Tarikh dan masa.
- Pemohon.
- Status.

Sediakan tindakan pantas yang sesuai untuk ADMIN. Elakkan dashboard yang terlalu padat atau terlalu banyak graf.

# 16. LAPORAN RINGKAS

Modul laporan mesti mudah digunakan dan tidak terlalu kompleks.

Sediakan:

- Laporan harian.
- Laporan mingguan.
- Laporan bulanan.
- Tapisan tarikh.
- Tapisan bilik.
- Tapisan status.
- Eksport PDF.
- Eksport Excel (XLSX).

Maklumat laporan:

- Tarikh.
- Nama bilik.
- Nama program/aktiviti.
- Nama pemohon.
- Masa mula dan tamat.
- Status tempahan.

Paparkan identiti sekolah dan nama sistem pada laporan. Tidak perlu graf, analisis kadar penggunaan atau dashboard analitik kompleks.

# 17. AUDIT LOG

Sediakan modul Audit Log untuk merekodkan aktiviti penting.

Contoh aktiviti:

- Login pentadbiran yang relevan.
- Tambah/edit/nyahaktif bilik.
- Tambah/edit/batal tempahan.
- Tempahan bagi pihak pengguna.
- Sekatan slot/bilik.
- Aktif/nyahaktif/gantung pengguna.
- **[v1.3]** Cipta akaun USER oleh ADMIN dan pengesahan emel.
- Perubahan role.
- Perubahan profil sekolah.
- **[v1.3]** Perubahan tetapan `ALLOWED_EMAIL_DOMAINS`.
- Backup dan restore.
- Perubahan tetapan penting.

Setiap rekod sekurang-kurangnya mempunyai:

- Tarikh dan masa.
- ID/nama pelaku.
- Jenis tindakan.
- Jenis rekod yang terlibat.
- ID rekod berkaitan jika ada.
- Ringkasan perubahan.

Audit Log boleh dilihat oleh ADMIN. Jangan sediakan fungsi padam Audit Log melalui dashboard biasa.

# 18. BACKUP DAN RESTORE

## 18.1 Backup automatik

- Jalankan backup automatik setiap hari pada 12:00 tengah malam.
- Simpan backup dalam Google Drive sekolah.
- Kekalkan 30 backup harian terkini.
- Padam backup lama yang melebihi tempoh simpanan 30 hari mengikut dasar yang ditetapkan.
- Rekod kejayaan atau kegagalan backup.
- Pastikan trigger dipasang sekali sahaja dan tidak menghasilkan trigger pendua.

Backup perlu meliputi data penting sistem. Gunakan salinan Google Sheets yang konsisten dan pastikan fail backup dinamakan dengan tarikh/masa.

## 18.2 Restore

Semua ADMIN boleh melakukan restore.

Aliran:

1. ADMIN membuka modul Backup & Restore.
2. Sistem memaparkan senarai backup mengikut tarikh dan masa.
3. ADMIN memilih backup yang mahu dipulihkan.
4. Sistem memaparkan maklumat backup dan amaran bahawa data semasa akan digantikan.
5. ADMIN mengesahkan tindakan dengan pengesahan semula kata laluan.
6. Sistem membuat backup keadaan semasa sebelum restore.
7. Sistem menjalankan restore dan mengesahkan hasilnya.
8. Sistem merekodkan tindakan dalam Audit Log.

Jangan restore secara automatik tanpa pilihan dan pengesahan ADMIN.

**[v1.3] Kaedah restore:** Restore menulis semula kandungan helaian data ke dalam **spreadsheet yang sama**. ID fail kekal, jadi `SETTINGS`, Script Properties, trigger dan pautan Drive tidak berubah.

- Helaian sistem dikosongkan dan diisi semula daripada fail backup, mengikut susunan medan dalam Seksyen 20.
- Backup keadaan semasa (langkah 6) dibuat sebelum sebarang tulis berlaku. Jika restore gagal di tengah jalan, sistem mesti boleh memulihkan semula daripada backup pra-restore tersebut.
- Restore dijalankan di bawah `LockService`. Semua pengguna dihalang daripada menulis ke sistem sepanjang proses.
- Jika data terlalu besar untuk dihabiskan dalam satu had masa eksekusi Apps Script, proses mesti dipecahkan mengikut helaian dan disahkan semula sebelum tamat.

# 19. NAVIGASI DAN REKA BENTUK UI

Reka bentuk mesti:

- Premium.
- Minimalis.
- Profesional.
- Mobile-first.
- Responsive untuk smartphone, tablet dan desktop.
- Mudah digunakan oleh guru, staf dan AKP.
- Tidak terlalu sarat.
- Menggunakan label yang jelas dan konsisten.
- Menyediakan loading, empty state, success state dan error state.
- Menyediakan pengesahan sebelum tindakan kritikal.
- Mempunyai aksesibiliti yang munasabah: kontras, saiz teks dan sasaran sentuhan.

## 19.1 Tema warna

Gunakan palet:

- Forest Graphite: `#203A32` — warna utama.
- White: `#FFFFFF` — latar dan ruang neutral.
- Acid Mint: `#B9F36B` — aksen.

Nisbah visual sasaran:

- 60% Forest Graphite.
- 30% White.
- 10% Acid Mint.

**[v1.3]** Acid Mint tidak boleh digunakan sebagai warna teks di atas latar putih kerana kontrasnya rendah. Gunakan Forest Graphite untuk teks, dan Acid Mint hanya untuk latar aksen atau ikon bersama label.

Pastikan teks kekal jelas dan mempunyai kontras yang baik. Warna status slot boleh menggunakan warna status yang ditetapkan dalam Seksyen 13.

Sediakan Light Mode dan Dark Mode jika tidak menjejaskan kejelasan penggunaan. Kekalkan identiti warna utama.

## 19.2 Navigasi USER

Bottom Navigation:

- Home.
- Tempah.
- Tempahan.
- Profil.

## 19.3 Navigasi ADMIN

Bottom Navigation pada telefon:

- Dashboard.
- Tempahan.
- Bilik.
- Pengguna.
- Lain-lain.

Menu `Lain-lain` mengandungi:

- Sekatan Slot.
- Laporan.
- Notifikasi.
- Audit Log.
- Backup & Restore.
- Tetapan.
- Logout.

Pada tablet dan desktop, navigasi boleh disesuaikan sebagai sidebar atau top navigation yang sesuai.

# 20. CADANGAN STRUKTUR GOOGLE SHEETS

Gunakan helaian berikut. Anda boleh mencadangkan medan tambahan yang benar-benar diperlukan untuk keselamatan atau integriti data, tetapi jangan buang medan/fungsi wajib.

## 20.1 `SCHOOL_PROFILE`

`SchoolID, SchoolName, SchoolLogoFileId, SchoolAddress, District, State, SchoolPhone, SchoolEmail, SchoolMotto, SystemName, UpdatedAt, UpdatedBy`

`SystemName` mesti kekal `SMART ROOM BOOKING`.

## 20.2 `USERS`

`UserID, FullName, Phone, Email, EmailVerifiedAt, PasswordHash, PasswordSalt, Role, AccountStatus, ManageSchoolProfile, CreatedAt, UpdatedAt, LastLogin, CreatedByUserID`

**[v1.3]** Tambahan:
- `EmailVerifiedAt` — tarikh emel disahkan. Kosong bermaksud belum disahkan.
- `CreatedByUserID` — diisi jika akaun dicipta oleh ADMIN; kosong jika pendaftaran awam.
- `AccountStatus` boleh bernilai `PENDING_VERIFICATION`, `ACTIVE`, `INACTIVE` atau `SUSPENDED`.
- Email wajib unik (tidak sensitif huruf besar/kecil).

Pastikan `Phone` disimpan sebagai teks.

**[v1.3]** `PasswordHash` menyimpan algoritma dan bilangan iterasi bersama hash (Seksyen 21). `PasswordSalt` menyimpan salt rawak dalam bentuk base64.

## 20.3 `ROOMS`

`RoomID, RoomName, Location, Capacity, Facilities, ImageFileId, Status, CreatedAt, UpdatedAt`

## 20.4 `BOOKINGS`

`BookingID, ApplicantUserID, ApplicantNameSnapshot, RoomID, BookingDate, StartTime, EndTime, ProgramName, Purpose, Status, CreatedByUserID, CreatedAt, UpdatedAt, CancelledByUserID, CancelledAt`

Bezakan pemohon tempahan dan pelaku yang mencipta tempahan. Jika ADMIN membuat tempahan bagi pihak USER, kedua-dua identiti mesti disimpan.

## 20.5 `BLOCKED_SLOTS`

`BlockID, RoomID, StartDateTime, EndDateTime, Reason, CreatedByUserID, CreatedAt, Status`

Sokong sekatan satu slot, beberapa slot, satu hari dan beberapa hari.

## 20.6 `NOTIFICATIONS`

`NotificationID, UserID, EventType, Title, Message, RelatedRecordID, IsRead, CreatedAt, EmailStatus, EmailSentAt, EmailError`

## 20.7 `AUDIT_LOG`

`AuditID, ActorUserID, ActorName, ActionType, EntityType, EntityID, Description, CreatedAt`

## 20.8 `SETTINGS`

Simpan konfigurasi sistem seperti:

- SetupCompleted.
- OperatingStartTime.
- OperatingEndTime.
- SlotDurationMinutes (sentiasa 30).
- OperatingDays (setiap hari).
- BackupFolderId.
- LastBackupAt.
- SystemVersion.
- **[v1.3]** `ALLOWED_EMAIL_DOMAINS` — senarai domain dipisahkan koma (contoh: `moe-dl.edu.my`). Nilai kosong bermaksud semua domain dibenarkan. Hanya ADMIN dengan `MANAGE_SCHOOL_PROFILE` boleh mengubahnya.
- Konfigurasi lain yang diperlukan.

## 20.9 Penyimpanan token keselamatan

Token keselamatan disimpan dalam helaian `SECURITY_TOKENS` atau storan backend yang sesuai. Dokumentasikan sebabnya dan pastikan akses dikawal.

**[v1.3]** Jenis token:
- `VERIFY` — pengesahan emel pendaftaran atau tukar emel. Sekali guna, tempoh luput 24 jam.
- `INVITE` — jemputan akaun oleh ADMIN. Sekali guna, tempoh luput 72 jam.
- `RESET` — reset kata laluan. Sekali guna, tempoh luput yang ditetapkan oleh sekolah atau lalai 30 minit.

Simpan hash token, bukan token asal.

Jangan simpan kod setup rahsia dalam helaian yang boleh dibaca oleh pengguna biasa.

# 21. KESELAMATAN DAN INTEGRITI

Keselamatan bukan fungsi pilihan. Laksanakan:

- **[v1.3]** Hash kata laluan menggunakan **PBKDF2-HMAC-SHA256** yang dibina dengan `Utilities.computeHmacSha256Signature`, bersama salt rawak unik bagi setiap pengguna.
  - Bilangan iterasi ditetapkan selepas benchmark dalam Apps Script sebenar, dengan sasaran login di bawah 2 saat. Jangan tetapkan angka tanpa ukuran.
  - Format `PasswordHash`: `pbkdf2_sha256$<iterasi>$<hash>`, supaya parameter boleh dinaikkan kemudian.
  - Jika iterasi akaun lebih rendah daripada nilai semasa, hash dinaik taraf secara automatik selepas login berjaya.
  - Perbandingan hash menggunakan perbandingan masa tetap (constant-time).
  - Tiada pepper buat masa ini (lihat Lampiran A, butir 3).
- Jangan simpan kata laluan plaintext.
- Token sesi yang rawak, mempunyai expiry dan disahkan di backend.
- Semakan role dan status akaun di setiap fungsi backend yang sensitif.
- Perlindungan daripada akses IDOR: pengguna hanya boleh mengakses rekod yang dibenarkan.
- Validasi semua input di backend.
- Pencegahan XSS dengan output escaping.
- Perlindungan terhadap manipulasi role melalui frontend.
- Kod setup one-time dan backend-only.
- Token reset kata laluan sekali guna dan mempunyai expiry.
- **[v1.3]** Token pengesahan emel dan jemputan sekali guna dan mempunyai expiry.
- Rate limiting atau kawalan cubaan untuk login, setup, reset password, pendaftaran dan hantar semula pengesahan.
- `LockService` untuk operasi tempahan dan operasi kritikal yang memerlukan konsistensi.
- Pengendalian ralat tanpa mendedahkan rahsia atau stack trace sensitif kepada pengguna.
- Audit Log bagi tindakan pentadbiran penting.
- Semakan status akaun sebelum setiap tindakan.
- Perlindungan supaya fail Google Drive tidak dibuka kepada umum tanpa keperluan.
- **[v1.3]** Pendaftaran awam tidak boleh digunakan untuk mengesahkan sama ada emel wujud dalam sistem (mesej generik).

Jangan dakwa sistem selamat hanya kerana butang atau halaman disembunyikan. Semua kawalan akses mesti dibuat di backend.

# 22. PENGENDALIAN RALAT DAN KETAHANAN SISTEM

Sediakan mesej yang mudah difahami untuk:

- Login gagal.
- Akaun tidak aktif.
- **[v1.3]** Akaun belum disahkan (emel belum diklik).
- **[v1.3]** Domain emel tidak dibenarkan oleh sekolah.
- **[v1.3]** Pautan pengesahan atau jemputan tidak sah, telah digunakan, atau telah tamat tempoh.
- Sesi tamat.
- Slot sudah ditempah oleh pengguna lain.
- Bilik tidak aktif.
- Slot disekat.
- Tarikh lampau.
- Masa tidak sah.
- Konflik tempahan.
- Email gagal dihantar.
- Backup gagal.
- Restore gagal.
- Setup belum lengkap.
- Kod setup tidak sah atau telah digunakan.

Jangan paparkan mesej teknikal dalaman kepada pengguna biasa. Simpan butiran ralat teknikal dalam log yang sesuai untuk troubleshooting.

# 23. FASA PEMBANGUNAN

Bangunkan secara berperingkat. Jangan hasilkan keseluruhan sistem dalam satu jawapan tanpa struktur.

## Fasa 1 — Analisis dan seni bina

- Semak spesifikasi.
- Bentangkan aliran sistem.
- Bentangkan struktur fail.
- Bentangkan struktur database.
- Kenal pasti risiko dan dependency.
- Senaraikan perkara yang perlu disahkan.

## Fasa 2 — Database dan First-Time Setup

- Setup Google Sheets.
- Setup folder Google Drive.
- Profil sekolah.
- Kod setup rahsia.
- Penciptaan ADMIN pertama.
- Health check.

## Fasa 3 — Authentication dan pengguna

- Login.
- Signup USER dengan pengesahan emel **[v1.3]**.
- Cipta akaun USER oleh ADMIN **[v1.3]**.
- Session management.
- Reset password melalui emel.
- Profil pengguna.
- Pengurusan pengguna ADMIN.

## Fasa 4 — Pengurusan bilik dan tempahan

- CRUD bilik.
- Kalendar dan grid.
- Semakan slot.
- Auto-confirm booking.
- Tempahan beberapa slot berturutan.
- Pembatalan.
- Tempahan oleh ADMIN.
- Sekatan bilik dan slot.

## Fasa 5 — Notifikasi dan dashboard

- In-app notification.
- Email notification.
- Dashboard USER.
- Dashboard ADMIN.

## Fasa 6 — Laporan, Audit Log dan backup

- Laporan PDF.
- Laporan XLSX.
- Audit Log.
- Backup automatik.
- Restore pilihan ADMIN.

## Fasa 7 — UI/UX dan pengujian

- Smartphone.
- Tablet.
- Desktop.
- Light/Dark mode jika dilaksanakan.
- Ujian keselamatan.
- Ujian konflik tempahan serentak.
- Ujian emel dan kuota.
- Ujian backup/restore.
- Ujian pemasangan salinan sekolah baharu.

# 24. UJIAN PENERIMAAN WAJIB

Sebelum sistem dianggap siap, uji sekurang-kurangnya perkara berikut:

1. Sekolah boleh membuat Make a Copy tanpa bergantung pada database sekolah asal.
2. Sekolah boleh deploy Web App sendiri.
3. First-Time Setup muncul pada pemasangan baharu.
4. Kod setup rahsia hanya membenarkan ADMIN pertama.
5. Kod setup tidak boleh digunakan semula selepas ADMIN pertama diwujudkan.
6. Profil sekolah dipaparkan secara dinamik.
7. Pendaftaran awam hanya menghasilkan USER.
8. Nombor telefon dengan sifar di hadapan kekal betul.
9. **[v1.3]** Login dan reset password berfungsi hanya untuk akaun yang emelnya sudah disahkan.
10. Pengguna tidak boleh mengubah nombor telefon sendiri.
11. Bilik boleh ditambah dan dinyahaktifkan.
12. Slot 30 minit dijana mengikut waktu operasi.
13. Tempahan beberapa slot berturutan berfungsi.
14. Tempahan bertindih ditolak di backend.
15. Dua pengguna yang menempah slot sama serentak tidak menghasilkan dua tempahan berjaya.
16. Tempahan kosong auto-confirm.
17. Tarikh lampau dan tempahan merentasi tengah malam ditolak.
18. Pembatalan USER sebelum waktu mula berjaya dan slot dilepaskan.
19. Pembatalan selepas waktu mula ditolak.
20. ADMIN boleh membuat tempahan bagi pihak USER.
21. Sekatan tidak memadam tempahan sedia ada secara automatik.
22. In-app notification berfungsi.
23. Email dihantar atau kegagalannya direkodkan.
24. Laporan PDF dan XLSX boleh dijana.
25. Audit Log merekodkan tindakan penting.
26. Backup automatik berjalan dan tidak menghasilkan trigger pendua.
27. ADMIN boleh memilih backup dan melakukan restore.
28. Restore membuat backup keadaan semasa terlebih dahulu.
29. Pengguna tidak dibenarkan mengakses fungsi ADMIN melalui manipulasi frontend/API.
30. Sistem boleh digunakan pada smartphone, tablet dan desktop.
31. **[v1.3]** Pendaftaran dengan domain tidak dibenarkan ditolak apabila `ALLOWED_EMAIL_DOMAINS` diisi.
32. **[v1.3]** Pautan pengesahan emel sekali guna dan tamat tempoh ditolak.
33. **[v1.3]** Akaun yang dicipta ADMIN menerima jemputan dan aktif selepas kata laluan ditetapkan.
34. **[v1.3]** Emel duplikasi (berbeza huruf besar/kecil) ditolak.
35. **[v1.3]** Sistem menghalang tindakan yang menyebabkan tiada ADMIN aktif.
36. **[v1.3]** Sekatan yang bertindih dengan tempahan `CONFIRMED` tidak boleh disimpan selagi ada konflik belum diselesaikan. Pembatalan melalui aliran ini menghantar notifikasi dan direkod dalam Audit Log.

# 25. CARA ANDA PERLU BEKERJA DENGAN PENGGUNA

Pengguna mahu berbincang dan mengesahkan spesifikasi sebelum pembinaan sebenar.

Oleh itu:

- Jangan terus membina atau menjana semua kod apabila dokumen ini diberikan.
- Mulakan dengan mengesahkan bahawa anda memahami skop.
- Kenal pasti konflik atau perkara teknikal yang belum diputuskan.
- Tanya satu soalan yang paling penting pada satu masa jika pengesahan diperlukan.
- Jangan ulang soalan yang telah dijawab.
- Jangan mengubah keputusan yang telah dipersetujui tanpa sebab dan pengesahan.
- Apabila pengguna memberi arahan untuk mula membina, hasilkan kod secara berfasa.
- Terangkan fail yang perlu diwujudkan dan lokasi kod.
- Berikan arahan pemasangan, konfigurasi, deployment dan ujian dengan jelas.
- Jangan dakwa sesuatu fungsi telah siap atau diuji jika belum benar-benar dilaksanakan dan diuji.

## Arahan permulaan untuk Gemini atau Claude

Baca dan fahami keseluruhan MASTER PROMPT ini. Kemudian:

1. Ringkaskan seni bina dan skop sistem dalam bahasa yang mudah.
2. Senaraikan keputusan yang telah ditetapkan.
3. Senaraikan hanya konflik atau perkara teknikal yang benar-benar belum jelas.
4. Jangan mula menulis kod dahulu.
5. Tunggu arahan pengguna untuk langkah seterusnya.

---

# LAMPIRAN A — PERKARA BELUM DIPUTUSKAN

Perkara ini ditemui semasa semakan v1.2 dan tidak termasuk dalam perubahan v1.3. Ia perlu diputuskan sebelum pembinaan.

1. ~~**Sekatan bertindih dengan tempahan sedia ada (Seksyen 11).**~~ **Diselesaikan dalam v1.3:** senarai pembatalan pukal dengan sebab wajib dan notifikasi kepada pemohon.
2. ~~**Kaedah restore (Seksyen 18.2).**~~ **Diselesaikan dalam v1.3:** tulis semula kandungan dalam spreadsheet yang sama (ID kekal).
3. ~~**Kaedah hash kata laluan (Seksyen 21).**~~ **Diselesaikan dalam v1.3:** PBKDF2-HMAC-SHA256, iterasi ditetapkan selepas benchmark. **Masih terbuka:** sama ada mahu tambah pepper dalam Script Properties.
4. **Penyimpanan sesi di frontend.** Dokumen melarang localStorage tetapi tidak menetapkan sessionStorage atau cara token dihantar ke backend.
5. **Slot pada hari ini yang masa mulanya sudah lepas.** Boleh ditempah atau tidak?
6. **Kod setup.** Pilih satu perkataan: "dinyahaktifkan" atau "dipadam" (v1.3 memilih "dipadam").
7. **Kuota emel.** Had harian MailApp berbeza mengikut jenis akaun. Semak had semasa sebelum anggar kapasiti.
8. **Tempoh luput reset kata laluan.** Seksyen 20.9 mencadangkan 30 minit sebagai lalai. Sekolah boleh tukar?

---

**TAMAT MASTER PROMPT — SMART ROOM BOOKING v1.3**
