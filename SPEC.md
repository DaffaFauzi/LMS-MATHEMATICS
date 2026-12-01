# SPEC: "MathSmart" — LMS Matematika Kelas III SD (Google Apps Script + Google Spreadsheet)

> Dokumen spesifikasi utama proyek (sumber kebenaran). Sudah memuat jawaban pemesan: 3 role (Admin, Guru, Siswa), 6 akun guru dengan hak akses berbeda, UTS dan UAS, konten 5 bab tidak boleh diubah. Bagian **[GANTI]** = asumsi yang masih menunggu konfirmasi.

---

## 1. Peran dan tujuan

Kamu adalah senior engineer Google Apps Script (GAS) sekaligus UI/UX designer. Bangun web app **MathSmart**, LMS Matematika **Kelas III SD**, dengan **GAS (Web App)** sebagai backend dan **Google Spreadsheet sebagai database**.

Aplikasi harus **benar-benar berfungsi** (bukan mockup), interaktif, responsif, mudah dipakai guru dan siswa SD. Kerjakan dari awal sampai akhir: struktur file, skema sheet, kode server, antarmuka, data awal, dan panduan deploy.

## 2. Role dan hak akses (RBAC) — menu tiap akun HARUS berbeda sesuai hak aksesnya

Hanya **tiga jenis akun**: Admin, Guru, Siswa. Tidak ada akun Orang Tua atau Kepala Sekolah.

**Admin** — akses penuh: kelola semua akun (admin, guru, siswa; impor massal; reset password; nonaktifkan), kelola kelas, **atur hak akses tiap akun guru**, kelola semua materi/soal/tugas/ujian, lihat dan ubah semua nilai, rekap seluruh sekolah, pengumuman, pengaturan sistem, log aktivitas, ekspor/cadangan data.

**Guru** — ada **6 akun guru, masing-masing dengan akses berbeda**. Implementasikan sebagai **hak akses yang dapat diatur Admin per akun guru** (sheet `HakGuru`): 
- cakupan **kelas** yang boleh diampu (satu atau beberapa),
- cakupan **bab** yang boleh dikelola (satu, beberapa, atau semua; termasuk UTS/UAS),
- **izin fitur** per akun (centang): materi, tugas, latihan, evaluasi bab, UTS/UAS, koreksi manual, rekap nilai, kelola siswa di kelasnya, pengumuman.
Menu dan tombol guru **dirender sesuai izin**, dan **server menolak** aksi di luar izin/cakupan walaupun URL atau parameter diubah. **[GANTI]** Bila pemesan menjelaskan pembagian 6 guru (mis. per bab atau per kelas), isi pengaturan awal sesuai itu.

**Siswa** — akun masing-masing; hanya melihat materi untuk kelasnya dan **hanya data dan hasil belajarnya sendiri**. Tidak boleh mengakses fitur guru/admin atau data siswa lain.

Matriks ringkas:

| Menu | Admin | Guru (sesuai izin) | Siswa |
|---|---|---|---|
| Dashboard | Ringkasan sekolah | Ringkasan kelas/bab yang diampu | Progres pribadi |
| Akun & hak akses | ✅ | ❌ | ❌ |
| Kelas & anggota | ✅ | sesuai izin | lihat kelas sendiri |
| Materi | ✅ | sesuai izin | baca |
| Tugas | ✅ | sesuai izin | kerjakan/kirim |
| Latihan | ✅ | sesuai izin | kerjakan |
| Evaluasi bab, UTS, UAS | ✅ | sesuai izin | kerjakan |
| Koreksi manual | ✅ | sesuai izin | ❌ |
| Rekap nilai & pemantauan | semua | kelas/bab diampu | nilai sendiri |
| Pengumuman | ✅ | sesuai izin | baca |
| Profil & ganti password | ✅ | ✅ | ✅ |

## 3. Batasan teknis GAS (WAJIB dipatuhi)

- File: `Code.gs` (doGet, routing, API), `Auth.gs`, `Db.gs` (helper sheet), `Admin.gs`, `Guru.gs`, `Siswa.gs`, `Ujian.gs`, `Setup.gs` (buat sheet + seed), `Index.html`, `Style.html`, `Script.html` (JS klien), dan partial HTML per halaman; pakai `HtmlService.createTemplateFromFile` + `include()`.
- Klien–server lewat `google.script.run` dibungkus Promise; semua panggilan menampilkan loading dan menangani error.
- Deploy sebagai Web App (*Execute as: Me*, *Anyone*). Siswa tanpa akun Google, jadi **login buatan sendiri** (username + password).
- **Sesi:** token acak (`Utilities.getUuid()`) disimpan di `CacheService`/sheet `Sesi` dengan masa berlaku; klien menyimpan di `sessionStorage` dan mengirimnya di tiap panggilan; **server memverifikasi token, role, dan izin di setiap fungsi**.
- **Password:** salt acak + SHA-256 (`Utilities.computeDigest`); tidak pernah menyimpan teks asli; ganti dan reset password tersedia.
- **Kunci jawaban tidak pernah dikirim ke browser siswa** sebelum ujian selesai dan pembahasan dibuka. Semua penilaian di server.
- **Konkurensi:** `LockService` saat menulis (kirim ujian/tugas). **Performa:** baca sheet secara batch (`getValues` sekali), cache data jarang berubah.
- **Keamanan:** sanitasi HTML materi (hapus `<script>`, `on*`, `javascript:`); validasi tautan YouTube; batasi tipe dan ukuran file.
- Gambar/video/PDF/file tugas disimpan di **Google Drive** (folder dibuat otomatis oleh `Setup.gs`); tautan eksternal juga boleh.

