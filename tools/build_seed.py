#!/usr/bin/env python3
"""
tools/build_seed.py
Mengekstrak 5 file Word (.docx) di folder sumber/ menjadi src/SeedData.gs
secara persis apa adanya (teks, tabel, urutan soal, kunci jawaban, rubrik, catatan).
"""

import html
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET

NS = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUMBER_DIR = os.path.join(ROOT_DIR, 'sumber')
OUT_PATH = os.path.join(ROOT_DIR, 'src', 'SeedData.gs')

DOCX_FILES = {
    1: 'Draft_Bahan_Ajar_dan_Evaluasi_LMS_Matematika_Kelas_III.docx',
    2: 'Bahan_Ajar_dan_Evaluasi_LMS_Matematika_Kelas_III_Bab_2_Kalimat_Matematika.docx',
    3: 'Draft_Evaluasi_LMS_Matematika_Kelas_III_Bab_3.docx',
    4: 'LMS_Matematika_Kelas_III_Bab_4.docx',
    5: 'LMS_mtk.docx',
}


def extract_runs_text(p_elem, preserve_tally=True):
    """Membaca teks paragraf beserta penanda <w:strike/> untuk turus kelompok lima."""
    parts = []
    for child in p_elem:
        tag = child.tag.split('}')[-1]
        if tag == 'r':
            rPr = child.find('w:rPr', NS)
            is_strike = rPr is not None and rPr.find('w:strike', NS) is not None
            r_text = []
            for sub in child:
                stag = sub.tag.split('}')[-1]
                if stag == 't' and sub.text:
                    r_text.append(sub.text)
                elif stag == 'tab':
                    r_text.append('\t')
                elif stag == 'br':
                    r_text.append('\n')
            txt = ''.join(r_text)
            if preserve_tally and is_strike and txt.strip() == '||||':
                parts.append('[[TURUS5]]')
            else:
                parts.append(txt)
        elif tag == 'hyperlink':
            for sub in child.findall('.//w:t', NS):
                if sub.text:
                    parts.append(sub.text)
    return ''.join(parts)


def read_docx_blocks(path):
    """Membaca seluruh blok body (.docx) secara berurutan sebagai ('p', text) atau ('tbl', rows)."""
    with zipfile.ZipFile(path) as z:
        root = ET.fromstring(z.read('word/document.xml'))
    body = root.find('w:body', NS)
    blocks = []
    for child in body:
        tag = child.tag.split('}')[-1]
        if tag == 'p':
            txt = extract_runs_text(child)
            if txt.strip():
                blocks.append(('p', txt))
        elif tag == 'tbl':
            rows = []
            for tr in child.findall('w:tr', NS):
                cells = []
                for tc in tr.findall('w:tc', NS):
                    ps = []
                    for p in tc.findall('w:p', NS):
                        pt = extract_runs_text(p).strip()
                        if pt:
                            ps.append(pt)
                    cells.append('\n'.join(ps))
                rows.append(cells)
            blocks.append(('tbl', rows))
    return blocks


def format_inline_text(text):
    """Escape HTML dan pertahankan penanda [[TURUS5]] sebagai elemen teks terstruktur."""
    escaped = html.escape(text)
    # Normalisasi spasi setelah [[TURUS5]] bila ada
    escaped = escaped.replace('[[TURUS5]]', '<span class="turus-5" data-turus="5" title="Kelompok lima (5)">[[TURUS5]]</span>')
    return escaped


def table_to_html(rows):
    if not rows:
        return ''
    out = ['<div class="ms-table-wrap"><table class="ms-table">']
    out.append('<thead><tr>')
    for cell in rows[0]:
        out.append(f'<th>{format_inline_text(cell)}</th>')
    out.append('</tr></thead>')
    if len(rows) > 1:
        out.append('<tbody>')
        for row in rows[1:]:
            out.append('<tr>')
            for cell in row:
                out.append(f'<td>{format_inline_text(cell)}</td>')
            out.append('</tr>')
        out.append('</tbody>')
    out.append('</table></div>')
    return ''.join(out)


