/**
 * Auth.gs — Hashing password (SHA-256 + salt), manajemen sesi token, dan otorisasi RBAC + HakGuru.
 */

var ALL_GURU_PERMISSIONS = [
  'materi',
  'tugas',
  'latihan',
  'evaluasi_bab',
  'uts_uas',
  'koreksi_manual',
  'rekap_nilai',
  'kelola_siswa',
  'pengumuman'
];

function generateSalt() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

function hashPassword(password, salt) {
  var raw = String(salt) + ':' + String(password);
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = digest[i];
    if (b < 0) b += 256;
    var h = b.toString(16);
    if (h.length === 1) h = '0' + h;
    hex += h;
  }
  return hex;
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    nama: u.nama,
    role: u.role,
    aktif: asBool(u.aktif),
    foto_url: u.foto_url || '',
    poin: Number(u.poin || 0),
    level: Number(u.level || 1)
  };
}

function getDefaultAdminPermissions() {
  var izin = {};
  for (var i = 0; i < ALL_GURU_PERMISSIONS.length; i++) {
    izin[ALL_GURU_PERMISSIONS[i]] = true;
  }
  return {
    kelas_ids: ['*'],
    bab_ids: [1, 2, 3, 4, 5],
    izin: izin
  };
}

function getGuruPermissions(userId) {
  var rows = readSheet('HakGuru');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].guru_id) === String(userId)) {
      var kelasIds = safeJsonParse(rows[i].kelas_ids, []);
      var babIds = safeJsonParse(rows[i].bab_ids, []).map(function (n) { return Number(n); });
      var izinRaw = safeJsonParse(rows[i].izin_json, {});
      var izin = {};
      for (var p = 0; p < ALL_GURU_PERMISSIONS.length; p++) {
        var key = ALL_GURU_PERMISSIONS[p];
        izin[key] = Boolean(izinRaw[key]);
      }
      return {
        kelas_ids: Array.isArray(kelasIds) ? kelasIds : [],
        bab_ids: Array.isArray(babIds) ? babIds : [],
        izin: izin
      };
    }
  }
  return {
    kelas_ids: [],
    bab_ids: [],
    izin: {}
  };
}

function getUserPermissions(user) {
  if (!user) return { kelas_ids: [], bab_ids: [], izin: {} };
  if (user.role === 'admin') return getDefaultAdminPermissions();
  if (user.role === 'guru') return getGuruPermissions(user.id);
  // Siswa: cari kelas miliknya
  var memberships = readSheet('AnggotaKelas');
  var kelasIds = [];
  for (var i = 0; i < memberships.length; i++) {
    if (String(memberships[i].siswa_id) === String(user.id)) {
      kelasIds.push(memberships[i].kelas_id);
    }
  }
  return {
    kelas_ids: kelasIds,
    bab_ids: [1, 2, 3, 4, 5],
    izin: {}
  };
}

function sessionCacheKey(token) {
  return 'SESI_' + token;
}

function loginUser(username, password) {
  var uname = String(username || '').trim().toLowerCase();
  var pwd = String(password || '');
  if (!uname || !pwd) {
    throw new Error('Username dan kata sandi wajib diisi.');
  }

  var users = readSheet('Pengguna', true);
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username || '').trim().toLowerCase() === uname) {
      found = users[i];
      break;
    }
  }

  if (!found) {
    throw new Error('Username atau kata sandi salah.');
  }
  if (!asBool(found.aktif)) {
    throw new Error('Akun ini sedang dinonaktifkan. Hubungi Admin.');
  }

  var computed = hashPassword(pwd, found.salt);
  if (computed !== found.password_hash) {
    writeLog(sanitizeUser(found), 'LOGIN_GAGAL', uname, 'Kata sandi salah');
    throw new Error('Username atau kata sandi salah.');
  }

  var token = Utilities.getUuid();
  var expiresAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  var sesiObj = {
    token: token,
    user_id: found.id,
    role: found.role,
    kadaluarsa: expiresAt
  };

  insertRow('Sesi', sesiObj, 'SES');
  try {
    CacheService.getScriptCache().put(sessionCacheKey(token), JSON.stringify(sesiObj), 21600);
  } catch (e) {}

  var cleanUser = sanitizeUser(found);
  var perms = getUserPermissions(cleanUser);
  writeLog(cleanUser, 'LOGIN', cleanUser.username, 'Berhasil masuk');

  return {
    token: token,
    user: cleanUser,
    permissions: perms
  };
}

function logoutUser(token) {
  if (!token) return { ok: true };
  try {
    CacheService.getScriptCache().remove(sessionCacheKey(token));
  } catch (e) {}
  deleteRowsWhere('Sesi', function (row) {
    return String(row.token) === String(token);
  });
  return { ok: true };
}