## 4. Database (Spreadsheet) — dibuat otomatis oleh `setupDatabase()`

Tiap sheet: `id`, `dibuat_pada`, `diubah_pada` + kolom khusus.

| Sheet | Kolom utama |
|---|---|
| `Pengguna` | username, password_hash, salt, nama, role (`admin`/`guru`/`siswa`), aktif, foto_url, poin, level |
| `HakGuru` | guru_id, kelas_ids, bab_ids, izin_json |
| `Kelas` / `AnggotaKelas` | nama_kelas, deskripsi / kelas_id, siswa_id |
| `Bab` | no, judul, identitas_json (satuan pendidikan, mapel, kelas, materi, bentuk evaluasi, jumlah soal, semester, alokasi waktu, penyusun), tujuan_json |
| `Materi` | bab_no, kelas_id, urutan, judul, deskripsi, isi_html, gambar_url, video_url, pdf_url, tgl_publikasi, status |
| `Tugas` / `Pengumpulan` | kelas_id, judul, instruksi, tenggat, skor_maks, izinkan_file / tugas_id, siswa_id, jawaban, link_file, waktu_kirim, nilai, komentar |
| `Ujian` | **kategori** (`latihan`/`evaluasi_bab`/`uts`/`uas`), bab_no (atau daftar bab), kelas_id, judul, durasi_menit, acak_soal, acak_pilihan, buka, tutup, maks_percobaan, tampilkan_pembahasan, status |
| `Soal` | bab_no, jenis (`pg`/`bs`/`isian_singkat`/`essay`), urutan, teks, gambar_url, opsi_a–d (+ gambar opsional), kunci (boleh banyak), bobot, pembahasan, rubrik_json |
| `SoalUjian` | ujian_id, soal_id, urutan (agar UTS/UAS bisa disusun dari soal yang sudah ada) |
| `Percobaan` | ujian_id, siswa_id, mulai, selesai, urutan_json, skor_otomatis, skor_manual, nilai_akhir, status (`berjalan`/`menunggu_koreksi`/`selesai`) |
| `Jawaban` | percobaan_id, soal_id, jawaban, benar, skor, komentar_guru |
| `ProgresMateri` | siswa_id, materi_id, selesai, tanggal |
| `Lencana` / `LencanaSiswa` | nama, ikon, syarat_json / siswa_id, lencana_id |
| `Pengumuman`, `Sesi`, `Log` | standar |

## 5. Fitur — dibagi dua tahap (kerjakan **Tahap 1 sampai stabil dulu**)

### Tahap 1 — WAJIB (menurut pemesan)
1. Login sesuai peran + menu per role + hak akses guru yang diatur Admin.
2. **Pengelolaan materi:** CRUD; pilih kelas tujuan; judul, deskripsi, isi (editor sederhana dengan tabel), gambar, video YouTube, PDF, tanggal terbit.
3. **Tugas:** buat, kirim, nilai + komentar, status pengumpulan (sudah/belum).
4. **Latihan, Evaluasi tiap bab, UTS, UAS** (semua memakai mesin `Ujian` yang sama, bedanya kategori dan cakupan bab).
5. **Koreksi otomatis pilihan ganda** (dan benar/salah).
6. **Penilaian manual untuk uraian singkat dan essay** (layar koreksi: jawaban siswa kiri, kunci + rubrik kanan, skor tidak melebihi maksimal, komentar, lanjut siswa berikutnya). Untuk uraian singkat tampilkan **saran skor otomatis** bila jawabannya cocok dengan kunci, tetapi nilai akhir tetap dikonfirmasi guru.
7. **Rekap nilai** per siswa/kelas/bab/kategori ujian.
8. **Pemantauan perkembangan siswa:** progres materi, riwayat dan tren nilai, tugas terlambat/belum, siswa yang perlu perhatian.
9. Pengumuman kelas, profil, ganti password.

### Tahap 2 — TAMBAHAN (kerjakan setelah Tahap 1 jalan, "kalau memungkinkan")
Timer yang divalidasi server, acak soal/pilihan, navigasi antarsoal + penyimpanan otomatis, konfirmasi sebelum kirim, cegah kirim ganda, ekspor nilai (CSV/Excel) dan cetak laporan PDF, poin, level, bintang/piala/medali/lencana, leaderboard (peringkat positif, tidak mempermalukan), karakter maskot.

> Catatan: dokumen alur dari pemesan juga menyebut fitur Tahap 2 di atas; rancang kodenya agar mudah ditambahkan (bukan diretrofit).

## 6. Konten awal — WAJIB dari 5 file Word, **JANGAN diubah atau dihilangkan**

