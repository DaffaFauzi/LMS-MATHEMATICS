/**
 * Guru.gs — API Guru & Admin: materi, tugas, bank soal, penyusunan ujian,
 * koreksi manual, rekap nilai, pemantauan siswa, kelola siswa kelas, dan pengumuman.
 * Setiap fungsi memvalidasi izin fitur, cakupan kelas, dan cakupan bab di server.
 */

function filterByGuruScopeKelas(session, kelasId) {
  if (session.user.role === 'admin') return true;
  if (!kelasId || kelasId === '*') return true;
  return guruHasKelasAccess(session.permissions, kelasId);
}

function guruGetDashboard(session) {
  var isAdmin = session.user.role === 'admin';
  var perms = session.permissions;

  var materi = readSheet('Materi').filter(function (m) {
    return isAdmin || (guruHasBabAccess(perms, m.bab_no) && filterByGuruScopeKelas(session, m.kelas_id));
  });

  var tugas = readSheet('Tugas').filter(function (t) {
    return isAdmin || (guruHasBabAccess(perms, t.bab_no) && filterByGuruScopeKelas(session, t.kelas_id));
  });
  var tugasMap = {};
  for (var t = 0; t < tugas.length; t++) tugasMap[tugas[t].id] = tugas[t];

  var pengumpulanPending = readSheet('Pengumpulan').filter(function (p) {
    return tugasMap[p.tugas_id] && (p.nilai === '' || p.nilai === null || p.nilai === undefined);
  });

  var ujians = readSheet('Ujian').filter(function (u) {
    return isAdmin || (guruHasBabAccess(perms, u.bab_no) && filterByGuruScopeKelas(session, u.kelas_id));
  });
  var ujianMap = {};
  for (var u = 0; u < ujians.length; u++) ujianMap[ujians[u].id] = ujians[u];

  var memberships = readSheet('AnggotaKelas');
  var siswaKelasMap = {};
  var siswaInScope = {};
  for (var m = 0; m < memberships.length; m++) {
    siswaKelasMap[memberships[m].siswa_id] = memberships[m].kelas_id;
    if (isAdmin || guruHasKelasAccess(perms, memberships[m].kelas_id)) {
      siswaInScope[memberships[m].siswa_id] = true;
    }
  }

  var pendingKoreksi = readSheet('Percobaan', true).filter(function (p) {
    return p.status === 'menunggu_koreksi' && ujianMap[p.ujian_id] && siswaInScope[p.siswa_id];
  });

  return {
    summary: {
      totalSiswa: Object.keys(siswaInScope).length,
      totalMateri: materi.length,
      totalTugas: tugas.length,
      tugasMenungguNilai: pengumpulanPending.length,
      totalUjian: ujians.length,
      ujianMenungguKoreksi: pendingKoreksi.length
    },
    announcements: listAnnouncementsForUser(session).slice(0, 5),
    babs: listBabAll(),
    devProfile: getDeveloperProfile(session),
    forumThreads: forumListThreads(session, null).slice(0, 6)
  };
}

function devProfileKey(uid, field) {
  return 'dev_' + field + '_' + String(uid || 'GLOBAL').trim();
}

function getDeveloperProfile(session) {
  var cfg = getSchoolMetaMap();
  var u = (session && session.user) ? session.user : null;
  var uid = u && u.id ? String(u.id).trim() : 'GLOBAL';
  var defaultName = (u && u.nama) ? u.nama : 'Tim Pengembang MathSmart';
  var defaultRole = (u && u.role === 'admin')
    ? 'Administrator & Pengembang LMS MathSmart'
    : 'Guru & Pengembang Pembelajaran Matematika SD';
  var defaultEmail = (u && u.username)
    ? (u.username + '@mathsmart.sch.id')
    : 'pengembang@mathsmart.sch.id';
  var defaultBio = 'Pengajar & pengembang materi interaktif MathSmart untuk Matematika Kelas III SD (' + defaultName + '). Berfokus pada penyajian materi visual yang ramah anak, latihan soal berjenjang, serta evaluasi terpadu untuk mendampingi belajar siswa.';

  var savedNama = cfg[devProfileKey(uid, 'nama')];
  var savedPeran = cfg[devProfileKey(uid, 'peran')];
  var savedInstansi = cfg[devProfileKey(uid, 'instansi')];
  var savedEmail = cfg[devProfileKey(uid, 'email')];
  var savedFoto = cfg[devProfileKey(uid, 'foto')];
  var savedBio = cfg[devProfileKey(uid, 'bio')];

  return {
    user_id: uid,
    nama: savedNama || defaultName,
    peran: savedPeran || defaultRole,
    instansi: savedInstansi || cfg.nama_sekolah || 'SD Negeri Harapan Bangsa',
    email: savedEmail || defaultEmail,
    foto_url: savedFoto || 'svg://dev_avatar',
    biografi: savedBio || defaultBio
  };
}

function guruSaveDeveloperProfile(session, payload) {
  payload = payload || {};
  var u = session && session.user;
  if (!u || !u.id) {
    throw new Error('Sesi pengguna tidak valid.');
  }
  var uid = String(u.id).trim();
  var nama = String(payload.nama || '').trim();
  if (!nama) {
    throw new Error('Nama pengembang wajib diisi.');
  }
  var fotoUrl = String(payload.foto_url || '').trim() || 'svg://dev_avatar';
  if (!isSafeUrl(fotoUrl)) {
    throw new Error('Tautan foto pengembang tidak valid.');
  }
  var namaClean = nama.slice(0, 120);
  var patch = {};
  patch[devProfileKey(uid, 'nama')] = namaClean;
  patch[devProfileKey(uid, 'peran')] = String(payload.peran || '').trim().slice(0, 160);
  patch[devProfileKey(uid, 'instansi')] = String(payload.instansi || '').trim().slice(0, 160);
  patch[devProfileKey(uid, 'email')] = String(payload.email || '').trim().slice(0, 120);
  patch[devProfileKey(uid, 'foto')] = fotoUrl;
  patch[devProfileKey(uid, 'bio')] = String(payload.biografi || '').trim().slice(0, 2000);

  upsertPengaturanMap(patch);
  try {
    updateRowById('Pengguna', uid, { nama: namaClean, foto_url: fotoUrl });
  } catch (e) {}
  session.user.nama = namaClean;
  session.user.foto_url = fotoUrl;
  writeLog(session.user, 'GURU_SAVE_DEV_PROFILE', uid, namaClean);
  return getDeveloperProfile(session);
}

