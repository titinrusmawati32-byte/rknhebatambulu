'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
let XLSX;
try {
  XLSX = require('xlsx');
} catch {
  XLSX = require(require.resolve('xlsx', {
    paths: [path.resolve(__dirname, '..'), path.resolve(__dirname, '../../rekon-bosp-otomatis')]
  }));
}
const { BULAN_ID, toExcelSerial, formatBasoHeaderSentence } = require('./utils');

const ROOT = path.resolve(__dirname, '..');
const TEMPLATE_XLSX = path.join(ROOT, 'templates', 'TEMPLATE_REKON_BOSP.xlsx');
const EXPORT_SCRIPT = path.join(ROOT, 'scripts', 'export_template.ps1');
const EXPORTS_DIR = path.join(ROOT, 'exports');

function getResourcesRoot(customRoot) {
  if (customRoot) return customRoot;
  if (process.env.REKON_RESOURCES_DIR) return process.env.REKON_RESOURCES_DIR;
  if (process.resourcesPath && fs.existsSync(path.join(process.resourcesPath, 'templates', 'TEMPLATE_REKON_BOSP.xlsx'))) {
    return process.resourcesPath;
  }
  return ROOT;
}

function getExportsDir(customDir) {
  return customDir || process.env.REKON_EXPORTS_DIR || EXPORTS_DIR;
}

function normalizeBpuKey(v) {
  const s = String(v || '').trim().toUpperCase();
  if (!s) return '';
  return s.split('/')[0].trim();
}

function parseIsoDateParts(iso) {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) };
}

function buildKodeKegiatanLookup(bundle) {
  const byBpu = new Map();
  const byRekUraian = new Map();
  const addEntry = (noBukti, kodeRek, uraian, kodeKeg) => {
    const keg = String(kodeKeg || '').trim();
    if (!keg) return;
    const bk = normalizeBpuKey(noBukti);
    if (bk && !byBpu.has(bk)) byBpu.set(bk, keg);
    const rk = `${String(kodeRek || '').replace(/\s+/g, '').trim()}|${String(uraian || '').trim().toLowerCase().slice(0, 24)}`;
    if (kodeRek && !byRekUraian.has(rk)) byRekUraian.set(rk, keg);
  };
  for (const r of bundle.bku || []) addEntry(r.no_bukti, r.kode_rekening, r.uraian, r.kode_kegiatan || r.kode_program);
  for (const r of bundle.bhp || []) addEntry(r.no_bukti, r.kode_rekening, r.uraian, r.kode_kegiatan || r.kode_program);
  for (const r of bundle.bhm || []) addEntry(r.no_bukti, r.kode_rekening, r.uraian, r.kode_kegiatan || r.kode_program);
  for (const r of bundle.rkas || []) addEntry('', r.kode_rekening, r.uraian, r.kode_program || r.kode_kegiatan);
  return { byBpu, byRekUraian };
}

function resolveKodeKegiatan(row, kegLookup) {
  const direct = String((row && (row.kode_kegiatan || row.kode_program)) || '').trim();
  if (direct) return direct;
  if (!kegLookup) return '';
  const bk = normalizeBpuKey(row && row.no_bukti);
  if (bk && kegLookup.byBpu.has(bk)) return kegLookup.byBpu.get(bk);
  const rk = `${String((row && row.kode_rekening) || '').replace(/\s+/g, '').trim()}|${String((row && row.uraian) || '').trim().toLowerCase().slice(0, 24)}`;
  return kegLookup.byRekUraian.get(rk) || '';
}

function formatNoKwitansi(row, dateIso, school, kegLookup) {
  const raw = String((row && row.no_bukti) || '').trim();
  if (!raw) return '';
  if (raw.includes('/')) return raw;
  const kegRaw = resolveKodeKegiatan(row, kegLookup);
  const keg = kegRaw && /^\d[\d.]*\d$/.test(kegRaw) ? `${kegRaw}.` : kegRaw;
  const p = parseIsoDateParts(dateIso);
  const thp = p
    ? (p.mo >= 7 ? 'THP II' : 'THP I')
    : (/1/.test(String((school && school.tahap) || '')) && !/2/.test(String((school && school.tahap) || '')) ? 'THP I' : 'THP II');
  const yr = (p && p.y) || (school && school.tahun) || new Date().getFullYear();
  return keg ? `${raw}/${keg}/${thp}/${yr}` : `${raw}/${thp}/${yr}`;
}