def blocks_to_html(blocks):
    """Mengubah daftar blok ('p'|'tbl') menjadi HTML rapi dengan dukungan susun pendek & turus."""
    out = []
    i = 0
    while i < len(blocks):
        kind, val = blocks[i]
        if kind == 'tbl':
            out.append(table_to_html(val))
            i += 1
            continue

        line = val.strip()
        # Deteksi blok susun pendek Bab 1 (4 baris: angka atas, + / − angka bawah, garis ———, hasil)
        if (
            i + 3 < len(blocks)
            and blocks[i + 1][0] == 'p'
            and blocks[i + 2][0] == 'p'
            and blocks[i + 3][0] == 'p'
            and re.match(r'^———+$', blocks[i + 2][1].strip())
        ):
            r1 = html.escape(blocks[i][1].rstrip())
            r2 = html.escape(blocks[i + 1][1].rstrip())
            r4 = html.escape(blocks[i + 3][1].rstrip())
            out.append(
                '<div class="susun-pendek" aria-label="Perhitungan susun pendek">'
                f'<div class="sp-row">{r1}</div>'
                f'<div class="sp-row">{r2}</div>'
                '<div class="sp-line"></div>'
                f'<div class="sp-row sp-res">{r4}</div>'
                '</div>'
            )
            i += 4
            continue

        if line.startswith('Contoh') and line.endswith(':'):
            out.append(f'<p class="ms-lead"><strong>{format_inline_text(line)}</strong></p>')
        elif re.match(r'^(Langkah|Hal yang perlu diperhatikan|Catatan)', line):
            out.append(f'<p class="ms-note">{format_inline_text(line)}</p>')
        else:
            out.append(f'<p>{format_inline_text(line)}</p>')
        i += 1
    return '\n'.join(out)


def parse_pg_questions(blocks, start_idx, end_idx):
    """Mem-parsing 15 soal pilihan ganda."""
    questions = []
    cur = None
    for idx in range(start_idx, end_idx):
        kind, val = blocks[idx]
        if kind != 'p':
            continue
        line = val.strip()
        if not line or line.lower().startswith('pilihlah') or line.lower().startswith('petunjuk'):
            continue
        m_q = re.match(r'^(\d+)\.\s*(.+)$', line)
        m_opt = re.match(r'^([a-dA-D])\.\s*(.+)$', line)
        if m_opt and cur is not None:
            key = 'opsi_' + m_opt.group(1).lower()
            cur[key] = m_opt.group(2).strip()
        elif m_q:
            num = int(m_q.group(1))
            if cur is not None:
                questions.append(cur)
            cur = {
                'urutan': num,
                'jenis': 'pg',
                'teks': m_q.group(2).strip(),
                'opsi_a': '',
                'opsi_b': '',
                'opsi_c': '',
                'opsi_d': '',
                'bobot': 2
            }
    if cur is not None:
        questions.append(cur)
    return questions


def parse_numbered_questions(blocks, start_idx, end_idx, jenis, bobot):
    """Mem-parsing soal uraian singkat (16-20) atau essay panjang (21-25), termasuk sub-poin a..e."""
    questions = []
    cur = None
    for idx in range(start_idx, end_idx):
        kind, val = blocks[idx]
        if kind != 'p':
            continue
        line = val.strip()
        if not line or line.lower().startswith('jawablah') or line.lower().startswith('petunjuk'):
            continue
        m_q = re.match(r'^(\d+)\.\s*(.+)$', line)
        if m_q and 16 <= int(m_q.group(1)) <= 25:
            if cur is not None:
                questions.append(cur)
            cur = {
                'urutan': int(m_q.group(1)),
                'jenis': jenis,
                'teks': m_q.group(2).strip(),
                'bobot': bobot
            }
        elif cur is not None:
            # Sub-poin atau baris lanjutan soal (seperti di Bab 5 soal 21-25)
            cur['teks'] = cur['teks'] + '\n' + line
    if cur is not None:
        questions.append(cur)
    return questions


def parse_pg_keys_from_table(tbl_rows):
    """Mengambil kunci PG (1..15) dari tabel 2-kolom atau 6-kolom (Bab 3)."""
    keys = {}
    for row in tbl_rows[1:]:
        # Format 2 kolom: Nomor | Kunci Jawaban
        # Format 3 kolom (Bab 5): No. | Jawaban | Keterangan
        # Format 6 kolom (Bab 3): No. | Jawaban | No. | Jawaban | No. | Jawaban
        if len(row) == 6:
            pairs = [(row[0], row[1]), (row[2], row[3]), (row[4], row[5])]
        else:
            pairs = [(row[0], row[1])]
        for num_s, ans_s in pairs:
            num_s = num_s.strip()
            ans_s = ans_s.strip().upper()
            if num_s.isdigit() and ans_s in ('A', 'B', 'C', 'D'):
                keys[int(num_s)] = ans_s
    return keys


