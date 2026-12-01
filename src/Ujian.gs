/**
 * Ujian.gs — Mesin Ujian terpadu untuk Latihan, Evaluasi Bab, UTS, dan UAS.
 * Mendukung validasi timer server, acak soal/pilihan, autosave, cegah kirim ganda (LockService),
 * koreksi otomatis PG, saran skor uraian singkat, dan proteksi kebocoran kunci jawaban.
 */

function getExamQuestionsOrdered(ujianId) {
  var links = readSheet('SoalUjian').filter(function (su) {
    return String(su.ujian_id) === String(ujianId);
  }).sort(function (a, b) {
    return Number(a.urutan || 0) - Number(b.urutan || 0);
  });

  var soalMap = {};
  var allSoal = readSheet('Soal');
  for (var i = 0; i < allSoal.length; i++) {
    soalMap[allSoal[i].id] = allSoal[i];
  }

  var list = [];
  for (var j = 0; j < links.length; j++) {
    var s = soalMap[links[j].soal_id];
    if (s) list.push(s);
  }
  return list;
}

function shuffleArrayCopy(arr) {
  var copy = arr.slice();
  for (var i = copy.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function sanitizeSoalForStudent(soal, opsiOrder, includeKey) {
  var letters = (opsiOrder && opsiOrder.length === 4) ? opsiOrder : ['A', 'B', 'C', 'D'];
  var opsiList = [];
  if (soal.jenis === 'pg') {
    for (var i = 0; i < letters.length; i++) {
      var L = letters[i];
      var lower = L.toLowerCase();
      opsiList.push({
        key: L,
        label: ['A', 'B', 'C', 'D'][i],
        teks: soal['opsi_' + lower] || '',
        gambar_url: soal['gambar_' + lower] || ''
      });
    }
  } else if (soal.jenis === 'bs') {
    opsiList = [
      { key: 'Benar', label: 'A', teks: 'Benar', gambar_url: '' },
      { key: 'Salah', label: 'B', teks: 'Salah', gambar_url: '' }
    ];
  }

  var out = {
    id: soal.id,
    bab_no: Number(soal.bab_no),
    jenis: soal.jenis,
    urutan: Number(soal.urutan || 0),
    teks: soal.teks,
    gambar_url: soal.gambar_url || '',
    bobot: Number(soal.bobot || 0),
    opsi: opsiList
  };
  if (includeKey) {
    out.kunci = soal.kunci || '';
    out.pembahasan = soal.pembahasan || '';
  }
  return out;
}

function computeRemainingSeconds(ujian, percobaan) {
  var durasiMenit = Number(ujian.durasi_menit || 0);
  if (!durasiMenit || durasiMenit <= 0) return null;
  var startedMs = new Date(percobaan.mulai).getTime();
  var endMs = startedMs + durasiMenit * 60 * 1000;
  return Math.max(0, Math.floor((endMs - Date.now()) / 1000));
}

function studentCanAccessUjian(session, ujian) {
  if (!ujian || ujian.status !== 'aktif') return false;
  if (ujian.kelas_id === '*') return true;
  var studentClasses = session.permissions.kelas_ids || [];
  return studentClasses.indexOf(ujian.kelas_id) >= 0;
}

function ujianStartAttempt(session, ujianId) {
  var ujian = findById('Ujian', ujianId);
  if (!studentCanAccessUjian(session, ujian)) {
    throw new Error('Ujian tidak ditemukan atau belum aktif untuk kelas Anda.');
  }

  var nowMs = Date.now();
  if (ujian.buka && new Date(ujian.buka).getTime() > nowMs) {
    throw new Error('Ujian ini belum dibuka.');
  }
  if (ujian.tutup && new Date(ujian.tutup).getTime() < nowMs) {
    throw new Error('Batas waktu ujian ini sudah berakhir.');
  }

  var examSoalList = getExamQuestionsOrdered(ujianId);
  if (examSoalList.length === 0) {
    throw new Error('Ujian ini belum memiliki soal. Hubungi guru.');
  }

  var percobaan = withScriptLock(function () {
    var attempts = readSheet('Percobaan', true).filter(function (p) {
      return String(p.ujian_id) === String(ujianId) && String(p.siswa_id) === String(session.user.id);
    });

    // Lanjutkan percobaan yang masih berjalan jika ada
    for (var i = 0; i < attempts.length; i++) {
      if (attempts[i].status === 'berjalan') {
        return attempts[i];
      }
    }

    var maks = Number(ujian.maks_percobaan || 1);
    if (attempts.length >= maks) {
      throw new Error('Anda sudah mencapai batas maksimal percobaan (' + maks + 'x) untuk ujian ini.');
    }

    var soalIds = examSoalList.map(function (s) { return s.id; });
    if (asBool(ujian.acak_soal)) {
      soalIds = shuffleArrayCopy(soalIds);
    }

    var opsiOrderMap = {};
    if (asBool(ujian.acak_pilihan)) {
      for (var k = 0; k < examSoalList.length; k++) {
        if (examSoalList[k].jenis === 'pg') {
          opsiOrderMap[examSoalList[k].id] = shuffleArrayCopy(['A', 'B', 'C', 'D']);
        }
      }
    }

    return insertRow('Percobaan', {
      ujian_id: ujianId,
      siswa_id: session.user.id,
      mulai: nowIso(),
      selesai: '',
      urutan_json: JSON.stringify(soalIds),
      opsi_order_json: JSON.stringify(opsiOrderMap),
      skor_otomatis: 0,
      skor_manual: 0,
      nilai_akhir: 0,
      status: 'berjalan'
    }, 'PRC');
  });

  // Cek apakah waktu percobaan berjalan sudah habis di server
  var rem = computeRemainingSeconds(ujian, percobaan);
  if (rem !== null && rem <= 0 && percobaan.status === 'berjalan') {
    var autoRes = ujianSubmitAttempt(session, percobaan.id, true);
    return { expiredAutoSubmitted: true, result: autoRes };
  }

  var urutanIds = safeJsonParse(percobaan.urutan_json, []);
  var opsiOrderMap = safeJsonParse(percobaan.opsi_order_json, {});
  var soalMap = {};
  for (var m = 0; m < examSoalList.length; m++) {
    soalMap[examSoalList[m].id] = examSoalList[m];
  }

  var sanitizedQuestions = [];
  for (var u = 0; u < urutanIds.length; u++) {
    var sObj = soalMap[urutanIds[u]];
    if (sObj) {
      sanitizedQuestions.push(sanitizeSoalForStudent(sObj, opsiOrderMap[sObj.id], false));
    }
  }

  var savedRows = readSheet('Jawaban', true).filter(function (j) {
    return String(j.percobaan_id) === String(percobaan.id);
  });
  var savedAnswers = {};
  for (var r = 0; r < savedRows.length; r++) {
    savedAnswers[savedRows[r].soal_id] = savedRows[r].jawaban;
  }

  return {
    percobaan: {
      id: percobaan.id,
      ujian_id: percobaan.ujian_id,
      mulai: percobaan.mulai,
      status: percobaan.status
    },
    ujian: {
      id: ujian.id,
      judul: ujian.judul,
      kategori: ujian.kategori,
      durasi_menit: Number(ujian.durasi_menit || 0),
      total_soal: sanitizedQuestions.length
    },
    soalList: sanitizedQuestions,
    savedAnswers: savedAnswers,
    remainingSeconds: rem
  };
}

function ujianSaveAnswer(session, percobaanId, soalId, jawaban) {
  var percobaan = findById('Percobaan', percobaanId);
  if (!percobaan || String(percobaan.siswa_id) !== String(session.user.id)) {
    throw new Error('Percobaan ujian tidak ditemukan.');
  }
  if (percobaan.status !== 'berjalan') {
    throw new Error('Ujian sudah dikumpulkan dan tidak dapat diubah.');
  }

  var ujian = findById('Ujian', percobaan.ujian_id);
  var rem = ujian ? computeRemainingSeconds(ujian, percobaan) : null;
  if (rem !== null && rem <= -10) {
    ujianSubmitAttempt(session, percobaanId, true);
    throw new Error('Waktu ujian telah habis; jawaban terakhir Anda telah dikumpulkan otomatis.');
  }

  var allowedSoalIds = safeJsonParse(percobaan.urutan_json, []);
  if (allowedSoalIds.indexOf(String(soalId)) < 0) {
    throw new Error('Soal tidak termasuk dalam percobaan ujian ini.');
  }

  withScriptLock(function () {
    var rows = readSheet('Jawaban', true);
    var existing = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].percobaan_id) === String(percobaanId) && String(rows[i].soal_id) === String(soalId)) {
        existing = rows[i];
        break;
      }
    }
    var cleanAns = jawaban === undefined || jawaban === null ? '' : String(jawaban);
    if (existing) {
      updateRowById('Jawaban', existing.id, { jawaban: cleanAns });
    } else {
      insertRow('Jawaban', {
        percobaan_id: percobaanId,
        soal_id: soalId,
        jawaban: cleanAns,
        benar: '',
        skor: 0,
        komentar_guru: ''
      }, 'JWB');
    }
  });

  return {
    ok: true,
    savedAt: nowIso(),
    remainingSeconds: rem
  };
}

