'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SRC_DIR = 'D:/Video/rekon-bosp-otomatis';
const DEST_DIR = path.resolve(__dirname, '..');

const masterRefs = JSON.parse(fs.readFileSync(path.join(SRC_DIR, 'data', 'master_refs.json'), 'utf8'));
const { openDb, getSchoolBundle } = require(path.join(SRC_DIR, 'lib', 'db.js'));

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function makeSchoolKey(namaLembaga) {
  return String(namaLembaga).trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
}

function makeAccessCode(namaLembaga, kodeLokasi) {
  const suffixNum = String(kodeLokasi || '').split('.').pop() || '00';
  const digest = crypto.createHash('sha256').update(`AMBULU_BOSP_2026::${namaLembaga}`).digest();
  let tag = '';
  for (let i = 0; i < 4; i++) {
    tag += CODE_ALPHABET[digest[i] % CODE_ALPHABET.length];
  }
  return `AMB-${suffixNum}-${tag}`;
}

function inferDesa(namaLembaga) {
  const m = String(namaLembaga).match(/^SDN\s+([A-Z]+)/i);
  return m ? m[1].toUpperCase() : 'AMBULU';
}

const sdnList = masterRefs.lembaga
  .filter((l) => String(l.kecamatan || '').toUpperCase() === 'AMBULU' && /^SDN\s+/i.test(l.nama_lembaga))
  .sort((a, b) => a.nama_lembaga.localeCompare(b.nama_lembaga));

if (sdnList.length !== 40) {
  throw new Error(`Expected 40 SDN in Ambulu, found ${sdnList.length}`);
}

const usedCodes = new Set();
const roster = sdnList.map((s, idx) => {
  let code = makeAccessCode(s.nama_lembaga, s.kode_lokasi);
  while (usedCodes.has(code)) {
    code += String(idx);
  }
  usedCodes.add(code);
  const key = makeSchoolKey(s.nama_lembaga);
  return {
    no: idx + 1,
    key,
    nama_lembaga: s.nama_lembaga,
    kecamatan: 'AMBULU',
    desa: inferDesa(s.nama_lembaga),
    kode_lokasi: s.kode_lokasi || '',
    kode_wilayah: '02',
    access_code: code,
    access_code_hash: sha256Hex(`${key}::${code}`)
  };
});

// Store owners lookup for SDN SUMBEREJO 04 BHP Per-BPU
const SBJ04_TOKO_OWNERS = {
  'ALHIKAM': 'Ahmad Fajar',
  'MILI': 'Reva Anggraini',
  'CAHAYA': 'Junaidi',
  'DIGITAL KREATIF': 'Didik Kurniawan',
  'EKA JAYA': 'Siti Nur Jannah',
  'MENANG SPORT': 'Mukhtar Arifandi',
  'CV PERMATA ASIA': 'Novita Ayu',
  'APOTEK SAHABAT': 'Kurniawan',
  'TB GEMULING JAYA': 'Evi Fadila',
  'TUGU PLURU': 'Eko Santoso',
  'GALUNGGUNG': 'Tantowi'
};

// Extract initial pre-seeded bundles for the 3 already-reconciled SDN in Ambulu
const db = openDb();
const seeds = {};
try {
  const existing = db.prepare('SELECT id, nama_lembaga FROM schools').all();
  for (const row of existing) {
    const key = makeSchoolKey(row.nama_lembaga);
    const matchRoster = roster.find((r) => r.key === key);
    if (!matchRoster) continue;
    const bundle = getSchoolBundle(db, row.id);
    if (bundle) {
      const enrichedPers = (bundle.persediaan || []).map((p) => {
        const tokoKey = String(p.toko || '').trim().toUpperCase();
        const owner = p.pemilik_toko || SBJ04_TOKO_OWNERS[tokoKey] || '';
        return { ...p, pemilik_toko: owner };
      });
      seeds[key] = {
        school: {
          ...bundle.school,
          key,
          kode_lokasi: bundle.school.kode_lokasi || matchRoster.kode_lokasi
        },
        rkas: bundle.rkas || [],
        bku: bundle.bku || [],
        persediaan: enrichedPers,
        jasa: bundle.jasa || [],
        modal: bundle.modal || []
      };
    }
  }
} finally {
  db.close();
}

// 1. Save full admin reference JSON + CSV + TXT (kept outside public/)
fs.writeFileSync(
  path.join(DEST_DIR, 'data', 'ambulu_roster.json'),
  JSON.stringify(roster, null, 2),
  'utf8'
);

const csvLines = ['No,Nama Lembaga,Desa,Kode Lokasi,Kode Akses'];
for (const r of roster) {
  csvLines.push(`${r.no},"${r.nama_lembaga}","${r.desa}","${r.kode_lokasi}","${r.access_code}"`);
}
fs.writeFileSync(path.join(DEST_DIR, 'DAFTAR_KODE_AKSES_40_SDN_AMBULU.csv'), '\uFEFF' + csvLines.join('\r\n'), 'utf8');

const txtLines = [
  'DAFTAR KODE AKSES REKON BOSP ONLINE/LOKAL - 40 SDN KECAMATAN AMBULU',
  '=======================================================================',
  'No  | Nama Lembaga          | Kode Lokasi       | Kode Akses',
  '----+-----------------------+-------------------+---------------'
];
for (const r of roster) {
  txtLines.push(
    `${String(r.no).padStart(2, '0')}  | ${r.nama_lembaga.padEnd(21)} | ${r.kode_lokasi.padEnd(17)} | ${r.access_code}`
  );
}
fs.writeFileSync(path.join(DEST_DIR, 'DAFTAR_KODE_AKSES_40_SDN_AMBULU.txt'), txtLines.join('\r\n'), 'utf8');

// 2. Save browser-safe bundle (hashes only, no plaintext access codes in JS)
const publicBundle = {
  schools: roster.map(({ no, key, nama_lembaga, kecamatan, desa, kode_lokasi, kode_wilayah, access_code_hash }) => ({
    no, key, nama_lembaga, kecamatan, desa, kode_lokasi, kode_wilayah, access_code_hash
  })),
  kobarLancar: masterRefs.kobarLancar,
  kobarTetap: masterRefs.kobarTetap,
  kodeRekening: masterRefs.kodeRekening,
  seeds
};

fs.writeFileSync(
  path.join(DEST_DIR, 'public', 'data', 'ambulu_bundle.js'),
  `'use strict';\nwindow.AMBULU_REFS = ${JSON.stringify(publicBundle)};\n`,
  'utf8'
);

console.log(`Generated ${roster.length} SDN Ambulu records + ${Object.keys(seeds).length} pre-seeded schools.`);