def parse_key_notes_from_table(tbl_rows):
    """Ambil keterangan tambahan PG dari Bab 5 (jika ada)."""
    notes = {}
    if len(tbl_rows) > 1 and len(tbl_rows[0]) >= 3:
        for row in tbl_rows[1:]:
            if row[0].strip().isdigit():
                notes[int(row[0].strip())] = row[2].strip()
    return notes


def parse_numbered_keys(blocks, start_idx, end_idx):
    """Mengambil kunci jawaban 16..20 atau 21..25 termasuk tabel jawaban (Bab 5)."""
    keys = {}
    cur_num = None
    for idx in range(start_idx, end_idx):
        kind, val = blocks[idx]
        if kind == 'p':
            line = val.strip()
            m = re.match(r'^(\d+)\.\s*(.+)$', line)
            if m and 16 <= int(m.group(1)) <= 25:
                cur_num = int(m.group(1))
                keys[cur_num] = m.group(2).strip()
            elif cur_num is not None:
                keys[cur_num] += '\n' + line
        elif kind == 'tbl' and cur_num is not None:
            # Sertakan representasi teks tabel dalam kunci agar tampil jelas saat koreksi
            tbl_lines = [' | '.join(r) for r in val]
            keys[cur_num] += '\n' + '\n'.join(tbl_lines)
    return keys


def find_block_idx(blocks, pattern, start=0):
    rx = re.compile(pattern, re.IGNORECASE)
    for i in range(start, len(blocks)):
        if blocks[i][0] == 'p' and rx.search(blocks[i][1].strip()):
            return i
    return -1


def parse_bab_1_2_4(bab_no, blocks, judul):
    idx_a = find_block_idx(blocks, r'^A\.\s*Identitas Pembelajaran')
    idx_b = find_block_idx(blocks, r'^B\.\s*Tujuan Pembelajaran')
    idx_c = find_block_idx(blocks, r'^C\.\s*Materi Pembelajaran')
    idx_d = find_block_idx(blocks, r'^D\.\s*Soal Evaluasi')
    idx_d1 = find_block_idx(blocks, r'^1\.\s*Pilihan Ganda', idx_d)
    idx_d2 = find_block_idx(blocks, r'^2\.\s*Uraian Singkat', idx_d)
    idx_d3 = find_block_idx(blocks, r'^3\.\s*Essay Panjang', idx_d)
    idx_e = find_block_idx(blocks, r'^E\.\s*Kunci Jawaban')
    idx_e1 = find_block_idx(blocks, r'^1\.\s*Pilihan Ganda', idx_e)
    idx_e2 = find_block_idx(blocks, r'^2\.\s*Uraian Singkat', idx_e)
    idx_e3 = find_block_idx(blocks, r'^3\.\s*Essay Panjang', idx_e)
    idx_f = find_block_idx(blocks, r'^F\.\s*Pedoman Penskoran')
    idx_g = find_block_idx(blocks, r'^G\.\s*Catatan')

    identitas = {}
    for kind, val in blocks[idx_a + 1:idx_b]:
        if kind == 'p' and ':' in val:
            k, v = val.split(':', 1)
            identitas[k.strip()] = v.strip()

    tujuan = [val.strip() for kind, val in blocks[idx_b + 1:idx_c] if kind == 'p']

    # Pecah Materi berdasarkan subjudul bernomor "1. ...", "2. ...", dst.
    materi_blocks = blocks[idx_c + 1:idx_d]
    catatan_blocks = blocks[idx_g + 1:] if idx_g >= 0 else []
    materi_items = []
    cur_title = None
    cur_body = []
    for kind, val in materi_blocks:
        if kind == 'p' and re.match(r'^(\d+)\.\s+(.+)$', val.strip()):
            # Pastikan bukan baris kalimat contoh; subjudul tidak berakhiran titik atau koma panjang
            m = re.match(r'^(\d+)\.\s+(.+)$', val.strip())
            if cur_title is not None:
                materi_items.append((cur_title, cur_body))
            cur_title = val.strip()
            cur_body = []
        else:
            cur_body.append((kind, val))
    if cur_title is not None:
        if catatan_blocks:
            cur_body.append(('p', 'Catatan:'))
            cur_body.extend(catatan_blocks)
        materi_items.append((cur_title, cur_body))

    # Soal
    pg = parse_pg_questions(blocks, idx_d1 + 1, idx_d2)
    isian = parse_numbered_questions(blocks, idx_d2 + 1, idx_d3, 'isian_singkat', 4)
    essay = parse_numbered_questions(blocks, idx_d3 + 1, idx_e, 'essay', 10)

    # Kunci
    pg_tbl = None
    for kind, val in blocks[idx_e1 + 1:idx_e2]:
        if kind == 'tbl':
            pg_tbl = val
            break
    pg_keys = parse_pg_keys_from_table(pg_tbl)
    isian_keys = parse_numbered_keys(blocks, idx_e2 + 1, idx_e3)
    essay_keys = parse_numbered_keys(blocks, idx_e3 + 1, idx_f)

    # Rubrik dari F. Pedoman Penskoran
    rubrik_isian = {
        'tipe': 'uraian_singkat',
        'skor_maks': 4,
        'kriteria': [
            {'label': 'Jawaban benar dan lengkap', 'skor': 4},
            {'label': 'Jawaban sebagian benar', 'skor': 2},
            {'label': 'Jawaban salah atau tidak dijawab', 'skor': 0}
        ]
    }
    aspek_essay = []
    for kind, val in blocks[idx_f + 1:idx_g if idx_g >= 0 else len(blocks)]:
        if kind == 'tbl' and len(val) > 1 and 'Aspek' in val[0][0]:
            for row in val[1:]:
                if 'total' not in row[0].lower():
                    aspek_essay.append({'aspek': row[0].strip(), 'skor': int(row[1].strip())})
    rubrik_essay = {
        'tipe': 'aspek',
        'skor_maks': 10,
        'aspek': aspek_essay
    }

    for q in pg:
        q['kunci'] = pg_keys[q['urutan']]
        q['pembahasan'] = f"Jawaban benar: {q['kunci']}."
        q['rubrik_json'] = '{}'
    for q in isian:
        q['kunci'] = isian_keys[q['urutan']]
        q['pembahasan'] = isian_keys[q['urutan']]
        q['rubrik_json'] = json.dumps(rubrik_isian, ensure_ascii=False)
    for q in essay:
        q['kunci'] = essay_keys[q['urutan']]
        q['pembahasan'] = essay_keys[q['urutan']]
        q['rubrik_json'] = json.dumps(rubrik_essay, ensure_ascii=False)

    return build_chapter_bundle(bab_no, judul, identitas, tujuan, materi_items, pg + isian + essay)


