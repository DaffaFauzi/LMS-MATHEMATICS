/**
 * Setup.gs — Inisialisasi Spreadsheet, seluruh sheet, folder Google Drive, akun demo, dan data awal.
 * Jalankan setupDatabase() sekali dari editor Apps Script (atau otomatis di harness lokal).
 */

function setupDatabase() {
  clearRequestCache();
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var ssId = props.getProperty('SPREADSHEET_ID');
  if (ssId) {
    try {
      ss = SpreadsheetApp.openById(ssId);
    } catch (e) {
      ss = null;
    }
  }
  if (!ss) {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  }
  if (!ss) {
    ss = SpreadsheetApp.create('MathSmart LMS - Matematika Kelas III SD');
  }
  props.setProperty('SPREADSHEET_ID', ss.getId());

  // 1. Pastikan seluruh sheet sesuai skema tersedia
  var sheetNames = Object.keys(SCHEMA_SHEETS);
  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    getOrCreateSheet(ss, name, SCHEMA_SHEETS[name]);
    invalidateSheetCache(name);
  }

  // Hapus Sheet1 bawaan bila masih kosong dan bukan bagian dari skema
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && defaultSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
    try {
      ss.deleteSheet(defaultSheet);
    } catch (e) {}
  }

  // 2. Buat folder Drive utama dan subfolder
  var driveInfo = ensureDriveFolders();

  // 3. Seed Kelas (hanya Kelas 3A sesuai revisi terbaru)
  if (readSheet('Kelas', true).length === 0) {
    insertRowsBatch('Kelas', [
      { id: 'KLS-3A', nama_kelas: 'Kelas 3A', deskripsi: 'Matematika Kelas III SD — Kelas 3A' }
    ], 'KLS');
  } else {
    ensureOnlyClass3A();
  }

  // 4. Seed Pengguna (admin, guru1-guru6, siswa1-siswa5) & AnggotaKelas & HakGuru
  if (readSheet('Pengguna', true).length === 0) {
    seedDemoUsersAndPermissions();
  }

  // 5. Seed Lencana
  if (readSheet('Lencana', true).length === 0) {
    insertRowsBatch('Lencana', [
      { id: 'BDG-1', kode: 'MATERI_PERTAMA', nama: 'Langkah Pertama', deskripsi: 'Menyelesaikan materi pertama di MathSmart.', ikon: 'star', syarat_json: JSON.stringify({ tipe: 'materi_selesai', min: 1 }) },
      { id: 'BDG-2', kode: 'PENJELAJAH_BAB', nama: 'Penjelajah Bab', deskripsi: 'Menyelesaikan minimal 3 materi pembelajaran.', ikon: 'compass', syarat_json: JSON.stringify({ tipe: 'materi_selesai', min: 3 }) },
      { id: 'BDG-3', kode: 'TUNTAS_SEMUA_MATERI', nama: 'Master Materi Kelas III', deskripsi: 'Menyelesaikan seluruh materi Bab 1 sampai Bab 5.', ikon: 'crown', syarat_json: JSON.stringify({ tipe: 'materi_selesai', min: 5 }) },
      { id: 'BDG-4', kode: 'UJIAN_PERTAMA', nama: 'Pejuang Kuis', deskripsi: 'Menyelesaikan latihan atau evaluasi pertama.', ikon: 'medal', syarat_json: JSON.stringify({ tipe: 'ujian_selesai', min: 1 }) },
      { id: 'BDG-5', kode: 'BINTANG_NILAI', nama: 'Bintang Matematika', deskripsi: 'Meraih nilai akhir minimal 85 pada evaluasi/ujian.', ikon: 'trophy', syarat_json: JSON.stringify({ tipe: 'nilai_min', min: 85 }) },
      { id: 'BDG-6', kode: 'POIN_200', nama: 'Kolektor Poin', deskripsi: 'Mengumpulkan minimal 200 poin belajar.', ikon: 'gem', syarat_json: JSON.stringify({ tipe: 'poin_min', min: 200 }) }
    ], 'BDG');
  }

  // 6. Seed Pengaturan Sistem
  if (readSheet('Pengaturan', true).length === 0) {
    insertRowsBatch('Pengaturan', [
      { id: 'CFG-1', kunci: 'nama_sekolah', nilai: 'SD Negeri Harapan Bangsa' },
      { id: 'CFG-2', kunci: 'tahun_ajaran', nilai: '2026/2027' },
      { id: 'CFG-3', kunci: 'semester', nilai: '1 & 2 (Kelas III SD)' },
      { id: 'CFG-4', kunci: 'cakupan_uts', nilai: '1,2,3' },
      { id: 'CFG-5', kunci: 'cakupan_uas', nilai: '1,2,3,4,5' },
      { id: 'CFG-6', kunci: 'aktif_gamifikasi', nilai: 'true' },
      { id: 'CFG-7', kunci: 'aktif_leaderboard', nilai: 'true' }
    ], 'CFG');
  }

  // 7. Seed Konten 5 Bab dari SeedData.gs (jika sudah tersedia)
  var seededContent = { bab: 0, materi: 0, soal: 0, ujian: 0 };
  if (typeof getSeedData === 'function' && readSheet('Bab', true).length === 0) {
    seededContent = seedCurriculumContent();
  }

  // 8. Seed Pengumuman awal
  if (readSheet('Pengumuman', true).length === 0) {
    insertRowsBatch('Pengumuman', [
      {
        id: 'ANN-1',
        kelas_id: '*',
        judul: 'Selamat Datang di MathSmart Kelas III SD!',
        isi: 'Halo anak-anak hebat! Pelajari materi Bab 1 sampai Bab 5 secara berurutan, lalu kerjakan latihan dan evaluasi untuk mengumpulkan poin serta lencana.',
        penulis_id: 'USR-ADMIN',
        tgl_publikasi: nowIso().slice(0, 10),
        penting: true
      },
      {
        id: 'ANN-2',
        kelas_id: 'KLS-3A',
        judul: 'Persiapan Evaluasi Bab 1 Kelas 3A',
        isi: 'Pastikan kalian sudah membaca materi Nilai Tempat dan Susun Pendek sebelum mengerjakan Evaluasi Bab 1.',
        penulis_id: 'USR-GURU1',
        tgl_publikasi: nowIso().slice(0, 10),
        penting: false
      }
    ], 'ANN');
  }

  // 9. Seed topik awal Forum Diskusi (tanpa menambah jumlah sheet inti)
  if (readSheet('Diskusi', true).length === 0) {
    var seedMats = readSheet('Materi', true);
    var firstSub = seedMats.filter(function (m) { return Number(m.bab_no) === 1; })[1] || seedMats[0] || null;
    insertRowsBatch('Diskusi', [
      {
        id: 'DSK-1',
        kelas_id: 'KLS-3A',
        bab_no: 1,
        materi_id: firstSub ? firstSub.id : '',
        materi_judul: firstSub ? firstSub.judul : '',
        penulis_id: 'USR-GURU1',
        penulis_nama: 'Ibu Sari Wulandari, S.Pd.',
        penulis_role: 'guru',
        parent_id: '',
        judul: 'Tanya Jawab Bab 1: Nilai Tempat Ratusan, Puluhan, dan Satuan',
        isi: 'Halo anak-anak Kelas 3A! Jika ada soal bilangan cacah sampai 1.000 atau penjumlahan susun pendek yang masih membingungkan, silakan tanya dan diskusikan di sini ya.'
      },
      {
        id: 'DSK-2',
        kelas_id: 'KLS-3A',
        bab_no: 1,
        materi_id: firstSub ? firstSub.id : '',
        materi_judul: firstSub ? firstSub.judul : '',
        penulis_id: 'USR-SISWA1',
        penulis_nama: 'Alya Putri',
        penulis_role: 'siswa',
        parent_id: 'DSK-1',
        judul: '',
        isi: 'Baik Bu Sari! Saya sudah memahami nilai tempat 345 = 3 ratusan + 4 puluhan + 5 satuan. Terima kasih penjelasannya!'
      }
    ], 'DSK');
  }

  return {
    ok: true,
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    driveFolderId: driveInfo.rootId,
    sheets: sheetNames.length,
    seededContent: seededContent
  };
}

