/**
 * Siswa.gs — API khusus Siswa: dashboard pribadi, belajar materi, kirim tugas,
 * daftar ujian, rekap nilai pribadi, gamifikasi (poin, level, lencana), dan leaderboard positif.
 * Seluruh data pribadi difilter ketat berdasarkan session.user.id.
 */

function siswaGetVisibleMateri(session) {
  var studentClasses = session.permissions.kelas_ids || [];
  return readSheet('Materi').filter(function (m) {
    if (m.status !== 'terbit') return false;
    return m.kelas_id === '*' || studentClasses.indexOf(m.kelas_id) >= 0;
  }).sort(function (a, b) {
    return (Number(a.bab_no) - Number(b.bab_no)) || (Number(a.urutan) - Number(b.urutan));
  });
}

function siswaGetDashboard(session) {
  var babs = listBabAll();
  var materiList = siswaGetVisibleMateri(session);
  var progresRows = readSheet('ProgresMateri', true).filter(function (pm) {
    return String(pm.siswa_id) === String(session.user.id) && asBool(pm.selesai);
  });
  var doneMap = {};
  for (var i = 0; i < progresRows.length; i++) doneMap[progresRows[i].materi_id] = true;

  var babProgress = babs.map(function (b) {
    var mats = materiList.filter(function (m) { return Number(m.bab_no) === b.no; });
    var done = mats.filter(function (m) { return doneMap[m.id]; }).length;
    return {
      no: b.no,
      judul: b.judul,
      total: mats.length,
      selesai: done,
      persen: mats.length > 0 ? Math.round((done / mats.length) * 100) : 0
    };
  });

  var tugasData = siswaGetTugasList(session);
  var ujianData = siswaGetUjianList(session, '');
  var latihanSoalList = ujianData.filter(function (u) {
    return u.kategori === 'evaluasi_bab' || u.kategori === 'latihan';
  }).sort(function (a, b) {
    if (a.kategori !== b.kategori) return a.kategori === 'evaluasi_bab' ? -1 : 1;
    return Number(a.bab_no || 0) - Number(b.bab_no || 0);
  });
  var utsUasList = ujianData.filter(function (u) {
    return u.kategori === 'uts' || u.kategori === 'uas';
  });
  var badgesData = siswaGetGradesAndBadges(session);
  var kelasList = listKelasForUser(session);

  return {
    user: session.user,
    kelas: kelasList,
    babProgress: babProgress,
    totalMateri: materiList.length,
    materiSelesai: progresRows.length,
    tugasPending: tugasData.filter(function (t) { return t.status === 'belum'; }).slice(0, 4),
    latihanSoalList: latihanSoalList,
    utsUasList: utsUasList,
    ujianTersedia: ujianData.filter(function (u) { return u.bisa_kerjakan; }).slice(0, 4),
    badges: badgesData.earnedBadges,
    announcements: listAnnouncementsForUser(session).slice(0, 4),
    forumThreads: forumListThreads(session, null)
  };
}

function siswaGetMateriList(session, babNo) {
  var babs = listBabAll();
  var materiList = siswaGetVisibleMateri(session);
  if (babNo) {
    materiList = materiList.filter(function (m) { return Number(m.bab_no) === Number(babNo); });
  }
  var progresRows = readSheet('ProgresMateri', true).filter(function (pm) {
    return String(pm.siswa_id) === String(session.user.id) && asBool(pm.selesai);
  });
  var doneMap = {};
  for (var i = 0; i < progresRows.length; i++) doneMap[progresRows[i].materi_id] = progresRows[i].tanggal;

  var enriched = materiList.map(function (m) {
    return {
      id: m.id,
      bab_no: Number(m.bab_no),
      urutan: Number(m.urutan),
      judul: m.judul,
      deskripsi: m.deskripsi,
      gambar_url: m.gambar_url || '',
      video_url: m.video_url || '',
      youtubeId: parseYouTubeId(m.video_url),
      pdf_url: m.pdf_url || '',
      isi_html: m.isi_html || '',
      tgl_publikasi: m.tgl_publikasi || '',
      selesai: Boolean(doneMap[m.id]),
      tanggal_selesai: doneMap[m.id] || ''
    };
  });

  return { babs: babs, materi: enriched };
}

