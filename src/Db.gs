/**
 * Db.gs — Helper akses Google Spreadsheet, CacheService, LockService, Drive, dan sanitasi.
 */

var SCHEMA_SHEETS = {
  Pengguna: ['id', 'dibuat_pada', 'diubah_pada', 'username', 'password_hash', 'salt', 'nama', 'role', 'aktif', 'foto_url', 'poin', 'level'],
  HakGuru: ['id', 'dibuat_pada', 'diubah_pada', 'guru_id', 'kelas_ids', 'bab_ids', 'izin_json'],
  Kelas: ['id', 'dibuat_pada', 'diubah_pada', 'nama_kelas', 'deskripsi'],
  AnggotaKelas: ['id', 'dibuat_pada', 'diubah_pada', 'kelas_id', 'siswa_id'],
  Bab: ['id', 'dibuat_pada', 'diubah_pada', 'no', 'judul', 'identitas_json', 'tujuan_json'],
  Materi: ['id', 'dibuat_pada', 'diubah_pada', 'bab_no', 'kelas_id', 'urutan', 'judul', 'deskripsi', 'isi_html', 'gambar_url', 'video_url', 'pdf_url', 'tgl_publikasi', 'status'],
  Tugas: ['id', 'dibuat_pada', 'diubah_pada', 'kelas_id', 'bab_no', 'judul', 'instruksi', 'tenggat', 'skor_maks', 'izinkan_file', 'status', 'dibuat_oleh'],
  Pengumpulan: ['id', 'dibuat_pada', 'diubah_pada', 'tugas_id', 'siswa_id', 'jawaban', 'link_file', 'waktu_kirim', 'nilai', 'komentar', 'dinilai_oleh'],
  Ujian: ['id', 'dibuat_pada', 'diubah_pada', 'kategori', 'bab_no', 'kelas_id', 'judul', 'durasi_menit', 'acak_soal', 'acak_pilihan', 'buka', 'tutup', 'maks_percobaan', 'tampilkan_pembahasan', 'status', 'dibuat_oleh'],
  Soal: ['id', 'dibuat_pada', 'diubah_pada', 'bab_no', 'jenis', 'urutan', 'teks', 'gambar_url', 'opsi_a', 'gambar_a', 'opsi_b', 'gambar_b', 'opsi_c', 'gambar_c', 'opsi_d', 'gambar_d', 'kunci', 'bobot', 'pembahasan', 'rubrik_json'],
  SoalUjian: ['id', 'dibuat_pada', 'diubah_pada', 'ujian_id', 'soal_id', 'urutan'],
  Percobaan: ['id', 'dibuat_pada', 'diubah_pada', 'ujian_id', 'siswa_id', 'mulai', 'selesai', 'urutan_json', 'opsi_order_json', 'skor_otomatis', 'skor_manual', 'nilai_akhir', 'status'],
  Jawaban: ['id', 'dibuat_pada', 'diubah_pada', 'percobaan_id', 'soal_id', 'jawaban', 'benar', 'skor', 'komentar_guru'],
  ProgresMateri: ['id', 'dibuat_pada', 'diubah_pada', 'siswa_id', 'materi_id', 'selesai', 'tanggal'],
  Lencana: ['id', 'dibuat_pada', 'diubah_pada', 'kode', 'nama', 'deskripsi', 'ikon', 'syarat_json'],
  LencanaSiswa: ['id', 'dibuat_pada', 'diubah_pada', 'siswa_id', 'lencana_id', 'diperoleh_pada'],
  Pengumuman: ['id', 'dibuat_pada', 'diubah_pada', 'kelas_id', 'judul', 'isi', 'penulis_id', 'tgl_publikasi', 'penting'],
  Sesi: ['id', 'dibuat_pada', 'diubah_pada', 'token', 'user_id', 'role', 'kadaluarsa'],
  Pengaturan: ['id', 'dibuat_pada', 'diubah_pada', 'kunci', 'nilai'],
  Log: ['id', 'dibuat_pada', 'diubah_pada', 'user_id', 'username', 'role', 'aksi', 'target', 'detail']
};

var EXTRA_SHEET_HEADERS = {
  Diskusi: ['id', 'dibuat_pada', 'diubah_pada', 'kelas_id', 'bab_no', 'materi_id', 'materi_judul', 'penulis_id', 'penulis_nama', 'penulis_role', 'parent_id', 'reply_to_id', 'reply_to_nama', 'reply_to_isi', 'judul', 'isi', 'gambar_url']
};

var CACHEABLE_SHEETS = {
  Kelas: 300,
  AnggotaKelas: 180,
  Bab: 600,
  Materi: 300,
  Soal: 300,
  Ujian: 180,
  SoalUjian: 300,
  HakGuru: 180,
  Lencana: 600,
  Pengaturan: 300
};