def parse_bab_3(blocks):
    idx_ident = find_block_idx(blocks, r'^A\.\s*Identitas Pembelajaran')
    idx_tuj = find_block_idx(blocks, r'^B\.\s*Tujuan Pembelajaran')
    idx_mat2 = find_block_idx(blocks, r'^2\.\s*MATERI LENGKAP BAB 3')
    idx_mat3 = find_block_idx(blocks, r'^3\.\s*CONTOH PENYAJIAN DATA DAN TABEL')
    idx_pg = find_block_idx(blocks, r'^4\.\s*SOAL PILIHAN GANDA')
    idx_isian = find_block_idx(blocks, r'^5\.\s*SOAL URAIAN SINGKAT')
    idx_essay = find_block_idx(blocks, r'^6\.\s*SOAL ESSAY PANJANG')
    idx_kunci = find_block_idx(blocks, r'^7\.\s*KUNCI JAWABAN')
    idx_ka = find_block_idx(blocks, r'^A\.\s*Kunci Jawaban Pilihan Ganda', idx_kunci)
    idx_kb = find_block_idx(blocks, r'^B\.\s*Kunci Jawaban Uraian Singkat', idx_kunci)
    idx_kc = find_block_idx(blocks, r'^C\.\s*Kunci Jawaban Essay Panjang', idx_kunci)
    idx_ped = find_block_idx(blocks, r'^8\.\s*PEDOMAN PENSKORAN')

    identitas = {}
    for kind, val in blocks[idx_ident + 1:idx_tuj]:
        if kind == 'tbl':
            for row in val[1:]:
                identitas[row[0].strip()] = row[1].strip()

    tujuan = [val.strip() for kind, val in blocks[idx_tuj + 1:idx_mat2] if kind == 'p']

    # Materi Bab 3: pecah berdasarkan A., B., C., D. di bagian 2, plus bagian 3 sebagai 1 topik
    materi_items = []
    cur_title = None
    cur_body = []
    for kind, val in blocks[idx_mat2 + 1:idx_mat3]:
        if kind == 'p' and re.match(r'^[A-D]\.\s+.+$', val.strip()):
            if cur_title is not None:
                materi_items.append((cur_title, cur_body))
            cur_title = val.strip()
            cur_body = []
        else:
            cur_body.append((kind, val))
    if cur_title is not None:
        materi_items.append((cur_title, cur_body))
    materi_items.append(('E. Contoh Penyajian Data dan Tabel Pengukuran', blocks[idx_mat3 + 1:idx_pg]))

    pg = parse_pg_questions(blocks, idx_pg + 1, idx_isian)
    isian = parse_numbered_questions(blocks, idx_isian + 1, idx_essay, 'isian_singkat', 4)
    essay = parse_numbered_questions(blocks, idx_essay + 1, idx_kunci, 'essay', 10)

    pg_tbl = None
    for kind, val in blocks[idx_ka + 1:idx_kb]:
        if kind == 'tbl':
            pg_tbl = val
            break
    pg_keys = parse_pg_keys_from_table(pg_tbl)
    isian_keys = parse_numbered_keys(blocks, idx_kb + 1, idx_kc)
    essay_keys = parse_numbered_keys(blocks, idx_kc + 1, idx_ped)

    # Pedoman penskoran Bab 3 memakai tabel rentang skor
    rubrik_isian = {'tipe': 'rentang', 'skor_maks': 4, 'kriteria': []}
    rubrik_essay = {'tipe': 'rentang', 'skor_maks': 10, 'kriteria': []}
    ped_blocks = blocks[idx_ped:]
    idx_pc = find_block_idx(ped_blocks, r'^C\.\s*Penilaian Uraian Singkat')
    idx_pd = find_block_idx(ped_blocks, r'^D\.\s*Penilaian Essay Panjang')
    for kind, val in ped_blocks[idx_pc:idx_pd]:
        if kind == 'tbl':
            for row in val[1:]:
                rubrik_isian['kriteria'].append({'label': row[0].strip(), 'skor': row[1].strip()})
    for kind, val in ped_blocks[idx_pd:]:
        if kind == 'tbl':
            for row in val[1:]:
                rubrik_essay['kriteria'].append({'label': row[0].strip(), 'skor': row[1].strip()})

    for q in pg:
        q['kunci'] = pg_keys[q['urutan']]
        q['pembahasan'] = f"Jawaban benar: {q['kunci']}."
        q['rubrik_json'] = '{}'
    for q in isian:
        q['kunci'] = isian_keys[q['urutan']]
        q['pembahasan'] = isian_keys[q['urutan']]
        q['rubrik_json'] = json.dumps(rubrik_isian, ensure_ascii=False)
    for q in essay:
        q['kunci'] = essay_keys[q['urutan']]
        q['pembahasan'] = essay_keys[q['urutan']]
        q['rubrik_json'] = json.dumps(rubrik_essay, ensure_ascii=False)

    return build_chapter_bundle(3, 'Pengukuran Panjang dan Berat', identitas, tujuan, materi_items, pg + isian + essay)