// --- Materi & Identitas Bab ---

function guruListMateri(session, babNo) {
  var rows = readSheet('Materi', true);
  return rows.filter(function (m) {
    if (babNo && Number(m.bab_no) !== Number(babNo)) return false;
    if (session.user.role === 'admin') return true;
    return guruHasBabAccess(session.permissions, m.bab_no) && filterByGuruScopeKelas(session, m.kelas_id);
  }).sort(function (a, b) {
    return (Number(a.bab_no) - Number(b.bab_no)) || (Number(a.urutan) - Number(b.urutan));
  });
}

function guruSaveMateri(session, payload) {
  var babNo = Number(payload.bab_no);
  var kelasId = payload.kelas_id || '*';
  if (!babNo || babNo < 1 || babNo > 5) throw new Error('Bab harus dipilih (1–5).');

  // Jika kelas '*' dipilih oleh guru terbatas, tolak jika bukan admin atau guru hanya mengampu sebagian kelas
  if (session.user.role === 'guru' && kelasId === '*' && session.permissions.kelas_ids.indexOf('*') < 0) {
    // Izinkan hanya jika punya akses minimal ke semua kelas aktif, atau paksa pilih kelas yang diampu
    var allK = readSheet('Kelas');
    var coversAll = allK.every(function (k) { return guruHasKelasAccess(session.permissions, k.id); });
    if (!coversAll) {
      throw new Error('Guru dengan cakupan kelas terbatas harus memilih kelas tujuan spesifik.');
    }
  }

  requireGuruPermission(session, 'materi', kelasId === '*' ? null : kelasId, babNo);

  var judul = String(payload.judul || '').trim();
  if (!judul) throw new Error('Judul materi wajib diisi.');

  if (payload.video_url && !parseYouTubeId(payload.video_url)) {
    throw new Error('Tautan YouTube tidak valid. Gunakan URL youtube.com atau youtu.be.');
  }
  if (!isSafeUrl(payload.gambar_url) || !isSafeUrl(payload.pdf_url)) {
    throw new Error('Tautan gambar atau PDF tidak valid.');
  }

  var record = {
    bab_no: babNo,
    kelas_id: kelasId,
    urutan: Number(payload.urutan || 1),
    judul: judul,
    deskripsi: String(payload.deskripsi || '').trim(),
    isi_html: sanitizeHtml(payload.isi_html || ''),
    gambar_url: String(payload.gambar_url || '').trim(),
    video_url: String(payload.video_url || '').trim(),
    pdf_url: String(payload.pdf_url || '').trim(),
    tgl_publikasi: String(payload.tgl_publikasi || nowIso().slice(0, 10)),
    status: payload.status === 'draft' ? 'draft' : 'terbit'
  };

  if (payload.id) {
    var existing = findById('Materi', payload.id);
    if (!existing) throw new Error('Materi tidak ditemukan.');
    requireGuruPermission(session, 'materi', existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);
    var upd = updateRowById('Materi', payload.id, record);
    writeLog(session.user, 'GURU_UPDATE_MATERI', payload.id, judul);
    return upd;
  }

  var created = insertRow('Materi', record, 'MAT');
  writeLog(session.user, 'GURU_CREATE_MATERI', created.id, judul);
  return created;
}

function guruDeleteMateri(session, id) {
  var existing = findById('Materi', id);
  if (!existing) throw new Error('Materi tidak ditemukan.');
  requireGuruPermission(session, 'materi', existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);
  deleteRowById('Materi', id);
  writeLog(session.user, 'GURU_DELETE_MATERI', id, existing.judul);
  return { ok: true };
}

function guruUpdateBabIdentitas(session, payload) {
  var babNo = Number(payload.bab_no);
  requireGuruPermission(session, 'materi', null, babNo);
  var bab = readSheet('Bab').filter(function (b) { return Number(b.no) === babNo; })[0];
  if (!bab) throw new Error('Bab tidak ditemukan.');
  var identitas = payload.identitas || {};
  var upd = updateRowById('Bab', bab.id, {
    identitas_json: JSON.stringify(identitas)
  });
  writeLog(session.user, 'UPDATE_BAB_IDENTITAS', bab.id, identitas);
  return upd;
}

// --- Tugas ---

function guruListTugas(session) {
  return readSheet('Tugas', true).filter(function (t) {
    if (session.user.role === 'admin') return true;
    return guruHasBabAccess(session.permissions, t.bab_no) && filterByGuruScopeKelas(session, t.kelas_id);
  }).sort(function (a, b) {
    return String(b.dibuat_pada).localeCompare(String(a.dibuat_pada));
  });
}

function guruSaveTugas(session, payload) {
  var kelasId = String(payload.kelas_id || '').trim();
  var babNo = Number(payload.bab_no || 1);
  if (!kelasId) throw new Error('Kelas tujuan tugas wajib dipilih.');
  requireGuruPermission(session, 'tugas', kelasId === '*' ? null : kelasId, babNo);

  var judul = String(payload.judul || '').trim();
  if (!judul) throw new Error('Judul tugas wajib diisi.');

  var record = {
    kelas_id: kelasId,
    bab_no: babNo,
    judul: judul,
    instruksi: sanitizeHtml(payload.instruksi || ''),
    tenggat: String(payload.tenggat || ''),
    skor_maks: Number(payload.skor_maks || 100),
    izinkan_file: payload.izinkan_file === undefined ? true : Boolean(payload.izinkan_file),
    status: payload.status === 'tutup' ? 'tutup' : 'aktif',
    dibuat_oleh: session.user.id
  };

  if (payload.id) {
    var existing = findById('Tugas', payload.id);
    if (!existing) throw new Error('Tugas tidak ditemukan.');
    requireGuruPermission(session, 'tugas', existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);
    var upd = updateRowById('Tugas', payload.id, record);
    writeLog(session.user, 'GURU_UPDATE_TUGAS', payload.id, judul);
    return upd;
  }
  var created = insertRow('Tugas', record, 'TGS');
  writeLog(session.user, 'GURU_CREATE_TUGAS', created.id, judul);
  return created;
}