function siswaGetMateriDetail(session, materiId) {
  var visible = siswaGetVisibleMateri(session);
  var found = null;
  for (var i = 0; i < visible.length; i++) {
    if (String(visible[i].id) === String(materiId)) {
      found = visible[i];
      break;
    }
  }
  if (!found) throw new Error('Materi tidak ditemukan atau tidak tersedia untuk kelas Anda.');

  var bab = listBabAll().filter(function (b) { return b.no === Number(found.bab_no); })[0] || null;
  var progresRows = readSheet('ProgresMateri', true).filter(function (pm) {
    return String(pm.siswa_id) === String(session.user.id) && asBool(pm.selesai);
  });
  var doneMap = {};
  for (var j = 0; j < progresRows.length; j++) doneMap[String(progresRows[j].materi_id)] = true;

  var babMateri = visible
    .filter(function (m) { return Number(m.bab_no) === Number(found.bab_no); })
    .sort(function (a, b) { return Number(a.urutan) - Number(b.urutan); })
    .map(function (m) {
      return {
        id: m.id,
        bab_no: Number(m.bab_no),
        urutan: Number(m.urutan),
        judul: m.judul,
        deskripsi: m.deskripsi,
        gambar_url: m.gambar_url || '',
        video_url: m.video_url || '',
        pdf_url: m.pdf_url || '',
        isi_html: m.isi_html || '',
        youtubeId: parseYouTubeId(m.video_url),
        selesai: Boolean(doneMap[String(m.id)])
      };
    });

  return {
    materi: found,
    bab: bab,
    babMateri: babMateri,
    youtubeId: parseYouTubeId(found.video_url),
    selesai: Boolean(doneMap[String(materiId)])
  };
}

function siswaMarkMateriDone(session, materiId) {
  var visible = siswaGetVisibleMateri(session);
  var exists = visible.some(function (m) { return String(m.id) === String(materiId); });
  if (!exists) throw new Error('Materi tidak ditemukan.');

  var already = readSheet('ProgresMateri', true).some(function (pm) {
    return String(pm.siswa_id) === String(session.user.id) &&
      String(pm.materi_id) === String(materiId) && asBool(pm.selesai);
  });

  if (!already) {
    insertRow('ProgresMateri', {
      siswa_id: session.user.id,
      materi_id: materiId,
      selesai: true,
      tanggal: nowIso()
    }, 'PRM');
    awardGamificationForStudent(session.user.id);
    writeLog(session.user, 'SISWA_SELESAI_MATERI', materiId, 'Menyelesaikan materi');
  }

  var updatedUser = sanitizeUser(findById('Pengguna', session.user.id));
  return { ok: true, newlyCompleted: !already, user: updatedUser };
}

function siswaGetTugasList(session) {
  var studentClasses = session.permissions.kelas_ids || [];
  var tugas = readSheet('Tugas', true).filter(function (t) {
    if (t.status !== 'aktif') return false;
    return t.kelas_id === '*' || studentClasses.indexOf(t.kelas_id) >= 0;
  });

  var mySubs = readSheet('Pengumpulan', true).filter(function (p) {
    return String(p.siswa_id) === String(session.user.id);
  });
  var subMap = {};
  for (var i = 0; i < mySubs.length; i++) subMap[mySubs[i].tugas_id] = mySubs[i];

  return tugas.map(function (t) {
    var sub = subMap[t.id] || null;
    var status = 'belum';
    if (sub) {
      status = (sub.nilai !== '' && sub.nilai !== null && sub.nilai !== undefined) ? 'dinilai' : 'dikumpulkan';
    }
    return {
      id: t.id,
      bab_no: Number(t.bab_no || 1),
      kelas_id: t.kelas_id,
      judul: t.judul,
      instruksi: t.instruksi,
      tenggat: t.tenggat,
      skor_maks: Number(t.skor_maks || 100),
      izinkan_file: asBool(t.izinkan_file),
      status: status,
      submission: sub
    };
  });
}

