# Rencana Pembangunan Aplikasi Web MathSmart (LMS Matematika Kelas III SD)

Dokumen ini menjadi panduan arsitektur dan tahapan kerja sesuai `SPEC.md`.

---

## 1. Daftar File Proyek

### Root & Dokumentasi
- `SPEC.md` — Spesifikasi utama (sumber kebenaran).
- `RENCANA.md` — Rencana teknis, skema sheet, halaman per role, model hak akses, alur login.
- `CATATAN_ASUMSI.md` — Asumsi `[GANTI]` dan catatan temuan dokumen sumber.
- `PROGRES.md` — Ringkasan hasil uji dan status tiap fase.
- `README.md` — Panduan instalasi, `clasp`, `setupDatabase()`, perizinan, deploy Web App, daftar akun demo.
- `appsscript.json` — Konfigurasi Web App GAS (V8, `Asia/Jakarta`, `USER_DEPLOYING`, `ANYONE_ANONYMOUS`, OAuth scopes).
- `.gitignore` — Mengecualikan `.clasprc.json`, token, file sementara, `node_modules/`.

### Kode Server & Antarmuka GAS (`src/`)
Catatan: `clasp` mendorong seluruh isi `src/` ke Google Apps Script secara flat (tanpa subfolder jika ingin `HtmlService.createTemplateFromFile` sederhana).

**Server (`.gs`):**
- `src/Code.gs` — `doGet()`, `include()`, router API tunggal `apiCall(action, payload, token)` plus endpoint yang dipanggil klien via `google.script.run`.
- `src/Db.gs` — Helper akses Google Spreadsheet (baca batch `getValues`, cache `CacheService`, tulis ber-kunci `LockService`, CRUD generik berdasarkan `id`, helper tanggal ISO Asia/Jakarta, sanitasi HTML/URL).
- `src/Auth.gs` — Hashing SHA-256 + salt acak, login/logout, manajemen token sesi (`CacheService` + sheet `Sesi`), verifikasi sesi, role, dan izin guru per aksi/cakupan.
- `src/SeedData.gs` — Data awal hasil konversi persis dari 5 file Word (`Bab`, `Materi`, `Soal`, `Ujian` evaluasi bab + kerangka UTS/UAS, rubrik). Dihasilkan oleh `tools/build_seed.py`.
- `src/Setup.gs` — `setupDatabase()` idempoten: membuat Spreadsheet (atau memakai Spreadsheet aktif/properti), seluruh sheet beserta header, folder Google Drive (`MathSmart_Assets` & subfolder), akun demo (`admin`, `guru1`–`guru6`, `siswa1`–`siswa5`), `Kelas` (`3A`, `3B`), `AnggotaKelas`, `HakGuru`, `Lencana`, `Pengumuman`, dan memanggil seed konten dari `SeedData.gs`.
- `src/Admin.gs` — API khusus Admin: manajemen akun (CRUD, impor massal CSV, reset password, aktif/nonaktif), manajemen kelas & anggota, manajemen `HakGuru`, edit identitas bab, pengaturan sistem, log aktivitas, ekspor/cadangan JSON/CSV.
- `src/Guru.gs` — API Guru & Admin: CRUD Materi (+ upload gambar/PDF ke Drive), CRUD Tugas & penilaian pengumpulan, manajemen bank soal & gambar soal/opsi, susun Ujian (`latihan`, `evaluasi_bab`, `uts`, `uas`), layar koreksi manual (uraian singkat + saran skor otomatis, essay + rubrik), rekap nilai, pemantauan siswa, pengumuman, kelola siswa kelasnya.
- `src/Ujian.gs` — Mesin Ujian terpadu: mulai percobaan (validasi waktu buka/tutup, maks percobaan, acak soal/pilihan per siswa), simpan jawaban otomatis, hitung sisa waktu di server, kirim ujian dengan `LockService` (cegah kirim ganda), koreksi otomatis PG, transisi status (`berjalan` -> `menunggu_koreksi` / `selesai`), hitung poin/level/lencana saat selesai.
- `src/Siswa.gs` — API Siswa: dashboard pribadi, progres materi (tandai selesai), daftar & kirim tugas, daftar ujian tersedia, riwayat nilai pribadi, leaderboard positif, profil & ganti password.

