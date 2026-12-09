/**
 * dev/tests.js — Suite uji otomatis menyeluruh untuk MathSmart (GAS Mock).
 * Menguji: setupDatabase, autentikasi, isolasi siswa, pembatasan 6 akun guru (HakGuru),
 * keamanan kunci jawaban, alur ujian (latihan/evaluasi/UTS/UAS), acak soal/pilihan,
 * validasi timer server, koreksi manual, rekap nilai, pemantauan siswa,
 * impor CSV, backup JSON, validasi upload, dan pencegahan kirim ganda.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createGasEnvironment } = require('./gas-mock');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
    console.error(err.stack);
    failed++;
  }
}

function run() {
  console.log('=== Menjalankan Suite Uji MathSmart ===');
  const env = createGasEnvironment();

  test('1. setupDatabase membuat 20 sheet, 12 akun demo, 5 bab, 125 soal, 14 ujian', () => {
    const res = env.call('setupDatabase');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.sheets, 20);
    assert.strictEqual(res.seededContent.bab, 5);
    assert.strictEqual(res.seededContent.materi, 33);
    assert.strictEqual(res.seededContent.soal, 125);
    assert.strictEqual(res.seededContent.ujian, 14);
    const res2 = env.call('setupDatabase');
    assert.strictEqual(res2.seededContent.bab, 0);
    assert.strictEqual(env.call('readSheet', 'Pengguna', true).length, 12);
    const kelasList = env.call('readSheet', 'Kelas', true);
    assert.strictEqual(kelasList.length, 1);
    assert.strictEqual(kelasList[0].id, 'KLS-3A');
  });

  const admin = env.call('apiCall', 'login', { username: 'admin', password: 'admin123' });
  const guru1 = env.call('apiCall', 'login', { username: 'guru1', password: 'guru123' });
  const guru3 = env.call('apiCall', 'login', { username: 'guru3', password: 'guru123' });
  const guru4 = env.call('apiCall', 'login', { username: 'guru4', password: 'guru123' });
  const guru6 = env.call('apiCall', 'login', { username: 'guru6', password: 'guru123' });
  const siswa1 = env.call('apiCall', 'login', { username: 'siswa1', password: 'siswa123' });
  const siswa4 = env.call('apiCall', 'login', { username: 'siswa4', password: 'siswa123' });

  test('2. Password tidak pernah dikirim ke klien & hashing SHA-256 + salt bekerja', () => {
    assert.strictEqual(admin.user.password_hash, undefined);
    assert.strictEqual(admin.user.salt, undefined);
    const users = env.call('apiCall', 'admin.getUsers', {}, admin.token);
    assert.strictEqual(users.length, 12);
    assert.strictEqual(users[0].password_hash, undefined);
  });

  test('3. Siswa tidak dapat mengakses endpoint Admin maupun Guru', () => {
    assert.throws(() => env.call('apiCall', 'admin.getUsers', {}, siswa1.token), /Akses ditolak/);
    assert.throws(() => env.call('apiCall', 'guru.getDashboard', {}, siswa1.token), /Akses ditolak/);
    assert.throws(() => env.call('apiCall', 'guru.getRekapNilai', {}, siswa1.token), /Akses ditolak/);
    assert.throws(() => env.call('apiCall', 'guru.saveMateri', { bab_no: 1, judul: 'Hack' }, siswa1.token), /Akses ditolak/);
  });

  test('4. Guru tidak dapat melampaui cakupan kelas, bab, atau izin fiturnya', () => {
    assert.throws(() => env.call('apiCall', 'guru.getRekapNilai', {}, guru4.token), /Akses ditolak/);
    assert.throws(() => env.call('apiCall', 'guru.getKoreksiQueue', {}, guru4.token), /Akses ditolak/);
    assert.throws(() => env.call('apiCall', 'guru.saveMateri', { bab_no: 3, kelas_id: 'KLS-3A', judul: 'X' }, guru4.token), /cakupan/);
    assert.throws(() => env.call('apiCall', 'guru.saveMateri', { bab_no: 1, kelas_id: 'KLS-3B', judul: 'X' }, guru4.token), /cakupan/);

    const mat = env.call('apiCall', 'guru.saveMateri', {
      bab_no: 1, kelas_id: 'KLS-3A', urutan: 9, judul: 'Pengayaan Bab 1', isi_html: '<p>Halo</p><script>alert(1)</script>'
    }, guru4.token);
    assert.ok(mat.id);
    assert.strictEqual(mat.isi_html.includes('<script>'), false);

    assert.throws(() => env.call('apiCall', 'guru.saveTugas', { kelas_id: 'KLS-3A', bab_no: 4, judul: 'T1' }, guru3.token), /izin/);
    assert.throws(() => env.call('apiCall', 'guru.saveUjian', { kategori: 'uts', bab_no: '4', kelas_id: 'KLS-3A', judul: 'UTS' }, guru3.token), /izin/);
    assert.throws(() => env.call('apiCall', 'guru.saveMateri', { bab_no: 1, kelas_id: 'KLS-3A', judul: 'X' }, guru6.token), /izin/);
  });

  test('5. Admin dapat mengubah hak akses guru dan efeknya langsung berlaku', () => {
    env.call('apiCall', 'admin.saveGuruPermission', {
      guru_id: guru4.user.id,
      kelas_ids: ['KLS-3A'],
      bab_ids: [1, 2],
      izin: { materi: true, tugas: true, pengumuman: true, rekap_nilai: true }
    }, admin.token);
    const rekap = env.call('apiCall', 'guru.getRekapNilai', { kelasId: 'KLS-3A' }, guru4.token);
    assert.ok(Array.isArray(rekap.rows));
    env.call('apiCall', 'admin.saveGuruPermission', {
      guru_id: guru4.user.id,
      kelas_ids: ['KLS-3A'],
      bab_ids: [1, 2],
      izin: { materi: true, tugas: true, pengumuman: true }
    }, admin.token);
    assert.throws(() => env.call('apiCall', 'guru.getRekapNilai', {}, guru4.token), /Akses ditolak/);
  });

  test('6. Kunci jawaban tidak pernah bocor ke browser siswa selama ujian berjalan', () => {
    const start = env.call('apiCall', 'siswa.startUjian', { ujianId: 'UJN-EVAL-BAB1' }, siswa1.token);
    assert.strictEqual(start.soalList.length, 25);
    for (const s of start.soalList) {
      assert.strictEqual(s.kunci, undefined, 'Kunci jawaban bocor!');
      assert.strictEqual(s.pembahasan, undefined, 'Pembahasan bocor!');
    }
    assert.throws(() => env.call('apiCall', 'siswa.getAttemptResult', { percobaanId: start.percobaan.id }, siswa1.token), /setelah ujian selesai/);
    assert.throws(() => env.call('apiCall', 'siswa.saveJawaban', { percobaanId: start.percobaan.id, soalId: start.soalList[0].id, jawaban: 'A' }, siswa4.token), /tidak ditemukan/);
  });

  test('7. Dua siswa mengerjakan & mengirim ujian bersamaan tanpa bentrok dan tanpa kirim ganda', () => {
    const st1 = env.call('apiCall', 'siswa.startUjian', { ujianId: 'UJN-EVAL-BAB1' }, siswa1.token);
    const st4 = env.call('apiCall', 'siswa.startUjian', { ujianId: 'UJN-EVAL-BAB1' }, siswa4.token);
    assert.notStrictEqual(st1.percobaan.id, st4.percobaan.id);

    env.call('apiCall', 'siswa.saveJawaban', { percobaanId: st1.percobaan.id, soalId: 'SOL-B1-01', jawaban: 'B' }, siswa1.token);
    env.call('apiCall', 'siswa.saveJawaban', { percobaanId: st1.percobaan.id, soalId: 'SOL-B1-16', jawaban: '709' }, siswa1.token);
    env.call('apiCall', 'siswa.saveJawaban', { percobaanId: st4.percobaan.id, soalId: 'SOL-B1-01', jawaban: 'A' }, siswa4.token);

    const sub1 = env.call('apiCall', 'siswa.submitUjian', { percobaanId: st1.percobaan.id }, siswa1.token);
    const sub4 = env.call('apiCall', 'siswa.submitUjian', { percobaanId: st4.percobaan.id }, siswa4.token);

    assert.strictEqual(sub1.percobaan.skor_otomatis, 2);
    assert.strictEqual(sub1.percobaan.status, 'menunggu_koreksi');
    assert.strictEqual(sub4.percobaan.skor_otomatis, 0);

    assert.throws(() => env.call('apiCall', 'siswa.submitUjian', { percobaanId: st1.percobaan.id }, siswa1.token), /sudah dikumpulkan/);
    assert.throws(() => env.call('apiCall', 'siswa.getAttemptResult', { percobaanId: st1.percobaan.id }, siswa4.token), /Akses ditolak/);
  });

  test('8. Koreksi manual guru + saran skor otomatis + cakupan kelas guru', () => {
    const tempKelas = env.call('apiCall', 'admin.saveKelas', { nama_kelas: 'Kelas Uji Silang', deskripsi: 'Isolasi kelas' }, admin.token);
    env.call('apiCall', 'admin.assignKelasMember', { siswa_id: siswa4.user.id, kelas_id: tempKelas.id }, admin.token);
    global.__tempTestKelasId = tempKelas.id;

    const queue = env.call('apiCall', 'guru.getKoreksiQueue', {}, guru1.token);
    assert.strictEqual(queue.some(q => q.siswa_id === siswa1.user.id), true);
    assert.strictEqual(queue.some(q => q.siswa_id === siswa4.user.id), false);

    const s1Attempt = queue.find(q => q.siswa_id === siswa1.user.id);
    const detail = env.call('apiCall', 'guru.getAttemptForCorrection', { percobaanId: s1Attempt.percobaan_id }, guru1.token);
    assert.strictEqual(detail.manualItems.length, 10);

    const q16 = detail.manualItems.find(m => m.soal_id === 'SOL-B1-16');
    assert.strictEqual(q16.saran.suggestedScore, 4);

    const qAdmin = env.call('apiCall', 'guru.getKoreksiQueue', {}, admin.token);
    const s4Attempt = qAdmin.find(q => q.siswa_id === siswa4.user.id);
    assert.throws(() => env.call('apiCall', 'guru.getAttemptForCorrection', { percobaanId: s4Attempt.percobaan_id }, guru1.token), /cakupan/);

    assert.throws(() => env.call('apiCall', 'guru.saveManualGrades', {
      percobaan_id: s1Attempt.percobaan_id,
      grades: [{ soal_id: 'SOL-B1-16', skor: 99, komentar_guru: 'Terlalu besar' }]
    }, guru1.token), /antara 0 dan 4/);

    const saved = env.call('apiCall', 'guru.saveManualGrades', {
      percobaan_id: s1Attempt.percobaan_id,
      grades: [
        { soal_id: 'SOL-B1-16', skor: 4, komentar_guru: 'Tepat!' },
        { soal_id: 'SOL-B1-21', skor: 8, komentar_guru: 'Langkah bagus.' }
      ]
    }, guru1.token);
    assert.strictEqual(saved.percobaan.status, 'selesai');
    assert.strictEqual(saved.percobaan.skor_manual, 12);
    assert.strictEqual(saved.percobaan.nilai_akhir, 14);
  });

  test('9. Alur Tugas, Progres Materi, Gamifikasi, Leaderboard, dan Rekap Nilai', () => {
    const tugas = env.call('apiCall', 'guru.saveTugas', {
      kelas_id: 'KLS-3A',
      bab_no: 1,
      judul: 'Tugas Nilai Tempat',
      instruksi: 'Tuliskan bentuk panjang 456.',
      tenggat: '2026-12-31',
      skor_maks: 100
    }, guru1.token);

    const tList4 = env.call('apiCall', 'siswa.getTugasList', {}, siswa4.token);
    assert.strictEqual(tList4.some(t => t.id === tugas.id), false);

    const sub = env.call('apiCall', 'siswa.submitTugas', { tugas_id: tugas.id, jawaban: '400 + 50 + 6' }, siswa1.token);
    assert.ok(sub.id);
    const graded = env.call('apiCall', 'guru.gradePengumpulan', { pengumpulan_id: sub.id, nilai: 95, komentar: 'Hebat!' }, guru1.token);
    assert.strictEqual(graded.nilai, 95);

    const mRes = env.call('apiCall', 'siswa.markMateriDone', { materiId: 'MAT-B1-1' }, siswa1.token);
    assert.strictEqual(mRes.newlyCompleted, true);
    assert.ok(mRes.user.poin > 0);

    const rekap = env.call('apiCall', 'guru.getRekapNilai', { kelasId: 'KLS-3A' }, guru1.token);
    const rS1 = rekap.rows.find(r => r.siswa_id === siswa1.user.id);
    assert.strictEqual(rS1.eval_bab1, 14);
    assert.strictEqual(rS1.avg_tugas, 95);

    const lb = env.call('apiCall', 'siswa.getLeaderboard', {}, siswa1.token);
    assert.strictEqual(lb.aktif, true);
    assert.ok(lb.entries.length >= 1);

    // Kembalikan siswa4 ke KLS-3A dan hapus kelas uji sementara
    env.call('apiCall', 'admin.assignKelasMember', { siswa_id: siswa4.user.id, kelas_id: 'KLS-3A' }, admin.token);
    if (global.__tempTestKelasId) {
      env.call('apiCall', 'admin.deleteKelas', { id: global.__tempTestKelasId }, admin.token);
    }
  });

  test('10. Acak soal/pilihan, UTS disusun dari bank soal, dan validasi timer server', () => {
    // guru1 menyusun UTS khusus Kelas 3A Bab 1-2 dengan acak soal & acak pilihan
    const customUjian = env.call('apiCall', 'guru.saveUjian', {
      kategori: 'uts',
      bab_no: '1,2',
      kelas_id: 'KLS-3A',
      judul: 'UTS Acak 3A',
      durasi_menit: 1,
      acak_soal: true,
      acak_pilihan: true,
      maks_percobaan: 2,
      tampilkan_pembahasan: true,
      status: 'aktif',
      soalIds: ['SOL-B1-01', 'SOL-B2-01']
    }, guru1.token);
    assert.ok(customUjian.id);

    // guru1 tidak boleh membuat UAS mencakup Bab 4 (di luar bab_ids [1,2,3])
    assert.throws(() => env.call('apiCall', 'guru.saveUjian', {
      kategori: 'uas', bab_no: '1,4', kelas_id: 'KLS-3A', judul: 'UAS Ilegal', soalIds: ['SOL-B1-01']
    }, guru1.token), /cakupan/);

    const st = env.call('apiCall', 'siswa.startUjian', { ujianId: customUjian.id }, siswa1.token);
    assert.strictEqual(st.soalList.length, 2);
    // Pastikan setiap opsi tetap punya key asli ('A'..'D')
    const q1 = st.soalList.find(q => q.id === 'SOL-B1-01');
    assert.strictEqual(q1.opsi.length, 4);
    env.call('apiCall', 'siswa.saveJawaban', { percobaanId: st.percobaan.id, soalId: 'SOL-B1-01', jawaban: 'B' }, siswa1.token);

    // Simulasikan waktu mulai 2 menit yang lalu agar server mendeteksi waktu habis
    env.call('updateRowById', 'Percobaan', st.percobaan.id, {
      mulai: new Date(Date.now() - 120 * 1000).toISOString()
    });
    const expiredCheck = env.call('apiCall', 'siswa.startUjian', { ujianId: customUjian.id }, siswa1.token);
    assert.strictEqual(expiredCheck.expiredAutoSubmitted, true);
    assert.strictEqual(expiredCheck.result.percobaan.status, 'selesai');
    assert.strictEqual(expiredCheck.result.percobaan.skor_otomatis, 2);
  });

  test('11. Admin impor CSV, ganti password, upload file aman, dan cadangan JSON', () => {
    const imp = env.call('apiCall', 'admin.importUsersCsv', {
      csvText: 'username,nama,role,password,kelas_id\nsiswa6,Fajar Nugroho,siswa,fajar123,KLS-3A\nsiswa1,Duplikat,siswa,xxx,KLS-3A',
      defaultKelasId: 'KLS-3A'
    }, admin.token);
    assert.strictEqual(imp.created, 1);
    assert.strictEqual(imp.skipped.length, 1);

    const s6 = env.call('apiCall', 'login', { username: 'siswa6', password: 'fajar123' });
    assert.strictEqual(s6.user.nama, 'Fajar Nugroho');

    // Ganti password & login ulang
    env.call('apiCall', 'changePassword', { oldPassword: 'fajar123', newPassword: 'baru456' }, s6.token);
    const s6New = env.call('apiCall', 'login', { username: 'siswa6', password: 'baru456' });
    assert.strictEqual(s6New.user.username, 'siswa6');

    // Validasi tipe file upload: tolak HTML/JS, terima PNG
    assert.throws(() => env.call('apiCall', 'guru.uploadFile', {
      folder: 'materi', fileName: 'evil.html', mimeType: 'text/html', base64Data: Buffer.from('<h1>x</h1>').toString('base64')
    }, admin.token), /Tipe file tidak diizinkan/);

    const upOk = env.call('apiCall', 'guru.uploadFile', {
      folder: 'materi', fileName: 'bangun.png', mimeType: 'image/png', base64Data: Buffer.from('fakepng').toString('base64')
    }, admin.token);
    assert.ok(upOk.url.includes('drive.google.com'));

    const backup = env.call('apiCall', 'admin.exportBackup', {}, admin.token);
    assert.ok(backup.sheets.Bab.length === 5);
    assert.strictEqual(backup.sheets.Pengguna[0].password_hash, undefined);
  });

  test('12. Render HTML doGet(), I18n ID/EN lengkap, Dark Mode CSS, sintaks JS valid, dan bebas alert()/confirm()', () => {
    const out = env.call('doGet');
    const html = out.getContent();
    assert.ok(html.includes('MathSmart'));
    assert.ok(html.includes('ms-mascot'));
    assert.ok(html.includes('siswaShell'));
    assert.ok(html.includes('staffShell'));
    assert.ok(html.includes('body.dark-mode'));
    assert.ok(html.includes('toggleTheme()'));
    assert.ok(html.includes("setLang('en')"));

    const i18nHtml = fs.readFileSync(path.join(__dirname, '..', 'src', 'I18n.html'), 'utf8');
    const i18nMatch = i18nHtml.match(/<script>([\s\S]*)<\/script>/);
    assert.ok(i18nMatch, 'Tag <script> di I18n.html tidak ditemukan');
    const i18nCtx = vm.createContext({});
    vm.runInContext(i18nMatch[1], i18nCtx, { filename: 'I18n.html' });
    const idKeys = Object.keys(i18nCtx.I18N.id).sort();
    const enKeys = Object.keys(i18nCtx.I18N.en).sort();
    assert.deepStrictEqual(idKeys, enKeys, 'Kunci I18N id dan en harus sama persis');

    const scriptHtml = fs.readFileSync(path.join(__dirname, '..', 'src', 'Script.html'), 'utf8');
    const jsMatch = scriptHtml.match(/<script>([\s\S]*)<\/script>/);
    assert.ok(jsMatch, 'Tag <script> di Script.html tidak ditemukan');
    new vm.Script(jsMatch[1], { filename: 'Script.html' });

    const srcDir = path.join(__dirname, '..', 'src');
    for (const f of fs.readdirSync(srcDir)) {
      if (f.endsWith('.html')) {
        const content = fs.readFileSync(path.join(srcDir, f), 'utf8');
        assert.strictEqual(/\b(alert|confirm|prompt)\s*\(/.test(content), false, `Ditemukan alert/confirm bawaan di ${f}`);
      }
    }
  });

  test('13. Pisah Latihan Soal 25 Soal (Bentuk Evaluasi) dan Penilaian UTS & UAS', () => {
    const dash = env.call('apiCall', 'siswa.getDashboard', {}, siswa1.token);
    assert.ok(Array.isArray(dash.latihanSoalList) && dash.latihanSoalList.length >= 1, 'latihanSoalList harus tersedia');
    assert.ok(Array.isArray(dash.utsUasList) && dash.utsUasList.length >= 1, 'utsUasList harus tersedia');
    assert.ok(dash.utsUasList.every(u => u.kategori === 'uts' || u.kategori === 'uas'));

    const latList = env.call('apiCall', 'siswa.getUjianList', { kategori: 'latihan_all' }, siswa1.token);
    assert.ok(latList.length >= 5);
    assert.ok(latList.every(u => u.kategori === 'latihan' || u.kategori === 'evaluasi_bab'));
    const evalBab1 = latList.find(u => u.id === 'UJN-EVAL-BAB1');
    assert.ok(evalBab1, 'UJN-EVAL-BAB1 (Bentuk Evaluasi 25 soal) harus muncul di latihan_all');
    assert.strictEqual(evalBab1.jumlah_soal, 25);
    assert.strictEqual(evalBab1.rincian_soal.pg, 15);
    assert.strictEqual(evalBab1.rincian_soal.isian_singkat, 5);
    assert.strictEqual(evalBab1.rincian_soal.essay, 5);
    assert.strictEqual(evalBab1.rincian_soal.bs, 0);

    const utsUasList = env.call('apiCall', 'siswa.getUjianList', { kategori: 'uts_uas' }, siswa1.token);
    assert.ok(utsUasList.length >= 2);
    assert.ok(utsUasList.every(u => u.kategori === 'uts' || u.kategori === 'uas'));

    const guruUjian = env.call('apiCall', 'guru.getUjianList', {}, admin.token);
    const gEval1 = guruUjian.find(u => u.id === 'UJN-EVAL-BAB1');
    assert.ok(gEval1 && gEval1.rincian_soal && gEval1.rincian_soal.pg === 15);
  });

  test('14. Fitur baru: duplikat ujian, ilustrasi svg://, schoolMeta, dan bersih sesi kedaluwarsa', () => {
    const dup = env.call('apiCall', 'guru.duplicateUjian', { ujianId: 'UJN-EVAL-BAB1' }, guru1.token);
    assert.strictEqual(dup.status, 'draft');
    assert.ok(dup.judul.includes('(Salinan)'));
    const dupDet = env.call('apiCall', 'guru.getUjianDetail', { ujianId: dup.id }, guru1.token);
    assert.strictEqual(dupDet.soalIds.length, 25);

    // guru4 tidak berhak duplikat ujian tanpa izin evaluasi_bab
    assert.throws(() => env.call('apiCall', 'guru.duplicateUjian', { ujianId: 'UJN-EVAL-BAB1' }, guru4.token), /Akses ditolak/);

    // Ilustrasi svg:// diterima pada soal/materi dan URL tidak aman ditolak
    const matSvg = env.call('apiCall', 'guru.saveMateri', {
      bab_no: 1, kelas_id: 'KLS-3A', urutan: 10, judul: 'Visual Nilai Tempat',
      isi_html: '<p>Contoh</p>', gambar_url: 'svg://blok_ratusan'
    }, guru1.token);
    assert.strictEqual(matSvg.gambar_url, 'svg://blok_ratusan');
    assert.throws(() => env.call('apiCall', 'guru.saveMateri', {
      bab_no: 1, kelas_id: 'KLS-3A', urutan: 11, judul: 'Bad URL',
      isi_html: '<p>x</p>', gambar_url: 'javascript:alert(1)'
    }, guru1.token), /tidak valid/);

    const meta = env.call('apiCall', 'getSchoolMeta', {}, siswa1.token);
    assert.ok(meta.nama_sekolah);

    // Tambah sesi kedaluwarsa lalu bersihkan
    env.call('insertRow', 'Sesi', {
      token: 'OLD-TOK', user_id: admin.user.id, role: 'admin',
      kadaluarsa: new Date(Date.now() - 3600 * 1000).toISOString()
    }, 'SES');
    const cln = env.call('apiCall', 'admin.cleanupSessions', {}, admin.token);
    assert.ok(cln.deleted >= 1);
  });

  test('15. Revisi menu per role, daftar seluruh anggota siswa, dan migrasi Kelas 3A tunggal', () => {
    // 1. guru.getSiswaKelas mengembalikan allSiswa berisi seluruh siswa
    const sk = env.call('apiCall', 'guru.getSiswaKelas', { kelasId: 'KLS-3A' }, guru1.token);
    assert.ok(Array.isArray(sk.allSiswa));
    assert.ok(sk.allSiswa.length >= 5);
    const demoS = sk.allSiswa.filter(s => /^siswa[1-5]$/.test(s.username));
    assert.strictEqual(demoS.length, 5);
    assert.ok(demoS.every(s => s.kelas_id === 'KLS-3A'));

    // 2. Pastikan setupDatabase / ensureOnlyClass3A memigrasikan KLS-3B lama ke KLS-3A
    env.call('insertRow', 'Kelas', { id: 'KLS-3B', nama_kelas: 'Kelas 3B', deskripsi: 'Lama' });
    const resMig = env.call('setupDatabase');
    assert.strictEqual(resMig.ok, true);
    const kelasAfter = env.call('readSheet', 'Kelas', true);
    assert.strictEqual(kelasAfter.length, 1);
    assert.strictEqual(kelasAfter[0].id, 'KLS-3A');

    // 3. Pastikan markup menu revisi ter-render di HTML
    const rendered = env.call('doGet', {}).getContent();
    assert.ok(rendered.includes('latihan_soal'), 'Menu latihan_soal harus ada');
    assert.ok(rendered.includes('admin_anggota'), 'Menu admin_anggota harus ada');
    assert.ok(rendered.includes('loadSiswaLatihanSoal'), 'Fungsi loadSiswaLatihanSoal harus ada');
    assert.ok(rendered.includes('loadAdminAnggota'), 'Fungsi loadAdminAnggota harus ada');
  });

  test('16. Forum Diskusi Dashboard Siswa & Profil Pengembang Dashboard Guru', () => {
    const sDash = env.call('apiCall', 'siswa.getDashboard', {}, siswa1.token);
    assert.ok(Array.isArray(sDash.forumThreads) && sDash.forumThreads.length >= 1, 'Dashboard siswa wajib memuat forumThreads');
    assert.strictEqual(sDash.forumThreads[0].jumlah_balasan >= 1, true);

    const topic = env.call('apiCall', 'forum.create', {
      bab_no: 2,
      judul: 'Tanya Kalimat Matematika Pengurangan',
      isi: 'Bagaimana cara mengisi angka kosong di □ - 15 = 20?'
    }, siswa1.token);
    assert.ok(topic.id);
    assert.strictEqual(topic.penulis_role, 'siswa');
    assert.strictEqual(topic.bab_no, 2);

    const reply = env.call('apiCall', 'forum.create', {
      parent_id: topic.id,
      isi: 'Tinggal jumlahkan 20 + 15 = 35 ya!'
    }, guru1.token);
    assert.strictEqual(reply.penulis_role, 'guru');

    // Balas spesifik ke chat tertentu (quote-reply) oleh siswa maupun guru
    const quoteReply = env.call('apiCall', 'forum.create', {
      parent_id: topic.id,
      reply_to_id: reply.id,
      isi: 'Terima kasih Bu Sari, sekarang saya paham!'
    }, siswa1.token);
    assert.strictEqual(quoteReply.reply_to_id, reply.id);
    assert.ok(quoteReply.reply_to_isi.includes('20 + 15 = 35'));

    // Upload & kirim gambar di forum diskusi (bisa oleh siswa maupun guru, termasuk kirim gambar saja tanpa teks)
    const upForumSiswa = env.call('apiCall', 'guru.uploadFile', {
      folder: 'forum',
      fileName: 'coretan_soal.png',
      mimeType: 'image/png',
      base64Data: Buffer.from('fakepngforum').toString('base64')
    }, siswa1.token);
    assert.ok(upForumSiswa.id && upForumSiswa.url.includes('drive.google.com/thumbnail?id='));
    const imgReply = env.call('apiCall', 'forum.create', {
      parent_id: topic.id,
      gambar_url: upForumSiswa.url,
      isi: ''
    }, siswa1.token);
    assert.strictEqual(imgReply.gambar_url, upForumSiswa.url);

    const filtered = env.call('apiCall', 'forum.list', { babNo: 2 }, siswa1.token);
    const foundTopic = filtered.find(t => t.id === topic.id);
    assert.ok(foundTopic && foundTopic.jumlah_balasan === 3);
    assert.strictEqual(foundTopic.balasan[1].reply_to_id, reply.id);
    assert.strictEqual(foundTopic.balasan[2].gambar_url, upForumSiswa.url);

    // Siswa lain tidak boleh menghapus topik milik siswa1
    assert.throws(() => env.call('apiCall', 'forum.delete', { id: topic.id }, siswa4.token), /Akses ditolak/);

    // Guru dashboard memuat Profil Pengembang (foto + biografi)
    const gDash = env.call('apiCall', 'guru.getDashboard', {}, guru1.token);
    assert.ok(gDash.devProfile && gDash.devProfile.nama && gDash.devProfile.foto_url && gDash.devProfile.biografi);
    assert.ok(Array.isArray(gDash.forumThreads) && gDash.forumThreads.length >= 1);

    // Siswa tidak boleh mengubah profil pengembang, URL berbahaya ditolak, Guru bisa menyimpan foto + bio
    assert.throws(() => env.call('apiCall', 'guru.saveDevProfile', { nama: 'Hacker' }, siswa1.token), /Akses ditolak/);
    assert.throws(() => env.call('apiCall', 'guru.saveDevProfile', {
      nama: 'Pengembang', foto_url: 'javascript:alert(1)'
    }, guru1.token), /tidak valid/);

    const savedDev = env.call('apiCall', 'guru.saveDevProfile', {
      nama: 'Ahmad Developer',
      peran: 'Pengembang LMS MathSmart',
      instansi: 'Universitas Pendidikan',
      email: 'ahmad@contoh.id',
      foto_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==',
      biografi: 'Lulusan Pendidikan Matematika yang fokus pada media ajar SD.'
    }, guru1.token);
    assert.strictEqual(savedDev.nama, 'Ahmad Developer');
    assert.ok(savedDev.foto_url.startsWith('data:image/jpeg;base64,'));
    const g1SessionAfter = env.call('apiCall', 'checkSession', {}, guru1.token);
    assert.strictEqual(g1SessionAfter.user.nama, 'Ahmad Developer', 'Nama akun guru1 wajib ikut tersinkron tanpa S.Pd.');

    // Isolasi profil pengembang per guru: perubahan oleh guru1 tidak menimpa guru2/guru5
    const guru2Login = env.call('apiCall', 'login', { username: 'guru2', password: 'guru123' });
    const g2Dash = env.call('apiCall', 'guru.getDashboard', {}, guru2Login.token);
    assert.notStrictEqual(g2Dash.devProfile.nama, 'Ahmad Developer', 'Profil guru2 tidak boleh tertimpa oleh guru1');
    assert.strictEqual(g2Dash.devProfile.foto_url, 'svg://dev_avatar', 'Foto guru2 harus tetap terpisah dari guru1');
    const savedDevG2 = env.call('apiCall', 'guru.saveDevProfile', {
      nama: 'Pak Budi Santoso',
      foto_url: 'https://drive.google.com/thumbnail?id=GURU2FOTO&sz=w1200',
      biografi: 'Biografi khusus Guru 2.'
    }, guru2Login.token);
    assert.strictEqual(savedDevG2.nama, 'Pak Budi Santoso');
    const g1DashAfter = env.call('apiCall', 'guru.getDashboard', {}, guru1.token);
    assert.strictEqual(g1DashAfter.devProfile.nama, 'Ahmad Developer', 'Profil guru1 harus tetap terjaga');
    assert.ok(g1DashAfter.devProfile.foto_url.startsWith('data:image/jpeg;base64,'), 'Foto guru1 harus tetap terjaga');

    // Upload foto profil (bahkan dengan mimeType kosong -> infer dari ekstensi .jpg) + proxy media.getImageData
    const upProf = env.call('apiCall', 'guru.uploadFile', {
      folder: 'profil',
      fileName: 'foto_pengembang.jpg',
      mimeType: 'application/octet-stream',
      base64Data: Buffer.from('fakejpegbytes').toString('base64')
    }, guru1.token);
    assert.ok(upProf.id && upProf.url.includes('drive.google.com/thumbnail?id='));
    assert.ok(upProf.lh3Url.includes('lh3.googleusercontent.com/d/'));
    const imgProxy = env.call('apiCall', 'media.getImageData', { fileId: upProf.id }, siswa1.token);
    assert.ok(imgProxy.dataUrl.startsWith('data:image/jpeg;base64,'));

    // Sinkronisasi forum: topik yang dibuat Guru langsung muncul di forum Siswa & seluruh 6 guru + 5 siswa + admin
    const guruTopic = env.call('apiCall', 'forum.create', {
      bab_no: 3,
      judul: 'Diskusi Pengukuran Panjang dari Guru',
      isi: 'Anak-anak, sebutkan benda yang diukur dengan sentimeter!'
    }, guru1.token);
    const siswaSeeGuruTopic = env.call('apiCall', 'forum.list', { babNo: 3 }, siswa1.token);
    assert.ok(siswaSeeGuruTopic.some(t => t.id === guruTopic.id), 'Topik dari Guru wajib sinkron tampil di Forum Siswa');

    // Verifikasi seluruh akun guru1..guru6, siswa1..siswa5, dan admin melihat topik yang sama
    const allForumAccounts = [
      ['admin', 'admin123'],
      ['guru1', 'guru123'], ['guru2', 'guru123'], ['guru3', 'guru123'],
      ['guru4', 'guru123'], ['guru5', 'guru123'], ['guru6', 'guru123'],
      ['siswa1', 'siswa123'], ['siswa2', 'siswa123'], ['siswa3', 'siswa123'],
      ['siswa4', 'siswa123'], ['siswa5', 'siswa123']
    ];
    for (const [u, p] of allForumAccounts) {
      const lg = env.call('apiCall', 'login', { username: u, password: p });
      const ths = env.call('apiCall', 'forum.list', {}, lg.token);
      assert.ok(ths.some(t => t.id === guruTopic.id), `Akun ${u} wajib melihat topik forum yang sama`);
    }

    // Forum per Sub-Bab (Materi): ambil sub-bab, buat topik terikat sub-bab, filter per materiId
    const subBabs = env.call('apiCall', 'forum.subBabs', {}, guru1.token);
    assert.ok(Array.isArray(subBabs) && subBabs.length >= 2, 'Daftar sub-bab untuk forum wajib tersedia');
    const targetSub = subBabs[0];
    const subTopic = env.call('apiCall', 'forum.create', {
      bab_no: targetSub.bab_no,
      materi_id: targetSub.id,
      judul: 'Diskusi Sub-Bab ' + targetSub.judul,
      isi: 'Mari berdiskusi khusus tentang sub-bab ini.'
    }, guru1.token);
    assert.strictEqual(subTopic.materi_id, targetSub.id);
    const filteredSub = env.call('apiCall', 'forum.list', { materiId: targetSub.id }, siswa1.token);
    assert.ok(filteredSub.some(t => t.id === subTopic.id && t.materi_judul === targetSub.judul), 'Filter forum per sub-bab wajib menampilkan topik terkait');

    const rendered = env.call('doGet', {}).getContent();
    assert.ok(rendered.includes('ic-chat'));
    assert.ok(rendered.includes('dev-avatar'));
    assert.ok(rendered.includes('data-sview="forum"'), 'Tab Forum Diskusi wajib ada di navigasi siswa');
    assert.ok(rendered.includes('loadSiswaForum'), 'Fungsi loadSiswaForum wajib ada');
    assert.ok(rendered.includes('loadStaffForum'), 'Fungsi loadStaffForum untuk Guru/Admin wajib ada');
    assert.ok(rendered.includes('openMateriSubBabForum'), 'Forum per sub-bab di halaman Materi & Bab wajib ada');
    assert.ok(rendered.includes('forumSubBabSelect'), 'Filter sub-bab di Forum Diskusi wajib ada');
    assert.ok(rendered.includes('startForumLiveSync'), 'Auto-sync live chat forum wajib ada');
    assert.ok(rendered.includes('sendLiveForumChat'), 'Live chat composer forum wajib ada');
    assert.ok(rendered.includes('setForumReplyTo'), 'Fitur reply chat tertentu wajib ada');
    assert.ok(rendered.includes('forumReplyBar'), 'Bar pratinjau reply chat wajib ada');
    assert.ok(rendered.includes('onForumChatImgUploaded'), 'Upload gambar di live chat forum wajib ada');
    assert.ok(rendered.includes('forumImgBar'), 'Bar pratinjau gambar forum wajib ada');
    assert.ok(rendered.includes('forumNavBadge'), 'Badge notifikasi diskusi guru di tab siswa wajib ada');
    assert.ok(rendered.includes('staffForumBadge'), 'Badge notifikasi diskusi siswa di sidebar guru/admin wajib ada');
    assert.ok(rendered.includes('staffSiswaForumAlert'), 'Banner notifikasi diskusi siswa di dashboard guru wajib ada');
    assert.ok(rendered.includes('login-hero-pane'), 'Halaman login split-screen modern wajib ada');
    assert.ok(rendered.includes('toggleLoginPassword'), 'Tombol lihat/sembunyikan kata sandi login wajib ada');
    assert.ok(rendered.includes('startSiswaForumWatcher'), 'Watcher notifikasi diskusi guru real-time wajib ada');
    assert.ok(rendered.includes('openMathLabModal'), 'Lab Hitung Visual Kelas 3 SD wajib ada');
    assert.ok(rendered.includes('staff-hero'), 'Hero banner modern Guru/Admin wajib ada');
    assert.ok(rendered.includes('stat-card'), 'Kartu KPI modern Guru/Admin wajib ada');
    assert.ok(rendered.includes('parent-report-banner'), 'Banner laporan orang tua modern wajib ada');
    assert.ok(rendered.includes('nav_st_forum'), 'Menu Forum Diskusi di sidebar Guru/Admin wajib ada');
    assert.ok(rendered.includes('onDevPhotoUploaded'), 'Handler upload foto pengembang wajib ada');
    assert.ok(rendered.includes('handleDriveImgError'), 'Fallback pemuat gambar Drive wajib ada');
    assert.ok(rendered.includes('renderForumCardInner'));
    assert.ok(rendered.includes('renderDeveloperProfileCard'));
    assert.ok(rendered.includes('confirmBackdrop'), 'Layer konfirmasi khusus harus ada');
    assert.ok(rendered.includes('confirmAddOrEdit'), 'Konfirmasi tambah/edit harus ada');
    assert.ok(!rendered.includes('postLoginSplash'), 'Splash screen delay lama harus sudah dihapus');
    assert.ok(Array.isArray(siswa1.kelasList) && Array.isArray(siswa1.babList) && siswa1.dashboard, 'Login siswa wajib mengembalikan bootstrap dashboard langsung');
    assert.ok(Array.isArray(guru1.kelasList) && guru1.dashboard && guru1.dashboard.devProfile, 'Login guru wajib mengembalikan bootstrap dashboard langsung');
  });

  console.log(`\nRingkasan Uji: ${passed} lulus, ${failed} gagal.`);
  if (failed > 0) process.exit(1);
}

run();