function guruDeleteTugas(session, id) {
  var existing = findById('Tugas', id);
  if (!existing) throw new Error('Tugas tidak ditemukan.');
  requireGuruPermission(session, 'tugas', existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);
  deleteRowsWhere('Pengumpulan', function (p) { return String(p.tugas_id) === String(id); });
  deleteRowById('Tugas', id);
  writeLog(session.user, 'GURU_DELETE_TUGAS', id, existing.judul);
  return { ok: true };
}

function guruGetTugasSubmissions(session, tugasId) {
  var tugas = findById('Tugas', tugasId);
  if (!tugas) throw new Error('Tugas tidak ditemukan.');
  requireGuruPermission(session, 'tugas', tugas.kelas_id === '*' ? null : tugas.kelas_id, tugas.bab_no);

  var memberships = readSheet('AnggotaKelas');
  var users = readSheet('Pengguna').filter(function (u) { return u.role === 'siswa'; });
  var kelasBySiswa = {};
  for (var m = 0; m < memberships.length; m++) {
    kelasBySiswa[memberships[m].siswa_id] = memberships[m].kelas_id;
  }

  var targetStudents = users.filter(function (u) {
    var kid = kelasBySiswa[u.id] || '';
    if (tugas.kelas_id !== '*' && kid !== tugas.kelas_id) return false;
    if (session.user.role === 'guru' && !guruHasKelasAccess(session.permissions, kid)) return false;
    return true;
  });

  var submissions = readSheet('Pengumpulan', true).filter(function (p) {
    return String(p.tugas_id) === String(tugasId);
  });
  var subMap = {};
  for (var s = 0; s < submissions.length; s++) {
    subMap[submissions[s].siswa_id] = submissions[s];
  }

  var rows = targetStudents.map(function (st) {
    var sub = subMap[st.id] || null;
    var terlambat = false;
    if (sub && tugas.tenggat) {
      terlambat = new Date(sub.waktu_kirim).getTime() > new Date(tugas.tenggat + 'T23:59:59').getTime();
    }
    return {
      siswa_id: st.id,
      nama_siswa: st.nama,
      username: st.username,
      kelas_id: kelasBySiswa[st.id] || '',
      submission: sub,
      status: sub ? (sub.nilai !== '' && sub.nilai !== null ? 'dinilai' : 'dikumpulkan') : 'belum',
      terlambat: terlambat
    };
  });

  return { tugas: tugas, rows: rows };
}

function guruGradeSubmission(session, payload) {
  var sub = findById('Pengumpulan', payload.pengumpulan_id);
  if (!sub) throw new Error('Data pengumpulan tugas tidak ditemukan.');
  var tugas = findById('Tugas', sub.tugas_id);
  if (!tugas) throw new Error('Tugas tidak ditemukan.');
  requireGuruPermission(session, 'tugas', tugas.kelas_id === '*' ? null : tugas.kelas_id, tugas.bab_no);

  var nilai = Number(payload.nilai);
  var maks = Number(tugas.skor_maks || 100);
  if (isNaN(nilai) || nilai < 0 || nilai > maks) {
    throw new Error('Nilai harus berada di antara 0 dan ' + maks + '.');
  }
  var upd = updateRowById('Pengumpulan', sub.id, {
    nilai: nilai,
    komentar: String(payload.komentar || '').trim(),
    dinilai_oleh: session.user.id
  });
  writeLog(session.user, 'GURU_GRADE_TUGAS', sub.id, { nilai: nilai });
  return upd;
}

// --- Bank Soal & Ujian ---

function canViewBankSoal(session) {
  if (session.user.role === 'admin') return true;
  var iz = session.permissions.izin || {};
  return Boolean(iz.latihan || iz.evaluasi_bab || iz.uts_uas || iz.koreksi_manual);
}

function canEditBankSoal(session, babNo) {
  if (session.user.role === 'admin') return true;
  var iz = session.permissions.izin || {};
  if (!(iz.latihan || iz.evaluasi_bab || iz.uts_uas)) return false;
  return babNo ? guruHasBabAccess(session.permissions, babNo) : true;
}

function guruListSoalBank(session, babNo, jenis) {
  if (!canViewBankSoal(session)) {
    throw new Error('Akses ditolak: Anda tidak memiliki izin melihat bank soal.');
  }
  return readSheet('Soal', true).filter(function (s) {
    if (babNo && Number(s.bab_no) !== Number(babNo)) return false;
    if (jenis && s.jenis !== jenis) return false;
    if (session.user.role === 'guru' && !guruHasBabAccess(session.permissions, s.bab_no)) return false;
    return true;
  }).sort(function (a, b) {
    return (Number(a.bab_no) - Number(b.bab_no)) || (Number(a.urutan) - Number(b.urutan));
  });
}