**Antarmuka (`src/*.html`):**
- `src/Index.html` — Shell SPA responsif: layout login, layout Siswa (ceria, kartu besar, bottom nav HP), layout Guru/Admin (sidebar profesional), container toast, modal konfirmasi, loading overlay.
- `src/Style.html` — CSS lengkap (variabel tema ceria Siswa & tema profesional Guru/Admin, `prefers-reduced-motion`, komponen khusus: tabel nilai tempat, susun pendek monospace, turus kelompok lima dinamis, responsive grid).
- `src/SvgAssets.html` — Kumpulan ikon & ilustrasi SVG orisinal (maskot "M smart/Cerdas" burung hantu/bintang geometri, piala, medali, bintang, lencana, ilustrasi bab).
- `src/PartialAuth.html` — Halaman Login & Profil/Ganti Password.
- `src/PartialSiswa.html` — Halaman Siswa: Dashboard, Daftar Bab & Materi, Detail Materi, Tugas, Daftar Ujian & Kerjakan Ujian (timer, navigasi soal, autosave, konfirmasi), Pembahasan & Hasil, Nilai & Lencana & Leaderboard, Pengumuman.
- `src/PartialGuru.html` — Halaman Guru/Admin bersama: Dashboard ringkas, Kelola Materi, Kelola Tugas & Nilai Tugas, Kelola Bank Soal & Susun Ujian, Koreksi Manual (split view), Rekap Nilai & Ekspor/Cetak, Pemantauan Siswa, Pengumuman.
- `src/PartialAdmin.html` — Halaman khusus Admin: Manajemen Akun & Impor Massal, Pengaturan Hak Akses 6 Guru (`HakGuru`), Manajemen Kelas & Anggota, Identitas Bab & Pengaturan Sistem, Log Aktivitas & Cadangan Data.
- `src/Script.html` — Wrapper `google.script.run` berbasis Promise (`gasCall`), state manajemen klien, router hash/view, renderer komponen khusus (turus, susun pendek, tabel), validator & toast/modal, handler halaman Login/Siswa/Guru/Admin/Ujian.

### Perkakas & Uji Lokal
- `tools/build_seed.py` — Mengekstrak 5 file `.docx` di `sumber/` secara persis menjadi `src/SeedData.gs`.
- `tools/verify_seed.py` — Memverifikasi integritas `src/SeedData.gs` terhadap 5 `.docx` (15 PG × 2 = 30, 5 isian_singkat × 4 = 20, 5 essay × 10 = 50, total 100 per bab, kunci jawaban sama persis).
- `dev/gas-mock.js` — Tiruan GAS in-memory di Node.js (`SpreadsheetApp`, `CacheService`, `LockService`, `PropertiesService`, `Utilities`, `DriveApp`, `HtmlService`, `Session`).
- `dev/server.js` — Server HTTP lokal (Node.js built-in `http`) yang merender `Index.html` beserta `include()`, mengekspos shim `google.script.run`, dan menyajikan aplikasi di browser lokal.
- `dev/tests.js` — Suite uji otomatis (unit & integrasi: setupDatabase, auth/hashing, isolasi data siswa, cakupan/izin 6 akun guru, penilaian PG + manual, konkurensi submit ujian paralel, kebocoran kunci jawaban).

---

## 2. Skema Spreadsheet (`setupDatabase()`)

Semua sheet memiliki kolom standar di awal: `id | dibuat_pada | diubah_pada`.

