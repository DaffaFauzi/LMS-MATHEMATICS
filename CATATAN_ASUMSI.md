# Catatan Asumsi dan Temuan Dokumen Sumber

Dokumen ini mencatat semua asumsi default untuk bagian bertanda **[GANTI]** di `SPEC.md` serta temuan penting pada 5 dokumen Word sumber (`sumber/`).

---

## 1. Asumsi untuk Bagian `[GANTI]` di `SPEC.md`

### 1.1 Pembagian Hak Akses 6 Akun Guru (`guru1`–`guru6`)
- **Konteks di SPEC.md:** Bagian 2 menyebutkan 6 akun guru dengan hak akses berbeda yang diatur melalui sheet `HakGuru`, dengan catatan `[GANTI] Bila pemesan menjelaskan pembagian 6 guru (mis. per bab atau per kelas), isi pengaturan awal sesuai itu.`
- **Asumsi default yang dipakai:** Karena belum ada pembagian spesifik dari pemesan, `setupDatabase()` membuat 2 kelas contoh (`Kelas 3A` dan `Kelas 3B`) serta 6 akun guru dengan kombinasi cakupan kelas, cakupan bab, dan izin fitur yang beragam agar seluruh skenario pembatasan hak akses dapat langsung diuji:
  - `guru1` (**Ibu Sari Wulandari**): Kelas `3A`, Bab `1, 2, 3` — izin: `materi, tugas, latihan, evaluasi_bab, uts_uas, koreksi_manual, rekap_nilai, kelola_siswa, pengumuman`.
  - `guru2` (**Pak Budi Santoso**): Kelas `3B`, Bab `1, 2, 3, 4, 5` — izin: `materi, tugas, latihan, evaluasi_bab, uts_uas, koreksi_manual, rekap_nilai` (tanpa `kelola_siswa` dan `pengumuman`).
  - `guru3` (**Ibu Dewi Lestari**): Kelas `3A, 3B`, Bab `4, 5` — izin: `materi, latihan, evaluasi_bab, koreksi_manual, rekap_nilai` (tanpa `tugas, uts_uas, kelola_siswa, pengumuman`).
  - `guru4` (**Pak Ahmad Fauzi**): Kelas `3A`, Bab `1, 2` — izin: `materi, tugas, pengumuman` (tanpa akses ujian/koreksi/rekap).
  - `guru5` (**Ibu Rina Kartika**): Kelas `3B`, Bab `3, 4` — izin: `latihan, koreksi_manual, rekap_nilai` (fokus penilaian & latihan).
  - `guru6` (**Pak Hendra Wijaya**): Kelas `3A, 3B`, Bab `1, 2, 3, 4, 5` — izin: `rekap_nilai, kelola_siswa, pengumuman` (wali kelas / pemantau, tidak mengedit materi/soal/ujian).
- Seluruh pengaturan di atas disimpan di sheet `HakGuru` dan dapat diubah langsung oleh Admin melalui menu **Hak Akses Guru**.

### 1.2 Identitas Bab 5 yang Bertanda `[isi]`
- **Konteks di SPEC.md:** Bagian 6 menyebutkan Bab 5 (`LMS_mtk.docx`) memiliki isian `Kelas / fase: [isi sesuai kelas]`, `Semester: [isi]`, `Alokasi waktu: [isi]`, dan `Penyusun: [isi nama guru]`, dengan catatan `[GANTI] isi bila pemesan memberi datanya.`
- **Asumsi default yang dipakai:** Nilai `[isi ...]` disimpan **persis apa adanya** pada `identitas_json` Bab 5 agar tidak mengarang isi dokumen, dan disediakan fitur edit **Identitas Bab** pada antarmuka Admin serta Guru yang berizin pada Bab 5.

### 1.3 Cakupan UTS dan UAS
- **Konteks di SPEC.md:** Bagian 6 menyebutkan `[GANTI] cakupan UTS (mis. Bab 1–3) dan UAS (mis. Bab 1–5) menunggu konfirmasi.`
- **Asumsi default yang dipakai:**
  - Dibuat **kerangka UTS kosong** (`draft`) dan **contoh UTS aktif** dengan cakupan **Bab 1–3** (berisi soal terpilih dari bank soal `Soal` Bab 1–3, bukan soal karangan baru).
  - Dibuat **kerangka UAS kosong** (`draft`) dan **contoh UAS aktif** dengan cakupan **Bab 1–5** (berisi soal terpilih dari bank soal `Soal` Bab 1–5, bukan soal karangan baru).
  - Guru yang memiliki izin `uts_uas` atau Admin dapat menyusun ulang, mengganti daftar soal dari bank soal, atau mengaktifkan/menonaktifkan ujian tersebut.