function guruSaveSoal(session, payload) {
  var babNo = Number(payload.bab_no);
  if (!canEditBankSoal(session, babNo)) {
    throw new Error('Akses ditolak: Anda tidak berhak mengubah soal pada Bab ' + babNo + '.');
  }
  var jenis = String(payload.jenis || 'pg');
  if (['pg', 'bs', 'isian_singkat', 'essay'].indexOf(jenis) < 0) {
    throw new Error('Jenis soal tidak valid.');
  }
  var teks = String(payload.teks || '').trim();
  if (!teks) throw new Error('Teks soal wajib diisi.');

  var urls = [payload.gambar_url, payload.gambar_a, payload.gambar_b, payload.gambar_c, payload.gambar_d];
  for (var i = 0; i < urls.length; i++) {
    if (!isSafeUrl(urls[i])) throw new Error('Tautan gambar soal tidak valid.');
  }

  var record = {
    bab_no: babNo,
    jenis: jenis,
    urutan: Number(payload.urutan || 1),
    teks: teks,
    gambar_url: String(payload.gambar_url || '').trim(),
    opsi_a: String(payload.opsi_a || '').trim(),
    gambar_a: String(payload.gambar_a || '').trim(),
    opsi_b: String(payload.opsi_b || '').trim(),
    gambar_b: String(payload.gambar_b || '').trim(),
    opsi_c: String(payload.opsi_c || '').trim(),
    gambar_c: String(payload.gambar_c || '').trim(),
    opsi_d: String(payload.opsi_d || '').trim(),
    gambar_d: String(payload.gambar_d || '').trim(),
    kunci: String(payload.kunci || '').trim(),
    bobot: Number(payload.bobot || (jenis === 'pg' ? 2 : jenis === 'isian_singkat' ? 4 : 10)),
    pembahasan: String(payload.pembahasan || '').trim(),
    rubrik_json: typeof payload.rubrik_json === 'string' ? payload.rubrik_json : JSON.stringify(payload.rubrik_json || {})
  };

  if (payload.id) {
    var existing = findById('Soal', payload.id);
    if (!existing) throw new Error('Soal tidak ditemukan.');
    if (!canEditBankSoal(session, existing.bab_no)) {
      throw new Error('Akses ditolak untuk soal Bab ' + existing.bab_no);
    }
    var upd = updateRowById('Soal', payload.id, record);
    writeLog(session.user, 'GURU_UPDATE_SOAL', payload.id, 'Bab ' + babNo);
    return upd;
  }
  var created = insertRow('Soal', record, 'SOL');
  writeLog(session.user, 'GURU_CREATE_SOAL', created.id, 'Bab ' + babNo);
  return created;
}

function guruDeleteSoal(session, id) {
  var existing = findById('Soal', id);
  if (!existing) throw new Error('Soal tidak ditemukan.');
  if (!canEditBankSoal(session, existing.bab_no)) {
    throw new Error('Akses ditolak untuk soal Bab ' + existing.bab_no);
  }
  deleteRowsWhere('SoalUjian', function (su) { return String(su.soal_id) === String(id); });
  deleteRowById('Soal', id);
  writeLog(session.user, 'GURU_DELETE_SOAL', id, 'Bab ' + existing.bab_no);
  return { ok: true };
}

function examCategoryPermissionKey(kategori) {
  if (kategori === 'latihan') return 'latihan';
  if (kategori === 'evaluasi_bab') return 'evaluasi_bab';
  if (kategori === 'uts' || kategori === 'uas') return 'uts_uas';
  throw new Error('Kategori ujian tidak dikenal: ' + kategori);
}

function guruListUjian(session) {
  var links = readSheet('SoalUjian');
  var allSoal = readSheet('Soal');
  var soalJenisMap = {};
  for (var si = 0; si < allSoal.length; si++) {
    soalJenisMap[allSoal[si].id] = allSoal[si].jenis;
  }
  var countByUjian = {};
  var rincianByUjian = {};
  for (var i = 0; i < links.length; i++) {
    var uid = links[i].ujian_id;
    countByUjian[uid] = (countByUjian[uid] || 0) + 1;
    if (!rincianByUjian[uid]) rincianByUjian[uid] = { pg: 0, isian_singkat: 0, essay: 0, bs: 0 };
    var jns = soalJenisMap[links[i].soal_id];
    if (jns && rincianByUjian[uid][jns] !== undefined) rincianByUjian[uid][jns]++;
  }

  return readSheet('Ujian', true).filter(function (u) {
    if (session.user.role === 'admin') return true;
    var permKey = examCategoryPermissionKey(u.kategori);
    var iz = session.permissions.izin || {};
    var canSee = Boolean(iz[permKey] || iz.koreksi_manual || iz.rekap_nilai);
    if (!canSee) return false;
    return filterByGuruScopeKelas(session, u.kelas_id) && guruHasBabAccess(session.permissions, u.bab_no);
  }).map(function (u) {
    u.jumlah_soal = countByUjian[u.id] || 0;
    u.rincian_soal = rincianByUjian[u.id] || { pg: 0, isian_singkat: 0, essay: 0, bs: 0 };
    return u;
  });
}

function guruGetUjianDetail(session, ujianId) {
  var ujian = findById('Ujian', ujianId);
  if (!ujian) throw new Error('Ujian tidak ditemukan.');
  var permKey = examCategoryPermissionKey(ujian.kategori);
  if (session.user.role === 'guru') {
    var iz = session.permissions.izin || {};
    if (!iz[permKey] && !iz.koreksi_manual && !iz.rekap_nilai) {
      throw new Error('Akses ditolak untuk melihat detail ujian ini.');
    }
    if (!filterByGuruScopeKelas(session, ujian.kelas_id) || !guruHasBabAccess(session.permissions, ujian.bab_no)) {
      throw new Error('Akses ditolak: Ujian di luar cakupan kelas/bab Anda.');
    }
  }
  var soalList = getExamQuestionsOrdered(ujianId);
  return {
    ujian: ujian,
    soalIds: soalList.map(function (s) { return s.id; }),
    soalList: soalList
  };
}

function guruSaveUjian(session, payload) {
  var kategori = String(payload.kategori || 'latihan');
  var permKey = examCategoryPermissionKey(kategori);
  var kelasId = String(payload.kelas_id || '*');
  var babNoStr = String(payload.bab_no || '1');

  requireGuruPermission(session, permKey, kelasId === '*' ? null : kelasId, babNoStr);

  var judul = String(payload.judul || '').trim();
  if (!judul) throw new Error('Judul ujian wajib diisi.');

  var record = {
    kategori: kategori,
    bab_no: babNoStr,
    kelas_id: kelasId,
    judul: judul,
    durasi_menit: Number(payload.durasi_menit || 30),
    acak_soal: Boolean(payload.acak_soal),
    acak_pilihan: Boolean(payload.acak_pilihan),
    buka: String(payload.buka || ''),
    tutup: String(payload.tutup || ''),
    maks_percobaan: Number(payload.maks_percobaan || 1),
    tampilkan_pembahasan: payload.tampilkan_pembahasan === undefined ? true : Boolean(payload.tampilkan_pembahasan),
    status: payload.status === 'draft' ? 'draft' : 'aktif',
    dibuat_oleh: session.user.id
  };

  var savedUjian = null;
  if (payload.id) {
    var existing = findById('Ujian', payload.id);
    if (!existing) throw new Error('Ujian tidak ditemukan.');
    requireGuruPermission(session, examCategoryPermissionKey(existing.kategori), existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);
    savedUjian = updateRowById('Ujian', payload.id, record);
    writeLog(session.user, 'GURU_UPDATE_UJIAN', payload.id, judul);
  } else {
    savedUjian = insertRow('Ujian', record, 'UJN');
    writeLog(session.user, 'GURU_CREATE_UJIAN', savedUjian.id, judul);
  }

  if (Array.isArray(payload.soalIds)) {
    deleteRowsWhere('SoalUjian', function (su) {
      return String(su.ujian_id) === String(savedUjian.id);
    });
    var links = [];
    for (var i = 0; i < payload.soalIds.length; i++) {
      links.push({
        ujian_id: savedUjian.id,
        soal_id: payload.soalIds[i],
        urutan: i + 1
      });
    }
    if (links.length > 0) insertRowsBatch('SoalUjian', links, 'SUJ');
  }

  return savedUjian;
}