function resolvePeriodeLabel(school, persediaan) {
  const raw = String((school && school.periode_label) || '').trim();
  if (raw && !/^Tahun Anggaran/i.test(raw)) return raw;
  const dates = [];
  for (const p of persediaan || []) {
    if (p && p.tgl_kwitansi && /^\d{4}-\d{2}-\d{2}/.test(p.tgl_kwitansi)) dates.push(p.tgl_kwitansi.slice(0, 10));
    else if (p && p.tgl_nota && /^\d{4}-\d{2}-\d{2}/.test(p.tgl_nota)) dates.push(p.tgl_nota.slice(0, 10));
  }
  if (dates.length > 0) {
    dates.sort();
    const first = parseIsoDateParts(dates[0]);
    const last = parseIsoDateParts(dates[dates.length - 1]);
    if (first && last) {
      if (first.mo === last.mo && first.y === last.y) return `Bulan : ${BULAN_ID[first.mo]} ${first.y}`;
      return `Bulan : ${BULAN_ID[first.mo]} - ${BULAN_ID[last.mo]} ${last.y}`;
    }
  }
  const yr = (school && school.tahun) || 2026;
  const isThp1 = /1/.test(String((school && school.tahap) || '')) && !/2/.test(String((school && school.tahap) || ''));
  return isThp1 ? `Bulan : Januari - Juni ${yr}` : `Bulan : Juli - Desember ${yr}`;
}

function mapOperationalRows(items, school, kegLookup) {
  return (items || []).map((it, idx) => ({
    no: idx + 1,
    kode_rekening: it.kode_rekening,
    tgl_serial: toExcelSerial(it.tgl),
    no_bukti: formatNoKwitansi(it, it.tgl, school, kegLookup),
    uraian: it.uraian,
    vol: Number(it.vol) || 1,
    satuan: it.satuan || 'kegiatan',
    harga_satuan: Number(it.harga_satuan) || 0,
    jumlah_nota: it.jumlah_nota != null ? Number(it.jumlah_nota) : null,
    keterangan: it.keterangan || ''
  }));
}