1. **`Pengguna`**: `id, dibuat_pada, diubah_pada, username, password_hash, salt, nama, role, aktif, foto_url, poin, level`
2. **`HakGuru`**: `id, dibuat_pada, diubah_pada, guru_id, kelas_ids, bab_ids, izin_json`
3. **`Kelas`**: `id, dibuat_pada, diubah_pada, nama_kelas, deskripsi`
4. **`AnggotaKelas`**: `id, dibuat_pada, diubah_pada, kelas_id, siswa_id`
5. **`Bab`**: `id, dibuat_pada, diubah_pada, no, judul, identitas_json, tujuan_json`
6. **`Materi`**: `id, dibuat_pada, diubah_pada, bab_no, kelas_id, urutan, judul, deskripsi, isi_html, gambar_url, video_url, pdf_url, tgl_publikasi, status`
7. **`Tugas`**: `id, dibuat_pada, diubah_pada, kelas_id, bab_no, judul, instruksi, tenggat, skor_maks, izinkan_file, status, dibuat_oleh`
8. **`Pengumpulan`**: `id, dibuat_pada, diubah_pada, tugas_id, siswa_id, jawaban, link_file, waktu_kirim, nilai, komentar, dinilai_oleh`
9. **`Ujian`**: `id, dibuat_pada, diubah_pada, kategori, bab_no, kelas_id, judul, durasi_menit, acak_soal, acak_pilihan, buka, tutup, maks_percobaan, tampilkan_pembahasan, status, dibuat_oleh`
10. **`Soal`**: `id, dibuat_pada, diubah_pada, bab_no, jenis, urutan, teks, gambar_url, opsi_a, gambar_a, opsi_b, gambar_b, opsi_c, gambar_c, opsi_d, gambar_d, kunci, bobot, pembahasan, rubrik_json`
11. **`SoalUjian`**: `id, dibuat_pada, diubah_pada, ujian_id, soal_id, urutan`
12. **`Percobaan`**: `id, dibuat_pada, diubah_pada, ujian_id, siswa_id, mulai, selesai, urutan_json, opsi_order_json, skor_otomatis, skor_manual, nilai_akhir, status`
13. **`Jawaban`**: `id, dibuat_pada, diubah_pada, percobaan_id, soal_id, jawaban, benar, skor, komentar_guru`
14. **`ProgresMateri`**: `id, dibuat_pada, diubah_pada, siswa_id, materi_id, selesai, tanggal`
15. **`Lencana`**: `id, dibuat_pada, diubah_pada, kode, nama, deskripsi, ikon, syarat_json`
16. **`LencanaSiswa`**: `id, dibuat_pada, diubah_pada, siswa_id, lencana_id, diperoleh_pada`
17. **`Pengumuman`**: `id, dibuat_pada, diubah_pada, kelas_id, judul, isi, penulis_id, tgl_publikasi, penting`
18. **`Sesi`**: `id, dibuat_pada, diubah_pada, token, user_id, role, kadaluarsa`
19. **`Pengaturan`**: `id, dibuat_pada, diubah_pada, kunci, nilai`
20. **`Log`**: `id, dibuat_pada, diubah_pada, user_id, username, role, aksi, target, detail`

---

## 3. Halaman per Role

### Siswa (Tema Ceria, Kartu Besar, Bottom Nav di HP)
1. **Beranda (`dashboard`)** — Sapaan maskot, progres belajar per bab, poin/level/lencana terbaru, tugas & ujian terdekat, pengumuman terbaru.
2. **Belajar Bab (`materi`)** — Daftar 5 bab + kartu identitas bab + tujuan pembelajaran + materi berurutan (komponen nilai tempat, susun pendek, turus, video YouTube, gambar, PDF, tombol "Tandai Sudah Dipelajari").
3. **Tugas (`tugas`)** — Daftar tugas untuk kelas siswa, status (belum/sudah/dinilai), form kirim jawaban teks & unggah/tautan file, lihat nilai & komentar guru.
4. **Latihan & Ujian (`ujian`)** — Tab Latihan, Evaluasi Bab, UTS, UAS; info durasi & sisa percobaan; layar pengerjaan ujian (timer server, nomor soal, autosave, konfirmasi kirim); halaman hasil & pembahasan (jika diizinkan dan ujian sudah selesai).
5. **Nilai & Prestasi (`nilai`)** — Rekap nilai pribadi (tugas, latihan, evaluasi, UTS, UAS), grafik perkembangan pribadi, koleksi lencana, leaderboard positif.
6. **Pengumuman (`pengumuman`)** — Daftar pengumuman kelas dan sekolah.
7. **Profil (`profil`)** — Info akun, kelas, avatar/level, ganti password.

### Guru (Sidebar Profesional — Menu & Tombol Difilter sesuai `HakGuru`)
1. **Dashboard (`dashboard`)** — Ringkasan kelas & bab yang diampu, jumlah perlu koreksi manual, tugas menunggu nilai, siswa butuh perhatian.
2. **Materi (`materi`)** *(izin: `materi`)* — CRUD materi (dibatasi bab & kelas yang diampu), edit identitas Bab (jika diampu), unggah gambar/PDF ke Drive.
3. **Tugas (`tugas`)** *(izin: `tugas`)* — CRUD tugas kelas/bab diampu, daftar pengumpulan (sudah/belum/terlambat), input nilai & komentar.
4. **Bank Soal & Ujian (`ujian`)** *(izin: `latihan` / `evaluasi_bab` / `uts_uas`)* — Kelola soal (termasuk unggah gambar soal/opsi), susun Latihan/Evaluasi/UTS/UAS dari bank soal, atur waktu, acak, maks percobaan, pembahasan.
5. **Koreksi Manual (`koreksi`)** *(izin: `koreksi_manual`)* — Antrean percobaan `menunggu_koreksi`, layar split (kiri: soal + jawaban siswa; kanan: kunci + rubrik + saran skor otomatis untuk isian singkat + input skor & komentar), tombol "Simpan & Lanjut Siswa Berikutnya".
6. **Rekap & Pantau (`rekap`)** *(izin: `rekap_nilai`)* — Matriks nilai per siswa/kelas/bab/kategori, pemantauan progres materi & siswa perlu perhatian, ekspor CSV, cetak laporan PDF.
7. **Siswa Kelas (`siswa_kelas`)** *(izin: `kelola_siswa`)* — Lihat/tambah/keluarkan siswa pada kelas yang diampu.
8. **Pengumuman (`pengumuman`)** *(izin: `pengumuman`)* — CRUD pengumuman untuk kelas yang diampu.
9. **Profil (`profil`)** — Ganti password & profil.

