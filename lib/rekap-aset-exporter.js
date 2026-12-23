'use strict';

const fs = require('node:fs');
const os = require('node:os');
const vm = require('node:vm');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
  XLSX,
  getResourcesRoot,
  getExportsDir,
  normalizeBpuKey,
  buildKodeKegiatanLookup,
  formatNoKwitansi
} = require('./excel-exporter');
const { toExcelSerial } = require('./utils');

let cachedKrbMap = null;

function getKrbLookup(resourcesRoot) {
  if (cachedKrbMap) return cachedKrbMap;
  const map = new Map();
  const bundlePath = path.join(resourcesRoot, 'public', 'data', 'ambulu_bundle.js');
  if (fs.existsSync(bundlePath)) {
    const ctx = { window: {} };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), ctx);
    const list = ctx.window?.AMBULU_REFS?.kodeRekening || [];
    for (const x of list) {
      if (x && x.kode) {
        map.set(String(x.kode).replace(/\s+/g, '').trim(), {
          kelompok: x.kelompok || '',
          sub: x.sub || x.sub_kelompok || ''
        });
      }
    }
  }
  if (!map.has('5.1.02.02.01.0066')) {
    map.set('5.1.02.02.01.0066', {
      kelompok: 'Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan',
      sub: 'Belanja Kursus/Pelatihan/Sosialisasi (Registrasi)'
    });
  }
  cachedKrbMap = map;
  return map;
}

function lookupKrb(kodeRek, fallbackKelompok, krbMap) {
  const clean = String(kodeRek || '').replace(/\s+/g, '').trim();
  if (krbMap.has(clean)) return krbMap.get(clean);
  if (clean.startsWith('5.1.02.01.')) return { kelompok: fallbackKelompok || 'Belanja Barang Pakai Habis', sub: fallbackKelompok || 'Belanja Barang Pakai Habis' };
  if (clean.startsWith('5.1.02.02.04.')) return { kelompok: 'Belanja Sewa', sub: fallbackKelompok || 'Belanja Sewa' };
  if (clean.startsWith('5.1.02.02.12.')) return { kelompok: 'Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan', sub: fallbackKelompok || 'Belanja Kursus/Pelatihan' };
  if (clean.startsWith('5.1.02.02.')) return { kelompok: fallbackKelompok || 'Belanja Jasa Kantor', sub: fallbackKelompok || 'Belanja Jasa Kantor' };
  if (clean.startsWith('5.1.02.03.03.')) return { kelompok: 'Belanja Pemeliharaan Bangunan', sub: fallbackKelompok || 'Belanja Pemeliharaan Bangunan' };
  if (clean.startsWith('5.1.02.03.')) return { kelompok: fallbackKelompok || 'Belanja Pemeliharaan Alat', sub: fallbackKelompok || 'Belanja Pemeliharaan' };
  if (clean.startsWith('5.1.02.04.')) return { kelompok: 'Belanja Perjalanan Dinas Dalam Negeri', sub: fallbackKelompok || 'Belanja Perjalanan Dinas Dalam Negeri' };
  if (clean.startsWith('5.2.05.')) return { kelompok: 'Belanja Modal Aset Tetap Lainnya', sub: 'Belanja Modal Aset Tetap Lainnya' };
  if (clean.startsWith('5.2.')) return { kelompok: 'Belanja Modal Peralatan dan Mesin', sub: 'Belanja Modal Peralatan dan Mesin' };
  return { kelompok: fallbackKelompok || '', sub: '' };
}

function classifyPemeliharaanSheet(item) {
  const rek = String((item && item.kode_rekening) || '').replace(/\s+/g, '').trim();
  const kel = String((item && item.kelompok_rek) || '').toLowerCase();
  const ur = String((item && item.uraian) || '').toLowerCase();
  if (rek.startsWith('5.1.02.03.03')) return 'PEMELIHARAAN GEDUNG';
  if (/bangunan|gedung/.test(kel)) return 'PEMELIHARAAN GEDUNG';
  if (!rek.startsWith('5.1.02.03.02') && /\b(gedung|bangunan|ruang kelas|atap|plafon|pagar|lantai|keramik|tembok|cat dinding)\b/.test(ur)) {
    return 'PEMELIHARAAN GEDUNG';
  }
  return 'PEMELIHARAAN MESIN';
}