function guruDeleteUjian(session, id) {
  var existing = findById('Ujian', id);
  if (!existing) throw new Error('Ujian tidak ditemukan.');
  requireGuruPermission(session, examCategoryPermissionKey(existing.kategori), existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);
  deleteRowsWhere('SoalUjian', function (su) { return String(su.ujian_id) === String(id); });
  deleteRowById('Ujian', id);
  writeLog(session.user, 'GURU_DELETE_UJIAN', id, existing.judul);
  return { ok: true };
}

function guruDuplicateUjian(session, ujianId) {
  var existing = findById('Ujian', ujianId);
  if (!existing) throw new Error('Ujian tidak ditemukan.');
  var permKey = examCategoryPermissionKey(existing.kategori);
  requireGuruPermission(session, permKey, existing.kelas_id === '*' ? null : existing.kelas_id, existing.bab_no);

  var targetKelas = existing.kelas_id;
  if (session.user.role === 'guru' && targetKelas === '*' && session.permissions.kelas_ids.indexOf('*') < 0) {
    targetKelas = session.permissions.kelas_ids[0] || '*';
  }

  var copyUjian = insertRow('Ujian', {
    kategori: existing.kategori,
    bab_no: existing.bab_no,
    kelas_id: targetKelas,
    judul: existing.judul + ' (Salinan)',
    durasi_menit: existing.durasi_menit,
    acak_soal: asBool(existing.acak_soal),
    acak_pilihan: asBool(existing.acak_pilihan),
    buka: existing.buka || '',
    tutup: existing.tutup || '',
    maks_percobaan: existing.maks_percobaan,
    tampilkan_pembahasan: asBool(existing.tampilkan_pembahasan),
    status: 'draft',
    dibuat_oleh: session.user.id
  }, 'UJN');

  var links = readSheet('SoalUjian').filter(function (su) {
    return String(su.ujian_id) === String(ujianId);
  }).sort(function (a, b) {
    return Number(a.urutan || 0) - Number(b.urutan || 0);
  });
  if (links.length > 0) {
    insertRowsBatch('SoalUjian', links.map(function (l, idx) {
      return { ujian_id: copyUjian.id, soal_id: l.soal_id, urutan: idx + 1 };
    }), 'SUJ');
  }
  writeLog(session.user, 'GURU_DUPLICATE_UJIAN', copyUjian.id, 'Salin dari ' + ujianId);
  return copyUjian;
}

// --- Koreksi Manual ---

function guruGetKoreksiQueue(session, ujianIdFilter) {
  var users = readSheet('Pengguna');
  var userMap = {};
  for (var u = 0; u < users.length; u++) userMap[users[u].id] = users[u];

  var memberships = readSheet('AnggotaKelas');
  var kelasBySiswa = {};
  for (var m = 0; m < memberships.length; m++) kelasBySiswa[memberships[m].siswa_id] = memberships[m].kelas_id;

  var ujians = readSheet('Ujian');
  var ujianMap = {};
  for (var j = 0; j < ujians.length; j++) ujianMap[ujians[j].id] = ujians[j];

  var attempts = readSheet('Percobaan', true).filter(function (p) {
    if (p.status === 'berjalan') return false;
    if (ujianIdFilter && String(p.ujian_id) !== String(ujianIdFilter)) return false;
    var uj = ujianMap[p.ujian_id];
    if (!uj) return false;
    var kid = kelasBySiswa[p.siswa_id] || '';
    if (session.user.role === 'guru') {
      if (!guruHasKelasAccess(session.permissions, kid)) return false;
      if (!guruHasBabAccess(session.permissions, uj.bab_no)) return false;
    }
    return true;
  });

  // Prioritaskan yang statusnya menunggu_koreksi
  attempts.sort(function (a, b) {
    if (a.status === 'menunggu_koreksi' && b.status !== 'menunggu_koreksi') return -1;
    if (b.status === 'menunggu_koreksi' && a.status !== 'menunggu_koreksi') return 1;
    return String(b.selesai || b.mulai).localeCompare(String(a.selesai || a.mulai));
  });

  return attempts.map(function (p) {
    var st = userMap[p.siswa_id] || {};
    var uj = ujianMap[p.ujian_id] || {};
    return {
      percobaan_id: p.id,
      ujian_id: p.ujian_id,
      ujian_judul: uj.judul || '',
      kategori: uj.kategori || '',
      siswa_id: p.siswa_id,
      siswa_nama: st.nama || '',
      kelas_id: kelasBySiswa[p.siswa_id] || '',
      selesai: p.selesai,
      skor_otomatis: Number(p.skor_otomatis || 0),
      skor_manual: Number(p.skor_manual || 0),
      nilai_akhir: Number(p.nilai_akhir || 0),
      status: p.status
    };
  });
}