def parse_bab_5(blocks):
    idx_a = find_block_idx(blocks, r'^A\.\s*Tujuan Pembelajaran')
    idx_b = find_block_idx(blocks, r'^B\.\s*Materi Pembelajaran')
    idx_c = find_block_idx(blocks, r'^C\.\s*Petunjuk Pengerjaan')
    idx_d = find_block_idx(blocks, r'^D\.\s*Evaluasi Pembelajaran')
    idx_d1 = find_block_idx(blocks, r'^I\.\s*Pilihan Ganda', idx_d)
    idx_d2 = find_block_idx(blocks, r'^II\.\s*Uraian Singkat', idx_d)
    idx_d3 = find_block_idx(blocks, r'^III\.\s*Uraian Panjang', idx_d)
    idx_e = find_block_idx(blocks, r'^E\.\s*Kunci Jawaban')
    idx_e1 = find_block_idx(blocks, r'^I\.\s*Pilihan Ganda', idx_e)
    idx_e2 = find_block_idx(blocks, r'^II\.\s*Uraian Singkat', idx_e)
    idx_e3 = find_block_idx(blocks, r'^III\.\s*Uraian Panjang', idx_e)
    idx_f = find_block_idx(blocks, r'^F\.\s*Pedoman Penskoran')
    idx_g = find_block_idx(blocks, r'^G\.\s*Catatan Pengembangan LMS')

    identitas = {}
    for kind, val in blocks[:idx_a]:
        if kind == 'tbl':
            for row in val:
                if len(row) >= 2:
                    identitas[row[0].strip()] = row[1].strip()

    tujuan = [
        val.strip() for kind, val in blocks[idx_a + 1:idx_b]
        if kind == 'p' and not val.strip().startswith('Setelah mempelajari')
    ]

    materi_items = []
    cur_title = None
    cur_body = []
    for kind, val in blocks[idx_b + 1:idx_c]:
        if kind == 'p' and re.match(r'^(\d+)\.\s+.+$', val.strip()):
            if cur_title is not None:
                materi_items.append((cur_title, cur_body))
            cur_title = val.strip()
            cur_body = []
        else:
            cur_body.append((kind, val))
    if cur_title is not None:
        cur_body.append(('p', 'Petunjuk Pengerjaan Evaluasi:'))
        cur_body.extend(blocks[idx_c + 1:idx_d])
        cur_body.append(('p', 'Catatan Pengembangan LMS:'))
        cur_body.extend(blocks[idx_g + 1:])
        materi_items.append((cur_title, cur_body))

    pg = parse_pg_questions(blocks, idx_d1 + 1, idx_d2)
    isian = parse_numbered_questions(blocks, idx_d2 + 1, idx_d3, 'isian_singkat', 4)
    essay = parse_numbered_questions(blocks, idx_d3 + 1, idx_e, 'essay', 10)

    pg_tbl = None
    for kind, val in blocks[idx_e1 + 1:idx_e2]:
        if kind == 'tbl':
            pg_tbl = val
            break
    pg_keys = parse_pg_keys_from_table(pg_tbl)
    pg_notes = parse_key_notes_from_table(pg_tbl)
    isian_keys = parse_numbered_keys(blocks, idx_e2 + 1, idx_e3)
    essay_keys = parse_numbered_keys(blocks, idx_e3 + 1, idx_f)

    # Rincian skor per soal dari F.3 & F.4
    rubrik_per_soal = {}
    for kind, val in blocks[idx_f + 1:idx_g]:
        if kind == 'tbl' and val and val[0][0].strip().lower() == 'soal':
            for row in val[1:]:
                if row[0].strip().isdigit():
                    rubrik_per_soal[int(row[0].strip())] = {
                        'tipe': 'rincian_soal',
                        'rincian': row[1].strip(),
                        'skor_maks': int(row[2].strip())
                    }

    for q in pg:
        q['kunci'] = pg_keys[q['urutan']]
        note = pg_notes.get(q['urutan'], '')
        q['pembahasan'] = f"Jawaban benar: {q['kunci']}" + (f" ({note})" if note else ".")
        q['rubrik_json'] = '{}'
    for q in isian:
        q['kunci'] = isian_keys[q['urutan']]
        q['pembahasan'] = isian_keys[q['urutan']]
        q['rubrik_json'] = json.dumps(rubrik_per_soal.get(q['urutan'], {'skor_maks': 4}), ensure_ascii=False)
    for q in essay:
        q['kunci'] = essay_keys[q['urutan']]
        q['pembahasan'] = essay_keys[q['urutan']]
        q['rubrik_json'] = json.dumps(rubrik_per_soal.get(q['urutan'], {'skor_maks': 10}), ensure_ascii=False)

    return build_chapter_bundle(5, 'Penyajian Data dalam Tabel', identitas, tujuan, materi_items, pg + isian + essay)


