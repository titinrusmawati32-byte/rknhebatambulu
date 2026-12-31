'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { createServer } = require('../server');

const ROOT = path.resolve(__dirname, '..');
const SCRATCH = 'C:/Users/freza/.gemini/antigravity/brain/4caca7b3-58ef-4154-9c40-ae666a99f0f7/scratch';

function makeMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); }
  };
}

function loadBrowserEnv() {
  const xlsxCode = fs.readFileSync(path.join(ROOT, 'public/vendor/xlsx.full.min.js'), 'utf8');
  const bundleCode = fs.readFileSync(path.join(ROOT, 'public/data/ambulu_bundle.js'), 'utf8');
  const storeCode = fs.readFileSync(path.join(ROOT, 'public/js/ambulu-store.js'), 'utf8');
  const recCode = fs.readFileSync(path.join(ROOT, 'public/js/reconciler-browser.js'), 'utf8');
  const printCode = fs.readFileSync(path.join(ROOT, 'public/js/print-templates.js'), 'utf8');

  const localStorage = makeMockStorage();
  const windowObj = {
    localStorage,
    TextDecoder,
    Math,
    Date,
    Number,
    String,
    Array,
    Object,
    JSON,
    Set,
    Map,
    Error
  };
  windowObj.window = windowObj;

  const ctx = vm.createContext(windowObj);
  vm.runInContext(xlsxCode, ctx);
  vm.runInContext(bundleCode, ctx);
  vm.runInContext(storeCode, ctx);
  vm.runInContext(recCode, ctx);
  vm.runInContext(printCode, ctx);
  return { ctx, localStorage };
}