Seed **apa adanya** (teks, contoh, tabel, urutan, kunci jawaban, pedoman skor, catatan). Jangan merapikan, menambah, atau mengganti isi.

| Bab | Judul |
|---|---|
| 1 | Bilangan Cacah sampai 1.000 |
| 2 | Kalimat Matematika |
| 3 | Pengukuran Panjang dan Berat |
| 4 | Unsur-Unsur Bangun Datar |
| 5 | Penyajian Data dalam Tabel |

Tiap bab: 25 soal = 15 pilihan ganda (2 poin) + 5 uraian singkat (4 poin) + 5 essay (10 poin) = 100. Simpan ke `Bab`, `Materi`, `Soal`, dan buat satu `Ujian` kategori `evaluasi_bab` per bab. Rubrik/pedoman skor tiap bab disimpan di `rubrik_json` (Bab 1–2: aspek 2/4/2/2; Bab 3: rentang skor; Bab 5: rincian per sub-soal).

Pemetaan jenis soal: pilihan ganda → `pg`; uraian singkat → `isian_singkat` (manual + saran otomatis); essay panjang → `essay` (manual).

**Identitas bab:** tampilkan di halaman bab sebagai kartu identitas. Bab 1–4 sudah punya identitas (SD, Matematika, Kelas III, bab, materi, bentuk evaluasi, jumlah soal). Bab 5 memiliki isian **kelas/fase, semester, alokasi waktu, penyusun** yang masih `[isi]` di dokumen: simpan sebagai kolom yang **dapat diisi Admin/Guru**, jangan dikarang. **[GANTI]** isi bila pemesan memberi datanya.

**Latihan, UTS, UAS:** file Word tidak memuat soal khusus untuk ketiganya. Jangan mengarang soal. Sediakan fitur **menyusun ujian dari bank soal (`Soal`) yang ada** (pilih soal/bab, acak sebagian). Buat kerangka UTS dan UAS kosong yang siap diisi guru, plus contoh berisi soal terpilih dari bab terkait. **[GANTI]** cakupan UTS (mis. Bab 1–3) dan UAS (mis. Bab 1–5) menunggu konfirmasi.

**Gambar:** **semua bab** boleh memakai gambar bila soal/materi butuh ilustrasi (bangun datar, sudut, garis, alat ukur, dsb). Sediakan unggah/tempel gambar **di setiap materi dan setiap soal (dan opsi jawaban)**, dikelola guru (sesuai izin) dan Admin. Soal yang belum ada gambarnya tetap tampil normal; tampilkan penanda "belum ada gambar" hanya kepada guru bila diperlukan.

Komponen tampilan khusus: tabel nilai tempat, susun pendek penjumlahan/pengurangan (monospace), **turus (tally) kelompok lima** untuk Bab 5 (render dari teks/penanda, jangan gambar statis).

## 7. Desain

- Siswa: cerah, ceria, kartu besar, tombol besar (min. 48px), font bulat mudah dibaca (Nunito/Baloo 2), ikon dan ilustrasi SVG **orisinal**, maskot orisinal, bintang/piala/medali; navigasi sederhana (bottom nav di HP).
- Guru dan Admin: profesional, rapi, **sidebar**, tabel bersih, grafik ringkas.
- Semua halaman: kartu untuk tiap fitur, animasi ringan saat pindah halaman (hormati `prefers-reduced-motion`), loading/skeleton, **toast** sukses/gagal, dialog konfirmasi untuk hapus, responsif laptop/tablet/HP.
- Tanpa build step; CDN (mis. Chart.js) boleh asal jalan di iframe GAS; jangan pakai `alert()` bawaan.

## 8. Urutan pengerjaan dan hasil akhir

1. Rencana singkat: daftar file, skema sheet, halaman per role, alur login, model hak akses guru.
2. `Setup.gs`: buat spreadsheet, sheet, folder Drive, akun demo (`admin`, `guru1`–`guru6` dengan hak berbeda, `siswa1`–`siswa5`), seed konten.
3. Auth + sesi + otorisasi + layout per role.
4. Tahap 1 lengkap (bagian 5), lalu uji.
5. Seed 5 bab + 125 soal apa adanya; **verifikasi**: per bab 15 pg + 5 isian_singkat + 5 essay, total bobot 100, kunci sesuai dokumen.
6. Tahap 2.
7. Uji: tiap role melihat menu berbeda; siswa tidak bisa membuka data lain walau parameter diubah; guru tidak bisa melewati cakupan; dua siswa mengirim ujian bersamaan.
8. Keluaran: kode lengkap di repo lokal yang bisa di-`clasp push` ke proyek Apps Script, panduan deploy langkah demi langkah (README), daftar akun demo, daftar fitur selesai vs belum.

**Kriteria selesai:** tiga role login dengan menu berbeda; Admin mengatur hak akses 6 guru dan efeknya terlihat; guru mengelola materi/tugas/ujian dan mengoreksi manual; siswa belajar, mengerjakan latihan/evaluasi/UTS/UAS dan melihat nilai sendiri; rekap dan pemantauan akurat; isi 5 bab persis sama dengan dokumen.