function ensureDriveFolders() {
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty('DRIVE_ROOT_FOLDER_ID');
  var root = null;
  if (rootId) {
    try {
      root = DriveApp.getFolderById(rootId);
    } catch (e) {
      root = null;
    }
  }
  if (!root) {
    var iter = DriveApp.getFoldersByName('MathSmart_Assets');
    root = iter.hasNext() ? iter.next() : DriveApp.createFolder('MathSmart_Assets');
    props.setProperty('DRIVE_ROOT_FOLDER_ID', root.getId());
  }
  var subs = ['Materi', 'Soal', 'Tugas', 'Profil'];
  for (var i = 0; i < subs.length; i++) {
    var sIter = root.getFoldersByName(subs[i]);
    if (!sIter.hasNext()) {
      root.createFolder(subs[i]);
    }
  }
  return { rootId: root.getId(), rootUrl: root.getUrl() };
}

function seedDemoUsersAndPermissions() {
  function makeUser(id, username, pwd, nama, role, poin, level) {
    var salt = generateSalt();
    return {
      id: id,
      username: username,
      password_hash: hashPassword(pwd, salt),
      salt: salt,
      nama: nama,
      role: role,
      aktif: true,
      foto_url: '',
      poin: poin || 0,
      level: level || 1
    };
  }

  var users = [
    makeUser('USR-ADMIN', 'admin', 'admin123', 'Administrator Sekolah', 'admin', 0, 1),
    makeUser('USR-GURU1', 'guru1', 'guru123', 'Ibu Sari Wulandari, S.Pd.', 'guru', 0, 1),
    makeUser('USR-GURU2', 'guru2', 'guru123', 'Pak Budi Santoso, S.Pd.', 'guru', 0, 1),
    makeUser('USR-GURU3', 'guru3', 'guru123', 'Ibu Dewi Lestari, S.Pd.', 'guru', 0, 1),
    makeUser('USR-GURU4', 'guru4', 'guru123', 'Pak Ahmad Fauzi, S.Pd.', 'guru', 0, 1),
    makeUser('USR-GURU5', 'guru5', 'guru123', 'Ibu Rina Kartika, S.Pd.', 'guru', 0, 1),
    makeUser('USR-GURU6', 'guru6', 'guru123', 'Pak Hendra Wijaya, S.Pd.', 'guru', 0, 1),
    makeUser('USR-SISWA1', 'siswa1', 'siswa123', 'Alya Putri', 'siswa', 40, 1),
    makeUser('USR-SISWA2', 'siswa2', 'siswa123', 'Bima Pratama', 'siswa', 20, 1),
    makeUser('USR-SISWA3', 'siswa3', 'siswa123', 'Citra Lestari', 'siswa', 0, 1),
    makeUser('USR-SISWA4', 'siswa4', 'siswa123', 'Dito Saputra', 'siswa', 30, 1),
    makeUser('USR-SISWA5', 'siswa5', 'siswa123', 'Eka Ramadhani', 'siswa', 10, 1)
  ];
  insertRowsBatch('Pengguna', users, 'USR');

  insertRowsBatch('AnggotaKelas', [
    { id: 'AK-1', kelas_id: 'KLS-3A', siswa_id: 'USR-SISWA1' },
    { id: 'AK-2', kelas_id: 'KLS-3A', siswa_id: 'USR-SISWA2' },
    { id: 'AK-3', kelas_id: 'KLS-3A', siswa_id: 'USR-SISWA3' },
    { id: 'AK-4', kelas_id: 'KLS-3A', siswa_id: 'USR-SISWA4' },
    { id: 'AK-5', kelas_id: 'KLS-3A', siswa_id: 'USR-SISWA5' }
  ], 'AK');

  function makeHak(id, guruId, kelasIds, babIds, izinMap) {
    var izin = {};
    for (var i = 0; i < ALL_GURU_PERMISSIONS.length; i++) {
      var k = ALL_GURU_PERMISSIONS[i];
      izin[k] = Boolean(izinMap[k]);
    }
    return {
      id: id,
      guru_id: guruId,
      kelas_ids: JSON.stringify(kelasIds),
      bab_ids: JSON.stringify(babIds),
      izin_json: JSON.stringify(izin)
    };
  }

  insertRowsBatch('HakGuru', [
    makeHak('HG-1', 'USR-GURU1', ['KLS-3A'], [1, 2, 3], {
      materi: true, tugas: true, latihan: true, evaluasi_bab: true, uts_uas: true,
      koreksi_manual: true, rekap_nilai: true, kelola_siswa: true, pengumuman: true
    }),
    makeHak('HG-2', 'USR-GURU2', ['KLS-3A'], [1, 2, 3, 4, 5], {
      materi: true, tugas: true, latihan: true, evaluasi_bab: true, uts_uas: true,
      koreksi_manual: true, rekap_nilai: true, kelola_siswa: false, pengumuman: false
    }),
    makeHak('HG-3', 'USR-GURU3', ['KLS-3A'], [4, 5], {
      materi: true, tugas: false, latihan: true, evaluasi_bab: true, uts_uas: false,
      koreksi_manual: true, rekap_nilai: true, kelola_siswa: false, pengumuman: false
    }),
    makeHak('HG-4', 'USR-GURU4', ['KLS-3A'], [1, 2], {
      materi: true, tugas: true, latihan: false, evaluasi_bab: false, uts_uas: false,
      koreksi_manual: false, rekap_nilai: false, kelola_siswa: false, pengumuman: true
    }),
    makeHak('HG-5', 'USR-GURU5', ['KLS-3A'], [3, 4], {
      materi: false, tugas: false, latihan: true, evaluasi_bab: false, uts_uas: false,
      koreksi_manual: true, rekap_nilai: true, kelola_siswa: false, pengumuman: false
    }),
    makeHak('HG-6', 'USR-GURU6', ['KLS-3A'], [1, 2, 3, 4, 5], {
      materi: false, tugas: false, latihan: false, evaluasi_bab: false, uts_uas: false,
      koreksi_manual: false, rekap_nilai: true, kelola_siswa: true, pengumuman: true
    })
  ], 'HG');
}