function siswaSubmitTugas(session, payload) {
  var tugas = findById('Tugas', payload.tugas_id);
  var studentClasses = session.permissions.kelas_ids || [];
  if (!tugas || tugas.status !== 'aktif' || (tugas.kelas_id !== '*' && studentClasses.indexOf(tugas.kelas_id) < 0)) {
    throw new Error('Tugas tidak tersedia untuk kelas Anda.');
  }
  var jawaban = String(payload.jawaban || '').trim();
  var linkFile = String(payload.link_file || '').trim();
  if (!jawaban && !linkFile) {
    throw new Error('Isi jawaban teks atau lampirkan file terlebih dahulu.');
  }
  if (linkFile && !isSafeUrl(linkFile)) {
    throw new Error('Tautan file tidak valid.');
  }

  var saved = withScriptLock(function () {
    var existing = readSheet('Pengumpulan', true).filter(function (p) {
      return String(p.tugas_id) === String(tugas.id) && String(p.siswa_id) === String(session.user.id);
    })[0];

    if (existing) {
      if (existing.nilai !== '' && existing.nilai !== null && existing.nilai !== undefined) {
        throw new Error('Tugas yang sudah dinilai guru tidak dapat diubah.');
      }
      return updateRowById('Pengumpulan', existing.id, {
        jawaban: jawaban,
        link_file: linkFile,
        waktu_kirim: nowIso()
      });
    }
    return insertRow('Pengumpulan', {
      tugas_id: tugas.id,
      siswa_id: session.user.id,
      jawaban: jawaban,
      link_file: linkFile,
      waktu_kirim: nowIso(),
      nilai: '',
      komentar: '',
      dinilai_oleh: ''
    }, 'PNG');
  });

  awardGamificationForStudent(session.user.id);
  writeLog(session.user, 'SISWA_KIRIM_TUGAS', tugas.id, 'Mengirim tugas');
  return saved;
}

function siswaGetUjianList(session, kategoriFilter) {
  var links = readSheet('SoalUjian');
  var allSoal = readSheet('Soal');
  var soalJenisMap = {};
  for (var si = 0; si < allSoal.length; si++) {
    soalJenisMap[allSoal[si].id] = allSoal[si].jenis;
  }
  var countMap = {};
  var rincianMap = {};
  for (var l = 0; l < links.length; l++) {
    var uid = links[l].ujian_id;
    countMap[uid] = (countMap[uid] || 0) + 1;
    if (!rincianMap[uid]) rincianMap[uid] = { pg: 0, isian_singkat: 0, essay: 0, bs: 0 };
    var jns = soalJenisMap[links[l].soal_id];
    if (jns && rincianMap[uid][jns] !== undefined) rincianMap[uid][jns]++;
  }

  var myAttempts = readSheet('Percobaan', true).filter(function (p) {
    return String(p.siswa_id) === String(session.user.id);
  });

  var ujians = readSheet('Ujian').filter(function (u) {
    if (!studentCanAccessUjian(session, u)) return false;
    if (kategoriFilter === 'latihan_all') {
      if (u.kategori !== 'evaluasi_bab' && u.kategori !== 'latihan') return false;
    } else if (kategoriFilter === 'uts_uas') {
      if (u.kategori !== 'uts' && u.kategori !== 'uas') return false;
    } else if (kategoriFilter && u.kategori !== kategoriFilter) {
      return false;
    }
    return (countMap[u.id] || 0) > 0;
  });

  var nowMs = Date.now();
  return ujians.map(function (u) {
    var attempts = myAttempts.filter(function (a) { return String(a.ujian_id) === String(u.id); })
      .sort(function (a, b) { return String(b.mulai).localeCompare(String(a.mulai)); });
    var running = attempts.filter(function (a) { return a.status === 'berjalan'; })[0] || null;
    var maks = Number(u.maks_percobaan || 1);
    var inWindow = (!u.buka || new Date(u.buka).getTime() <= nowMs) && (!u.tutup || new Date(u.tutup).getTime() >= nowMs);
    var bisaKerjakan = inWindow && (Boolean(running) || attempts.length < maks);

    return {
      id: u.id,
      kategori: u.kategori,
      bab_no: u.bab_no,
      judul: u.judul,
      durasi_menit: Number(u.durasi_menit || 0),
      maks_percobaan: maks,
      tampilkan_pembahasan: asBool(u.tampilkan_pembahasan),
      jumlah_soal: countMap[u.id] || 0,
      rincian_soal: rincianMap[u.id] || { pg: 0, isian_singkat: 0, essay: 0, bs: 0 },
      jumlah_percobaan: attempts.length,
      percobaan_berjalan_id: running ? running.id : null,
      bisa_kerjakan: bisaKerjakan,
      riwayat: attempts.map(function (a) {
        return {
          id: a.id,
          mulai: a.mulai,
          selesai: a.selesai,
          skor_otomatis: Number(a.skor_otomatis || 0),
          skor_manual: Number(a.skor_manual || 0),
          nilai_akhir: Number(a.nilai_akhir || 0),
          status: a.status
        };
      })
    };
  });
}

