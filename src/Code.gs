/**
 * Code.gs — Titik masuk Web App (doGet), template include(), dan router API terpusat.
 */

function doGet() {
  var tpl = HtmlService.createTemplateFromFile('Index');
  return tpl
    .evaluate()
    .setTitle('MathSmart — LMS Matematika Kelas III SD')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Router API terpusat yang dipanggil klien melalui google.script.run.apiCall(action, payload, token).
 * Setiap endpoint memverifikasi sesi, role, dan izin di server.
 */
function apiCall(action, payload, token) {
  clearRequestCache();
  payload = payload || {};

  // Endpoint publik (tanpa sesi)
  if (action === 'login') {
    return attachBootstrapData(loginUser(payload.username, payload.password));
  }
  if (action === 'logout') {
    return logoutUser(token);
  }
  if (action === 'checkSession') {
    return attachBootstrapData(verifySession(token));
  }

  // Semua aksi di bawah ini wajib memiliki sesi valid
  var session = verifySession(token);

  switch (action) {
    // --- Profil & Bersama ---
    case 'changePassword':
      return changeMyPassword(session, payload.oldPassword, payload.newPassword);
    case 'getPublicAnnouncements':
      return listAnnouncementsForUser(session);
    case 'getKelasList':
      return listKelasForUser(session);
    case 'getBabList':
      return listBabAll();
    case 'getSchoolMeta':
      return getSchoolMetaMap();
    case 'forum.list':
      requireAuth(token, ['siswa', 'guru', 'admin']);
      return forumListThreads(session, payload.babNo, payload.materiId);
    case 'forum.subBabs':
      requireAuth(token, ['siswa', 'guru', 'admin']);
      return forumListSubBabs(session);
    case 'forum.create':
      requireAuth(token, ['siswa', 'guru', 'admin']);
      return forumCreatePost(session, payload);
    case 'forum.delete':
      requireAuth(token, ['siswa', 'guru', 'admin']);
      return forumDeletePost(session, payload.id);
    case 'media.getImageData':
      requireAuth(token, ['siswa', 'guru', 'admin']);
      return getDriveImageDataUrl(payload.fileId);

    // --- Siswa ---
    case 'siswa.getDashboard':
      requireAuth(token, ['siswa']);
      return siswaGetDashboard(session);
    case 'siswa.getMateriList':
      requireAuth(token, ['siswa']);
      return siswaGetMateriList(session, payload.babNo);
    case 'siswa.getMateriDetail':
      requireAuth(token, ['siswa']);
      return siswaGetMateriDetail(session, payload.materiId);
    case 'siswa.markMateriDone':
      requireAuth(token, ['siswa']);
      return siswaMarkMateriDone(session, payload.materiId);
    case 'siswa.getTugasList':
      requireAuth(token, ['siswa']);
      return siswaGetTugasList(session);
    case 'siswa.submitTugas':
      requireAuth(token, ['siswa']);
      return siswaSubmitTugas(session, payload);
    case 'siswa.getUjianList':
      requireAuth(token, ['siswa']);
      return siswaGetUjianList(session, payload.kategori);
    case 'siswa.startUjian':
      requireAuth(token, ['siswa']);
      return ujianStartAttempt(session, payload.ujianId);
    case 'siswa.saveJawaban':
      requireAuth(token, ['siswa']);
      return ujianSaveAnswer(session, payload.percobaanId, payload.soalId, payload.jawaban);
    case 'siswa.submitUjian':
      requireAuth(token, ['siswa']);
      return ujianSubmitAttempt(session, payload.percobaanId);
    case 'siswa.getAttemptResult':
      requireAuth(token, ['siswa']);
      return ujianGetAttemptResult(session, payload.percobaanId);
    case 'siswa.getNilaiDanPrestasi':
      requireAuth(token, ['siswa']);
      return siswaGetGradesAndBadges(session);
    case 'siswa.getLeaderboard':
      requireAuth(token, ['siswa']);
      return siswaGetLeaderboard(session);

    // --- Guru & Admin ---
    case 'guru.getDashboard':
      requireAuth(token, ['guru', 'admin']);
      return guruGetDashboard(session);
    case 'guru.getMateri':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'materi');
      return guruListMateri(session, payload.babNo);
    case 'guru.saveMateri':
      requireAuth(token, ['guru', 'admin']);
      return guruSaveMateri(session, payload);
    case 'guru.deleteMateri':
      requireAuth(token, ['guru', 'admin']);
      return guruDeleteMateri(session, payload.id);
    case 'guru.updateBabIdentitas':
      requireAuth(token, ['guru', 'admin']);
      return guruUpdateBabIdentitas(session, payload);
    case 'guru.uploadFile':
      requireAuth(token, ['guru', 'admin', 'siswa']);
      return handleUploadFile(session, payload);
    case 'guru.getTugas':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'tugas');
      return guruListTugas(session);
    case 'guru.saveTugas':
      requireAuth(token, ['guru', 'admin']);
      return guruSaveTugas(session, payload);
    case 'guru.deleteTugas':
      requireAuth(token, ['guru', 'admin']);
      return guruDeleteTugas(session, payload.id);
    case 'guru.getPengumpulanTugas':
      requireAuth(token, ['guru', 'admin']);
      return guruGetTugasSubmissions(session, payload.tugasId);
    case 'guru.gradePengumpulan':
      requireAuth(token, ['guru', 'admin']);
      return guruGradeSubmission(session, payload);
    case 'guru.getSoalBank':
      requireAuth(token, ['guru', 'admin']);
      return guruListSoalBank(session, payload.babNo, payload.jenis);
    case 'guru.saveSoal':
      requireAuth(token, ['guru', 'admin']);
      return guruSaveSoal(session, payload);
    case 'guru.deleteSoal':
      requireAuth(token, ['guru', 'admin']);
      return guruDeleteSoal(session, payload.id);
    case 'guru.getUjianList':
      requireAuth(token, ['guru', 'admin']);
      return guruListUjian(session);
    case 'guru.getUjianDetail':
      requireAuth(token, ['guru', 'admin']);
      return guruGetUjianDetail(session, payload.ujianId);
    case 'guru.saveUjian':
      requireAuth(token, ['guru', 'admin']);
      return guruSaveUjian(session, payload);
    case 'guru.deleteUjian':
      requireAuth(token, ['guru', 'admin']);
      return guruDeleteUjian(session, payload.id);
    case 'guru.duplicateUjian':
      requireAuth(token, ['guru', 'admin']);
      return guruDuplicateUjian(session, payload.ujianId);
    case 'guru.getKoreksiQueue':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'koreksi_manual');
      return guruGetKoreksiQueue(session, payload.ujianId);
    case 'guru.getAttemptForCorrection':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'koreksi_manual');
      return guruGetAttemptForCorrection(session, payload.percobaanId);
    case 'guru.saveManualGrades':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'koreksi_manual');
      return guruSaveManualGrades(session, payload);
    case 'guru.getRekapNilai':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'rekap_nilai');
      return guruGetRekapNilai(session, payload);
    case 'guru.getPemantauanSiswa':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'rekap_nilai');
      return guruGetStudentMonitoring(session, payload.kelasId);
    case 'guru.getSiswaKelas':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'kelola_siswa');
      return guruGetSiswaKelas(session, payload.kelasId);
    case 'guru.manageSiswaKelas':
      requireAuth(token, ['guru', 'admin']);
      requireGuruPermission(session, 'kelola_siswa');
      return guruManageSiswaKelas(session, payload);
    case 'guru.savePengumuman':
      requireAuth(token, ['guru', 'admin']);
      return guruSaveAnnouncement(session, payload);
    case 'guru.deletePengumuman':
      requireAuth(token, ['guru', 'admin']);
      return guruDeleteAnnouncement(session, payload.id);
    case 'guru.saveDevProfile':
      requireAuth(token, ['guru', 'admin']);
      return guruSaveDeveloperProfile(session, payload);

    // --- Admin ---
    case 'admin.getUsers':
      requireAuth(token, ['admin']);
      return adminListUsers(session);
    case 'admin.saveUser':
      requireAuth(token, ['admin']);
      return adminSaveUser(session, payload);
    case 'admin.resetPassword':
      requireAuth(token, ['admin']);
      return adminResetPassword(session, payload.userId, payload.newPassword);
    case 'admin.importUsersCsv':
      requireAuth(token, ['admin']);
      return adminImportUsersCsv(session, payload.csvText, payload.defaultKelasId);
    case 'admin.getGuruPermissions':
      requireAuth(token, ['admin']);
      return adminGetAllGuruPermissions(session);
    case 'admin.saveGuruPermission':
      requireAuth(token, ['admin']);
      return adminSaveGuruPermission(session, payload);
    case 'admin.saveKelas':
      requireAuth(token, ['admin']);
      return adminSaveKelas(session, payload);
    case 'admin.deleteKelas':
      requireAuth(token, ['admin']);
      return adminDeleteKelas(session, payload.id);
    case 'admin.assignKelasMember':
      requireAuth(token, ['admin']);
      return adminAssignKelasMember(session, payload);
    case 'admin.getSystemData':
      requireAuth(token, ['admin']);
      return adminGetSystemData(session);
    case 'admin.saveSettings':
      requireAuth(token, ['admin']);
      return adminSaveSettings(session, payload.settings);
    case 'admin.exportBackup':
      requireAuth(token, ['admin']);
      return adminExportBackup(session);
    case 'admin.cleanupSessions':
      requireAuth(token, ['admin']);
      return adminCleanupExpiredSessions(session);

    default:
      throw new Error('Aksi API tidak dikenal: ' + action);
  }
}