function ujianSubmitAttempt(session, percobaanId, isAutoExpire) {
  var result = withScriptLock(function () {
    var percobaan = findById('Percobaan', percobaanId);
    if (!percobaan || String(percobaan.siswa_id) !== String(session.user.id)) {
      throw new Error('Percobaan ujian tidak ditemukan.');
    }
    if (percobaan.status !== 'berjalan') {
      throw new Error('Ujian ini sudah dikumpulkan sebelumnya.');
    }

    var ujian = findById('Ujian', percobaan.ujian_id);
    var soalIds = safeJsonParse(percobaan.urutan_json, []);
    var allSoal = readSheet('Soal');
    var soalMap = {};
    for (var i = 0; i < allSoal.length; i++) {
      soalMap[allSoal[i].id] = allSoal[i];
    }

    var existingAnswers = readSheet('Jawaban', true).filter(function (j) {
      return String(j.percobaan_id) === String(percobaanId);
    });
    var ansMap = {};
    for (var a = 0; a < existingAnswers.length; a++) {
      ansMap[existingAnswers[a].soal_id] = existingAnswers[a];
    }

    var skorAuto = 0;
    var totalBobot = 0;
    var hasManual = false;
    var missingRows = [];

    for (var k = 0; k < soalIds.length; k++) {
      var sid = soalIds[k];
      var soal = soalMap[sid];
      if (!soal) continue;
      var bobot = Number(soal.bobot || 0);
      totalBobot += bobot;
      var ansObj = ansMap[sid];
      var studentAns = ansObj ? String(ansObj.jawaban || '').trim() : '';

      if (soal.jenis === 'pg' || soal.jenis === 'bs') {
        var kunci = String(soal.kunci || '').trim().toUpperCase();
        var isCorrect = studentAns !== '' && studentAns.toUpperCase() === kunci;
        var sScore = isCorrect ? bobot : 0;
        skorAuto += sScore;
        if (ansObj) {
          updateRowById('Jawaban', ansObj.id, {
            benar: isCorrect,
            skor: sScore
          });
        } else {
          missingRows.push({
            percobaan_id: percobaanId,
            soal_id: sid,
            jawaban: '',
            benar: false,
            skor: 0,
            komentar_guru: ''
          });
        }
      } else {
        hasManual = true;
        if (!ansObj) {
          missingRows.push({
            percobaan_id: percobaanId,
            soal_id: sid,
            jawaban: '',
            benar: false,
            skor: 0,
            komentar_guru: ''
          });
        }
      }
    }

    if (missingRows.length > 0) {
      insertRowsBatch('Jawaban', missingRows, 'JWB');
    }

    var newStatus = hasManual ? 'menunggu_koreksi' : 'selesai';
    var nilaiAkhir = totalBobot > 0 ? Math.round((skorAuto / totalBobot) * 100 * 10) / 10 : 0;

    var updated = updateRowById('Percobaan', percobaanId, {
      selesai: nowIso(),
      skor_otomatis: skorAuto,
      skor_manual: 0,
      nilai_akhir: nilaiAkhir,
      status: newStatus
    });

    writeLog(session.user, isAutoExpire ? 'UJIAN_TIMEOUT_SUBMIT' : 'UJIAN_SUBMIT', percobaan.ujian_id, {
      percobaanId: percobaanId,
      skorAuto: skorAuto,
      nilaiAkhir: nilaiAkhir,
      status: newStatus
    });

    return {
      percobaan: updated,
      ujian: ujian,
      totalBobot: totalBobot,
      hasManual: hasManual
    };
  });

  if (typeof awardGamificationForStudent === 'function') {
    awardGamificationForStudent(session.user.id);
  }

  return {
    ok: true,
    percobaan: result.percobaan,
    hasManual: result.hasManual,
    tampilkan_pembahasan: result.ujian ? asBool(result.ujian.tampilkan_pembahasan) : false
  };
}