function siswaGetGradesAndBadges(session) {
  var ujians = readSheet('Ujian');
  var ujianMap = {};
  for (var u = 0; u < ujians.length; u++) ujianMap[ujians[u].id] = ujians[u];

  var attempts = readSheet('Percobaan', true).filter(function (p) {
    return String(p.siswa_id) === String(session.user.id) && p.status !== 'berjalan';
  }).sort(function (a, b) {
    return String(b.selesai || b.mulai).localeCompare(String(a.selesai || a.mulai));
  }).map(function (p) {
    var uj = ujianMap[p.ujian_id] || {};
    return {
      percobaan_id: p.id,
      ujian_id: p.ujian_id,
      judul: uj.judul || p.ujian_id,
      kategori: uj.kategori || '',
      bab_no: uj.bab_no || '',
      selesai: p.selesai,
      skor_otomatis: Number(p.skor_otomatis || 0),
      skor_manual: Number(p.skor_manual || 0),
      nilai_akhir: Number(p.nilai_akhir || 0),
      status: p.status,
      tampilkan_pembahasan: asBool(uj.tampilkan_pembahasan)
    };
  });

  var tugasRows = siswaGetTugasList(session).filter(function (t) {
    return t.submission !== null;
  });

  var allBadges = readSheet('Lencana');
  var myBadgeLinks = readSheet('LencanaSiswa', true).filter(function (ls) {
    return String(ls.siswa_id) === String(session.user.id);
  });
  var earnedMap = {};
  for (var b = 0; b < myBadgeLinks.length; b++) {
    earnedMap[myBadgeLinks[b].lencana_id] = myBadgeLinks[b].diperoleh_pada;
  }

  var earnedBadges = [];
  var allBadgesWithStatus = allBadges.map(function (bd) {
    var got = Boolean(earnedMap[bd.id]);
    var obj = {
      id: bd.id,
      kode: bd.kode,
      nama: bd.nama,
      deskripsi: bd.deskripsi,
      ikon: bd.ikon,
      diperoleh: got,
      diperoleh_pada: earnedMap[bd.id] || ''
    };
    if (got) earnedBadges.push(obj);
    return obj;
  });

  var user = sanitizeUser(findById('Pengguna', session.user.id));
  return {
    user: user,
    ujianAttempts: attempts,
    tugasList: tugasRows,
    earnedBadges: earnedBadges,
    allBadges: allBadgesWithStatus
  };
}