function handleUploadFile(session, payload) {
  if (!payload || !payload.base64Data || !payload.fileName || !payload.mimeType) {
    throw new Error('Data unggahan file tidak lengkap.');
  }
  var folderMap = {
    materi: 'Materi',
    soal: 'Soal',
    tugas: 'Tugas',
    profil: 'Profil',
    forum: 'Forum'
  };
  var sub = folderMap[payload.folder] || 'Umum';
  if (session.user.role === 'siswa' && sub !== 'Tugas' && sub !== 'Profil' && sub !== 'Forum') {
    throw new Error('Siswa hanya dapat mengunggah file untuk Tugas, Profil, atau Forum.');
  }
  if (session.user.role === 'guru') {
    // Guru mengunggah sesuai konteks
  }
  return uploadFileToDrive(sub, payload.fileName, payload.mimeType, payload.base64Data);
}

function getSchoolMetaMap() {
  var rows = readSheet('Pengaturan');
  var out = {};
  for (var i = 0; i < rows.length; i++) {
    out[rows[i].kunci] = rows[i].nilai;
  }
  return out;
}

function attachBootstrapData(authRes) {
  if (!authRes || !authRes.user) return authRes;
  var session = {
    token: authRes.token,
    user: authRes.user,
    permissions: authRes.permissions
  };
  authRes.kelasList = listKelasForUser(session);
  authRes.babList = listBabAll();
  authRes.subBabList = forumListSubBabs(session);
  authRes.schoolMeta = getSchoolMetaMap();
  authRes.dashboard = (authRes.user.role === 'siswa')
    ? siswaGetDashboard(session)
    : guruGetDashboard(session);
  return authRes;
}