function ujianGetAttemptResult(session, percobaanId) {
  var percobaan = findById('Percobaan', percobaanId);
  if (!percobaan) throw new Error('Data hasil ujian tidak ditemukan.');

  if (session.user.role === 'siswa' && String(percobaan.siswa_id) !== String(session.user.id)) {
    writeLog(session.user, 'AKSES_DITOLAK', 'Percobaan:' + percobaanId, 'Siswa mencoba membuka hasil siswa lain');
    throw new Error('Akses ditolak: Anda hanya boleh melihat hasil ujian Anda sendiri.');
  }

  if (session.user.role === 'siswa' && percobaan.status === 'berjalan') {
    throw new Error('Hasil dan pembahasan baru dapat dilihat setelah ujian selesai dikumpulkan.');
  }

  var ujian = findById('Ujian', percobaan.ujian_id);
  if (session.user.role === 'guru') {
    var siswaKelas = getStudentKelasIds(percobaan.siswa_id);
    var okKelas = siswaKelas.some(function (kid) { return guruHasKelasAccess(session.permissions, kid); });
    if (!okKelas || !guruHasBabAccess(session.permissions, ujian ? ujian.bab_no : '')) {
      throw new Error('Akses ditolak: Hasil ujian berada di luar cakupan Anda.');
    }
  }

  var showKey = session.user.role !== 'siswa' || (ujian && asBool(ujian.tampilkan_pembahasan) && percobaan.status !== 'berjalan');

  var soalIds = safeJsonParse(percobaan.urutan_json, []);
  var opsiOrderMap = safeJsonParse(percobaan.opsi_order_json, {});
  var allSoal = readSheet('Soal');
  var soalMap = {};
  for (var i = 0; i < allSoal.length; i++) {
    soalMap[allSoal[i].id] = allSoal[i];
  }

  var answers = readSheet('Jawaban', true).filter(function (j) {
    return String(j.percobaan_id) === String(percobaanId);
  });
  var ansMap = {};
  for (var a = 0; a < answers.length; a++) {
    ansMap[answers[a].soal_id] = answers[a];
  }

  var items = [];
  var totalBobot = 0;
  for (var k = 0; k < soalIds.length; k++) {
    var s = soalMap[soalIds[k]];
    if (!s) continue;
    totalBobot += Number(s.bobot || 0);
    var ans = ansMap[s.id] || {};
    var cleanSoal = sanitizeSoalForStudent(s, opsiOrderMap[s.id], showKey);
    items.push({
      soal: cleanSoal,
      jawaban_siswa: ans.jawaban || '',
      benar: ans.benar === '' ? null : asBool(ans.benar),
      skor: Number(ans.skor || 0),
      komentar_guru: ans.komentar_guru || ''
    });
  }

  return {
    percobaan: percobaan,
    ujian: ujian ? {
      id: ujian.id,
      judul: ujian.judul,
      kategori: ujian.kategori,
      bab_no: ujian.bab_no,
      tampilkan_pembahasan: asBool(ujian.tampilkan_pembahasan)
    } : null,
    totalBobot: totalBobot,
    showPembahasan: showKey,
    items: items
  };
}