def build_chapter_bundle(bab_no, judul, identitas, tujuan, materi_items, all_questions):
    bab_row = {
        'id': f'BAB-{bab_no}',
        'no': bab_no,
        'judul': judul,
        'identitas_json': json.dumps(identitas, ensure_ascii=False),
        'tujuan_json': json.dumps(tujuan, ensure_ascii=False)
    }

    materi_rows = []
    for idx, (m_title, m_blocks) in enumerate(materi_items, start=1):
        # Deskripsi ringkas dari paragraf pertama isi materi
        desc = ''
        for k, v in m_blocks:
            if k == 'p' and v.strip():
                desc = v.strip()[:140]
                break
        materi_rows.append({
            'id': f'MAT-B{bab_no}-{idx}',
            'bab_no': bab_no,
            'kelas_id': '*',
            'urutan': idx,
            'judul': m_title,
            'deskripsi': desc,
            'isi_html': blocks_to_html(m_blocks),
            'gambar_url': '',
            'video_url': '',
            'pdf_url': '',
            'tgl_publikasi': '2026-07-01',
            'status': 'terbit'
        })

    soal_rows = []
    for q in all_questions:
        soal_rows.append({
            'id': f'SOL-B{bab_no}-{q["urutan"]:02d}',
            'bab_no': bab_no,
            'jenis': q['jenis'],
            'urutan': q['urutan'],
            'teks': q['teks'],
            'gambar_url': '',
            'opsi_a': q.get('opsi_a', ''),
            'gambar_a': '',
            'opsi_b': q.get('opsi_b', ''),
            'gambar_b': '',
            'opsi_c': q.get('opsi_c', ''),
            'gambar_c': '',
            'opsi_d': q.get('opsi_d', ''),
            'gambar_d': '',
            'kunci': q['kunci'],
            'bobot': q['bobot'],
            'pembahasan': q['pembahasan'],
            'rubrik_json': q['rubrik_json']
        })

    return bab_row, materi_rows, soal_rows