// Cache per-request di memori V8 agar pembacaan berulang dalam satu panggilan API tidak menyentuh sheet lagi
var __REQ_SHEET_CACHE__ = {};

function clearRequestCache() {
  __REQ_SHEET_CACHE__ = {};
}

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return (prefix ? prefix + '-' : '') + Utilities.getUuid().replace(/-/g, '').slice(0, 10).toUpperCase();
}

function getSpreadsheet() {
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('SPREADSHEET_ID');
  if (ssId) {
    try {
      return SpreadsheetApp.openById(ssId);
    } catch (e) {
      // Fallback ke spreadsheet aktif jika ID tersimpan tidak valid
    }
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    props.setProperty('SPREADSHEET_ID', active.getId());
    return active;
  }
  throw new Error('Database Spreadsheet belum dibuat. Jalankan setupDatabase() terlebih dahulu.');
}

function getOrCreateSheet(ss, sheetName, headers) {
  var sh = ss.getSheetByName(sheetName);
  if (!sh) {
    sh = ss.insertSheet(sheetName);
  }
  if (sh.getLastRow() === 0 && headers && headers.length > 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function sheetCacheKey(sheetName) {
  return 'MS_SH_' + sheetName;
}

function invalidateSheetCache(sheetName) {
  delete __REQ_SHEET_CACHE__[sheetName];
  try {
    CacheService.getScriptCache().remove(sheetCacheKey(sheetName));
  } catch (e) {}
}

function parseCellValue(val) {
  if (val instanceof Date) {
    return val.toISOString();
  }
  return val;
}

function readSheet(sheetName, skipCache) {
  if (!skipCache && __REQ_SHEET_CACHE__[sheetName]) {
    return __REQ_SHEET_CACHE__[sheetName];
  }

  var ttl = CACHEABLE_SHEETS[sheetName];
  if (!skipCache && ttl) {
    try {
      var cached = CacheService.getScriptCache().get(sheetCacheKey(sheetName));
      if (cached) {
        var parsed = JSON.parse(cached);
        __REQ_SHEET_CACHE__[sheetName] = parsed;
        return parsed;
      }
    } catch (e) {}
  }

  var ss = getSpreadsheet();
  var sh = ss.getSheetByName(sheetName);
  if (!sh) return [];
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) {
    __REQ_SHEET_CACHE__[sheetName] = [];
    return [];
  }

  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (!row || row.every(function (v) { return v === '' || v === null || v === undefined; })) {
      continue;
    }
    var obj = { _rowIndex: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      if (!key) continue;
      obj[key] = parseCellValue(row[c]);
    }
    rows.push(obj);
  }

  __REQ_SHEET_CACHE__[sheetName] = rows;
  if (ttl) {
    try {
      var serialized = JSON.stringify(rows);
      if (serialized.length < 90000) {
        CacheService.getScriptCache().put(sheetCacheKey(sheetName), serialized, ttl);
      }
    } catch (e) {}
  }
  return rows;
}

function withScriptLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    try {
      lock.releaseLock();
    } catch (e) {}
  }
}

function serializeRowByHeaders(headers, obj) {
  return headers.map(function (h) {
    var v = obj[h];
    if (v === undefined || v === null) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  });
}

function ensureSheetHeaders(sh, expectedHeaders) {
  var lastCol = Math.max(1, sh.getLastColumn());
  var actual = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  if (!actual[0]) {
    if (expectedHeaders && expectedHeaders.length) {
      sh.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
      return expectedHeaders.slice();
    }
    return actual;
  }
  if (expectedHeaders && expectedHeaders.length) {
    var missing = [];
    for (var i = 0; i < expectedHeaders.length; i++) {
      if (actual.indexOf(expectedHeaders[i]) < 0) missing.push(expectedHeaders[i]);
    }
    if (missing.length) {
      sh.getRange(1, actual.length + 1, 1, missing.length).setValues([missing]);
      actual = actual.concat(missing);
    }
  }
  return actual;
}

function insertRow(sheetName, data, idPrefix) {
  return withScriptLock(function () {
    var ss = getSpreadsheet();
    var headers = SCHEMA_SHEETS[sheetName] || EXTRA_SHEET_HEADERS[sheetName];
    var sh = getOrCreateSheet(ss, sheetName, headers);
    var actualHeaders = ensureSheetHeaders(sh, headers);

    var now = nowIso();
    var record = {};
    for (var k in data) {
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        record[k] = data[k];
      }
    }
    if (!record.id) record.id = makeId(idPrefix || sheetName.slice(0, 3).toUpperCase());
    if (!record.dibuat_pada) record.dibuat_pada = now;
    if (!record.diubah_pada) record.diubah_pada = now;

    sh.appendRow(serializeRowByHeaders(actualHeaders, record));
    invalidateSheetCache(sheetName);
    return record;
  });
}