function guruGetAttemptForCorrection(session, percobaanId) {
  var percobaan = findById('Percobaan', percobaanId);
  if (!percobaan) throw new Error('Data percobaan tidak ditemukan.');
  var ujian = findById('Ujian', percobaan.ujian_id);
  if (!ujian) throw new Error('Ujian tidak ditemukan.');

  var kelasIds = getStudentKelasIds(percobaan.siswa_id);
  if (session.user.role === 'guru') {
    var okK = kelasIds.some(function (kid) { return guruHasKelasAccess(session.permissions, kid); });
    if (!okK || !guruHasBabAccess(session.permissions, ujian.bab_no)) {
      throw new Error('Akses ditolak: Percobaan siswa berada di luar cakupan Anda.');
    }
  }

  var siswa = sanitizeUser(findById('Pengguna', percobaan.siswa_id));
  var soalIds = safeJsonParse(percobaan.urutan_json, []);
  var allSoal = readSheet('Soal');
  var soalMap = {};
  for (var i = 0; i < allSoal.length; i++) soalMap[allSoal[i].id] = allSoal[i];

  var answers = readSheet('Jawaban', true).filter(function (j) {
    return String(j.percobaan_id) === String(percobaanId);
  });
  var ansMap = {};
  for (var a = 0; a < answers.length; a++) ansMap[answers[a].soal_id] = answers[a];

  var manualItems = [];
  var autoSummary = { jumlahPg: 0, benarPg: 0, skorPg: 0, maksPg: 0 };
  var totalBobot = 0;

  for (var k = 0; k < soalIds.length; k++) {
    var s = soalMap[soalIds[k]];
    if (!s) continue;
    var bobot = Number(s.bobot || 0);
    totalBobot += bobot;
    var ans = ansMap[s.id] || { id: null, jawaban: '', skor: 0, komentar_guru: '' };

    if (s.jenis === 'pg' || s.jenis === 'bs') {
      autoSummary.jumlahPg++;
      autoSummary.maksPg += bobot;
      autoSummary.skorPg += Number(ans.skor || 0);
      if (asBool(ans.benar)) autoSummary.benarPg++;
    } else {
      var saran = s.jenis === 'isian_singkat'
        ? suggestShortAnswerScore(ans.jawaban, s.kunci, bobot)
        : null;
      manualItems.push({
        jawaban_id: ans.id,
        soal_id: s.id,
        bab_no: Number(s.bab_no),
        jenis: s.jenis,
        urutan: Number(s.urutan),
        teks: s.teks,
        gambar_url: s.gambar_url || '',
        bobot: bobot,
        kunci: s.kunci,
        rubrik: safeJsonParse(s.rubrik_json, {}),
        jawaban_siswa: ans.jawaban || '',
        skor_saat_ini: ans.skor !== '' && ans.skor !== undefined ? Number(ans.skor) : null,
        komentar_guru: ans.komentar_guru || '',
        saran: saran
      });
    }
  }

  return {
    percobaan: percobaan,
    ujian: ujian,
    siswa: siswa,
    kelas_id: kelasIds[0] || '',
    totalBobot: totalBobot,
    autoSummary: autoSummary,
    manualItems: manualItems
  };
}

function guruSaveManualGrades(session, payload) {
  var percobaanId = payload.percobaan_id;
  var grades = payload.grades || [];
  var percobaan = findById('Percobaan', percobaanId);
  if (!percobaan) throw new Error('Percobaan tidak ditemukan.');
  var ujian = findById('Ujian', percobaan.ujian_id);
  if (!ujian) throw new Error('Ujian tidak ditemukan.');

  var kelasIds = getStudentKelasIds(percobaan.siswa_id);
  if (session.user.role === 'guru') {
    var okK = kelasIds.some(function (kid) { return guruHasKelasAccess(session.permissions, kid); });
    if (!okK || !guruHasBabAccess(session.permissions, ujian.bab_no)) {
      throw new Error('Akses ditolak: Anda tidak berwenang mengoreksi siswa ini.');
    }
  }

  var soalIds = safeJsonParse(percobaan.urutan_json, []);
  var allSoal = readSheet('Soal');
  var soalMap = {};
  for (var i = 0; i < allSoal.length; i++) soalMap[allSoal[i].id] = allSoal[i];

  var gradeBySoal = {};
  for (var g = 0; g < grades.length; g++) {
    gradeBySoal[grades[g].soal_id] = grades[g];
  }

  return withScriptLock(function () {
    var answers = readSheet('Jawaban', true).filter(function (j) {
      return String(j.percobaan_id) === String(percobaanId);
    });
    var ansMap = {};
    for (var a = 0; a < answers.length; a++) ansMap[answers[a].soal_id] = answers[a];

    var skorAuto = 0;
    var skorManual = 0;
    var totalBobot = 0;

    for (var k = 0; k < soalIds.length; k++) {
      var sid = soalIds[k];
      var s = soalMap[sid];
      if (!s) continue;
      var bobot = Number(s.bobot || 0);
      totalBobot += bobot;
      var ans = ansMap[sid];

      if (s.jenis === 'pg' || s.jenis === 'bs') {
        skorAuto += ans ? Number(ans.skor || 0) : 0;
      } else {
        var inp = gradeBySoal[sid];
        var newScore = inp ? Number(inp.skor) : (ans ? Number(ans.skor || 0) : 0);
        if (isNaN(newScore) || newScore < 0 || newScore > bobot) {
          throw new Error('Skor soal #' + s.urutan + ' harus antara 0 dan ' + bobot + '.');
        }
        var comment = inp ? String(inp.komentar_guru || '').trim() : (ans ? ans.komentar_guru : '');
        skorManual += newScore;
        if (ans) {
          updateRowById('Jawaban', ans.id, {
            skor: newScore,
            benar: newScore >= bobot,
            komentar_guru: comment
          });
        } else {
          insertRow('Jawaban', {
            percobaan_id: percobaanId,
            soal_id: sid,
            jawaban: '',
            benar: false,
            skor: newScore,
            komentar_guru: comment
          }, 'JWB');
        }
      }
    }

    var totalSkor = skorAuto + skorManual;
    var nilaiAkhir = totalBobot > 0 ? Math.round((totalSkor / totalBobot) * 100 * 10) / 10 : 0;

    var updated = updateRowById('Percobaan', percobaanId, {
      skor_otomatis: skorAuto,
      skor_manual: skorManual,
      nilai_akhir: nilaiAkhir,
      status: 'selesai'
    });

    writeLog(session.user, 'GURU_KOREKSI_MANUAL', percobaanId, {
      skorAuto: skorAuto,
      skorManual: skorManual,
      nilaiAkhir: nilaiAkhir
    });

    if (typeof awardGamificationForStudent === 'function') {
      awardGamificationForStudent(percobaan.siswa_id);
    }

    return { ok: true, percobaan: updated };
  });
}