function ensureOnlyClass3A() {
  var klsRows = readSheet('Kelas', true);
  var has3A = klsRows.some(function (k) { return k.id === 'KLS-3A'; });
  if (!has3A) {
    insertRow('Kelas', { id: 'KLS-3A', nama_kelas: 'Kelas 3A', deskripsi: 'Matematika Kelas III SD — Kelas 3A' }, 'KLS');
  }
  var has3B = klsRows.some(function (k) { return k.id === 'KLS-3B'; });
  if (has3B) {
    deleteRowById('Kelas', 'KLS-3B');
    readSheet('AnggotaKelas', true).forEach(function (ak) {
      if (ak.kelas_id === 'KLS-3B') updateRowById('AnggotaKelas', ak.id, { kelas_id: 'KLS-3A' });
    });
    readSheet('HakGuru', true).forEach(function (hg) {
      var kids = safeJsonParse(hg.kelas_ids, []);
      if (kids.indexOf('KLS-3B') >= 0) {
        var next = kids.filter(function (x) { return x !== 'KLS-3B'; });
        if (next.indexOf('KLS-3A') < 0) next.push('KLS-3A');
        updateRowById('HakGuru', hg.id, { kelas_ids: JSON.stringify(next) });
      }
    });
    readSheet('Materi', true).forEach(function (m) {
      if (m.kelas_id === 'KLS-3B') updateRowById('Materi', m.id, { kelas_id: 'KLS-3A' });
    });
    readSheet('Tugas', true).forEach(function (t) {
      if (t.kelas_id === 'KLS-3B') updateRowById('Tugas', t.id, { kelas_id: 'KLS-3A' });
    });
    readSheet('Ujian', true).forEach(function (u) {
      if (u.kelas_id === 'KLS-3B') updateRowById('Ujian', u.id, { kelas_id: 'KLS-3A' });
    });
    readSheet('Pengumuman', true).forEach(function (p) {
      if (p.kelas_id === 'KLS-3B') updateRowById('Pengumuman', p.id, { kelas_id: 'KLS-3A' });
    });
  }
}

function seedCurriculumContent() {
  var data = getSeedData();
  if (!data) return { bab: 0, materi: 0, soal: 0, ujian: 0 };

  if (data.bab && data.bab.length) {
    insertRowsBatch('Bab', data.bab, 'BAB');
  }
  if (data.materi && data.materi.length) {
    insertRowsBatch('Materi', data.materi, 'MAT');
  }
  if (data.soal && data.soal.length) {
    insertRowsBatch('Soal', data.soal, 'SOL');
  }
  if (data.ujian && data.ujian.length) {
    insertRowsBatch('Ujian', data.ujian, 'UJN');
  }
  if (data.soalUjian && data.soalUjian.length) {
    insertRowsBatch('SoalUjian', data.soalUjian, 'SUJ');
  }
  return {
    bab: (data.bab || []).length,
    materi: (data.materi || []).length,
    soal: (data.soal || []).length,
    ujian: (data.ujian || []).length
  };
}