### Admin (Sidebar Profesional — Akses Penuh)
Memiliki seluruh menu Guru tanpa batasan cakupan + menu khusus Admin:
1. **Akun & Impor (`admin_akun`)** — CRUD Admin/Guru/Siswa, impor massal CSV siswa/guru, reset password, aktif/nonaktif akun.
2. **Hak Akses Guru (`admin_hak`)** — Atur matriks `HakGuru` untuk `guru1`–`guru6` (dan guru baru): centang kelas, bab, dan 9 izin fitur.
3. **Kelas & Anggota (`admin_kelas`)** — CRUD kelas dan penetapan siswa ke kelas.
4. **Pengaturan & Log (`admin_sistem`)** — Identitas sekolah, pengaturan UTS/UAS/gamifikasi, log aktivitas, ekspor/cadangan JSON seluruh database.

---

## 4. Model Hak Akses Guru (`HakGuru`)

Setiap akun guru memiliki tepat satu baris di sheet `HakGuru`:
- `kelas_ids`: array ID kelas (contoh `["KLS-3A"]` atau `["KLS-3A","KLS-3B"]`, atau `["*"]` untuk semua).
- `bab_ids`: array nomor bab yang diampu (contoh `[1,2,3]` atau `[1,2,3,4,5]`).
- `izin_json`: objek boolean 9 izin:
  - `materi`: kelola materi pada bab & kelas diampu
  - `tugas`: kelola & nilai tugas pada bab & kelas diampu
  - `latihan`: kelola ujian kategori `latihan` pada bab & kelas diampu
  - `evaluasi_bab`: kelola ujian kategori `evaluasi_bab` pada bab & kelas diampu
  - `uts_uas`: kelola ujian kategori `uts` dan `uas` pada kelas diampu
  - `koreksi_manual`: koreksi jawaban isian singkat & essay pada ujian di kelas/bab diampu
  - `rekap_nilai`: lihat/ekspor rekap nilai & pemantauan siswa di kelas/bab diampu
  - `kelola_siswa`: lihat/kelola anggota siswa pada kelas diampu
  - `pengumuman`: buat/hapus pengumuman pada kelas diampu

**Penegakan ganda:**
1. **UI:** Menu sidebar dan tombol aksi disembunyikan bila izin/cakupan tidak terpenuhi.
2. **Server:** Setiap handler di `Guru.gs` memanggil `requirePermission(session, featureKey, kelasId, babNo)`. Jika tidak memenuhi, server langsung melempar error `403 Akses ditolak` dan mencatat ke sheet `Log`.

---

## 5. Alur Login & Sesi

1. Pengguna membuka URL Web App (`doGet`) -> disajikan `Index.html`.
2. Klien memeriksa `sessionStorage.getItem('mathsmart_token')`. Jika ada, panggil `apiCheckSession(token)` untuk memulihkan sesi; jika tidak valid, tampilkan halaman Login.
3. Pengguna memasukkan `username` dan `password` -> `apiLogin(username, password)`.
4. Server (`Auth.gs`) mencocokkan `username` di `Pengguna`, memeriksa `aktif === true`, menghitung `SHA-256(salt + password)` dan membandingkannya dengan `password_hash`.
5. Jika cocok:
   - Buat `token = Utilities.getUuid()`, simpan ke `CacheService` (TTL 6 jam) dan sheet `Sesi` (kadaluarsa 12 jam).
   - Muat profil ringkas + menu/izin efektif (`HakGuru` untuk guru; penuh untuk admin; standar untuk siswa).
   - Catat ke `Log` (`LOGIN`), kembalikan `{ token, user, permissions }`.
6. Klien menyimpan `token` di `sessionStorage`, merender layout sesuai role (`Siswa` vs `Guru/Admin`) dan menu sesuai `permissions`.
7. Setiap panggilan API selanjutnya mengirim `token`; server memverifikasi token (cek cache lalu fallback sheet `Sesi` jika cache habis), memeriksa `aktif`, dan memverifikasi otorisasi.