function verifySession(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Sesi tidak ditemukan. Silakan masuk terlebih dahulu.');
  }

  var sesiData = null;
  try {
    var cached = CacheService.getScriptCache().get(sessionCacheKey(token));
    if (cached) sesiData = JSON.parse(cached);
  } catch (e) {}

  if (!sesiData) {
    var rows = readSheet('Sesi', true);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].token) === String(token)) {
        sesiData = rows[i];
        break;
      }
    }
    if (sesiData) {
      try {
        CacheService.getScriptCache().put(sessionCacheKey(token), JSON.stringify(sesiData), 21600);
      } catch (e) {}
    }
  }

  if (!sesiData) {
    throw new Error('Sesi tidak valid atau telah berakhir. Silakan masuk kembali.');
  }

  if (new Date(sesiData.kadaluarsa).getTime() <= Date.now()) {
    logoutUser(token);
    throw new Error('Sesi telah kedaluwarsa. Silakan masuk kembali.');
  }

  var user = findById('Pengguna', sesiData.user_id);
  if (!user || !asBool(user.aktif)) {
    logoutUser(token);
    throw new Error('Akun tidak aktif atau tidak ditemukan.');
  }

  var cleanUser = sanitizeUser(user);
  return {
    token: token,
    user: cleanUser,
    permissions: getUserPermissions(cleanUser)
  };
}

function requireAuth(token, allowedRoles) {
  var session = verifySession(token);
  if (allowedRoles && allowedRoles.length > 0) {
    if (allowedRoles.indexOf(session.user.role) < 0) {
      writeLog(session.user, 'AKSES_DITOLAK', 'role:' + session.user.role, 'Butuh: ' + allowedRoles.join(','));
      throw new Error('Akses ditolak: Anda tidak memiliki hak untuk fitur ini.');
    }
  }
  return session;
}

function guruHasKelasAccess(perms, kelasId) {
  if (!kelasId || kelasId === '*' || kelasId === 'SEMUA') {
    return perms.kelas_ids.indexOf('*') >= 0 || perms.kelas_ids.length > 0;
  }
  if (perms.kelas_ids.indexOf('*') >= 0) return true;
  return perms.kelas_ids.indexOf(String(kelasId)) >= 0;
}

function parseBabList(babField) {
  if (babField === null || babField === undefined || babField === '') return [];
  if (Array.isArray(babField)) {
    return babField.map(function (x) { return Number(x); }).filter(function (n) { return !isNaN(n) && n > 0; });
  }
  return String(babField)
    .split(',')
    .map(function (s) { return Number(s.trim()); })
    .filter(function (n) { return !isNaN(n) && n > 0; });
}

function guruHasBabAccess(perms, babNoOrList) {
  var requested = parseBabList(babNoOrList);
  if (requested.length === 0) return true;
  for (var i = 0; i < requested.length; i++) {
    if (perms.bab_ids.indexOf(requested[i]) < 0) return false;
  }
  return true;
}

function requireGuruPermission(session, featureKey, kelasId, babNoOrList) {
  if (session.user.role === 'admin') return true;
  if (session.user.role !== 'guru') {
    writeLog(session.user, 'AKSES_DITOLAK', featureKey, 'Bukan guru/admin');
    throw new Error('Akses ditolak.');
  }
  var perms = session.permissions;
  if (featureKey && !perms.izin[featureKey]) {
    writeLog(session.user, 'AKSES_DITOLAK', featureKey, 'Izin fitur tidak aktif');
    throw new Error('Akses ditolak: Anda tidak memiliki izin fitur "' + featureKey + '".');
  }
  if (kelasId && !guruHasKelasAccess(perms, kelasId)) {
    writeLog(session.user, 'AKSES_DITOLAK', featureKey, 'Cakupan kelas ditolak: ' + kelasId);
    throw new Error('Akses ditolak: Kelas tersebut di luar cakupan Anda.');
  }
  if (babNoOrList && !guruHasBabAccess(perms, babNoOrList)) {
    writeLog(session.user, 'AKSES_DITOLAK', featureKey, 'Cakupan bab ditolak: ' + babNoOrList);
    throw new Error('Akses ditolak: Bab tersebut di luar cakupan Anda.');
  }
  return true;
}

function changeMyPassword(session, oldPassword, newPassword) {
  var user = findById('Pengguna', session.user.id);
  if (!user) throw new Error('Pengguna tidak ditemukan.');
  if (hashPassword(String(oldPassword || ''), user.salt) !== user.password_hash) {
    throw new Error('Kata sandi lama tidak sesuai.');
  }
  if (!newPassword || String(newPassword).length < 6) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }
  var newSalt = generateSalt();
  var newHash = hashPassword(String(newPassword), newSalt);
  updateRowById('Pengguna', user.id, {
    salt: newSalt,
    password_hash: newHash
  });
  writeLog(session.user, 'GANTI_PASSWORD', session.user.username, 'Berhasil mengubah kata sandi');
  return { ok: true, message: 'Kata sandi berhasil diperbarui.' };
}