function buildRekapAsetPayload(bundle, resourcesRoot) {
  const {
    school = {},
    persediaan = [],
    jasa = [],
    pemeliharaan = [],
    pakai_habis_non_persediaan = [],
    perjalanan_dinas = [],
    modal = []
  } = bundle || {};

  const krbMap = getKrbLookup(resourcesRoot || path.resolve(__dirname, '..'));
  const kegLookup = buildKodeKegiatanLookup(bundle || {});
  const namaLembaga = String(school.nama_lembaga || '').trim();
  const kecamatan = String(school.kecamatan || 'AMBULU').trim() || 'AMBULU';
  const kodeLembaga = String(school.kode_wilayah || school.id || '02').trim();
  const tahap = String(school.tahap || '2 (Juli-Desember)').trim();

  const mapStdRow = (it, idx, fallbackKel, dateField, isPers = false) => {
    const krb = lookupKrb(it.kode_rekening, it.kelompok_rek || fallbackKel, krbMap);
    const dateIso = isPers ? (it.tgl_kwitansi || it.tgl_nota || '') : (it[dateField] || '');
    const vol = Number(it.vol) || (isPers ? 0 : 1);
    const hrg = Number(it.harga_satuan) || 0;
    return {
      no: idx + 1,
      kode_lembaga: kodeLembaga,
      nama_lembaga: namaLembaga,
      kecamatan,
      tahap,
      kode_rekening: String(it.kode_rekening || '').trim(),
      kelompok_rek: krb.kelompok,
      sub_rek: krb.sub,
      tgl_serial: toExcelSerial(dateIso),
      no_bukti: formatNoKwitansi(it, dateIso, school, kegLookup),
      uraian: String(it.uraian || ''),
      vol,
      satuan: String(it.satuan || (isPers ? 'buah' : 'kegiatan')),
      harga_satuan: hrg,
      total: Math.round(vol * hrg),
      jumlah_nota: it.jumlah_nota != null && it.jumlah_nota !== '' ? Number(it.jumlah_nota) : null,
      keterangan: String(it.keterangan || ''),
      jenis_barang: isPers ? String(it.jenis_barang || '') : '',
      kode_barang: isPers ? String(it.kode_barang || '') : '',
      sisa_vol: isPers ? (it.sisa_vol != null ? Number(it.sisa_vol) : 0) : null
    };
  };

  const persRows = persediaan.map((p, i) => mapStdRow(p, i, 'Belanja Barang Pakai Habis', 'tgl_kwitansi', true));
  const nonPersRows = pakai_habis_non_persediaan.map((r, i) => mapStdRow(r, i, 'Belanja Barang Pakai Habis', 'tgl', false));
  const jasaRows = jasa.map((r, i) => mapStdRow(r, i, 'Belanja Jasa Kantor', 'tgl', false));
  const perjalananRows = perjalanan_dinas.map((r, i) => mapStdRow(r, i, 'Belanja Perjalanan Dinas Dalam Negeri', 'tgl', false));

  const pemGedungRaw = [];
  const pemMesinRaw = [];
  for (const p of pemeliharaan) {
    if (classifyPemeliharaanSheet(p) === 'PEMELIHARAAN GEDUNG') pemGedungRaw.push(p);
    else pemMesinRaw.push(p);
  }
  const pemGedungRows = pemGedungRaw.map((r, i) => mapStdRow(r, i, 'Belanja Pemeliharaan Bangunan', 'tgl', false));
  const pemMesinRows = pemMesinRaw.map((r, i) => mapStdRow(r, i, 'Belanja Pemeliharaan Alat', 'tgl', false));

  const kib = {
    'KIB B KAPITALISASI': [],
    'KIB B TIDAK KAPITALISASI': [],
    'KIB E KAPITALISASI': [],
    'KIB E TIDAK KAPITALISASI': []
  };
  const seenKibBpu = new Set();
  for (const m of modal) {
    const arr = kib[m.target_sheet];
    if (!arr) continue;
    const isKibE = m.target_sheet.startsWith('KIB E');
    const krb = lookupKrb(
      m.kode_rekening,
      isKibE ? 'Belanja Modal Aset Tetap Lainnya' : 'Belanja Modal Peralatan dan Mesin',
      krbMap
    );
    const rawBpuKey = normalizeBpuKey(m.no_bukti);
    const scopeKey = `${m.target_sheet}|${rawBpuKey}`;
    const isFirstBpu = rawBpuKey ? !seenKibBpu.has(scopeKey) : (m.jumlah_nota != null);
    if (rawBpuKey) seenKibBpu.add(scopeKey);
    const ketText = (m.keterangan === 'Kwitansi' || m.keterangan === 'Nota')
      ? m.keterangan
      : (isFirstBpu ? 'Kwitansi' : 'Nota');
    const vol = Number(m.vol) || 1;
    const hrg = Number(m.harga_satuan) || 0;
    arr.push({
      no: arr.length + 1,
      kode_lembaga: kodeLembaga,
      nama_lembaga: namaLembaga,
      kecamatan,
      tahap,
      kode_rekening: String(m.kode_rekening || '').trim(),
      kelompok_rek: krb.kelompok,
      sub_rek: krb.sub,
      tgl_serial: toExcelSerial(m.tgl),
      no_bukti: formatNoKwitansi(m, m.tgl, school, kegLookup),
      jenis: String(m.jenis || '-'),
      uraian: String(m.uraian || ''),
      merk: String(m.merk || '-'),
      judul: String(m.judul || '-'),
      pencipta: String(m.pencipta || '-'),
      bahan: String(m.bahan || '-'),
      tahun: Number(m.tahun || school.tahun || 2026),
      no_seri: String(m.no_seri || '-'),
      kondisi: String(m.kondisi || 'Baik'),
      vol,
      satuan: String(m.satuan || (isKibE ? 'eksemplar' : 'unit')),
      harga_satuan: hrg,
      total: Math.round(vol * hrg),
      jumlah_nota: m.jumlah_nota != null && m.jumlah_nota !== '' ? Number(m.jumlah_nota) : null,
      keterangan: ketText,
      kode_aset: String(m.kode_aset || '')
    });
  }

  const sumTotal = (arr) => arr.reduce((acc, x) => acc + (Number(x.total) || 0), 0);
  const verifikasi = {
    kibBKap: sumTotal(kib['KIB B KAPITALISASI']),
    kibBNonKap: sumTotal(kib['KIB B TIDAK KAPITALISASI']),
    kibEKap: sumTotal(kib['KIB E KAPITALISASI']),
    kibENonKap: sumTotal(kib['KIB E TIDAK KAPITALISASI']),
    persediaan: sumTotal(persRows),
    nonPersediaan: sumTotal(nonPersRows),
    jasa: sumTotal(jasaRows),
    pemGedung: sumTotal(pemGedungRows),
    pemMesin: sumTotal(pemMesinRows),
    perjalananDinas: sumTotal(perjalananRows)
  };

  return {
    school: {
      nama_lembaga: namaLembaga,
      kecamatan,
      kode_lembaga: kodeLembaga,
      tahap,
      tahun: Number(school.tahun || 2026)
    },
    verifikasi,
    kib,
    persRows,
    nonPersRows,
    jasaRows,
    pemGedungRows,
    pemMesinRows,
    perjalananRows
  };
}