function getStudentKelasIds(siswaId) {
  return readSheet('AnggotaKelas').filter(function (ak) {
    return String(ak.siswa_id) === String(siswaId);
  }).map(function (ak) {
    return ak.kelas_id;
  });
}

function normalizeMathText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[−–—]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?]+$/g, '')
    .trim();
}

function suggestShortAnswerScore(studentAns, kunci, maxBobot) {
  maxBobot = Number(maxBobot || 4);
  var sNorm = normalizeMathText(studentAns);
  if (!sNorm) return { suggestedScore: 0, matchLabel: 'Tidak dijawab' };

  var kNorm = normalizeMathText(kunci);
  if (sNorm === kNorm) {
    return { suggestedScore: maxBobot, matchLabel: 'Cocok persis dengan kunci' };
  }

  // Cek kecocokan angka/ekspresi inti (mis. kunci "35 + 48 = 83." dan siswa jawab "83")
  var kParts = kNorm.split(/=|atau|sehingga|adalah/).map(function (p) { return p.trim(); }).filter(Boolean);
  for (var i = 0; i < kParts.length; i++) {
    if (kParts[i].length >= 1 && (sNorm === kParts[i] || kParts[i].indexOf(sNorm) >= 0 && sNorm.length >= 2)) {
      if (sNorm === kParts[kParts.length - 1]) {
        return { suggestedScore: maxBobot, matchLabel: 'Sesuai hasil kunci' };
      }
      return { suggestedScore: Math.round(maxBobot / 2), matchLabel: 'Sebagian cocok dengan kunci' };
    }
  }
  return { suggestedScore: 0, matchLabel: 'Perlu pemeriksaan guru' };
}