function insertRowsBatch(sheetName, items, idPrefix) {
  if (!items || !items.length) return [];
  return withScriptLock(function () {
    var ss = getSpreadsheet();
    var headers = SCHEMA_SHEETS[sheetName] || EXTRA_SHEET_HEADERS[sheetName];
    var sh = getOrCreateSheet(ss, sheetName, headers);
    var actualHeaders = ensureSheetHeaders(sh, headers);

    var now = nowIso();
    var records = [];
    var matrix = [];
    for (var i = 0; i < items.length; i++) {
      var data = items[i];
      var record = {};
      for (var k in data) {
        if (Object.prototype.hasOwnProperty.call(data, k)) {
          record[k] = data[k];
        }
      }
      if (!record.id) record.id = makeId(idPrefix || sheetName.slice(0, 3).toUpperCase());
      if (!record.dibuat_pada) record.dibuat_pada = now;
      if (!record.diubah_pada) record.diubah_pada = now;
      records.push(record);
      matrix.push(serializeRowByHeaders(actualHeaders, record));
    }

    var startRow = sh.getLastRow() + 1;
    sh.getRange(startRow, 1, matrix.length, actualHeaders.length).setValues(matrix);
    invalidateSheetCache(sheetName);
    return records;
  });
}

function updateRowById(sheetName, id, patch) {
  return withScriptLock(function () {
    var ss = getSpreadsheet();
    var sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() <= 1) {
      throw new Error('Data tidak ditemukan di ' + sheetName);
    }
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0].map(function (h) { return String(h || '').trim(); });
    var idIdx = headers.indexOf('id');
    if (idIdx < 0) throw new Error('Kolom id tidak ditemukan pada ' + sheetName);

    var targetRow = -1;
    var existing = {};
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][idIdx]) === String(id)) {
        targetRow = r + 1;
        for (var c = 0; c < headers.length; c++) {
          existing[headers[c]] = parseCellValue(values[r][c]);
        }
        break;
      }
    }
    if (targetRow < 0) {
      throw new Error('Data dengan ID ' + id + ' tidak ditemukan di ' + sheetName);
    }

    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k) && k !== 'id' && k !== 'dibuat_pada') {
        existing[k] = patch[k];
      }
    }
    existing.diubah_pada = nowIso();

    sh.getRange(targetRow, 1, 1, headers.length).setValues([serializeRowByHeaders(headers, existing)]);
    invalidateSheetCache(sheetName);
    return existing;
  });
}

function deleteRowById(sheetName, id) {
  return withScriptLock(function () {
    var ss = getSpreadsheet();
    var sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() <= 1) return false;
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0].map(function (h) { return String(h || '').trim(); });
    var idIdx = headers.indexOf('id');
    for (var r = values.length - 1; r >= 1; r--) {
      if (String(values[r][idIdx]) === String(id)) {
        sh.deleteRow(r + 1);
        invalidateSheetCache(sheetName);
        return true;
      }
    }
    return false;
  });
}

function deleteRowsWhere(sheetName, predicateFn) {
  return withScriptLock(function () {
    var ss = getSpreadsheet();
    var sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() <= 1) return 0;
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var headers = values[0].map(function (h) { return String(h || '').trim(); });
    var deleted = 0;
    for (var r = values.length - 1; r >= 1; r--) {
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        obj[headers[c]] = parseCellValue(values[r][c]);
      }
      if (predicateFn(obj)) {
        sh.deleteRow(r + 1);
        deleted++;
      }
    }
    if (deleted > 0) invalidateSheetCache(sheetName);
    return deleted;
  });
}

function findById(sheetName, id) {
  var rows = readSheet(sheetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === String(id)) return rows[i];
  }
  return null;
}

function upsertPengaturanMap(settingsMap) {
  var existing = readSheet('Pengaturan', true);
  var byKey = {};
  for (var i = 0; i < existing.length; i++) {
    byKey[existing[i].kunci] = existing[i];
  }
  for (var k in settingsMap) {
    if (!Object.prototype.hasOwnProperty.call(settingsMap, k)) continue;
    var val = String(settingsMap[k] === undefined || settingsMap[k] === null ? '' : settingsMap[k]);
    if (byKey[k]) {
      updateRowById('Pengaturan', byKey[k].id, { nilai: val });
    } else {
      insertRow('Pengaturan', { kunci: k, nilai: val }, 'CFG');
    }
  }
}

function safeJsonParse(str, fallback) {
  if (str === null || str === undefined || str === '') return fallback;
  if (typeof str !== 'string') return str;
  try {
    return JSON.parse(str);
  } catch (e) {
    return fallback;
  }
}