async function runTests() {
  // 1. Validate 40 SDN roster & zero plaintext code leakage in public/
  const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ambulu_roster.json'), 'utf8'));
  assert.strictEqual(roster.length, 40);
  assert.strictEqual(new Set(roster.map((r) => r.access_code)).size, 40);
  assert.ok(roster.every((r) => r.nama_lembaga.startsWith('SDN ') && r.kecamatan === 'AMBULU'));

  const publicBundleRaw = fs.readFileSync(path.join(ROOT, 'public/data/ambulu_bundle.js'), 'utf8');
  for (const r of roster) {
    assert.ok(!publicBundleRaw.includes(r.access_code), `Plaintext code leaked for ${r.nama_lembaga}`);
  }
  console.log('[PASS] 40 SDN Ambulu roster validated with 40 unique hashed access codes (zero plaintext leakage)');

  // 2. Test Login, SHA-256 verification, Pre-Seeded Schools, and Custom Code Change
  const envA = loadBrowserEnv();
  const StoreA = envA.ctx.AmbuluStore;

  const sbjMeta = roster.find((r) => r.nama_lembaga === 'SDN SUMBEREJO 04');
  const amb01Meta = roster.find((r) => r.nama_lembaga === 'SDN AMBULU 01');
  const adg03Meta = roster.find((r) => r.nama_lembaga === 'SDN ANDONGSARI 03');

  assert.throws(() => StoreA.verifyLogin(sbjMeta.key, 'SALAH-123'), /tidak cocok/i);
  const autoLoginSbj = StoreA.verifyLogin('', sbjMeta.access_code);
  assert.strictEqual(autoLoginSbj.key, sbjMeta.key);

  const sbjBundle = StoreA.loadBundle(sbjMeta.key);
  assert.strictEqual(sbjBundle.summary.grandTotal, 82613400);

  const adgBundle = StoreA.loadBundle(adg03Meta.key);
  assert.strictEqual(adgBundle.summary.grandTotal, 40528200);

  const sabMeta = roster.find((r) => r.nama_lembaga === 'SDN SABRANG 01');
  const sabBundle = StoreA.loadBundle(sabMeta.key);
  assert.strictEqual(sabBundle.summary.grandTotal, 8946800);

  // Change access code on Device A
  StoreA.changeAccessCode(amb01Meta.key, amb01Meta.access_code, 'AMBULU-BARU99');
  assert.throws(() => StoreA.verifyLogin(amb01Meta.key, amb01Meta.access_code));
  const loggedAmb = StoreA.verifyLogin('', 'amBulu-baru99');
  assert.strictEqual(loggedAmb.key, amb01Meta.key);
  console.log('[PASS] Access code login (direct + auto-detect), seeded schools, and password change work in localStorage');

  // 3. Test Browser Reconciler (BKU + RKAS -> selisih=0) + Cross-Device Backup & Restore
  const RecA = envA.ctx.BrowserReconciler;
  let ambBundle = StoreA.loadBundle(amb01Meta.key);
  ambBundle.school.npsn = '20523900';
  ambBundle.school.ks_nama = 'KEPALA AMBULU 01';
  const rawBku = fs.readFileSync(`${SCRATCH}/sabrang01_raw.csv`);
  const rawRkas = fs.readFileSync(`${SCRATCH}/sabrang01_rkas.csv`);
  const parsedBku = RecA.parseBkuBuffer(rawBku.buffer.slice(rawBku.byteOffset, rawBku.byteOffset + rawBku.byteLength), 'bku.csv', StoreA.getRefs());
  const parsedRkas = RecA.parseRkasBuffer(rawRkas.buffer.slice(rawRkas.byteOffset, rawRkas.byteOffset + rawRkas.byteLength), 'rkas.csv');
  ambBundle.bku = parsedBku.bkuRows;
  ambBundle.rkas = parsedRkas.rkasItems;
  ambBundle = RecA.runAutoReconcile(ambBundle, StoreA.getRefs(), { bhpItems: parsedBku.bhpItems, keepExistingPersediaan: false });
  ambBundle = StoreA.saveBundle(amb01Meta.key, ambBundle);
  assert.strictEqual(ambBundle.summary.selisih, 0);
  assert.ok(ambBundle.summary.persTotal > 0 && ambBundle.summary.jasaTotal > 0);

  // Export portable backup JSON on Device A
  const backupObj = StoreA.buildBackupPayload(amb01Meta.key);
  const backupJson = JSON.stringify(backupObj);

  // Fresh Device B (completely empty localStorage)
  const envB = loadBrowserEnv();
  const StoreB = envB.ctx.AmbuluStore;
  assert.throws(() => StoreB.restoreBackupText(sbjMeta.key, backupJson), /tidak cocok/i);
  const restored = StoreB.restoreBackupText(amb01Meta.key, backupJson);
  assert.strictEqual(restored.school.ks_nama, 'KEPALA AMBULU 01');
  assert.strictEqual(restored.summary.grandTotal, ambBundle.summary.grandTotal);
  // Even custom changed access code transferred cleanly to Device B!
  assert.strictEqual(StoreB.verifyLogin('', 'AMBULU-BARU99').key, amb01Meta.key);
  console.log('[PASS] Browser reconciler (selisih=0) + Cross-device localStorage backup/restore verified');

  // 4. Test Print Format 1-8 & Kartu Barang rendering across populated & fresh SDN
  const PrintB = envB.ctx.PrintTemplates;
  for (const bToCheck of [sbjBundle, restored]) {
    for (const fid of ['format1', 'format2', 'format3', 'format4', 'format5', 'format6', 'format7', 'format8b', 'format8t', 'kartu_barang']) {
      const res = PrintB.render(fid, bToCheck, { f1Mode: 'summary', itemKey: 'ALL', docKey: 'ALL', paperSize: 'F4' });
      assert.ok(res.html.includes('PEMERINTAH KABUPATEN JEMBER'), `Missing Kop in ${fid}`);
      assert.ok(!res.html.includes('undefined') && !res.html.includes('NaN'), `NaN/undefined found in ${fid}`);
    }
  }
  console.log('[PASS] Print Format 1-8 & Kartu Barang verified for SDN SUMBEREJO 04 and newly reconciled SDN AMBULU 01');

  // 5. Verify HTTP server serves login/workspace + health endpoint cleanly
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port;
    const get = (p) => new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port, path: p }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
    const h = JSON.parse((await get('/api/health')).body.toString('utf8'));
    assert.strictEqual(h.ok, true);
    for (const u of ['/', '/css/app.css', '/vendor/xlsx.full.min.js', '/data/ambulu_bundle.js', '/js/ambulu-store.js', '/js/reconciler-browser.js', '/js/print-templates.js', '/js/print-menu.js', '/js/app.js', '/assets/logo-jember.jpg', '/assets/logo-tutwuri.jpg']) {
      const r = await get(u);
      assert.strictEqual(r.status, 200, `Expected 200 for ${u}`);
    }
    console.log('[PASS] HTTP server health and all static assets served with HTTP 200');
  } finally {
    server.close();
  }

  // 6. Verify Dashboard KPIs (including Pemeliharaan, Non Persediaan, Perjalanan Dinas), removal of Unduh Template UI, + 4-sheet Paket round-trip & multiline ARKAS combined CSV
  const htmlRaw = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.ok(!htmlRaw.includes('Menu Unduh Template Sekolah') && !htmlRaw.includes('id="modalTemplateGuide"'), 'Menu Unduh Template Sekolah should be removed');
  assert.ok(htmlRaw.includes('id="dashCrossCheck"') && htmlRaw.includes('id="inpBhp"') && htmlRaw.includes('id="inpBhm"'));
  for (const kpiId of ['kpiGrand', 'kpiPers', 'kpiJasa', 'kpiModal', 'kpiPemeliharaan', 'kpiNonPers', 'kpiPerjalanan']) {
    assert.ok(htmlRaw.includes(`id="${kpiId}"`), `Missing Dashboard KPI element ${kpiId}`);
  }

  const capturedFiles = new Map();
  const realWriteFile = envB.ctx.XLSX.writeFile;
  envB.ctx.XLSX.writeFile = (wb, fname) => {
    const outArr = envB.ctx.XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    capturedFiles.set(fname, new Uint8Array(outArr));
  };

  for (const kind of ['rkas', 'bku', 'bhp', 'bhm', 'paket']) {
    const fname = envB.ctx.BrowserReconciler.downloadTemplateXlsx(kind, restored.school);
    assert.ok(capturedFiles.has(fname), `Expected downloaded template ${fname}`);
  }
  envB.ctx.XLSX.writeFile = realWriteFile;

  // Round-trip Paket 4-sheet template back through parsers + reconciler
  const paketBytes = [...capturedFiles.entries()].find(([k]) => k.includes('PAKET'))[1];
  const paketAb = paketBytes.buffer.slice(paketBytes.byteOffset, paketBytes.byteOffset + paketBytes.byteLength);
  const parsedPaket = envB.ctx.BrowserReconciler.parseBkuBuffer(paketAb, 'TEMPLATE_PAKET_4.xlsx', StoreB.getRefs());
  assert.strictEqual(parsedPaket.bkuRows.filter((r) => !r.is_ignored).length, 3);
  assert.strictEqual(parsedPaket.bhpItems.length, 2);
  assert.strictEqual(parsedPaket.bhmItems.length, 1);
  assert.strictEqual(parsedPaket.rkasItems.length, 3);

  const tmpTplSchool = StoreB.loadBundle(roster.find((r) => r.nama_lembaga === 'SDN AMBULU 02').key);
  tmpTplSchool.bku = parsedPaket.bkuRows;
  tmpTplSchool.bhp = parsedPaket.bhpItems;
  tmpTplSchool.bhm = parsedPaket.bhmItems;
  tmpTplSchool.rkas = parsedPaket.rkasItems;
  const reconciledTpl = envB.ctx.BrowserReconciler.runAutoReconcile(tmpTplSchool, StoreB.getRefs(), {
    keepExistingPersediaan: false
  });
  assert.strictEqual(reconciledTpl.persediaan[0].vol, 6);
  assert.strictEqual(reconciledTpl.persediaan[0].toko, 'ALHIKAM');
  assert.strictEqual(reconciledTpl.persediaan[0].pemilik_toko, 'Ahmad Fajar');
  assert.strictEqual(reconciledTpl.persediaan[0].tgl_nota, '2026-07-14');
  assert.strictEqual(reconciledTpl.persediaan[0].tgl_kwitansi, '2026-08-13');
  assert.strictEqual(reconciledTpl.modal[0].merk, 'Casio CTK-700');
  assert.strictEqual(reconciledTpl.modal[0].no_seri.startsWith('CTK700-'), true);

  // Also check multiline kode rekening + BHP Bulanan 9-col + RKAS combined CSV
  const arkCsv = [
    'B U K U   K A S   U M U M,,,,,,,',
    'TANGGAL,KODE KEGIATAN,"KODE\nREKENING",NO. BUKTI,URAIAN,PENERIMAAN,PENGELUARAN,SALDO',
    '13-08-2026,06.07.01.,"5.1.02.02.01.00\n61",BPU194,Belanja Tagihan Listrik Prabayar,0,103.000,1000000',
    '13-08-2026,07.05.01.,"5.1.02.01.01.00\n27",BPU196,Materai 10.000-Materai 10.000,0,300.000,700000',
    'REKAPITULASI REALISASI BELANJA DANA BOSP ( BARANG HABIS PAKAI ),,,,,,,,',
    'Tanggal,Kode Kegiatan,Kode Rekening,No. Bukti,ID Barang,Uraian,Jumlah Barang,Harga Satuan,Realisasi',
    '13-08-2026,07.05.01.,5.1.02.01.01.0027,BPU196,ID1,Materai 10.000-Materai 10.000,25,12.000,300.000',
    'KERTAS KERJA RENCANA KEGIATAN DAN ANGGARAN SEKOLAH (RKAS) PER TRIWULAN,,,,,,,,,,,',
    '4.,"5.1.02.01.01.\n0027",07.05.01.,Materai 10.000-Materai 10.000,54,buah,12000,648.000,0,0,300.000,0'
  ].join('\n');
  const csvBuf = Buffer.from(arkCsv, 'utf8');
  const parsedCombined = envB.ctx.BrowserReconciler.parseBkuBuffer(
    csvBuf.buffer.slice(csvBuf.byteOffset, csvBuf.byteOffset + csvBuf.byteLength),
    'arkas_gabungan.csv',
    StoreB.getRefs()
  );
  assert.strictEqual(parsedCombined.bkuRows[0].kode_rekening, '5.1.02.02.01.0061');
  assert.strictEqual(parsedCombined.bkuRows[1].kode_rekening, '5.1.02.01.01.0027');
  assert.strictEqual(parsedCombined.bhpItems.length, 1);
  assert.strictEqual(parsedCombined.bhpItems[0].vol, 25);
  assert.strictEqual(parsedCombined.rkasItems[0].kode_rekening, '5.1.02.01.01.0027');
  console.log('[PASS] 5 Template .xlsx generators + 4-sheet Paket round-trip + ARKAS multiline verified');

  // 7. Test REAL 4-file pipeline (RKAS + BKU + BHP per-BPU + BHM) from uploaded SDN SABRANG 01 files
  const UPLOAD_DIR = 'C:/Users/freza/.gemini/antigravity/brain/4caca7b3-58ef-4154-9c40-ae666a99f0f7/.user_uploaded';
  const toAb = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const fRkas = fs.readFileSync(`${UPLOAD_DIR}/media_1796224573059_94ddf83f.xlsx`);
  const fBku = fs.readFileSync(`${UPLOAD_DIR}/media_1796224303120_a3cbe646.xlsx`);
  const fBhp = fs.readFileSync(`${UPLOAD_DIR}/media_1796224303121_c9c94aa6.xlsx`);
  const fBhm = fs.readFileSync(`${UPLOAD_DIR}/media_1796224303121_1cd161e1.xlsx`);

  const pRkas4 = envB.ctx.BrowserReconciler.parseRkasBuffer(toAb(fRkas), 'rkas.xlsx');
  const pBku4 = envB.ctx.BrowserReconciler.parseBkuBuffer(toAb(fBku), 'bku.xlsx', StoreB.getRefs());
  const pBhp4 = envB.ctx.BrowserReconciler.parseBhpBuffer(toAb(fBhp), 'bhp.xlsx', StoreB.getRefs());
  const pBhm4 = envB.ctx.BrowserReconciler.parseBhmBuffer(toAb(fBhm), 'bhm.xlsx', StoreB.getRefs());

  let sab4 = StoreB.loadBundle(roster.find((r) => r.nama_lembaga === 'SDN SABRANG 02').key);
  sab4.rkas = pRkas4.rkasItems;
  sab4.bku = pBku4.bkuRows;
  sab4.bhp = pBhp4.bhpItems;
  sab4.bhm = pBhm4.bhmItems;
  sab4 = envB.ctx.BrowserReconciler.runAutoReconcile(sab4, StoreB.getRefs(), { keepExistingPersediaan: false });
  const sab4Sum = StoreB.computeSummary(sab4);
  assert.strictEqual(sab4Sum.persTotal, 3736800);
  assert.strictEqual(sab4Sum.jasaTotal, 5210000);
  assert.strictEqual(sab4Sum.modalTotal, 0);
  assert.strictEqual(sab4Sum.selisih, 0);
  assert.strictEqual(sab4.persediaan[0].toko, 'ALHIKAM');
  console.log(`[PASS] Real 4-file workflow (RKAS+BKU+BHP+BHM) reconciled cleanly: Pers=${sab4Sum.persTotal}, Jasa=${sab4Sum.jasaTotal}, Modal=${sab4Sum.modalTotal}, Selisih=0`);

  // 8. Verify SBJ04 seed pemilik_toko + 2-date BHP PER-BPU parser (Tgl Kwitansi, Tgl Nota, Nama Toko, Pemilik Toko) & Format 2 signature
  assert.strictEqual(sbjBundle.persediaan[0].toko, 'TUGU PLURU');
  assert.strictEqual(sbjBundle.persediaan[0].pemilik_toko, 'Eko Santoso');
  assert.strictEqual(sbjBundle.persediaan[0].tgl_nota, '2026-07-14');
  assert.strictEqual(sbjBundle.persediaan[0].tgl_kwitansi, '2026-08-13');

  const f2Out = PrintB.render('format2', sbjBundle, { docKey: 'ALL', paperSize: 'F4' });
  assert.ok(f2Out.html.includes('TUGU PLURU') && f2Out.html.includes('Eko Santoso'), 'Format 2 BAST must include Nama Toko and Pemilik Toko');

  const bhp2DateCsv = [
    'REKAPITULASI REALISASI BELANJA DANA BOSP ( BARANG HABIS PAKAI ) - PER BPU,,,,,,,,,,,,',
    'Tanggal KWITANSI ,TANGGAL NOTA,"Kode\nKegiatan",Kode Rekening,"No.\nBukti",ID Barang,Uraian,"Jumlah\nBarang","Harga\nSatuan",Realisasi,Nama Toko,Pemilik Toko,"Tanda Tangan"',
    '2026-08-13,2026-07-14,07.05.01.,5.1.02.01.01.0027,BPU196,ID1,Materai 10.000-Materai 10.000,25,12000,300000,TUGU PLURU,Eko Santoso,( Eko Santoso )',
    '2026-08-15,,05.08.01.,5.1.02.01.01.0001,BPU257,ID2,BAHAN SEMEN-SEMEN (PC) (40kG),22,55000,1210000,TB GEMULING JAYA,,( Evi Fadila )',
    'TABEL TOKO DAN PEMILIK TOKO - BELANJA BHP,,,,,,',
    'No,Nama Toko,Pemilik Toko,Jenis Belanja,Jumlah BPU,Total Belanja (Rp),Warna',
    '9,TB GEMULING JAYA,Evi Fadila,Bahan bangunan,4,5810000,'
  ].join('\n');
  const bhp2Buf = Buffer.from(bhp2DateCsv, 'utf8');
  const pBhp2 = envB.ctx.BrowserReconciler.parseBhpBuffer(toAb(bhp2Buf), 'bhp_sbj04.csv', StoreB.getRefs());
  assert.strictEqual(pBhp2.bhpItems.length, 2);
  assert.strictEqual(pBhp2.bhpItems[0].tgl_kwitansi, '2026-08-13');
  assert.strictEqual(pBhp2.bhpItems[0].tgl_nota, '2026-07-14');
  assert.strictEqual(pBhp2.bhpItems[0].toko, 'TUGU PLURU');
  assert.strictEqual(pBhp2.bhpItems[0].pemilik_toko, 'Eko Santoso');
  assert.strictEqual(pBhp2.bhpItems[1].tgl_nota, '2026-08-15'); // blank tgl_nota falls back cleanly to tgl_kwitansi
  assert.strictEqual(pBhp2.bhpItems[1].pemilik_toko, 'Evi Fadila'); // resolved from TABEL TOKO!
  console.log('[PASS] Persediaan Tanggal Kwitansi + Tanggal Nota + Toko + Pemilik Toko + Format 2 signature verified');

  // 9. Verify Penerima Master List in Identitas + Persediaan Dropdown & SPB Print + Backup Preservation
  assert.ok(htmlRaw.includes('id="tbodyPenerimaMaster"') && htmlRaw.includes('id="bulkPenerimaSelect"'));
  assert.ok(htmlRaw.includes('id="cardPemeliharaan"') && htmlRaw.includes('id="cardNonPersediaan"') && htmlRaw.includes('id="cardPerjalananDinas"'));
  let sbjWithPenerima = StoreB.loadBundle(sbjMeta.key);
  sbjWithPenerima.penerima_list.push({ nama: 'Budi Santoso, S.Pd', nip: '199001012020121001', jabatan: 'Guru PJOK' });
  sbjWithPenerima.persediaan[0] = {
    ...sbjWithPenerima.persediaan[0],
    penerima: 'Budi Santoso, S.Pd',
    nip_penerima: '199001012020121001',
    jabatan_penerima: 'Guru PJOK'
  };
  sbjWithPenerima = StoreB.saveBundle(sbjMeta.key, sbjWithPenerima);
  const spbRendered = PrintB.render('format5', sbjWithPenerima, { docKey: 'ALL', paperSize: 'F4' });
  assert.ok(spbRendered.html.includes('Budi Santoso, S.Pd') && spbRendered.html.includes('199001012020121001'));

  const sbjBackupJson = JSON.stringify(StoreB.buildBackupPayload(sbjMeta.key));
  const envC = loadBrowserEnv();
  const restoredWithPen = envC.ctx.AmbuluStore.restoreBackupText(sbjMeta.key, sbjBackupJson);
  assert.ok(restoredWithPen.penerima_list.some((p) => p.nama === 'Budi Santoso, S.Pd' && p.jabatan === 'Guru PJOK'));
  console.log('[PASS] Master Penerima editor, Format 5 SPB receiver info, and backup/restore verified');

  // 10. Verify Pemeliharaan (5.1.02.03), Pakai Habis Non Persediaan (0052), Perjalanan Dinas (5.1.02.04) + Official Excel Template Export
  const opsCsv = [
    'B U K U   K A S   U M U M,,,,,,,',
    'TANGGAL,KODE KEGIATAN,KODE REKENING,NO. BUKTI,URAIAN,PENERIMAAN,PENGELUARAN,SALDO',
    '10-08-2026,07.05.01.,5.1.02.01.01.0024,BPU01,Kertas HVS A4 70gr,0,120000,9000000',
    '12-08-2026,06.07.01.,5.1.02.02.01.0061,BPU02,Tagihan Listrik Bulan Agustus,0,250000,8750000',
    '14-08-2026,05.08.01.,5.1.02.03.03.0010,BPU03,Pemeliharaan Pengecatan Ruang Kelas,0,1500000,7250000',
    '15-08-2026,03.03.01.,5.1.02.01.01.0052,BPU04,Konsumsi Rapat Wali Murid,0,450000,6800000',
    '18-08-2026,06.05.01.,5.1.02.04.01.0001,BPU05,Transportasi Rakor BOS Kabupaten,0,300000,6500000',
    '20-08-2026,05.02.01.,5.2.02.10.01.0002,BPU06,Printer Epson L3210,0,2400000,4100000'
  ].join('\n');
  const opsBuf = Buffer.from(opsCsv, 'utf8');
  const pOps = envC.ctx.BrowserReconciler.parseBkuBuffer(toAb(opsBuf), 'ops.csv', envC.ctx.AmbuluStore.getRefs());
  let opsBundle = envC.ctx.AmbuluStore.loadBundle(amb01Meta.key);
  opsBundle.school.npsn = '20523901';
  opsBundle.school.ks_nama = 'KEPALA UJI';
  opsBundle.bku = pOps.bkuRows;
  opsBundle = envC.ctx.BrowserReconciler.runAutoReconcile(opsBundle, envC.ctx.AmbuluStore.getRefs(), { keepExistingPersediaan: false });
  opsBundle.pakai_habis_non_persediaan[0].keterangan = '30 Wali Murid';
  opsBundle = envC.ctx.AmbuluStore.saveBundle(amb01Meta.key, opsBundle);
  assert.strictEqual(opsBundle.summary.selisih, 0);
  assert.strictEqual(opsBundle.summary.pemeliharaanTotal, 1500000);
  assert.strictEqual(opsBundle.summary.nonPersTotal, 450000);
  assert.strictEqual(opsBundle.summary.perjalananTotal, 300000);

  const fallbackNm = path.resolve(ROOT, '../rekon-bosp-otomatis/node_modules');
  if (!module.paths.includes(fallbackNm) && fs.existsSync(fallbackNm)) module.paths.push(fallbackNm);
  const exporter = require('../lib/excel-exporter');
  const emptyOpsPayload = exporter.buildExportPayload(sbjWithPenerima);
  assert.strictEqual(emptyOpsPayload.pemeliharaanRows.length, 0);
  assert.strictEqual(emptyOpsPayload.nonPersRows.length, 0);
  assert.strictEqual(emptyOpsPayload.perjalananRows.length, 0);
  assert.strictEqual(emptyOpsPayload.persRows[0].nip_penerima, '199001012020121001');

  const fullOpsPayload = exporter.buildExportPayload(opsBundle);
  assert.strictEqual(fullOpsPayload.pemeliharaanRows.length, 1);
  assert.strictEqual(fullOpsPayload.nonPersRows.length, 1);
  assert.strictEqual(fullOpsPayload.perjalananRows.length, 1);

  const srv2 = createServer();
  await new Promise((r) => srv2.listen(0, '127.0.0.1', r));
  try {
    const port2 = srv2.address().port;
    const reqHttp = (method, reqPath, bodyObj) => new Promise((resolve, reject) => {
      const body = bodyObj ? JSON.stringify(bodyObj) : null;
      const req = http.request({
        hostname: '127.0.0.1',
        port: port2,
        path: reqPath,
        method,
        agent: false,
        headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      if (body) req.write(body);
      req.end();
    });

    const badDl = await reqHttp('GET', '/api/exports/..%2Fserver.js');
    assert.ok(badDl.status === 400 || badDl.status === 404);
    const h2Raw = await reqHttp('GET', '/api/health');
    assert.ok(String(h2Raw.headers['cache-control'] || '').includes('no-store'), 'API responses should disable caching');
    const h2 = JSON.parse(h2Raw.buf.toString('utf8'));
    assert.ok(h2.version, 'Health endpoint should expose version');
    const rootPage = await reqHttp('GET', '/');
    assert.strictEqual(rootPage.status, 200);
    assert.ok(String(rootPage.headers['cache-control'] || '').includes('no-store'), 'Static files should disable caching after update');
    const updRes = await reqHttp('GET', '/api/update-status');
    assert.strictEqual(updRes.status, 200);
    const updJson = JSON.parse(updRes.buf.toString('utf8'));
    assert.strictEqual(updJson.ok, true);
    assert.strictEqual(updJson.configured, true);
    assert.strictEqual(updJson.hasUpdate, false);

    const offRes = await reqHttp('POST', '/api/apply-update-offline', { base64: 'notazip' });
    assert.strictEqual(offRes.status, 400);

    const htmlUpdated = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
    for (const idAttr of ['data-tab="update"', 'id="tab-update"', 'id="badgeUpdate"', 'id="btnUpdateCheckNow"', 'id="btnUpdateApplyOnline"', 'id="inpOfflineUpdateZip"', 'id="inpLogoDinas"', 'id="inpLogoLembaga"', 'id="inpTtdKs"', 'id="inpTtdBendahara"', 'id="inpTtdPengurus"', 'id="btnPrintPers"', 'id="btnPrintJasa"', 'data-print-format="rekap_kib_b_kap"', 'data-print-format="rekap_kib_e_nonkap"', 'id="btnToggleSidebar"', 'id="sidebarMenuSearch"', 'id="sideSchoolAvatar"', 'id="btnStageThp1"', 'id="btnStageThp2"', 'id="stageStatusBanner"']) {
      assert.ok(htmlUpdated.includes(idAttr), `Missing Update UI element ${idAttr}`);
    }
    // Verify multi-stage (Tahap 1 & Create Tahap 2) isolation & backup/restore
    const t1Before = StoreA.loadBundle(sbjMeta.key, 'THP1');
    const t1Total = t1Before.summary.grandTotal;
    assert.strictEqual(StoreA.hasStage(sbjMeta.key, 'THP2'), false);
    const t2Created = StoreA.createStage(sbjMeta.key, 'THP2');
    assert.strictEqual(t2Created.stage, 'THP2');
    assert.strictEqual(t2Created.school.nama_lembaga, t1Before.school.nama_lembaga);
    assert.strictEqual(t2Created.summary.grandTotal, 0);
    t2Created.jasa = [{ id: 1, kode_rekening: '5.1.02.02.01.0061', tgl: '2026-08-10', no_bukti: 'BPU200', uraian: 'Internet Tahap 2', vol: 1, satuan: 'bulan', harga_satuan: 350000 }];
    StoreA.saveBundle(sbjMeta.key, t2Created, false, 'THP2');
    const t1After = StoreA.loadBundle(sbjMeta.key, 'THP1');
    assert.strictEqual(t1After.summary.grandTotal, t1Total, 'Tahap 1 data must remain untouched when Tahap 2 is edited');
    const multiBackup = JSON.stringify(StoreA.buildBackupPayload(sbjMeta.key));
    assert.ok(JSON.parse(multiBackup).stages.THP1 && JSON.parse(multiBackup).stages.THP2, 'Backup should contain both THP1 and THP2');
    StoreA.restoreBackupText(sbjMeta.key, multiBackup);
    assert.strictEqual(StoreA.loadBundle(sbjMeta.key, 'THP2').summary.grandTotal, 350000);
    assert.strictEqual(StoreA.loadBundle(sbjMeta.key, 'THP1').summary.grandTotal, t1Total);
    const cssUpdated = fs.readFileSync(path.join(ROOT, 'public/css/app.css'), 'utf8');
    assert.ok(cssUpdated.includes('#4C1D3D') && cssUpdated.includes('#FFBB94') && cssUpdated.includes('sidebar-collapsed'), 'Missing Plum-Rose-Peach theme or collapsible sidebar CSS');
    for (const fid of ['rekap_persediaan', 'rekap_jasa', 'rekap_pemeliharaan', 'rekap_kib_b_kap', 'rekap_kib_b_nonkap', 'rekap_kib_e_kap', 'rekap_kib_e_nonkap']) {
      const outR = PrintB.render(fid, sbjBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'landscape' });
      assert.ok(outR.html.includes('RINCIAN BEBAN'), `Missing title in ${fid}`);
      assert.ok(outR.html.includes('1 &amp; 2 (Januari-Desember)'), `Missing dynamic SEMUA tahap in ${fid}`);
      assert.ok(outR.html.includes('Bendahara BOS,'), `Missing signature in ${fid}`);
      assert.ok(!outR.html.includes('undefined') && !outR.html.includes('NaN'), `NaN/undefined in ${fid}`);
    }
    const pemBundle = {
      ...sbjBundle,
      pemeliharaan: [{
        id: 1, tgl: '2026-08-15', kode_kegiatan: '05.08.01', kode_rekening: '5.1.02.03.02.0117',
        no_bukti: 'BPU77', uraian: 'Pemeliharaan Komputer Lab', vol: 2, satuan: 'unit', harga_satuan: 350000, jumlah_nota: 700000
      }]
    };
    const pemRender = PrintB.render('rekap_pemeliharaan', pemBundle, { periodKey: 'THP_2', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(pemRender.html.includes('RINCIAN BEBAN PEMELIHARAAN DARI DANA BOS'), 'Pemeliharaan title mismatch');
    assert.ok(pemRender.html.includes('Diluar Beban Pemeliharaan') && pemRender.html.includes('BPU77/05.08.01./THP II/2026'), 'Pemeliharaan columns/kwitansi mismatch');
    const covRender = PrintB.render('cover_rekon', sbjBundle, { periodKey: 'THP_1', paperSize: 'F4', orientation: 'portrait' });
    assert.ok(covRender.html.includes('ASET DARI DANA BOS') && covRender.html.includes('SDN SUMBEREJO 04') && covRender.html.includes('SEMESTER KE 1 :') && covRender.html.includes('cover-sheet-f4'));
    const verRender = PrintB.render('lembar_verifikasi', sbjBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'portrait' });
    assert.ok(verRender.html.includes('LEMBAR VERIFIKASI') && verRender.html.includes('#9999ff') && verRender.html.includes('#ffc000') && verRender.html.includes('#d6dce4'));
    const barjasRender = PrintB.render('rekap_barjas', sbjBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(barjasRender.html.includes('REKAPITULASI KLASIFIKASI BELANJA BARANG DAN JASA BOS') && barjasRender.html.includes('#bdd7ee') && barjasRender.html.includes('#fff2cc'));
    const modRender = PrintB.render('rekap_modal', sbjBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(modRender.html.includes('REKAPITULASI RINCIAN BELANJA MODAL BOS') && modRender.html.includes('#bdd7ee') && modRender.html.includes('#d9d9d9'));
    const pemakaiBundle = {
      ...sbjWithPenerima,
      penerima_list: [{ nama: sbjWithPenerima.persediaan[0].penerima, nip: '19900101', jabatan: 'Guru', ttd_dataurl: 'data:image/png;base64,TTDPEMAKAI=' }]
    };
    const f3Pemakai = PrintB.render('format3', pemakaiBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'portrait' });
    assert.ok(f3Pemakai.html.includes('data:image/png;base64,TTDPEMAKAI='), 'Format 3 should render Pemakai Barang TTD');
    const thp1Pers = PrintB.render('rekap_persediaan', sbjBundle, { periodKey: 'THP_1', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(thp1Pers.html.includes('1 (Januari-Juni)'), 'THP_1 should show Tahap 1');
    assert.ok(thp1Pers.html.includes('30 Juni 2026'), 'THP_1 stock date should be 30 Juni 2026');
    const febJasa = PrintB.render('rekap_jasa', sbjBundle, { periodKey: '02', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(febJasa.html.includes('1 (Januari-Juni) — Bulan Februari'), 'Month 02 should show Tahap 1 + Bulan Februari');
    const oktKib = PrintB.render('rekap_kib_b_kap', sbjBundle, { periodKey: '10', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(oktKib.html.includes('2 (Juli-Desember) — Bulan Oktober'), 'Month 10 should show Tahap 2 + Bulan Oktober');
    const sampleKwBundle = {
      ...sbjBundle,
      persediaan: [{
        id: 1, no_urut: 1, tgl_kwitansi: '2026-08-13', tgl_nota: '2026-08-13',
        kode_kegiatan: '07.05.01', kode_rekening: '5.1.02.01.01.0027',
        no_bukti: 'BPU196', uraian: 'Materai 10.000', vol: 5, satuan: 'buah', harga_satuan: 12000
      }]
    };
    const kwRender = PrintB.render('rekap_persediaan', sampleKwBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(kwRender.html.includes('13/08/2026'), 'Persediaan date should be DD/MM/YYYY');
    assert.ok(kwRender.html.includes('BPU196/07.05.01./THP II/2026'), 'Persediaan No. Bukti Kwitansi should use full format');
    const kibKetBundle = {
      ...sbjBundle,
      modal: [
        { id: 1, target_sheet: 'KIB B KAPITALISASI', tgl: '2026-03-15', no_bukti: 'BPU16', kode_kegiatan: '05.08.01', kode_rekening: '5.2.02.05.02.0001', uraian: 'Meja Siswa', vol: 1, harga_satuan: 500000, jumlah_nota: 1000000 },
        { id: 2, target_sheet: 'KIB B KAPITALISASI', tgl: '2026-03-15', no_bukti: 'BPU16', kode_kegiatan: '05.08.01', kode_rekening: '5.2.02.05.02.0001', uraian: 'Meja Siswa', vol: 1, harga_satuan: 500000, jumlah_nota: null }
      ]
    };
    const kibKetRender = PrintB.render('rekap_kib_b_kap', kibKetBundle, { periodKey: 'SEMUA', paperSize: 'F4', orientation: 'landscape' });
    assert.ok(kibKetRender.html.includes('>Kwitansi<') && kibKetRender.html.includes('>Nota<'), 'KIB B should render Kwitansi on 1st row and Nota on 2nd row of same BPU');
    const customLogoBundle = {
      ...sbjWithPenerima,
      school: {
        ...sbjWithPenerima.school,
        logo_dinas_dataurl: 'data:image/png;base64,iVBORw0KGgo=',
        logo_lembaga_dataurl: 'data:image/png;base64,iVBORw0KGgo2=',
        ttd_ks_dataurl: 'data:image/png;base64,TTDKS123=',
        ttd_bendahara_dataurl: 'data:image/png;base64,TTDBND123=',
        ttd_pengurus_dataurl: 'data:image/png;base64,TTDPNG123='
      }
    };
    const f7Custom = PrintB.render('format7', customLogoBundle, { paperSize: 'F4' });
    assert.ok(f7Custom.html.includes('data:image/png;base64,iVBORw0KGgo='));
    assert.ok(f7Custom.html.includes('data:image/png;base64,iVBORw0KGgo2='));
    assert.ok(f7Custom.html.includes('data:image/png;base64,TTDKS123='));
    assert.ok(f7Custom.html.includes('data:image/png;base64,TTDBND123='));
    assert.ok(f7Custom.html.includes('data:image/png;base64,TTDPNG123='));
    assert.ok(f7Custom.html.includes('sig-grid two') && f7Custom.html.includes('Yang Diperiksa<br>Pengurus Barang'));
    const liteUpd = require('../lib/lite-updater');
    assert.strictEqual(liteUpd.resolveFeedUrl({ updateConfig: { githubOwner: 'GANTI_USERNAME_GITHUB', githubRepo: 'x' } }), '');
    assert.strictEqual(
      liteUpd.resolveFeedUrl({ updateConfig: { githubOwner: 'titinrusmawati32-byte', githubRepo: 'rknhebatambulu' } }),
      'https://github.com/titinrusmawati32-byte/rknhebatambulu/releases/latest/download/latest-lite.json'
    );
    assert.ok(liteUpd.compareSemver('1.0.1', '1.0.0') > 0);
    assert.strictEqual(liteUpd.compareSemver('1.0.0', '1.0.0'), 0);
    assert.throws(() => liteUpd.applyOfflineZipBuffer(Buffer.from('invalid'), ROOT, ''), /ZIP/i);

    if (process.platform === 'win32') {
      const os = require('node:os');
      const { execFileSync } = require('node:child_process');
      const e2eRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rekon_upd_e2e_'));
      const srcDir = path.join(e2eRoot, 'src');
      const dstAppDir = path.join(e2eRoot, 'install', 'app');
      const zipFile = path.join(e2eRoot, 'patch.zip');
      const updLog = path.join(e2eRoot, 'update.log');
      try {
        fs.mkdirSync(path.join(srcDir, 'public'), { recursive: true });
        fs.mkdirSync(path.join(dstAppDir, 'public'), { recursive: true });
        fs.writeFileSync(path.join(dstAppDir, 'package.json'), JSON.stringify({ version: '1.0.1' }));
        fs.writeFileSync(path.join(srcDir, 'package.json'), JSON.stringify({ version: '9.9.9' }));
        fs.writeFileSync(path.join(srcDir, 'server.js'), '// updated');
        fs.writeFileSync(path.join(srcDir, 'public', 'index.html'), '<html>v9.9.9</html>');
        // Ensure ZIP > 1024 bytes using incompressible random bytes
        fs.writeFileSync(path.join(srcDir, 'public', 'pad.bin'), require('node:crypto').randomBytes(4096));
        const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        execFileSync(psExe, [
          '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
          `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${srcDir.replace(/'/g, "''")}', '${zipFile.replace(/'/g, "''")}')`
        ], { windowsHide: true });
        const zipBuf = fs.readFileSync(zipFile);
        const infoUpd = liteUpd.spawnZipApplyScript(zipBuf, dstAppDir, '', {
          logPath: updLog,
          oldNodePid: 0,
          port: 0
        });
        let applied = false;
        for (let t = 0; t < 40; t++) {
          await new Promise((r) => setTimeout(r, 250));
          try {
            const cur = JSON.parse(fs.readFileSync(path.join(dstAppDir, 'package.json'), 'utf8'));
            if (cur.version === '9.9.9' && !fs.existsSync(infoUpd.zipPath)) {
              applied = true;
              break;
            }
          } catch {}
        }
        assert.ok(applied, `Detached PowerShell updater should extract ZIP & update app/package.json (log: ${fs.existsSync(updLog) ? fs.readFileSync(updLog, 'utf8') : 'missing'})`);
      } finally {
        fs.rmSync(e2eRoot, { recursive: true, force: true });
      }
    }

    const exporterMod = require('../lib/excel-exporter');
    const expPayloadCheck = exporterMod.buildExportPayload({
      ...opsBundle,
      persediaan: [
        { id: 1, no_urut: 1, tgl_kwitansi: '2026-08-13', tgl_nota: '2026-08-13', kode_kegiatan: '07.05.01', kode_rekening: '5.1.02.01.01.0027', no_bukti: 'BPU196', uraian: 'Materai 10000', vol: 5, satuan: 'buah', harga_satuan: 12000, keterangan: 'Ket Pers Test' }
      ],
      modal: [
        { id: 1, target_sheet: 'KIB B KAPITALISASI', tgl: '2026-08-14', kode_kegiatan: '05.08.01', kode_rekening: '5.2.02.05.02.0001', no_bukti: 'BPU200', uraian: 'Meja Siswa', vol: 1, harga_satuan: 1200000, jumlah_nota: 2400000, keterangan: 'BPU200 (2 unit, unit ke-1)', jenis: 'Meja Kerja Kayu', kode_aset: '1.3.2.05.02.01.002' },
        { id: 2, target_sheet: 'KIB B KAPITALISASI', tgl: '2026-08-14', kode_kegiatan: '05.08.01', kode_rekening: '5.2.02.05.02.0001', no_bukti: 'BPU200', uraian: 'Meja Siswa', vol: 1, harga_satuan: 1200000, jumlah_nota: null, keterangan: 'BPU200 (2 unit, unit ke-2)', jenis: 'Meja Kerja Kayu', kode_aset: '1.3.2.05.02.01.002' }
      ]
    });
    assert.strictEqual(expPayloadCheck.persRows[0].no_bukti, 'BPU196/07.05.01./THP II/2026');
    assert.strictEqual(expPayloadCheck.persRows[0].keterangan, 'Ket Pers Test');
    assert.strictEqual(expPayloadCheck.kib['KIB B KAPITALISASI'][0].no_bukti, 'BPU200/05.08.01./THP II/2026');
    assert.strictEqual(expPayloadCheck.kib['KIB B KAPITALISASI'][0].keterangan, 'Kwitansi');
    assert.strictEqual(expPayloadCheck.kib['KIB B KAPITALISASI'][1].keterangan, 'Nota');

    if (h2.excelCom) {
      const expRes = await reqHttp('POST', '/api/export-template', opsBundle);
      assert.strictEqual(expRes.status, 200, expRes.buf.toString('utf8'));
      const expJson = JSON.parse(expRes.buf.toString('utf8'));
      assert.strictEqual(expJson.verification.errorCount, 0);
      assert.strictEqual(expJson.verification.totals.pemeliharaan, 1500000);
      assert.strictEqual(expJson.verification.totals.nonPersediaan, 450000);
      assert.strictEqual(expJson.verification.totals.perjalananDinas, 300000);
      assert.strictEqual(expJson.verification.totals.modal, 2400000);
      const dlRes = await reqHttp('GET', expJson.downloadUrl);
      assert.strictEqual(dlRes.status, 200);
      assert.ok(dlRes.buf.length > 1000000);
      const XLSXNode = require('xlsx');
      const outWb = XLSXNode.readFile(expJson.outXlsx);
      assert.ok(String(outWb.Sheets['KIB B KAPITALISASI']?.J14?.v || '').includes('/THP '), 'KIB B Excel No. Bukti should use long format');
      assert.strictEqual(outWb.Sheets['KIB B KAPITALISASI']?.X14?.v, 'Kwitansi');
      const wsVerif = outWb.Sheets['VERIFIKASI'];
      for (const rVer of [31, 38, 45, 52, 58, 64, 70, 75, 80]) {
        assert.strictEqual(Number(wsVerif?.[`B${rVer}`]?.v || 0), Number(wsVerif?.[`C${rVer}`]?.v || 0), `VERIFIKASI B${rVer} must match C${rVer}`);
        assert.strictEqual(Number(wsVerif?.[`G${rVer}`]?.v || 0), 0, `VERIFIKASI G${rVer} (SELISIH) must be 0`);
      }
      const psExeH = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const { execFileSync: execSyncH } = require('node:child_process');
      const badLinks = execSyncH(psExeH, [
        '-NoProfile', '-Command',
        `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('${expJson.outXlsx.replace(/'/g, "''")}'); $bad=@(); foreach($e in $z.Entries){if($e.FullName -match 'drawing.*\\.rels$'){ $sr=New-Object System.IO.StreamReader($e.Open()); $t=$sr.ReadToEnd(); $sr.Close(); if($t -match "FORM-7'?!|FORM-8'?!|Print_Area|Print_Titles"){ $bad+=$e.FullName } }}; $z.Dispose(); Write-Output ($bad -join ',')`
      ], { encoding: 'utf8', windowsHide: true }).trim();
      assert.strictEqual(badLinks, '', `Exported workbook still has broken drawing links: ${badLinks}`);
      try { fs.unlinkSync(expJson.outXlsx); } catch {}
    }
    if (h2.rekapAsetCom) {
      const rekapMod = require('../lib/rekap-aset-exporter');
      assert.strictEqual(rekapMod.classifyPemeliharaanSheet({ kode_rekening: '5.1.02.03.03.0010' }), 'PEMELIHARAAN GEDUNG');
      assert.strictEqual(rekapMod.classifyPemeliharaanSheet({ kode_rekening: '5.1.02.03.02.0117' }), 'PEMELIHARAAN MESIN');
      const rekapRes = await reqHttp('POST', '/api/export-rekap-aset', opsBundle);
      assert.strictEqual(rekapRes.status, 200, rekapRes.buf.toString('utf8'));
      const rekapJson = JSON.parse(rekapRes.buf.toString('utf8'));
      assert.strictEqual(rekapJson.verification.allMatch, true, 'REKAP Verifikasi vs Rincian SUMIFS must all be TRUE');
      assert.strictEqual(rekapJson.verification.sekolah, 'SDN AMBULU 01');
      const rekapDl = await reqHttp('GET', rekapJson.downloadUrl);
      assert.strictEqual(rekapDl.status, 200);
      assert.ok(rekapDl.buf.length > 1000000);
      const psExeVba = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const { execFileSync: execSyncVba } = require('node:child_process');
      const vbaCount = execSyncVba(psExeVba, [
        '-NoProfile', '-Command',
        `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead('${rekapJson.outXlsb.replace(/'/g, "''")}'); $c=@($z.Entries | Where-Object { $_.FullName -match 'vbaProject' }).Count; $z.Dispose(); Write-Output $c`
      ], { encoding: 'utf8', windowsHide: true }).trim();
      assert.strictEqual(vbaCount, '0', 'Exported .xlsb must not contain broken vbaProject.bin');
      try { fs.unlinkSync(rekapJson.outXlsb); } catch {}
    }

    assert.ok(htmlRaw.includes('id="btnExportRekapAset"'), 'Missing Export Rekap Aset button');
    console.log('[PASS] Conditional Pemeliharaan/Non-Persediaan/Perjadin + Official Excel Template COM export & download verified');

    // 11. Test flexible RKAS Triwulan parser (shifted columns, 12-digit rek, semicolon CSV, HTML-table .xls)
    const rkasSemiCsv = Buffer.from([
      'No;Kode Kegiatan;Kode Rekening;Uraian;Volume;Satuan;Harga Satuan;Jumlah',
      '1;03.03.01;5.1.02.01.01.0024;Kertas HVS F4;10;rim;55000;550000',
      '2;05.05.01;510201010027;Materai 10000;5;lembar;12000;60000'
    ].join('\n'), 'utf8');
    const pSemi = envB.ctx.BrowserReconciler.parseRkasBuffer(toAb(rkasSemiCsv), 'rkas_tw.csv');
    assert.strictEqual(pSemi.rkasItems.length, 2);
    assert.strictEqual(pSemi.rkasItems[0].kode_rekening, '5.1.02.01.01.0024');
    assert.strictEqual(pSemi.rkasItems[0].jumlah, 550000);
    assert.strictEqual(pSemi.rkasItems[1].kode_rekening, '5.1.02.01.01.0027');
    assert.strictEqual(pSemi.rkasItems[1].jumlah, 60000);

    const rkasHtmlXls = Buffer.from(
      '<html><body><table><tr><th>No</th><th>Kode Program</th><th>Kode Rekening</th><th>Uraian</th><th>Vol</th><th>Satuan</th><th>Tarif Harga</th><th>Jumlah</th></tr>' +
      '<tr><td>1</td><td>06.07.01</td><td>5.1.02.02.01.0061</td><td>Listrik Prabayar</td><td>6</td><td>bulan</td><td>100000</td><td>600000</td></tr></table></body></html>',
      'utf8'
    );
    const pHtmlXls = envB.ctx.BrowserReconciler.parseRkasBuffer(toAb(rkasHtmlXls), 'rkas_tw.xls');
    assert.strictEqual(pHtmlXls.rkasItems.length, 1);
    assert.strictEqual(pHtmlXls.rkasItems[0].kode_rekening, '5.1.02.02.01.0061');
    assert.strictEqual(pHtmlXls.rkasItems[0].jumlah, 600000);
    for (const id of ['btnClearRkas', 'btnClearBku', 'btnClearBhp', 'btnClearBhm']) {
      assert.ok(htmlRaw.includes(`id="${id}"`), `Missing clear button ${id}`);
    }
    const appJsSrc = fs.readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8');
    new vm.Script(appJsSrc, { filename: 'public/js/app.js' });
    assert.ok(appJsSrc.includes('data-clear-file'), 'Missing per-file clear handler in app.js');
    assert.ok(appJsSrc.includes('kpiPemeliharaan') && appJsSrc.includes('kpiNonPers') && appJsSrc.includes('kpiPerjalanan'), 'Missing Dashboard KPI bindings for Pemeliharaan/Non-Persediaan/Perjadin');
    assert.ok(!appJsSrc.includes('btnOpenTemplateGuide'), 'Removed template guide handler should not remain in app.js');

    const printMenuSrc = fs.readFileSync(path.join(ROOT, 'public/js/print-menu.js'), 'utf8');
    new vm.Script(printMenuSrc, { filename: 'public/js/print-menu.js' });
    const dashIdx = htmlRaw.indexOf('id="tab-dashboard"');
    const topbarIdx = htmlRaw.indexOf('class="topbar');
    const kpiIdx = htmlRaw.indexOf('class="kpi-grid');
    assert.ok(dashIdx > 0 && topbarIdx > dashIdx && kpiIdx > dashIdx, 'Topbar & KPI grid should live inside #tab-dashboard');
    assert.ok(htmlRaw.includes('id="cetakCatTabs"') && htmlRaw.includes('id="cetakQuickJump"'), 'Missing grouped Cetak controls');
    assert.ok(htmlRaw.includes('class="login-shell"') && fs.existsSync(path.join(ROOT, 'public/fonts/PlusJakartaSans-Latin.woff2')), 'Missing Split-Screen Login or offline Plus Jakarta Sans font');
    assert.ok(htmlRaw.includes('assets/logo-app.png') && fs.existsSync(path.join(ROOT, 'public/assets/logo-app.png')), 'Missing custom app logo');
    const fontRes = await reqHttp('GET', '/fonts/PlusJakartaSans-Latin.woff2');
    assert.strictEqual(fontRes.status, 200);
    const logoRes = await reqHttp('GET', '/assets/logo-app.png');
    assert.strictEqual(logoRes.status, 200);
    // Regression: BHP Excel 0.000 number format scaling (PDF-to-Excel Indonesian thousands),
    // multiline Kode Rekening, and same-cell NPSN extraction
    {
      const XLSXNode = require('xlsx');
      const wbBhpScale = XLSXNode.utils.book_new();
      const wsBhpScale = XLSXNode.utils.aoa_to_sheet([
        ['BULAN : OKTOBER TAHUN : 2026\r\nNPSN                             20524147', '', '', '', '', '', '', '', ''],
        ['Sumber Dana : BOSP Kinerja Perubahan', '', '', '', '', '', '', '', ''],
        ['Tanggal', 'Kode Kegiatan', 'Kode Rekening', 'No. Bukti', 'ID Barang', 'Uraian', 'Jumlah', 'Harga Satuan', 'Realisasi'],
        ['01-10-2026', '03.27.02.', '5.1.02.01.01.\n0024', 'BPU138', '1.1.12.01.03.0001.014\n18-1-510201010024', 'TIP EX JOYKO', 12, 5, 60],
        ['01-10-2026', '03.27.02.', '5.1.02.01.01.\n0024', 'BPU138', '1.1.12.01.03.0001.012\n24-1-510201010024', 'PENSIL MEKANIK', 40, 18.6, 744],
        ['02-10-2026', '03.27.02.', '5.1.02.01.01.\n0024', 'BPU139', '1.1.12.01.03.0001.015\n00-1-510201010024', 'FOTO COPY', 830, 400, 332]
      ]);
      wsBhpScale.H4.z = '0.000'; wsBhpScale.I4.z = '0.000';
      wsBhpScale.H5.z = '0.000'; wsBhpScale.I5.z = '0.000';
      wsBhpScale.H6.z = '0'; wsBhpScale.I6.z = '0.000';
      XLSXNode.utils.book_append_sheet(wbBhpScale, wsBhpScale, 'Table 1');
      const bhpScaleBuf = XLSXNode.write(wbBhpScale, { type: 'buffer', bookType: 'xlsx' });
      const pBhpScale = envB.ctx.BrowserReconciler.parseBhpBuffer(toAb(bhpScaleBuf), 'bhp_scale.xlsx', { schools: [] });
      assert.strictEqual(pBhpScale.meta.npsn, '20524147', 'Should extract same-cell NPSN');
      assert.strictEqual(pBhpScale.bhpItems.length, 3);
      assert.strictEqual(pBhpScale.bhpItems[0].kode_rekening, '5.1.02.01.01.0024', 'Multiline kode rekening should be normalized');
      assert.strictEqual(pBhpScale.bhpItems[0].harga_satuan, 5000, '0.000 format 5 should scale to 5000');
      assert.strictEqual(pBhpScale.bhpItems[0].realisasi, 60000, '0.000 format 60 should scale to 60000');
      assert.strictEqual(pBhpScale.bhpItems[1].harga_satuan, 18600, '0.000 format 18.6 should scale to 18600');
      assert.strictEqual(pBhpScale.bhpItems[1].realisasi, 744000, '0.000 format 744 should scale to 744000');
      assert.strictEqual(pBhpScale.bhpItems[2].harga_satuan, 400, '0 format 400 must NOT scale');
      assert.strictEqual(pBhpScale.bhpItems[2].realisasi, 332000, '0.000 format 332 should scale to 332000');

      const recEmptyKobar = envB.ctx.BrowserReconciler.runAutoReconcile({
        school: { npsn: '20524147', tahun: 2026 },
        rkas: [],
        bku: [{ tanggal: '2026-10-01', kode_kegiatan: '03.27.02.', kode_rekening: '5.1.02.01.01.0024', no_bukti: 'BPU138', uraian: 'TIP EX', penerimaan: 0, pengeluaran: 804000, kategori: 'PERSEDIAAN', is_ignored: 0 }],
        bhp: pBhpScale.bhpItems.slice(0, 2),
        bhm: [],
        persediaan: []
      }, { schools: [], kodeRekening: [], kobarLancar: [], kobarTetap: [] }, { keepExistingPersediaan: false });
      assert.strictEqual(recEmptyKobar.persediaan.length, 2, 'Should reconcile cleanly even with empty kobarLancar');
      assert.ok(recEmptyKobar.persediaan[0].kode_barang, 'Fallback kode_barang should be populated');
    }

    console.log('[PASS] Flexible RKAS Triwulan parser, Per-file Clear, Dashboard-only header & Grouped Cetak verified');
  } finally {
    srv2.close();
  }

  console.log('ALL AMBULU TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