function listBabAll() {
  return readSheet('Bab').map(function (b) {
    return {
      id: b.id,
      no: Number(b.no),
      judul: b.judul,
      identitas: safeJsonParse(b.identitas_json, {}),
      tujuan: safeJsonParse(b.tujuan_json, [])
    };
  }).sort(function (a, b) { return a.no - b.no; });
}

function listKelasForUser(session) {
  var allKelas = readSheet('Kelas');
  if (session.user.role === 'admin') return allKelas;
  var allowed = session.permissions.kelas_ids || [];
  if (allowed.indexOf('*') >= 0) return allKelas;
  return allKelas.filter(function (k) {
    return allowed.indexOf(k.id) >= 0;
  });
}

function listAnnouncementsForUser(session) {
  var rows = readSheet('Pengumuman');
  var allowedKelas = session.permissions.kelas_ids || [];
  var isAll = session.user.role === 'admin' || allowedKelas.indexOf('*') >= 0;
  return rows.filter(function (r) {
    if (isAll) return true;
    return r.kelas_id === '*' || allowedKelas.indexOf(r.kelas_id) >= 0;
  }).sort(function (a, b) {
    return String(b.tgl_publikasi || b.dibuat_pada).localeCompare(String(a.tgl_publikasi || a.dibuat_pada));
  });
}