def build_ujian_and_soal_ujian(all_soal):
    ujian_rows = []
    soal_ujian_rows = []

    # 1. Evaluasi Bab 1..5 (25 soal per bab, bobot 100) + Latihan Bab 1..5 (10 PG pertama dari bank soal)
    for bab_no in range(1, 6):
        bab_soal = [s for s in all_soal if s['bab_no'] == bab_no]
        eval_id = f'UJN-EVAL-BAB{bab_no}'
        ujian_rows.append({
            'id': eval_id,
            'kategori': 'evaluasi_bab',
            'bab_no': str(bab_no),
            'kelas_id': '*',
            'judul': f'Evaluasi Bab {bab_no}',
            'durasi_menit': 45,
            'acak_soal': False,
            'acak_pilihan': False,
            'buka': '',
            'tutup': '',
            'maks_percobaan': 1,
            'tampilkan_pembahasan': True,
            'status': 'aktif',
            'dibuat_oleh': 'USR-ADMIN'
        })
        for idx, s in enumerate(bab_soal, start=1):
            soal_ujian_rows.append({
                'id': f'SUJ-EV{bab_no}-{idx:02d}',
                'ujian_id': eval_id,
                'soal_id': s['id'],
                'urutan': idx
            })

        lat_id = f'UJN-LAT-BAB{bab_no}'
        ujian_rows.append({
            'id': lat_id,
            'kategori': 'latihan',
            'bab_no': str(bab_no),
            'kelas_id': '*',
            'judul': f'Latihan Mandiri Bab {bab_no}',
            'durasi_menit': 20,
            'acak_soal': True,
            'acak_pilihan': False,
            'buka': '',
            'tutup': '',
            'maks_percobaan': 5,
            'tampilkan_pembahasan': True,
            'status': 'aktif',
            'dibuat_oleh': 'USR-ADMIN'
        })
        lat_pg = [s for s in bab_soal if s['jenis'] == 'pg'][:10]
        for idx, s in enumerate(lat_pg, start=1):
            soal_ujian_rows.append({
                'id': f'SUJ-LT{bab_no}-{idx:02d}',
                'ujian_id': lat_id,
                'soal_id': s['id'],
                'urutan': idx
            })

    # 2. UTS Contoh (Bab 1-3: ambil 5 PG + 2 isian + 1 essay per bab = 24 soal dari bank soal) + Kerangka UTS kosong
    ujian_rows.append({
        'id': 'UJN-UTS-CONTOH',
        'kategori': 'uts',
        'bab_no': '1,2,3',
        'kelas_id': '*',
        'judul': 'Penilaian Tengah Semester (UTS) — Contoh Bab 1–3',
        'durasi_menit': 60,
        'acak_soal': False,
        'acak_pilihan': False,
        'buka': '',
        'tutup': '',
        'maks_percobaan': 1,
        'tampilkan_pembahasan': True,
        'status': 'aktif',
        'dibuat_oleh': 'USR-ADMIN'
    })
    uts_seq = 1
    for b in (1, 2, 3):
        b_pg = [s for s in all_soal if s['bab_no'] == b and s['jenis'] == 'pg'][:5]
        b_is = [s for s in all_soal if s['bab_no'] == b and s['jenis'] == 'isian_singkat'][:2]
        b_es = [s for s in all_soal if s['bab_no'] == b and s['jenis'] == 'essay'][:1]
        for s in b_pg + b_is + b_es:
            soal_ujian_rows.append({
                'id': f'SUJ-UTS-{uts_seq:02d}',
                'ujian_id': 'UJN-UTS-CONTOH',
                'soal_id': s['id'],
                'urutan': uts_seq
            })
            uts_seq += 1

    ujian_rows.append({
        'id': 'UJN-UTS-KERANGKA',
        'kategori': 'uts',
        'bab_no': '1,2,3',
        'kelas_id': '*',
        'judul': 'Kerangka UTS (Siap Diisi Guru dari Bank Soal)',
        'durasi_menit': 60,
        'acak_soal': True,
        'acak_pilihan': True,
        'buka': '',
        'tutup': '',
        'maks_percobaan': 1,
        'tampilkan_pembahasan': False,
        'status': 'draft',
        'dibuat_oleh': 'USR-ADMIN'
    })

    # 3. UAS Contoh (Bab 1-5: 3 PG + 1 isian + 1 essay per bab = 25 soal = 100 poin) + Kerangka UAS kosong
    ujian_rows.append({
        'id': 'UJN-UAS-CONTOH',
        'kategori': 'uas',
        'bab_no': '1,2,3,4,5',
        'kelas_id': '*',
        'judul': 'Penilaian Akhir Semester (UAS) — Contoh Bab 1–5',
        'durasi_menit': 90,
        'acak_soal': False,
        'acak_pilihan': False,
        'buka': '',
        'tutup': '',
        'maks_percobaan': 1,
        'tampilkan_pembahasan': True,
        'status': 'aktif',
        'dibuat_oleh': 'USR-ADMIN'
    })
    uas_seq = 1
    for b in range(1, 6):
        b_pg = [s for s in all_soal if s['bab_no'] == b and s['jenis'] == 'pg'][:3]
        b_is = [s for s in all_soal if s['bab_no'] == b and s['jenis'] == 'isian_singkat'][:1]
        b_es = [s for s in all_soal if s['bab_no'] == b and s['jenis'] == 'essay'][:1]
        for s in b_pg + b_is + b_es:
            soal_ujian_rows.append({
                'id': f'SUJ-UAS-{uas_seq:02d}',
                'ujian_id': 'UJN-UAS-CONTOH',
                'soal_id': s['id'],
                'urutan': uas_seq
            })
            uas_seq += 1

    ujian_rows.append({
        'id': 'UJN-UAS-KERANGKA',
        'kategori': 'uas',
        'bab_no': '1,2,3,4,5',
        'kelas_id': '*',
        'judul': 'Kerangka UAS (Siap Diisi Guru dari Bank Soal)',
        'durasi_menit': 90,
        'acak_soal': True,
        'acak_pilihan': True,
        'buka': '',
        'tutup': '',
        'maks_percobaan': 1,
        'tampilkan_pembahasan': False,
        'status': 'draft',
        'dibuat_oleh': 'USR-ADMIN'
    })

    return ujian_rows, soal_ujian_rows


