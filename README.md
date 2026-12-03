# MathSmart — LMS Matematika Kelas III SD

Aplikasi web Learning Management System (LMS) **MathSmart** untuk Matematika Kelas III SD berbasis **Google Apps Script (Web App)**, **Google Spreadsheet** sebagai database, dan **Google Drive** sebagai penyimpanan lampiran.

---

## 1. Struktur Proyek

- `SPEC.md` — Dokumen spesifikasi utama.
- `RENCANA.md` — Arsitektur, skema sheet, halaman per role, model hak akses, dan alur login.
- `CATATAN_ASUMSI.md` — Asumsi `[GANTI]` dan temuan pada dokumen Word sumber.
- `PROGRES.md` — Ringkasan progres dan hasil pengujian tiap fase.
- `appsscript.json` — Konfigurasi Web App GAS (`V8`, `Asia/Jakarta`, `USER_DEPLOYING`, `ANYONE_ANONYMOUS`, OAuth scopes).
- `src/` — Seluruh kode server (`.gs`) dan antarmuka (`HtmlService` `.html`).
- `sumber/` — 5 file Word asli Bab 1–5 (jangan diubah).
- `tools/` — Skrip Python `build_seed.py` dan `verify_seed.py`.
- `dev/` — Harness uji lokal berbasis Node.js (`gas-mock.js`, `server.js`, `tests.js`).

---

## 2. Menguji Secara Lokal (Tanpa Deploy GAS)

Prasyarat: **Node.js** (v18+ disarankan; teruji pada v22.21.1) dan **Python 3** (untuk skrip verifikasi konten).

1. **Verifikasi isi 5 Bab terhadap dokumen Word:**
   ```powershell
   python tools/verify_seed.py
   ```
2. **Jalankan suite uji otomatis (15 skenario):**
   ```powershell
   node dev/tests.js
   ```
3. **Jalankan server uji lokal di browser:**
   ```powershell
   node dev/server.js 3030
   ```
   Buka `http://localhost:3030` di browser untuk mencoba seluruh tampilan Admin, Guru (`guru1`–`guru6`), dan Siswa (`siswa1`–`siswa5`) menggunakan database in-memory.

---

## 3. Langkah Deploy ke Google Apps Script (`clasp`)

### A. Instalasi & Login `clasp`
1. Pasang `clasp` secara global (jika belum ada):
   ```powershell
   npm install -g @google/clasp
   ```
2. Masuk ke akun Google Anda yang akan menjadi pemilik Web App, Spreadsheet, dan folder Drive:
   ```powershell
   clasp login
   ```
   *(Pastikan file kredensial `.clasprc.json` dan `.clasp.json` tidak pernah di-commit ke Git; keduanya sudah ada di `.gitignore`.)*

### B. Buat Proyek Apps Script & Push Kode
1. Buat proyek Apps Script standalone baru dari root folder proyek:
   ```powershell
   clasp create --type webapp --title "MathSmart LMS" --rootDir src
   ```
   *(Atau jika sudah punya Script ID, buat `.clasp.json` berisi `{"scriptId":"SCRIPT_ID_ANDA","rootDir":"src"}`.)*
2. Salin `appsscript.json` ke `src/appsscript.json` sebelum push (karena `rootDir` mengarah ke `src/`):
   ```powershell
   Copy-Item appsscript.json src\appsscript.json
   clasp push
   ```
   *(Cek `clasp --help` bila versi `clasp` Anda memakai flag berbeda seperti `clasp push -f`.)*

### C. Menjalankan `setupDatabase()` & Memberi Izin OAuth
1. Buka editor Apps Script lewat browser:
   ```powershell
   clasp open
   ```
2. Di editor Apps Script, pilih file `Setup.gs`, pilih fungsi **`setupDatabase`** pada dropdown fungsi di toolbar atas, lalu klik **Run**.
3. Saat diminta otorisasi Google (*Authorization required*):
   - Klik **Review permissions** → pilih akun Google Anda.
   - Jika muncul peringatan *"Google hasn't verified this app"*, klik **Advanced** → **Go to MathSmart LMS (unsafe)** → **Allow**.
4. Tunggu eksekusi selesai (sekitar 5–15 detik). Di **Execution log**, akan tampil ID & URL Google Spreadsheet baru beserta jumlah data seed (`5 bab, 33 materi, 125 soal, 14 ujian`).
   - Database Spreadsheet dan folder Google Drive `MathSmart_Assets` otomatis terbuat dan ID-nya tersimpan di `ScriptProperties`.
   - Jika Anda sudah pernah menjalankan versi sebelumnya dan melakukan `clasp push` pembaruan (termasuk penyatuan ke **Kelas 3A** saja), jalankan ulang `setupDatabase` sekali lagi agar data `Kelas 3B` lama otomatis dimigrasikan ke `Kelas 3A`.

### D. Deploy sebagai Web App
1. Di editor Apps Script, klik **Deploy** → **New deployment**.
2. Pada ikon roda gigi *Select type*, pilih **Web app**.
3. Isi pengaturan:
   - **Description:** `MathSmart v1`
   - **Execute as:** **Me** *(sesuai `USER_DEPLOYING`)*
   - **Who has access:** **Anyone** *(sesuai `ANYONE_ANONYMOUS` agar siswa bisa masuk dengan username & password tanpa akun Google)*
4. Klik **Deploy**, lalu salin **Web app URL** dan bagikan kepada guru dan siswa.

---

## 4. Akun Demo Awal

> **Penting:** Password demo di bawah ini hanya untuk data awal. Segera ubah password `admin` dan akun lainnya setelah deploy produksi.

| Username | Password Awal | Peran | Cakupan & Catatan |
|---|---|---|---|
| `admin` | `admin123` | Admin | Akses penuh seluruh sekolah, daftar anggota siswa & guru, rekap, pengumuman, akun, hak guru, sistem |
| `guru1` | `guru123` | Guru | Kelas `3A`, Bab `1–3` (izin lengkap di Kelas 3A) |
| `guru2` | `guru123` | Guru | Kelas `3A`, Bab `1–5` (tanpa kelola siswa & pengumuman) |
| `guru3` | `guru123` | Guru | Kelas `3A`, Bab `4–5` (materi, latihan soal, ujian, koreksi, rekap) |
| `guru4` | `guru123` | Guru | Kelas `3A`, Bab `1–2` (hanya materi, latihan/tugas, pengumuman) |
| `guru5` | `guru123` | Guru | Kelas `3A`, Bab `3–4` (hanya latihan soal, koreksi manual, rekap nilai) |
| `guru6` | `guru123` | Guru | Kelas `3A`, Bab `1–5` (wali/pemantau: rekap, daftar anggota siswa, pengumuman) |
| `siswa1` | `siswa123` | Siswa | Kelas `3A` (Alya Putri) |
| `siswa2` | `siswa123` | Siswa | Kelas `3A` (Bima Pratama) |
| `siswa3` | `siswa123` | Siswa | Kelas `3A` (Citra Lestari) |
| `siswa4` | `siswa123` | Siswa | Kelas `3A` (Dito Saputra) |
| `siswa5` | `siswa123` | Siswa | Kelas `3A` (Eka Ramadhani) |