// --- Rekap Nilai & Pemantauan Siswa ---

function guruGetRekapNilai(session, filter) {
  filter = filter || {};
  if (filter.kelasId) requireGuruPermission(session, 'rekap_nilai', filter.kelasId, null);
  if (filter.babNo) requireGuruPermission(session, 'rekap_nilai', null, filter.babNo);

  var kelasList = listKelasForUser(session);
  var kelasMap = {};
  for (var k = 0; k < kelasList.length; k++) kelasMap[kelasList[k].id] = kelasList[k].nama_kelas;

  var memberships = readSheet('AnggotaKelas');
  var kelasBySiswa = {};
  for (var m = 0; m < memberships.length; m++) kelasBySiswa[memberships[m].siswa_id] = memberships[m].kelas_id;

  var students = readSheet('Pengguna').filter(function (u) {
    if (u.role !== 'siswa') return false;
    var kid = kelasBySiswa[u.id] || '';
    if (filter.kelasId && kid !== filter.kelasId) return false;
    if (session.user.role === 'guru' && !guruHasKelasAccess(session.permissions, kid)) return false;
    return true;
  });

  var ujians = readSheet('Ujian').filter(function (uj) {
    if (filter.kategori && uj.kategori !== filter.kategori) return false;
    if (filter.babNo && parseBabList(uj.bab_no).indexOf(Number(filter.babNo)) < 0) return false;
    if (session.user.role === 'guru' && !guruHasBabAccess(session.permissions, uj.bab_no)) return false;
    return true;
  });
  var ujianMap = {};
  for (var j = 0; j < ujians.length; j++) ujianMap[ujians[j].id] = ujians[j];

  var attempts = readSheet('Percobaan', true).filter(function (p) {
    return p.status !== 'berjalan' && ujianMap[p.ujian_id];
  });

  var tugasList = readSheet('Tugas').filter(function (t) {
    if (filter.babNo && Number(t.bab_no) !== Number(filter.babNo)) return false;
    if (session.user.role === 'guru' && !guruHasBabAccess(session.permissions, t.bab_no)) return false;
    return true;
  });
  var tugasMap = {};
  for (var tg = 0; tg < tugasList.length; tg++) tugasMap[tugasList[tg].id] = tugasList[tg];

  var submissions = readSheet('Pengumpulan', true);
  var progresAll = readSheet('ProgresMateri', true);
  var materiAll = readSheet('Materi').filter(function (mt) {
    return mt.status === 'terbit' && (session.user.role === 'admin' || guruHasBabAccess(session.permissions, mt.bab_no));
  });

  var rows = students.map(function (st) {
    var stAttempts = attempts.filter(function (a) { return String(a.siswa_id) === String(st.id); });
    var byCat = { latihan: [], evaluasi_bab: [], uts: [], uas: [] };
    var byBab = {};
    for (var i = 0; i < stAttempts.length; i++) {
      var att = stAttempts[i];
      var uj = ujianMap[att.ujian_id];
      var val = Number(att.nilai_akhir || 0);
      if (byCat[uj.kategori]) byCat[uj.kategori].push(val);
      var bList = parseBabList(uj.bab_no);
      if (bList.length === 1 && uj.kategori === 'evaluasi_bab') {
        byBab['bab' + bList[0]] = val;
      }
    }

    var avg = function (arr) {
      if (!arr.length) return null;
      return Math.round((arr.reduce(function (x, y) { return x + y; }, 0) / arr.length) * 10) / 10;
    };

    var stSubs = submissions.filter(function (s) {
      return String(s.siswa_id) === String(st.id) && tugasMap[s.tugas_id] && s.nilai !== '' && s.nilai !== null;
    });
    var tugasVals = stSubs.map(function (s) {
      var maks = Number(tugasMap[s.tugas_id].skor_maks || 100);
      return Math.round((Number(s.nilai) / maks) * 100 * 10) / 10;
    });

    var doneMatCount = progresAll.filter(function (pm) {
      return String(pm.siswa_id) === String(st.id) && asBool(pm.selesai);
    }).length;

    var allScores = [].concat(byCat.evaluasi_bab, byCat.uts, byCat.uas, tugasVals);
    var rataRata = avg(allScores);

    return {
      siswa_id: st.id,
      username: st.username,
      nama: st.nama,
      kelas_id: kelasBySiswa[st.id] || '',
      nama_kelas: kelasMap[kelasBySiswa[st.id]] || kelasBySiswa[st.id] || '-',
      poin: Number(st.poin || 0),
      level: Number(st.level || 1),
      materi_selesai: doneMatCount,
      total_materi: materiAll.length,
      avg_tugas: avg(tugasVals),
      avg_latihan: avg(byCat.latihan),
      eval_bab1: byBab.bab1 !== undefined ? byBab.bab1 : null,
      eval_bab2: byBab.bab2 !== undefined ? byBab.bab2 : null,
      eval_bab3: byBab.bab3 !== undefined ? byBab.bab3 : null,
      eval_bab4: byBab.bab4 !== undefined ? byBab.bab4 : null,
      eval_bab5: byBab.bab5 !== undefined ? byBab.bab5 : null,
      uts: avg(byCat.uts),
      uas: avg(byCat.uas),
      rata_rata: rataRata,
      perlu_perhatian: rataRata !== null && rataRata < 65
    };
  });

  return {
    kelasList: kelasList,
    rows: rows,
    schoolMeta: getSchoolMetaMap()
  };
}