function verifyRekapAsetWorkbook(xlsbPath, school) {
  const wb = XLSX.readFile(xlsbPath, { cellFormula: true });
  const wsRek = wb.Sheets['REKAP'];
  if (!wsRek) {
    throw new Error('Sheet REKAP tidak ditemukan pada file hasil export.');
  }
  const targetNama = String((school && school.nama_lembaga) || '').trim().toUpperCase();
  const targetKec = String((school && school.kecamatan) || 'AMBULU').trim().toUpperCase();

  let matchedRow = null;
  for (let r = 6; r <= 1050; r++) {
    const nama = String(wsRek[XLSX.utils.encode_cell({ r, c: 2 })]?.v || '').trim().toUpperCase();
    const kec = String(wsRek[XLSX.utils.encode_cell({ r, c: 3 })]?.v || '').trim().toUpperCase();
    if (nama === targetNama && (!targetKec || kec === targetKec)) {
      matchedRow = r + 1;
      break;
    }
  }
  if (!matchedRow) {
    throw new Error(`Baris sekolah ${targetNama} tidak ditemukan pada sheet REKAP.`);
  }

  const readNum = (col) => Number(wsRek[`${col}${matchedRow}`]?.v || 0);
  const readBool = (col) => {
    const val = wsRek[`${col}${matchedRow}`]?.v;
    return val === true || val === 1 || String(val).toUpperCase() === 'TRUE';
  };

  const verifikasiCols = ['E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N'];
  const rincianCols = ['O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X'];
  const ketCols = ['Y', 'Z', 'AA', 'AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'AH'];

  const verifikasi = verifikasiCols.map(readNum);
  const rincian = rincianCols.map(readNum);
  const flags = ketCols.map(readBool);
  const allMatch = flags.every(Boolean) && verifikasi.every((v, i) => v === rincian[i]);

  return {
    rowNumber: matchedRow,
    sekolah: targetNama,
    kecamatan: targetKec,
    allMatch,
    verifikasi,
    rincian,
    flags
  };
}

function runExportToRekapAset(bundle, options = {}) {
  const resourcesRoot = getResourcesRoot(options.resourcesRoot);
  const templateXlsb = options.templateXlsb || path.join(resourcesRoot, 'templates', 'TEMPLATE_REKAP_ASET.xlsb');
  const exportScript = options.exportScript || path.join(resourcesRoot, 'scripts', 'export_rekap_aset.ps1');
  if (!fs.existsSync(templateXlsb)) {
    throw new Error('Template Rekap Aset (.xlsb) belum tersedia di folder templates.');
  }
  const exportsDir = getExportsDir(options.exportsDir);
  fs.mkdirSync(exportsDir, { recursive: true });
  const safeName = String(bundle.school.nama_lembaga || 'LEMBAGA').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fileName = `REKAP_ASET_${bundle.school.tahun || 2026}_${safeName}.xlsb`;
  const outXlsb = path.join(exportsDir, fileName);

  const payload = buildRekapAsetPayload(bundle, resourcesRoot);
  const tmpJson = path.join(os.tmpdir(), `rekon_rekap_aset_${bundle.school.id || 'x'}_${Date.now()}.json`);
  fs.writeFileSync(tmpJson, JSON.stringify(payload, null, 2), 'utf8');

  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const psCmd = fs.existsSync(psExe) ? psExe : 'powershell.exe';

  return new Promise((resolve, reject) => {
    const child = spawn(
      psCmd,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', exportScript, '-TemplateXlsb', templateXlsb, '-OutXlsb', outXlsb, '-JsonPath', tmpJson],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let stdout = '';
    let stderr = '';
    child.on('error', (err) => {
      try { fs.unlinkSync(tmpJson); } catch {}
      reject(new Error(`Gagal menjalankan PowerShell: ${err.message}`));
    });
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      try { fs.unlinkSync(tmpJson); } catch {}
      if (code !== 0) {
        return reject(new Error(`Export Rekap Aset (.xlsb) gagal (exit ${code}): ${stderr || stdout}`));
      }
      const verification = verifyRekapAsetWorkbook(outXlsb, payload.school);
      resolve({ fileName, outXlsb, verification });
    });
  });
}

module.exports = {
  classifyPemeliharaanSheet,
  buildRekapAsetPayload,
  verifyRekapAsetWorkbook,
  runExportToRekapAset
};