function siswaGetLeaderboard(session) {
  var cfgRows = readSheet('Pengaturan');
  var lbActive = true;
  for (var c = 0; c < cfgRows.length; c++) {
    if (cfgRows[c].kunci === 'aktif_leaderboard') lbActive = asBool(cfgRows[c].nilai);
  }
  if (!lbActive) return { aktif: false, entries: [] };

  var memberships = readSheet('AnggotaKelas');
  var kelasBySiswa = {};
  for (var m = 0; m < memberships.length; m++) kelasBySiswa[memberships[m].siswa_id] = memberships[m].kelas_id;

  var kelasMap = {};
  readSheet('Kelas').forEach(function (k) { kelasMap[k.id] = k.nama_kelas; });

  var badgeCounts = {};
  readSheet('LencanaSiswa').forEach(function (ls) {
    badgeCounts[ls.siswa_id] = (badgeCounts[ls.siswa_id] || 0) + 1;
  });

  // Peringkat positif: hanya tampilkan siswa aktif yang memiliki poin > 0 atau diri sendiri (tanpa mempermalukan nilai rendah)
  var entries = readSheet('Pengguna', true).filter(function (u) {
    return u.role === 'siswa' && asBool(u.aktif);
  }).map(function (u) {
    return {
      siswa_id: u.id,
      nama: u.nama,
      kelas: kelasMap[kelasBySiswa[u.id]] || '-',
      poin: Number(u.poin || 0),
      level: Number(u.level || 1),
      jumlah_lencana: badgeCounts[u.id] || 0,
      is_me: String(u.id) === String(session.user.id)
    };
  }).sort(function (a, b) {
    return (b.poin - a.poin) || (b.jumlah_lencana - a.jumlah_lencana);
  });

  // Beri nomor peringkat dan tampilkan maksimal 10 teratas + posisi siswa sendiri
  var top = [];
  for (var i = 0; i < entries.length; i++) {
    entries[i].peringkat = i + 1;
    if (i < 10 || entries[i].is_me) {
      top.push(entries[i]);
    }
  }
  return { aktif: true, entries: top };
}

function awardGamificationForStudent(studentId) {
  var user = findById('Pengguna', studentId);
  if (!user || user.role !== 'siswa') return;

  var doneMateri = readSheet('ProgresMateri', true).filter(function (pm) {
    return String(pm.siswa_id) === String(studentId) && asBool(pm.selesai);
  }).length;

  var doneTugas = readSheet('Pengumpulan', true).filter(function (p) {
    return String(p.siswa_id) === String(studentId);
  }).length;

  var finishedAttempts = readSheet('Percobaan', true).filter(function (p) {
    return String(p.siswa_id) === String(studentId) && p.status !== 'berjalan';
  });

  var poin = doneMateri * 10 + doneTugas * 15;
  var bestScore = 0;
  for (var i = 0; i < finishedAttempts.length; i++) {
    poin += 20;
    var sc = Number(finishedAttempts[i].nilai_akhir || 0);
    if (sc >= 85) poin += 15;
    if (sc > bestScore) bestScore = sc;
  }

  var level = 1 + Math.floor(poin / 50);
  updateRowById('Pengguna', studentId, { poin: poin, level: level });

  var badges = readSheet('Lencana');
  var owned = readSheet('LencanaSiswa', true).filter(function (ls) {
    return String(ls.siswa_id) === String(studentId);
  });
  var ownedMap = {};
  for (var o = 0; o < owned.length; o++) ownedMap[owned[o].lencana_id] = true;

  var newBadges = [];
  for (var b = 0; b < badges.length; b++) {
    var bd = badges[b];
    if (ownedMap[bd.id]) continue;
    var req = safeJsonParse(bd.syarat_json, {});
    var earned = false;
    if (req.tipe === 'materi_selesai' && doneMateri >= Number(req.min || 1)) earned = true;
    if (req.tipe === 'ujian_selesai' && finishedAttempts.length >= Number(req.min || 1)) earned = true;
    if (req.tipe === 'nilai_min' && bestScore >= Number(req.min || 85)) earned = true;
    if (req.tipe === 'poin_min' && poin >= Number(req.min || 200)) earned = true;
    if (earned) {
      newBadges.push({
        siswa_id: studentId,
        lencana_id: bd.id,
        diperoleh_pada: nowIso()
      });
    }
  }
  if (newBadges.length > 0) {
    insertRowsBatch('LencanaSiswa', newBadges, 'LSW');
  }
}
