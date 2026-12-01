#!/usr/bin/env python3
"""
tools/verify_seed.py
Memverifikasi isi src/SeedData.gs terhadap 5 file .docx asli di folder sumber/.
"""

import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_seed

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED_PATH = os.path.join(ROOT_DIR, 'src', 'SeedData.gs')


def load_seed_json():
    with open(SEED_PATH, 'r', encoding='utf-8') as f:
        txt = f.read()
    m = re.search(r'return\s+(\{[\s\S]*\})\s*;\s*\}', txt)
    if not m:
        raise AssertionError('Gagal mem-parsing JSON dari src/SeedData.gs')
    return json.loads(m.group(1))


def main():
    seed = load_seed_json()
    babs = seed['bab']
    soals = seed['soal']
    materis = seed['materi']
    ujians = seed['ujian']
    soal_ujians = seed['soalUjian']

    assert len(babs) == 5, f'Harusnya 5 bab, ditemukan {len(babs)}'
    assert len(soals) == 125, f'Harusnya 125 soal, ditemukan {len(soals)}'

    expected_titles = {
        1: 'Bilangan Cacah sampai 1.000',
        2: 'Kalimat Matematika',
        3: 'Pengukuran Panjang dan Berat',
        4: 'Unsur-Unsur Bangun Datar',
        5: 'Penyajian Data dalam Tabel',
    }

    # Bangun ulang referensi langsung dari dokumen Word untuk cross-check
    doc_bundles = {
        1: build_seed.parse_bab_1_2_4(1, build_seed.read_docx_blocks(os.path.join(build_seed.SUMBER_DIR, build_seed.DOCX_FILES[1])), expected_titles[1]),
        2: build_seed.parse_bab_1_2_4(2, build_seed.read_docx_blocks(os.path.join(build_seed.SUMBER_DIR, build_seed.DOCX_FILES[2])), expected_titles[2]),
        3: build_seed.parse_bab_3(build_seed.read_docx_blocks(os.path.join(build_seed.SUMBER_DIR, build_seed.DOCX_FILES[3]))),
        4: build_seed.parse_bab_1_2_4(4, build_seed.read_docx_blocks(os.path.join(build_seed.SUMBER_DIR, build_seed.DOCX_FILES[4])), expected_titles[4]),
        5: build_seed.parse_bab_5(build_seed.read_docx_blocks(os.path.join(build_seed.SUMBER_DIR, build_seed.DOCX_FILES[5]))),
    }

    report = []
    for bab_no in range(1, 6):
        bab = next((b for b in babs if b['no'] == bab_no), None)
        assert bab is not None, f'Bab {bab_no} tidak ada'
        assert bab['judul'] == expected_titles[bab_no], f'Judul Bab {bab_no} tidak sesuai'

        bab_soals = sorted([s for s in soals if s['bab_no'] == bab_no], key=lambda x: x['urutan'])
        pg = [s for s in bab_soals if s['jenis'] == 'pg']
        isian = [s for s in bab_soals if s['jenis'] == 'isian_singkat']
        essay = [s for s in bab_soals if s['jenis'] == 'essay']

        assert len(pg) == 15, f'Bab {bab_no}: PG harus 15, ada {len(pg)}'
        assert len(isian) == 5, f'Bab {bab_no}: Uraian singkat harus 5, ada {len(isian)}'
        assert len(essay) == 5, f'Bab {bab_no}: Essay harus 5, ada {len(essay)}'

        total_bobot = sum(s['bobot'] for s in bab_soals)
        assert total_bobot == 100, f'Bab {bab_no}: total bobot harus 100, ada {total_bobot}'
        assert sum(s['bobot'] for s in pg) == 30
        assert sum(s['bobot'] for s in isian) == 20
        assert sum(s['bobot'] for s in essay) == 50

        for s in pg:
            assert s['kunci'] in ('A', 'B', 'C', 'D'), f'Bab {bab_no} soal {s["urutan"]} kunci invalid: {s["kunci"]}'
            for opt in ('opsi_a', 'opsi_b', 'opsi_c', 'opsi_d'):
                assert s[opt].strip(), f'Bab {bab_no} soal {s["urutan"]} {opt} kosong'

        # Cross-check soal & kunci persis dengan dokumen Word
        _, _, ref_soals = doc_bundles[bab_no]
        for s, ref in zip(bab_soals, ref_soals):
            assert s['teks'] == ref['teks'], f'Teks Bab {bab_no} #{s["urutan"]} berbeda'
            assert s['kunci'] == ref['kunci'], f'Kunci Bab {bab_no} #{s["urutan"]} berbeda'

        # Cek evaluasi_bab ujian bobot 100
        eval_id = f'UJN-EVAL-BAB{bab_no}'
        ev = next((u for u in ujians if u['id'] == eval_id), None)
        assert ev is not None and ev['kategori'] == 'evaluasi_bab'
        ev_links = [su for su in soal_ujians if su['ujian_id'] == eval_id]
        assert len(ev_links) == 25, f'Evaluasi Bab {bab_no} harus berisi 25 soal'

        # Cek materi ada
        bab_mats = [m for m in materis if m['bab_no'] == bab_no]
        assert len(bab_mats) >= 1, f'Bab {bab_no} tidak memiliki materi'

        pg_keys_str = ','.join(s['kunci'] for s in pg)
        report.append(
            f'Bab {bab_no} ({bab["judul"]}): '
            f'{len(bab_mats)} materi | 15 PG (30) + 5 Isian (20) + 5 Essay (50) = {total_bobot} poin | '
            f'Kunci PG: [{pg_keys_str}]'
        )

    # Cek penanda turus kelompok lima di Bab 5
    bab5_html = ' '.join(m['isi_html'] for m in materis if m['bab_no'] == 5)
    assert '[[TURUS5]]' in bab5_html, 'Penanda [[TURUS5]] tidak ditemukan pada materi Bab 5'
    bab5_q19 = next(s for s in soals if s['bab_no'] == 5 and s['urutan'] == 19)
    assert '[[TURUS5]]' in bab5_q19['kunci'], 'Penanda [[TURUS5]] tidak ditemukan pada kunci Bab 5 #19'

    # Cek Bab 5 identitas [isi] tetap apa adanya
    bab5_id = json.loads(next(b for b in babs if b['no'] == 5)['identitas_json'])
    assert bab5_id.get('Semester') == '[isi]', 'Identitas Bab 5 Semester harus tetap [isi]'

    # Cek Bab 4 PG #1 tetap B sesuai dokumen
    bab4_q1 = next(s for s in soals if s['bab_no'] == 4 and s['urutan'] == 1)
    assert bab4_q1['kunci'] == 'B', 'Kunci Bab 4 #1 harus tetap B sesuai dokumen sumber'

    print('=== VERIFIKASI SEEDDATA.GS LULUS ===')
    for line in report:
        print(' -', line)
    print(f'Total Ujian: {len(ujians)} (Evaluasi Bab: 5, Latihan: 5, UTS: 2, UAS: 2)')
    print('Penanda turus [[TURUS5]], identitas [isi] Bab 5, dan kunci Bab 4 #1=B terverifikasi persis.')


if __name__ == '__main__':
    main()
