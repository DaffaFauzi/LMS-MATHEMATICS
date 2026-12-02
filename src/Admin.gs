/**
 * Admin.gs — API khusus Administrator: kelola akun, impor massal CSV, hak akses guru,
 * kelas & anggota, pengaturan sistem, log aktivitas, dan ekspor cadangan.
 */

function adminListUsers(session) {
  var users = readSheet('Pengguna', true).map(sanitizeUser);
  var memberships = readSheet('AnggotaKelas');
  var hakRows = readSheet('HakGuru');

  var kelasBySiswa = {};
  for (var i = 0; i < memberships.length; i++) {
    kelasBySiswa[memberships[i].siswa_id] = memberships[i].kelas_id;
  }

  var hakByGuru = {};
  for (var h = 0; h < hakRows.length; h++) {
    hakByGuru[hakRows[h].guru_id] = {
      kelas_ids: safeJsonParse(hakRows[h].kelas_ids, []),
      bab_ids: safeJsonParse(hakRows[h].bab_ids, []),
      izin: safeJsonParse(hakRows[h].izin_json, {})
    };
  }

  return users.map(function (u) {
    u.kelas_id = kelasBySiswa[u.id] || '';
    u.hak_guru = hakByGuru[u.id] || null;
    return u;
  });
}

function adminSaveUser(session, payload) {
  var id = payload.id ? String(payload.id).trim() : '';
  var username = String(payload.username || '').trim().toLowerCase();
  var nama = String(payload.nama || '').trim();
  var role = String(payload.role || '').trim().toLowerCase();
  var aktif = payload.aktif === undefined ? true : Boolean(payload.aktif);

  if (!username || !nama || ['admin', 'guru', 'siswa'].indexOf(role) < 0) {
    throw new Error('Username, nama, dan role (admin/guru/siswa) wajib diisi dengan benar.');
  }

  var allUsers = readSheet('Pengguna', true);
  for (var i = 0; i < allUsers.length; i++) {
    if (String(allUsers[i].username).toLowerCase() === username && String(allUsers[i].id) !== id) {
      throw new Error('Username "' + username + '" sudah dipakai.');
    }
  }

  var savedUser = null;
  if (id) {
    var existing = findById('Pengguna', id);
    if (!existing) throw new Error('Akun tidak ditemukan.');
    var patch = {
      username: username,
      nama: nama,
      role: role,
      aktif: aktif
    };
    if (payload.password && String(payload.password).length > 0) {
      if (String(payload.password).length < 6) throw new Error('Password minimal 6 karakter.');
      var s = generateSalt();
      patch.salt = s;
      patch.password_hash = hashPassword(payload.password, s);
    }
    savedUser = updateRowById('Pengguna', id, patch);
    writeLog(session.user, 'ADMIN_UPDATE_USER', username, { role: role, aktif: aktif });
  } else {
    var pwd = payload.password ? String(payload.password) : (role + '123');
    if (pwd.length < 6) throw new Error('Password minimal 6 karakter.');
    var salt = generateSalt();
    savedUser = insertRow('Pengguna', {
      username: username,
      password_hash: hashPassword(pwd, salt),
      salt: salt,
      nama: nama,
      role: role,
      aktif: aktif,
      foto_url: '',
      poin: 0,
      level: 1
    }, 'USR');
    writeLog(session.user, 'ADMIN_CREATE_USER', username, { role: role });
  }

  if (role === 'siswa' && payload.kelas_id) {
    adminAssignKelasMember(session, { siswa_id: savedUser.id, kelas_id: payload.kelas_id });
  }
  if (role === 'guru') {
    var existingHak = readSheet('HakGuru', true).filter(function (hg) {
      return String(hg.guru_id) === String(savedUser.id);
    });
    if (existingHak.length === 0) {
      insertRow('HakGuru', {
        guru_id: savedUser.id,
        kelas_ids: JSON.stringify(['KLS-3A']),
        bab_ids: JSON.stringify([1]),
        izin_json: JSON.stringify({ materi: true })
      }, 'HG');
    }
  }

  return sanitizeUser(savedUser);
}

function adminResetPassword(session, userId, newPassword) {
  if (!newPassword || String(newPassword).length < 6) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }
  var user = findById('Pengguna', userId);
  if (!user) throw new Error('Akun tidak ditemukan.');
  var salt = generateSalt();
  updateRowById('Pengguna', userId, {
    salt: salt,
    password_hash: hashPassword(String(newPassword), salt)
  });
  writeLog(session.user, 'ADMIN_RESET_PASSWORD', user.username, 'Reset kata sandi oleh Admin');
  return { ok: true, message: 'Password akun ' + user.username + ' berhasil direset.' };
}

