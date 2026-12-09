/**
 * Forum.gs — Forum Diskusi Kelas (Siswa, Guru, Admin) berbasis sheet Diskusi.
 */

function userCanAccessDiskusiRow(session, row) {
  if (!session || !session.user) return false;
  if (session.user.role === 'admin') return true;
  var kid = String(row.kelas_id || '*');
  if (kid === '*' || !kid) return true;
  var allowed = (session.permissions && session.permissions.kelas_ids) || [];
  if (allowed.indexOf('*') >= 0) return true;
  if (allowed.length === 0 && kid === 'KLS-3A') return true;
  return allowed.indexOf(kid) >= 0;
}

function forumListSubBabs(session) {
  var rows = readSheet('Materi', true);
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var m = rows[i];
    if (session.user.role === 'siswa' && m.status !== 'terbit') continue;
    if (session.user.role === 'guru' && !guruHasBabAccess(session.permissions, m.bab_no)) continue;
    out.push({
      id: m.id,
      bab_no: Number(m.bab_no || 0),
      urutan: Number(m.urutan || 0),
      judul: m.judul || ''
    });
  }
  out.sort(function (a, b) {
    if (a.bab_no !== b.bab_no) return a.bab_no - b.bab_no;
    return a.urutan - b.urutan;
  });
  return out;
}

function forumListThreads(session, babNo, materiId) {
  var all = readSheet('Diskusi', true);
  var filterBab = (babNo !== undefined && babNo !== null && babNo !== '') ? Number(babNo) : null;
  var filterMateri = String(materiId || '').trim();

  var materiRows = readSheet('Materi', true);
  var materiById = {};
  for (var m = 0; m < materiRows.length; m++) {
    materiById[materiRows[m].id] = materiRows[m];
  }

  var roots = [];
  var repliesByParent = {};

  for (var i = 0; i < all.length; i++) {
    var r = all[i];
    if (!userCanAccessDiskusiRow(session, r)) continue;
    var pid = String(r.parent_id || '').trim();
    if (!pid) {
      if (filterBab !== null && !isNaN(filterBab) && Number(r.bab_no || 0) !== filterBab) {
        continue;
      }
      if (filterMateri && String(r.materi_id || '').trim() !== filterMateri) {
        continue;
      }
      roots.push(r);
    } else {
      if (!repliesByParent[pid]) repliesByParent[pid] = [];
      repliesByParent[pid].push(r);
    }
  }

  var threads = roots.map(function (root) {
    var replies = (repliesByParent[root.id] || []).slice().sort(function (a, b) {
      return String(a.dibuat_pada || '').localeCompare(String(b.dibuat_pada || ''));
    });
    var lastTime = replies.length
      ? String(replies[replies.length - 1].dibuat_pada || root.dibuat_pada || '')
      : String(root.dibuat_pada || '');
    var mid = String(root.materi_id || '').trim();
    var mObj = mid ? materiById[mid] : null;
    return {
      id: root.id,
      kelas_id: root.kelas_id || '*',
      bab_no: Number(root.bab_no || (mObj ? mObj.bab_no : 0) || 0),
      materi_id: mid,
      materi_judul: String(root.materi_judul || (mObj ? mObj.judul : '') || ''),
      penulis_id: root.penulis_id,
      penulis_nama: root.penulis_nama || 'Pengguna',
      penulis_role: root.penulis_role || 'siswa',
      judul: root.judul || '',
      isi: root.isi || '',
      gambar_url: String(root.gambar_url || ''),
      dibuat_pada: root.dibuat_pada || '',
      terakhir_aktif: lastTime,
      jumlah_balasan: replies.length,
      balasan: replies.map(function (rep) {
        return {
          id: rep.id,
          parent_id: rep.parent_id,
          reply_to_id: String(rep.reply_to_id || ''),
          reply_to_nama: String(rep.reply_to_nama || ''),
          reply_to_isi: String(rep.reply_to_isi || ''),
          penulis_id: rep.penulis_id,
          penulis_nama: rep.penulis_nama || 'Pengguna',
          penulis_role: rep.penulis_role || 'siswa',
          isi: rep.isi || '',
          gambar_url: String(rep.gambar_url || ''),
          dibuat_pada: rep.dibuat_pada || ''
        };
      })
    };
  });

  threads.sort(function (a, b) {
    return String(b.terakhir_aktif || '').localeCompare(String(a.terakhir_aktif || ''));
  });
  return threads;
}