function buildExportPayload(bundle) {
  const {
    school = {},
    persediaan = [],
    jasa = [],
    pemeliharaan = [],
    pakai_habis_non_persediaan = [],
    perjalanan_dinas = [],
    modal = [],
    penerima_list = []
  } = bundle;

  const kegLookup = buildKodeKegiatanLookup(bundle);

  const nipByPenerima = new Map(
    (penerima_list || [])
      .filter((m) => m && m.nama && m.nip && m.nip !== '-')
      .map((m) => [String(m.nama).trim().toUpperCase(), String(m.nip).trim()])
  );

  const persRows = persediaan.map((p, idx) => {
    const outIso = p.out_date || p.tgl_kwitansi || '2026-10-31';
    const [oy, om, od] = outIso.split('-').map(Number);
    const cleanPen = String(p.penerima || '').trim();
    const resolvedNip = (p.nip_penerima && p.nip_penerima !== '-')
      ? p.nip_penerima
      : (nipByPenerima.get(cleanPen.toUpperCase()) || '-');
    const kwitIso = p.tgl_kwitansi || p.tgl_nota || '';
    const volNum = Number(p.vol) || 0;
    const sisaComputed = p.sisa_vol != null
      ? Number(p.sisa_vol)
      : (p.vol_keluar != null ? Math.max(0, volNum - Number(p.vol_keluar)) : 0);
    return {
      no: idx + 1,
      tgl_nota_serial: toExcelSerial(p.tgl_nota || p.tgl_kwitansi),
      tgl_kwitansi_serial: toExcelSerial(kwitIso),
      kode_rekening: p.kode_rekening,
      no_bukti: formatNoKwitansi(p, kwitIso, school, kegLookup),
      uraian: p.uraian,
      vol: p.vol,
      satuan: p.satuan,
      harga_satuan: p.harga_satuan,
      jumlah_nota: p.jumlah_nota,
      toko: p.toko,
      penerima: cleanPen,
      nip_penerima: resolvedNip,
      keterangan: p.keterangan || '',
      jenis_barang: p.jenis_barang,
      kode_barang: p.kode_barang || '',
      agenda_no: p.agenda_no || 1,
      out_day: od || 31,
      out_month: BULAN_ID[om || 10],
      out_year: oy || school.tahun || 2026,
      sisa_vol: sisaComputed
    };
  });

  const jasaRows = jasa.map((j, idx) => ({
    no: idx + 1,
    kode_rekening: j.kode_rekening,
    tgl_serial: toExcelSerial(j.tgl),
    no_bukti: formatNoKwitansi(j, j.tgl, school, kegLookup),
    uraian: j.uraian,
    vol: j.vol,
    satuan: j.satuan,
    harga_satuan: j.harga_satuan
  }));

  const pemeliharaanRows = mapOperationalRows(pemeliharaan, school, kegLookup);
  const nonPersRows = mapOperationalRows(pakai_habis_non_persediaan, school, kegLookup);
  const perjalananRows = mapOperationalRows(perjalanan_dinas, school, kegLookup);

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
    const rawBpuKey = normalizeBpuKey(m.no_bukti);
    const kibBpuScopeKey = `${m.target_sheet}|${rawBpuKey}`;
    const isFirstBpu = rawBpuKey ? !seenKibBpu.has(kibBpuScopeKey) : (m.jumlah_nota != null);
    if (rawBpuKey) seenKibBpu.add(kibBpuScopeKey);
    const ketText = (m.keterangan === 'Kwitansi' || m.keterangan === 'Nota')
      ? m.keterangan
      : (isFirstBpu ? 'Kwitansi' : 'Nota');
    arr.push({
      no: arr.length + 1,
      kode_rekening: m.kode_rekening,
      tgl_serial: toExcelSerial(m.tgl),
      no_bukti: formatNoKwitansi(m, m.tgl, school, kegLookup),
      uraian: m.uraian,
      merk: m.merk || '-',
      judul: m.judul || '-',
      pencipta: m.pencipta || '-',
      bahan: m.bahan || '-',
      tahun: m.tahun || school.tahun || 2026,
      no_seri: m.no_seri || '-',
      kondisi: m.kondisi || 'Baik',
      vol: 1,
      satuan: m.satuan || 'unit',
      harga_satuan: m.harga_satuan,
      jumlah_nota: m.jumlah_nota,
      keterangan: ketText,
      jenis: m.jenis,
      kode_aset: m.kode_aset || ''
    });
  }

  // Pick smart representative items for FORM-1..6 & FORM-9 KARTU BARANG
  const bpuGroups = new Map();
  for (const p of persRows) {
    if (!bpuGroups.has(p.no_bukti)) bpuGroups.set(p.no_bukti, []);
    bpuGroups.get(p.no_bukti).push(p.no);
  }
  let bestGroup = [];
  for (const arr of bpuGroups.values()) {
    if (arr.length >= 4) { bestGroup = arr.slice(0, 4); break; }
  }
  if (bestGroup.length === 0) {
    bestGroup = [...bpuGroups.values()][0]?.slice(0, 4) || [];
  }

  const kartu1 = bestGroup[0] || (persRows[0]?.no ?? null);
  let kartu2 = null;
  if (kartu1) {
    const refItem = persRows.find((p) => p.no === kartu1);
    const second = persRows.find((p) => p.no !== kartu1 && p.uraian === refItem.uraian);
    if (second) kartu2 = second.no;
  }

  return {
    identitas: {
      tahun: school.tahun || 2026,
      kecamatan: school.kecamatan,
      nama_lembaga: school.nama_lembaga,
      alamat: school.alamat,
      desa: school.desa,
      tahap: school.tahap,
      kode_surat: school.kode_surat || '028',
      kode_wilayah: school.kode_wilayah || '02',
      npsn: school.npsn,
      ks_nama: school.ks_nama,
      ks_nip: school.ks_nip,
      ks_pangkat: school.ks_pangkat || '',
      bendahara_nama: school.bendahara_nama,
      bendahara_nip: school.bendahara_nip,
      bendahara_pangkat: school.bendahara_pangkat || '',
      pengurus_nama: school.pengurus_nama,
      pengurus_nip: school.pengurus_nip,
      pengurus_pangkat: school.pengurus_pangkat || '',
      no_sk_pengurus: school.no_sk_pengurus,
      operator_nama: school.operator_nama,
      operator_nip: school.operator_nip,
      operator_pangkat: school.operator_pangkat || '',
      tgl_cetak_serial: toExcelSerial(school.tgl_cetak || '2026-10-31'),
      hp_operator: school.hp_operator || ''
    },
    persRows,
    jasaRows,
    pemeliharaanRows,
    nonPersRows,
    perjalananRows,
    kib,
    formLinks: {
      item1: kartu1,
      bpuItems: bestGroup,
      kartu1,
      kartu2,
      basoSentence: formatBasoHeaderSentence(school.tgl_cetak || '2026-10-31'),
      periodeLabel: resolvePeriodeLabel(school, persediaan)
    }
  };
}