function adminImportUsersCsv(session, csvText, defaultKelasId) {
  var lines = String(csvText || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  if (lines.length === 0) throw new Error('Data CSV kosong.');

  var existingUsers = readSheet('Pengguna', true);
  var usedNames = {};
  for (var u = 0; u < existingUsers.length; u++) {
    usedNames[String(existingUsers[u].username).toLowerCase()] = true;
  }

  var toInsert = [];
  var memberships = [];
  var gurusToInit = [];
  var skipped = [];

  for (var i = 0; i < lines.length; i++) {
    var cols = lines[i].split(',').map(function (c) { return c.trim(); });
    if (i === 0 && cols[0].toLowerCase() === 'username') continue;
    var uname = (cols[0] || '').toLowerCase();
    var nama = cols[1] || '';
    var role = (cols[2] || 'siswa').toLowerCase();
    var pwd = cols[3] || (role + '123');
    var kelasId = cols[4] || defaultKelasId || 'KLS-3A';

    if (!uname || !nama || ['admin', 'guru', 'siswa'].indexOf(role) < 0 || usedNames[uname]) {
      skipped.push(uname || ('baris-' + (i + 1)));
      continue;
    }
    usedNames[uname] = true;
    var uid = makeId('USR');
    var salt = generateSalt();
    toInsert.push({
      id: uid,
      username: uname,
      password_hash: hashPassword(pwd, salt),
      salt: salt,
      nama: nama,
      role: role,
      aktif: true,
      foto_url: '',
      poin: 0,
      level: 1
    });
    if (role === 'siswa' && kelasId) {
      memberships.push({ kelas_id: kelasId, siswa_id: uid });
    } else if (role === 'guru') {
      gurusToInit.push({
        guru_id: uid,
        kelas_ids: JSON.stringify([kelasId || 'KLS-3A']),
        bab_ids: JSON.stringify([1, 2, 3, 4, 5]),
        izin_json: JSON.stringify({ materi: true, tugas: true, rekap_nilai: true })
      });
    }
  }

  if (toInsert.length > 0) insertRowsBatch('Pengguna', toInsert, 'USR');
  if (memberships.length > 0) insertRowsBatch('AnggotaKelas', memberships, 'AK');
  if (gurusToInit.length > 0) insertRowsBatch('HakGuru', gurusToInit, 'HG');

  writeLog(session.user, 'ADMIN_IMPORT_CSV', 'Pengguna', { created: toInsert.length, skipped: skipped.length });
  return { created: toInsert.length, skipped: skipped };
}

function adminGetAllGuruPermissions(session) {
  var gurus = readSheet('Pengguna', true).filter(function (u) { return u.role === 'guru'; }).map(sanitizeUser);
  var hakRows = readSheet('HakGuru', true);
  var kelasList = readSheet('Kelas');
  var babList = listBabAll();

  var hakMap = {};
  for (var i = 0; i < hakRows.length; i++) {
    hakMap[hakRows[i].guru_id] = hakRows[i];
  }

  var list = gurus.map(function (g) {
    var h = hakMap[g.id];
    var izinRaw = h ? safeJsonParse(h.izin_json, {}) : {};
    var izin = {};
    for (var p = 0; p < ALL_GURU_PERMISSIONS.length; p++) {
      var k = ALL_GURU_PERMISSIONS[p];
      izin[k] = Boolean(izinRaw[k]);
    }
    return {
      guru: g,
      hakId: h ? h.id : null,
      kelas_ids: h ? safeJsonParse(h.kelas_ids, []) : [],
      bab_ids: h ? safeJsonParse(h.bab_ids, []).map(Number) : [],
      izin: izin
    };
  });

  return {
    gurus: list,
    kelasList: kelasList,
    babList: babList,
    permissionKeys: ALL_GURU_PERMISSIONS
  };
}

function adminSaveGuruPermission(session, payload) {
  var guruId = payload.guru_id;
  var guru = findById('Pengguna', guruId);
  if (!guru || guru.role !== 'guru') {
    throw new Error('Akun guru tidak ditemukan.');
  }
  var kelasIds = Array.isArray(payload.kelas_ids) ? payload.kelas_ids : [];
  var babIds = Array.isArray(payload.bab_ids) ? payload.bab_ids.map(Number) : [];
  var izin = {};
  for (var i = 0; i < ALL_GURU_PERMISSIONS.length; i++) {
    var k = ALL_GURU_PERMISSIONS[i];
    izin[k] = Boolean(payload.izin && payload.izin[k]);
  }

  var existing = readSheet('HakGuru', true).filter(function (h) {
    return String(h.guru_id) === String(guruId);
  });

  var record = {
    guru_id: guruId,
    kelas_ids: JSON.stringify(kelasIds),
    bab_ids: JSON.stringify(babIds),
    izin_json: JSON.stringify(izin)
  };

  if (existing.length > 0) {
    updateRowById('HakGuru', existing[0].id, record);
  } else {
    insertRow('HakGuru', record, 'HG');
  }
  writeLog(session.user, 'ADMIN_SET_HAK_GURU', guru.username, record);
  return { ok: true, message: 'Hak akses untuk ' + guru.nama + ' berhasil disimpan.' };
}

function adminSaveKelas(session, payload) {
  var nama = String(payload.nama_kelas || '').trim();
  if (!nama) throw new Error('Nama kelas wajib diisi.');
  var deskripsi = String(payload.deskripsi || '').trim();
  if (payload.id) {
    var upd = updateRowById('Kelas', payload.id, { nama_kelas: nama, deskripsi: deskripsi });
    writeLog(session.user, 'ADMIN_UPDATE_KELAS', payload.id, nama);
    return upd;
  }
  var created = insertRow('Kelas', { nama_kelas: nama, deskripsi: deskripsi }, 'KLS');
  writeLog(session.user, 'ADMIN_CREATE_KELAS', created.id, nama);
  return created;
}

function adminDeleteKelas(session, id) {
  deleteRowsWhere('AnggotaKelas', function (row) { return String(row.kelas_id) === String(id); });
  var ok = deleteRowById('Kelas', id);
  writeLog(session.user, 'ADMIN_DELETE_KELAS', id, 'Hapus kelas');
  return { ok: ok };
}

function adminAssignKelasMember(session, payload) {
  var siswaId = String(payload.siswa_id || '');
  var kelasId = String(payload.kelas_id || '');
  if (!siswaId || !kelasId) throw new Error('Siswa dan kelas wajib dipilih.');

  deleteRowsWhere('AnggotaKelas', function (r) {
    return String(r.siswa_id) === siswaId;
  });
  var row = insertRow('AnggotaKelas', { kelas_id: kelasId, siswa_id: siswaId }, 'AK');
  writeLog(session.user, 'ADMIN_ASSIGN_KELAS', siswaId, kelasId);
  return row;
}

function adminGetSystemData(session) {
  var settingsRows = readSheet('Pengaturan', true);
  var settings = {};
  for (var i = 0; i < settingsRows.length; i++) {
    settings[settingsRows[i].kunci] = settingsRows[i].nilai;
  }
  var logs = readSheet('Log', true).slice(-100).reverse();
  var ss = getSpreadsheet();
  return {
    settings: settings,
    logs: logs,
    spreadsheetUrl: ss.getUrl(),
    counts: {
      pengguna: readSheet('Pengguna').length,
      kelas: readSheet('Kelas').length,
      materi: readSheet('Materi').length,
      soal: readSheet('Soal').length,
      ujian: readSheet('Ujian').length,
      percobaan: readSheet('Percobaan').length
    }
  };
}

function adminSaveSettings(session, settingsMap) {
  var existing = readSheet('Pengaturan', true);
  var byKey = {};
  for (var i = 0; i < existing.length; i++) {
    byKey[existing[i].kunci] = existing[i];
  }
  for (var k in settingsMap) {
    if (!Object.prototype.hasOwnProperty.call(settingsMap, k)) continue;
    var val = String(settingsMap[k] === undefined ? '' : settingsMap[k]);
    if (byKey[k]) {
      updateRowById('Pengaturan', byKey[k].id, { nilai: val });
    } else {
      insertRow('Pengaturan', { kunci: k, nilai: val }, 'CFG');
    }
  }
  writeLog(session.user, 'ADMIN_SAVE_SETTINGS', 'Pengaturan', settingsMap);
  return { ok: true };
}

function adminExportBackup(session) {
  var sheetNames = Object.keys(SCHEMA_SHEETS);
  var backup = {
    exportedAt: nowIso(),
    exportedBy: session.user.username,
    sheets: {}
  };
  for (var i = 0; i < sheetNames.length; i++) {
    var name = sheetNames[i];
    if (name === 'Sesi') continue;
    var rows = readSheet(name, true);
    if (name === 'Pengguna') {
      rows = rows.map(sanitizeUser);
    }
    backup.sheets[name] = rows;
  }
  writeLog(session.user, 'ADMIN_EXPORT_BACKUP', 'SemuaSheet', 'Ekspor JSON');
  return backup;
}

function adminCleanupExpiredSessions(session) {
  var nowMs = Date.now();
  var deleted = deleteRowsWhere('Sesi', function (row) {
    if (!row.kadaluarsa) return true;
    return new Date(row.kadaluarsa).getTime() <= nowMs;
  });
  writeLog(session.user, 'ADMIN_CLEANUP_SESI', 'Sesi', { deleted: deleted });
  return { ok: true, deleted: deleted };
}