function forumCreatePost(session, payload) {
  payload = payload || {};
  var parentId = String(payload.parent_id || '').trim();
  var isi = String(payload.isi || '').trim();
  var gambarUrl = String(payload.gambar_url || '').trim();
  if (gambarUrl && !isSafeUrl(gambarUrl)) {
    throw new Error('Tautan gambar diskusi tidak valid.');
  }
  if (!isi && !gambarUrl) {
    throw new Error('Isi pesan atau gambar diskusi wajib diisi.');
  }
  if (isi.length > 2000) {
    isi = isi.slice(0, 2000);
  }

  var kelasId = '*';
  var babNo = 0;
  var materiId = '';
  var materiJudul = '';
  var replyToId = '';
  var replyToNama = '';
  var replyToIsi = '';
  var judul = '';

  if (parentId) {
    var parent = findById('Diskusi', parentId);
    if (!parent || String(parent.parent_id || '').trim()) {
      throw new Error('Topik diskusi tidak ditemukan.');
    }
    if (!userCanAccessDiskusiRow(session, parent)) {
      throw new Error('Akses ditolak.');
    }
    kelasId = parent.kelas_id || '*';
    babNo = Number(parent.bab_no || 0);
    materiId = String(parent.materi_id || '').trim();
    materiJudul = String(parent.materi_judul || '').trim();

    var reqReplyTo = String(payload.reply_to_id || '').trim();
    if (reqReplyTo) {
      var targetMsg = findById('Diskusi', reqReplyTo);
      if (targetMsg && (String(targetMsg.id) === String(parent.id) || String(targetMsg.parent_id || '') === String(parent.id))) {
        replyToId = String(targetMsg.id);
        replyToNama = String(targetMsg.penulis_nama || 'Pengguna').slice(0, 80);
        replyToIsi = String(targetMsg.isi || '').trim().slice(0, 140) || (targetMsg.gambar_url ? '[Gambar]' : '');
      }
    }
  } else {
    judul = String(payload.judul || '').trim();
    if (!judul) {
      throw new Error('Judul topik diskusi wajib diisi.');
    }
    if (judul.length > 140) judul = judul.slice(0, 140);
    babNo = Number(payload.bab_no || 0);
    if (isNaN(babNo) || babNo < 0 || babNo > 5) babNo = 0;

    materiId = String(payload.materi_id || '').trim();
    if (materiId) {
      var matObj = findById('Materi', materiId);
      if (matObj) {
        babNo = Number(matObj.bab_no || babNo || 0);
        materiJudul = String(matObj.judul || '').trim();
      } else {
        materiId = '';
      }
    }

    if (session.user.role === 'siswa') {
      var sKelas = (session.permissions && session.permissions.kelas_ids) || [];
      kelasId = sKelas[0] || 'KLS-3A';
    } else if (session.user.role === 'guru') {
      var reqKelas = String(payload.kelas_id || '').trim();
      var gKelas = (session.permissions && session.permissions.kelas_ids) || [];
      if (reqKelas && (reqKelas === '*' || gKelas.indexOf(reqKelas) >= 0 || gKelas.indexOf('*') >= 0)) {
        kelasId = reqKelas;
      } else {
        kelasId = gKelas[0] || 'KLS-3A';
      }
    } else {
      kelasId = String(payload.kelas_id || '*').trim() || '*';
    }
  }

  var created = insertRow('Diskusi', {
    kelas_id: kelasId,
    bab_no: babNo,
    materi_id: materiId,
    materi_judul: materiJudul,
    penulis_id: session.user.id,
    penulis_nama: session.user.nama,
    penulis_role: session.user.role,
    parent_id: parentId,
    reply_to_id: replyToId,
    reply_to_nama: replyToNama,
    reply_to_isi: replyToIsi,
    judul: judul,
    isi: isi,
    gambar_url: gambarUrl
  }, 'DSK');

  writeLog(session.user, parentId ? 'FORUM_BALAS' : 'FORUM_BUAT_TOPIK', created.id, judul || parentId);
  return created;
}

function forumDeletePost(session, postId) {
  var target = findById('Diskusi', postId);
  if (!target) {
    throw new Error('Pesan diskusi tidak ditemukan.');
  }
  var isOwner = String(target.penulis_id) === String(session.user.id);
  var isStaffModerator = session.user.role === 'admin' ||
    (session.user.role === 'guru' && userCanAccessDiskusiRow(session, target));
  if (!isOwner && !isStaffModerator) {
    throw new Error('Akses ditolak.');
  }

  if (!String(target.parent_id || '').trim()) {
    deleteRowsWhere('Diskusi', function (r) {
      return String(r.id) === String(target.id) || String(r.parent_id) === String(target.id);
    });
  } else {
    deleteRowById('Diskusi', target.id);
  }
  writeLog(session.user, 'FORUM_HAPUS', target.id, target.judul || target.parent_id || '');
  return { ok: true };
}