def main():
    babs = []
    materis = []
    soals = []

    b1 = parse_bab_1_2_4(1, read_docx_blocks(os.path.join(SUMBER_DIR, DOCX_FILES[1])), 'Bilangan Cacah sampai 1.000')
    b2 = parse_bab_1_2_4(2, read_docx_blocks(os.path.join(SUMBER_DIR, DOCX_FILES[2])), 'Kalimat Matematika')
    b3 = parse_bab_3(read_docx_blocks(os.path.join(SUMBER_DIR, DOCX_FILES[3])))
    b4 = parse_bab_1_2_4(4, read_docx_blocks(os.path.join(SUMBER_DIR, DOCX_FILES[4])), 'Unsur-Unsur Bangun Datar')
    b5 = parse_bab_5(read_docx_blocks(os.path.join(SUMBER_DIR, DOCX_FILES[5])))

    for bab_row, m_rows, s_rows in (b1, b2, b3, b4, b5):
        babs.append(bab_row)
        materis.extend(m_rows)
        soals.extend(s_rows)

    ujians, soal_ujians = build_ujian_and_soal_ujian(soals)

    payload = {
        'bab': babs,
        'materi': materis,
        'soal': soals,
        'ujian': ujians,
        'soalUjian': soal_ujians
    }

    gs_content = (
        '/**\n'
        ' * SeedData.gs — Data konten awal persis dari 5 dokumen Word (sumber/).\n'
        ' * Dihasilkan otomatis oleh tools/build_seed.py — JANGAN ubah isi soal/materi secara manual.\n'
        ' */\n\n'
        'function getSeedData() {\n'
        '  return ' + json.dumps(payload, ensure_ascii=False, indent=2) + ';\n'
        '}\n'
    )

    with open(OUT_PATH, 'w', encoding='utf-8') as f:
        f.write(gs_content)

    print(
        f'Generated {OUT_PATH}: '
        f'{len(babs)} bab, {len(materis)} materi, {len(soals)} soal, '
        f'{len(ujians)} ujian, {len(soal_ujians)} soalUjian'
    )


if __name__ == '__main__':
    main()