### 1.4 Akun Siswa Demo, Kelas Tunggal (Kelas 3A), dan Revisi Menu Per Role
- **Kelas aktif (`Kelas 3A` saja):** Sesuai revisi terbaru pemesan, sistem disederhanakan menjadi 1 kelas awal yaitu **Kelas 3A (`KLS-3A`)**, dan `siswa1`–`siswa5` serta `guru1`–`guru6` diarahkan ke `Kelas 3A` (dengan fungsi migrasi otomatis `ensureOnlyClass3A()` di `setupDatabase()` untuk memindahkan data `KLS-3B` lama bila ada).
- **Revisi Struktur Menu per Role:**
  - **Admin:** Dashboard, Rekap & Pemantauan, Daftar Anggota (Siswa & Guru) beserta manajemen kelas, Pengumuman, Akun, Hak Akses Guru, Pengaturan & Log *(menu Materi & Bab, Tugas, Bank Soal & Ujian, dan Koreksi Manual disembunyikan dari sidebar Admin)*.
  - **Guru:** Dashboard, Materi & Bab, **Latihan Soal** (berisi paket keseluruhan 25 soal per bab + bank 25 soal per bab), **Ujian** (khusus UTS & UAS + bank soal penyusunnya), Koreksi Manual, Rekap & Pemantauan, **Daftar Anggota Siswa** (menampilkan seluruh siswa), dan Pengumuman.
  - **Siswa:** Beranda, **Materi**, **Latihan Soal** (berisi keseluruhan 25 soal evaluasi per Bab 1–5), **Ujian** (khusus soal UTS & UAS), Nilai & Prestasi, dan Pengumuman.

---

## 2. Temuan pada 5 Dokumen Sumber (`sumber/`)

### 2.1 Potensi Kekeliruan Kunci Jawaban di Bab 4 PG Nomor 1
- **File:** `sumber/LMS_Matematika_Kelas_III_Bab_4.docx`
- **Isi soal (Bagian D.1 No. 1):**
  > `1. Garis yang hanya dapat diperpanjang ke satu arah disebut ....`  
  > `a. Garis` | `b. Ruas garis` | `c. Sinar garis` | `d. Garis lengkung`
- **Isi materi (Bagian C.1):**
  > `Sinar garis: hanya dapat diperpanjang ke satu arah.` (mengarah pada pilihan **C**).
- **Kunci jawaban di dokumen (Bagian E.1):** Tertulis **`1 | B`**.
- **Tindakan sesuai aturan:** Kunci jawaban **tetap disimpan sebagai `B`** persis mengikuti tabel kunci jawaban pada dokumen sumber (tidak diubah diam-diam). Guru atau Admin dapat memperbarui kunci tersebut melalui menu Bank Soal apabila pemesan mengonfirmasi revisi.

### 2.2 Penanda Khusus Konten Dokumen
1. **Bab 1 (Penjumlahan & Pengurangan Susun Pendek):** Pada dokumen asli ditulis bertingkat menggunakan spasi. Di aplikasi, blok ini dibungkus penanda kelas `.susun-pendek` (font monospace rata kanan dengan garis bawah pemisah) agar tetap sejajar rapi di semua ukuran layar tanpa mengubah angka atau teksnya.
2. **Bab 5 (Turus / Tally Kelompok Lima):** Pada `LMS_mtk.docx`, kelompok lima pada tabel dan kunci nomor 19 direpresentasikan sebagai empat batang `||||` dengan atribut strikethrough (`<w:strike/>`). Di `SeedData.gs` penanda ini disimpan sebagai token teks terstruktur `[[TURUS5]]` dan dirender oleh klien secara dinamis menjadi visual turus kelompok lima (4 garis tegak + 1 garis miring menyilang), bukan gambar statis, sesuai `SPEC.md`.
3. **Variasi Penomoran & Judul Bagian:**
   - Bab 1, 2, 4 memakai format `A. Identitas Pembelajaran`, `B. Tujuan Pembelajaran`, `C. Materi Pembelajaran`, `D. Soal Evaluasi`, `E. Kunci Jawaban`, `F. Pedoman Penskoran`, `G. Catatan`.
   - Bab 3 memakai format `1. IDENTITAS DAN TUJUAN PEMBELAJARAN`, `2. MATERI LENGKAP BAB 3`, `3. CONTOH PENYAJIAN DATA DAN TABEL`, `4. SOAL PILIHAN GANDA`, `5. SOAL URAIAN SINGKAT`, `6. SOAL ESSAY PANJANG`, `7. KUNCI JAWABAN`, `8. PEDOMAN PENSKORAN`.
   - Bab 5 memakai format tabel identitas di awal, `A. Tujuan Pembelajaran`, `B. Materi Pembelajaran`, `C. Petunjuk Pengerjaan`, `D. Evaluasi Pembelajaran` (`I. Pilihan Ganda`, `II. Uraian Singkat`, `III. Uraian Panjang`), `E. Kunci Jawaban`, `F. Pedoman Penskoran`, `G. Catatan Pengembangan LMS`.
   - Seluruh isi bagian tersebut tetap dipertahankan persis tanpa merangkum atau menghilangkan kalimat/tabel.