function asBool(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === '' || val === null || val === undefined) return false;
  var s = String(val).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'ya';
}

function sanitizeHtml(html) {
  if (!html) return '';
  var s = String(html);
  // Hapus tag berbahaya beserta isinya
  s = s.replace(/<\s*(script|iframe|object|embed|style|link|meta)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '');
  s = s.replace(/<\s*(script|iframe|object|embed|style|link|meta)[^>]*\/?>/gi, '');
  // Hapus atribut event handler on*
  s = s.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Hapus protokol berbahaya pada href/src
  s = s.replace(/(href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*')/gi, '$1="#"');
  return s;
}

function parseYouTubeId(url) {
  if (!url) return null;
  var s = String(url).trim();
  var m = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function isSafeUrl(url) {
  if (!url) return true;
  var s = String(url).trim();
  return /^https?:\/\//i.test(s) || /^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(s) || /^svg:\/\/[a-z0-9_]+$/i.test(s);
}

function inferMimeTypeFromName(fileName, mimeType) {
  var m = String(mimeType || '').trim().toLowerCase();
  if (m === 'image/jpg' || m === 'image/pjpeg' || m === 'image/jfif') return 'image/jpeg';
  if (m && m !== 'application/octet-stream') return m;
  var name = String(fileName || '').toLowerCase();
  if (/\.png$/.test(name)) return 'image/png';
  if (/\.(jpe?g|jfif)$/.test(name)) return 'image/jpeg';
  if (/\.gif$/.test(name)) return 'image/gif';
  if (/\.webp$/.test(name)) return 'image/webp';
  if (/\.pdf$/.test(name)) return 'application/pdf';
  return m || 'application/octet-stream';
}

function uploadFileToDrive(folderSubName, fileName, mimeType, base64Data) {
  var normalizedMime = inferMimeTypeFromName(fileName, mimeType);
  var allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'application/pdf'];
  if (allowedMimes.indexOf(normalizedMime) < 0) {
    throw new Error('Tipe file tidak diizinkan. Hanya gambar (PNG/JPG/GIF/WEBP) atau PDF.');
  }
  var bytes = Utilities.base64Decode(base64Data);
  if (bytes.length > 5 * 1024 * 1024) {
    throw new Error('Ukuran file maksimal 5 MB.');
  }
  var props = PropertiesService.getScriptProperties();
  var rootFolderId = props.getProperty('DRIVE_ROOT_FOLDER_ID');
  var rootFolder = null;
  if (rootFolderId) {
    try {
      rootFolder = DriveApp.getFolderById(rootFolderId);
    } catch (e) {
      rootFolder = null;
    }
  }
  if (!rootFolder) rootFolder = DriveApp.getRootFolder();
  var subIter = rootFolder.getFoldersByName(folderSubName || 'Umum');
  var targetFolder = subIter.hasNext() ? subIter.next() : rootFolder.createFolder(folderSubName || 'Umum');

  var blob = Utilities.newBlob(bytes, normalizedMime, fileName || 'lampiran');
  var file = targetFolder.createFile(blob);
  var publicShared = false;
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    publicShared = true;
  } catch (e) {}

  var fileId = file.getId();
  var isImage = normalizedMime.indexOf('image/') === 0;
  return {
    id: fileId,
    name: file.getName(),
    mimeType: normalizedMime,
    publicShared: publicShared,
    url: isImage ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1200') : file.getUrl(),
    lh3Url: isImage ? ('https://lh3.googleusercontent.com/d/' + fileId + '=w1200') : '',
    viewUrl: file.getUrl()
  };
}

function getDriveImageDataUrl(fileId) {
  var fid = String(fileId || '').trim();
  if (!fid || !/^[A-Za-z0-9_-]{4,120}$/.test(fid)) {
    throw new Error('ID file gambar tidak valid.');
  }
  var file = DriveApp.getFileById(fid);
  var mime = inferMimeTypeFromName(file.getName(), file.getMimeType());
  if (mime.indexOf('image/') !== 0) {
    throw new Error('File yang diminta bukan gambar.');
  }
  if (file.getSize && file.getSize() > 5 * 1024 * 1024) {
    throw new Error('Ukuran gambar terlalu besar.');
  }
  var blob = file.getBlob();
  var b64 = Utilities.base64Encode(blob.getBytes());
  return {
    id: fid,
    mimeType: mime,
    dataUrl: 'data:' + mime + ';base64,' + b64
  };
}

function writeLog(actor, aksi, target, detail) {
  try {
    insertRow('Log', {
      user_id: actor ? actor.id : '',
      username: actor ? actor.username : 'sistem',
      role: actor ? actor.role : 'sistem',
      aksi: aksi,
      target: target || '',
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail || {})
    }, 'LOG');
  } catch (e) {}
}