function verifyWorkbookErrors(xlsxPath) {
  const wb = XLSX.readFile(xlsxPath, { cellFormula: true });
  const checkSheets = [
    'Utama', 'COVER', 'FILE REKON', 'PERSEDIAAN', 'PEMELIHARAAN', 'JASA',
    'PAKAI HABIS NON PERSEDIAAN', 'PERJALANAN DINAS',
    'KIB B KAPITALISASI', 'KIB B TIDAK KAPITALISASI',
    'KIB E KAPITALISASI', 'KIB E TIDAK KAPITALISASI',
    'BARANG DAN JASA', 'MODAL', 'VERIFIKASI',
    'FORM-1', 'FORM-2', 'FORM-3', 'FORM-4', 'FORM-5', 'FORM-6', 'FORM-7 1 TH', 'FORM-8 1 TH', 'FORM-9 KARTU BARANG'
  ];
  const errors = [];
  for (const sname of checkSheets) {
    const ws = wb.Sheets[sname];
    if (!ws) continue;
    for (const addr of Object.keys(ws)) {
      if (addr.startsWith('!')) continue;
      const cell = ws[addr];
      if (cell && (cell.t === 'e' || (typeof cell.v === 'string' && /^#(REF!|NAME\?|VALUE!|N\/A|DIV\/0!|NUM!)$/.test(cell.v)))) {
        errors.push({ sheet: sname, cell: addr, value: cell.w || cell.v, formula: cell.f || '' });
      }
    }
  }
  return {
    errorCount: errors.length,
    errors: errors.slice(0, 20),
    totals: {
      barangDanJasa: Number(wb.Sheets['BARANG DAN JASA']?.P11?.v || 0),
      persediaan: Number(wb.Sheets['BARANG DAN JASA']?.D11?.v || 0),
      pemeliharaan: Number(wb.Sheets['PEMELIHARAAN']?.O2001?.v || 0),
      jasa: Number(wb.Sheets['JASA']?.O2001?.v || 0),
      nonPersediaan: Number(wb.Sheets['PAKAI HABIS NON PERSEDIAAN']?.O2001?.v || 0),
      perjalananDinas: Number(wb.Sheets['PERJALANAN DINAS']?.O2001?.v || 0),
      modal: Number(wb.Sheets['MODAL']?.H11?.v || 0)
    }
  };
}

function runExportToTemplate(bundle, options = {}) {
  const resourcesRoot = getResourcesRoot(options.resourcesRoot);
  const templateXlsx = options.templateXlsx || path.join(resourcesRoot, 'templates', 'TEMPLATE_REKON_BOSP.xlsx');
  const exportScript = options.exportScript || path.join(resourcesRoot, 'scripts', 'export_template.ps1');
  const exportsDir = getExportsDir(options.exportsDir);
  fs.mkdirSync(exportsDir, { recursive: true });
  const safeName = bundle.school.nama_lembaga.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fileName = `REKON_BOSP_${bundle.school.tahun || 2026}_${safeName}.xlsx`;
  const outXlsx = path.join(exportsDir, fileName);

  const payload = buildExportPayload(bundle);
  const tmpJson = path.join(os.tmpdir(), `rekon_export_${bundle.school.id}_${Date.now()}.json`);
  fs.writeFileSync(tmpJson, JSON.stringify(payload, null, 2), 'utf8');

  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const psCmd = fs.existsSync(psExe) ? psExe : 'powershell.exe';

  return new Promise((resolve, reject) => {
    const child = spawn(
      psCmd,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', exportScript, '-TemplateXlsx', templateXlsx, '-OutXlsx', outXlsx, '-JsonPath', tmpJson],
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
        return reject(new Error(`Excel COM export gagal (exit ${code}): ${stderr || stdout}`));
      }
      const verification = verifyWorkbookErrors(outXlsx);
      resolve({ fileName, outXlsx, verification });
    });
  });
}

module.exports = {
  EXPORTS_DIR,
  XLSX,
  getResourcesRoot,
  getExportsDir,
  normalizeBpuKey,
  buildKodeKegiatanLookup,
  formatNoKwitansi,
  resolvePeriodeLabel,
  buildExportPayload,
  verifyWorkbookErrors,
  runExportToTemplate
};
