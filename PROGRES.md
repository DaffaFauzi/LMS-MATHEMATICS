# Progres Pengerjaan MathSmart

## Fase 0 — Harness Uji Lokal (`dev/`)
- **Status:** Selesai
- **Hasil:**
  - `dev/gas-mock.js` dan `dev/server.js` berjalan normal di Node.js v22.21.1.

## Fase 1 — Fondasi (`Db.gs`, `Auth.gs`, `Setup.gs`, `Code.gs`)
- **Status:** Selesai
- **Hasil:**
  - 20 sheet skema, folder Drive `MathSmart_Assets`, akun demo, hashing SHA-256 + salt, sesi token, dan verifikasi `HakGuru` di server.

## Fase 2 — Konten 5 Bab (`tools/build_seed.py`, `src/SeedData.gs`, `tools/verify_seed.py`)
- **Status:** Selesai
- **Hasil:**
  - `tools/verify_seed.py` lulus 100%: 5 Bab, 33 Materi, 125 Soal (per bab: 15 PG × 2 + 5 Isian Singkat × 4 + 5 Essay × 10 = 100 poin), 14 Ujian, penanda `[[TURUS5]]`, identitas `[isi]` Bab 5, dan seluruh kunci jawaban persis sama dengan 5 file `.docx`.

## Fase 3 — Fitur Wajib Tahap 1 (`Ujian.gs`, `Admin.gs`, `Guru.gs`, `Siswa.gs`, HTML/CSS/JS)
- **Status:** Selesai
- **Hasil:**
  - Login + menu dinamis per role/izin, CRUD Materi & editor identitas Bab, CRUD Tugas & penilaian, mesin Ujian (Latihan, Evaluasi Bab, UTS, UAS), koreksi otomatis PG, layar koreksi manual split-view (saran skor otomatis isian singkat + rubrik + "Simpan & Lanjut Siswa Berikutnya"), rekap nilai, pemantauan siswa, pengumuman, serta manajemen akun/hak akses guru oleh Admin.

## Fase 4 — Fitur Tambahan Tahap 2
- **Status:** Selesai
- **Hasil:**
  - Timer divalidasi server & auto-submit saat habis, acak soal & acak pilihan PG, navigasi nomor soal & simpan otomatis, modal konfirmasi kirim, pencegahan kirim ganda via `LockService`, ekspor CSV & cetak laporan PDF (`@media print`), sistem poin/level/6 lencana SVG orisinal, leaderboard positif, dan maskot SVG orisinal.

## Fase 5 — Polesan & Pengujian Akhir
- **Status:** Selesai
- **Hasil:**
  - `node dev/tests.js`: **12/12 pengujian lulus** (setupDatabase idempoten, keamanan hash/salt, isolasi siswa, pembatasan cakupan & izin guru, perubahan hak akses dinamis oleh Admin, proteksi kebocoran kunci jawaban, 2 siswa ujian & submit bersamaan tanpa bentrok, koreksi manual, impor CSV, validasi upload file, render `doGet()` & sintaks JS valid, nol `alert()`/`confirm()`).
  - `python tools/verify_seed.py`: **Lulus 100%**.
  - Uji E2E server lokal `dev/server.js`: **Lulus** (`HTTP 200`, HTML 139.916 karakter, RPC login `guru3` mengembalikan cakupan `bab_ids: [4, 5]`).