function guruGetStudentMonitoring(session, kelasId) {
  var rekap = guruGetRekapNilai(session, { kelasId: kelasId });
  var tugasList = readSheet('Tugas').filter(function (t) {
    if (t.status !== 'aktif') return false;
    if (kelasId && t.kelas_id !== '*' && t.kelas_id !== kelasId) return false;
    return session.user.role === 'admin' || (guruHasBabAccess(session.permissions, t.bab_no) && filterByGuruScopeKelas(session, t.kelas_id));
  });
  var submissions = readSheet('Pengumpulan', true);
  var attempts = readSheet('Percobaan', true).filter(function (p) { return p.status === 'selesai'; });
  var ujianMap = {};
  readSheet('Ujian').forEach(function (u) { ujianMap[u.id] = u; });

  var details = rekap.rows.map(function (r) {
    var missingTugas = [];
    for (var i = 0; i < tugasList.length; i++) {
      var tg = tugasList[i];
      if (tg.kelas_id !== '*' && tg.kelas_id !== r.kelas_id) continue;
      var hasSub = submissions.some(function (s) {
        return String(s.tugas_id) === String(tg.id) && String(s.siswa_id) === String(r.siswa_id);
      });
      if (!hasSub) missingTugas.push(tg.judul);
    }

    var trend = attempts
      .filter(function (a) { return String(a.siswa_id) === String(r.siswa_id); })
      .sort(function (a, b) { return String(a.selesai).localeCompare(String(b.selesai)); })
      .slice(-5)
      .map(function (a) {
        return {
          judul: ujianMap[a.ujian_id] ? ujianMap[a.ujian_id].judul : a.ujian_id,
          nilai: Number(a.nilai_akhir || 0)
        };
      });

    var alasan = [];
    if (r.rata_rata !== null && r.rata_rata < 65) alasan.push('Rata-rata nilai < 65');
    if (missingTugas.length > 0) alasan.push(missingTugas.length + ' tugas belum dikumpulkan');
    if (r.materi_selesai === 0) alasan.push('Belum ada materi selesai');

    return {
      siswa_id: r.siswa_id,
      nama: r.nama,
      nama_kelas: r.nama_kelas,
      progres_persen: r.total_materi > 0 ? Math.round((r.materi_selesai / r.total_materi) * 100) : 0,
      rata_rata: r.rata_rata,
      tugas_belum: missingTugas,
      trend: trend,
      perlu_perhatian: alasan.length > 0,
      alasan_perhatian: alasan
    };
  });

  return { students: details };
}

// --- Kelola Siswa Kelas & Pengumuman ---

function guruGetSiswaKelas(session, kelasId) {
  var allowedKelas = listKelasForUser(session);
  var targetKelasId = kelasId || (allowedKelas[0] ? allowedKelas[0].id : '');
  if (targetKelasId) requireGuruPermission(session, 'kelola_siswa', targetKelasId, null);

  var memberships = readSheet('AnggotaKelas', true);
  var kelasMap = {};
  for (var m = 0; m < memberships.length; m++) {
    kelasMap[memberships[m].siswa_id] = memberships[m].kelas_id;
  }

  var kelasNameMap = {};
  readSheet('Kelas').forEach(function (k) { kelasNameMap[k.id] = k.nama_kelas; });

  var allUsers = readSheet('Pengguna', true);
  var allSiswa = allUsers.filter(function (u) {
    return u.role === 'siswa';
  }).map(function (u) {
    var su = sanitizeUser(u);
    su.kelas_id = kelasMap[u.id] || '';
    su.nama_kelas = kelasNameMap[su.kelas_id] || su.kelas_id || '-';
    return su;
  });

  var inKelas = allSiswa.filter(function (s) {
    return s.kelas_id === targetKelasId;
  });
  var available = allSiswa.filter(function (s) {
    return !s.kelas_id;
  });

  return {
    kelasList: allowedKelas,
    selectedKelasId: targetKelasId,
    anggota: inKelas,
    allSiswa: allSiswa,
    tanpaKelas: available
  };
}

function guruManageSiswaKelas(session, payload) {
  var kelasId = String(payload.kelas_id || '');
  requireGuruPermission(session, 'kelola_siswa', kelasId, null);
  var siswaId = String(payload.siswa_id || '');
  var op = payload.op; // 'add' | 'remove'
  if (op === 'remove') {
    deleteRowsWhere('AnggotaKelas', function (r) {
      return String(r.siswa_id) === siswaId && String(r.kelas_id) === kelasId;
    });
    writeLog(session.user, 'GURU_REMOVE_SISWA_KELAS', siswaId, kelasId);
  } else {
    deleteRowsWhere('AnggotaKelas', function (r) {
      return String(r.siswa_id) === siswaId;
    });
    insertRow('AnggotaKelas', { kelas_id: kelasId, siswa_id: siswaId }, 'AK');
    writeLog(session.user, 'GURU_ADD_SISWA_KELAS', siswaId, kelasId);
  }
  return { ok: true };
}

function guruSaveAnnouncement(session, payload) {
  var kelasId = String(payload.kelas_id || '*');
  requireGuruPermission(session, 'pengumuman', kelasId === '*' ? null : kelasId, null);
  if (session.user.role === 'guru' && kelasId === '*' && session.permissions.kelas_ids.indexOf('*') < 0) {
    var allK = readSheet('Kelas');
    var coversAll = allK.every(function (k) { return guruHasKelasAccess(session.permissions, k.id); });
    if (!coversAll) {
      throw new Error('Pilih kelas spesifik yang Anda ampu untuk membuat pengumuman.');
    }
  }
  var judul = String(payload.judul || '').trim();
  var isi = String(payload.isi || '').trim();
  if (!judul || !isi) throw new Error('Judul dan isi pengumuman wajib diisi.');

  var record = {
    kelas_id: kelasId,
    judul: judul,
    isi: isi,
    penulis_id: session.user.id,
    tgl_publikasi: nowIso().slice(0, 10),
    penting: Boolean(payload.penting)
  };
  if (payload.id) {
    var existing = findById('Pengumuman', payload.id);
    if (!existing) throw new Error('Pengumuman tidak ditemukan.');
    requireGuruPermission(session, 'pengumuman', existing.kelas_id === '*' ? null : existing.kelas_id, null);
    return updateRowById('Pengumuman', payload.id, record);
  }
  return insertRow('Pengumuman', record, 'ANN');
}

function guruDeleteAnnouncement(session, id) {
  var existing = findById('Pengumuman', id);
  if (!existing) throw new Error('Pengumuman tidak ditemukan.');
  requireGuruPermission(session, 'pengumuman', existing.kelas_id === '*' ? null : existing.kelas_id, null);
  deleteRowById('Pengumuman', id);
  return { ok: true };
}
