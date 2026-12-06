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

function mapOperationalRows(items) {
  return (items || []).map((it, idx) => ({
    no: idx + 1,
    kode_rekening: it.kode_rekening,
    tgl_serial: toExcelSerial(it.tgl),
    no_bukti: it.no_bukti,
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
    return {
      no: idx + 1,
      tgl_nota_serial: toExcelSerial(p.tgl_nota || p.tgl_kwitansi),
      tgl_kwitansi_serial: toExcelSerial(p.tgl_kwitansi || p.tgl_nota),
      kode_rekening: p.kode_rekening,
      no_bukti: p.no_bukti,
      uraian: p.uraian,
      vol: p.vol,
      satuan: p.satuan,
      harga_satuan: p.harga_satuan,
      jumlah_nota: p.jumlah_nota,
      toko: p.toko,
      penerima: cleanPen,
      nip_penerima: resolvedNip,
      jenis_barang: p.jenis_barang,
      kode_barang: p.kode_barang,
      agenda_no: p.agenda_no || 1,
      out_day: od || 31,
      out_month: BULAN_ID[om || 10],
      out_year: oy || school.tahun || 2026,
      sisa_vol: p.sisa_vol || 0
    };
  });

  const jasaRows = jasa.map((j, idx) => ({
    no: idx + 1,
    kode_rekening: j.kode_rekening,
    tgl_serial: toExcelSerial(j.tgl),
    no_bukti: j.no_bukti,
    uraian: j.uraian,
    vol: j.vol,
    satuan: j.satuan,
    harga_satuan: j.harga_satuan
  }));

  const pemeliharaanRows = mapOperationalRows(pemeliharaan);
  const nonPersRows = mapOperationalRows(pakai_habis_non_persediaan);
  const perjalananRows = mapOperationalRows(perjalanan_dinas);

  const kib = {
    'KIB B KAPITALISASI': [],
    'KIB B TIDAK KAPITALISASI': [],
    'KIB E KAPITALISASI': [],
    'KIB E TIDAK KAPITALISASI': []
  };
  for (const m of modal) {
    const arr = kib[m.target_sheet];
    if (!arr) continue;
    arr.push({
      no: arr.length + 1,
      kode_rekening: m.kode_rekening,
      tgl_serial: toExcelSerial(m.tgl),
      no_bukti: m.no_bukti,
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
      keterangan: m.keterangan || '',
      jenis: m.jenis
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
      periodeLabel: school.periode_label || 'Bulan : Juli - Oktober 2026'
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
  getResourcesRoot,
  getExportsDir,
  buildExportPayload,
  verifyWorkbookErrors,
  runExportToTemplate
};
