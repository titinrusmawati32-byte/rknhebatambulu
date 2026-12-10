'use strict';

window.PrintTemplates = (function () {
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function num(n, emptyIfZero = false) {
    const v = Number(n) || 0;
    if (emptyIfZero && v === 0) return '';
    return v.toLocaleString('id-ID');
  }

  function terbilang(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    const satuan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
    if (n === 0) return 'Nol';
    function rec(x) {
      if (x < 12) return satuan[x];
      if (x < 20) return rec(x - 10) + ' Belas';
      if (x < 100) return rec(Math.floor(x / 10)) + ' Puluh' + (x % 10 ? ' ' + rec(x % 10) : '');
      if (x < 200) return 'Seratus' + (x % 100 ? ' ' + rec(x % 100) : '');
      if (x < 1000) return rec(Math.floor(x / 100)) + ' Ratus' + (x % 100 ? ' ' + rec(x % 100) : '');
      if (x < 2000) return 'Seribu' + (x % 1000 ? ' ' + rec(x % 1000) : '');
      if (x < 1000000) return rec(Math.floor(x / 1000)) + ' Ribu' + (x % 1000 ? ' ' + rec(x % 1000) : '');
      if (x < 1000000000) return rec(Math.floor(x / 1000000)) + ' Juta' + (x % 1000000 ? ' ' + rec(x % 1000000) : '');
      return rec(Math.floor(x / 1000000000)) + ' Miliar' + (x % 1000000000 ? ' ' + rec(x % 1000000000) : '');
    }
    return rec(n).replace(/\s+/g, ' ').trim();
  }

  function parseIso(iso) {
    const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return { y, mo, d, weekday: dt.getUTCDay(), iso: `${m[1]}-${m[2]}-${m[3]}` };
  }

  function dateSlash(iso) {
    const p = parseIso(iso);
    if (!p) return iso || '-';
    return `${String(p.d).padStart(2, '0')}/${String(p.mo).padStart(2, '0')}/${p.y}`;
  }

  function dateIndo(iso) {
    const p = parseIso(iso);
    if (!p) return iso || '....................';
    return `${p.d} ${BULAN[p.mo - 1]} ${p.y}`;
  }

  function tanggalKalimat(iso) {
    const p = parseIso(iso);
    if (!p) return 'hari ini .............., tanggal .............., bulan .............., tahun ..............';
    const dayName = HARI[p.weekday];
    const dWord = terbilang(p.d).toLowerCase();
    const mName = BULAN[p.mo - 1];
    const yWord = terbilang(p.y).toLowerCase();
    return `hari ini ${dayName}, tanggal ${dWord}, bulan ${mName}, tahun ${yWord}`;
  }

  function kotaTtd(school) {
    const kec = String(school.kecamatan || '').trim();
    if (!kec) return 'Jember';
    return kec.charAt(0).toUpperCase() + kec.slice(1).toLowerCase();
  }

  function kopHeader(school) {
    const leftLogo = school.logo_dinas_dataurl || 'assets/logo-jember.jpg';
    const rightLogo = school.logo_lembaga_dataurl || 'assets/logo-tutwuri.jpg';
    return `
      <div class="kop-surat">
        <img src="${esc(leftLogo)}" class="kop-logo" alt="Logo Dinas Pendidikan" />
        <div class="kop-center">
          <div class="kop-line-1">PEMERINTAH KABUPATEN JEMBER</div>
          <div class="kop-line-2">DINAS PENDIDIKAN</div>
          <div class="kop-line-3">UPTD SATUAN PENDIDIKAN</div>
          <div class="kop-line-4">${esc(school.nama_lembaga || 'SEKOLAH DASAR NEGERI')}</div>
          <div class="kop-addr">
            ${esc(school.alamat || '-')}${school.desa ? ', ' + esc(school.desa) : ''}${school.kecamatan ? ', Kec. ' + esc(school.kecamatan) : ''} &nbsp;|&nbsp; NPSN: ${esc(school.npsn || '-')}
          </div>
        </div>
        <img src="${esc(rightLogo)}" class="kop-logo" alt="Logo Lembaga" />
      </div>
    `;
  }

  function buildDocNo(school, seq, kind) {
    const prefix = school.kode_surat || '028';
    const wil = school.kode_wilayah || '00';
    const npsn = school.npsn || '00000000';
    const yr = school.tahun || new Date().getFullYear();
    const numStr = String(seq || 1).padStart(3, '0');
    return `${prefix}/${numStr}.${kind}/35.09.310.${wil}.${npsn}/${yr}`;
  }

  function getPeriodRange(school, persediaan, periodKey) {
    const yr = Number(school.tahun) || new Date().getFullYear();
    const key = periodKey || 'SEMUA';
    if (key === 'THP_1') return { key: 'THP_1', start: `${yr}-01-01`, end: `${yr}-06-30`, label: `Tahap I (Januari - Juni ${yr})`, isTahunan: true };
    if (key === 'THP_2') return { key: 'THP_2', start: `${yr}-07-01`, end: `${yr}-12-31`, label: `Tahap II (Juli - Desember ${yr})`, isTahunan: true };
    if (/^\d{2}$/.test(key)) {
      const mIdx = Number(key);
      const lastDay = new Date(Date.UTC(yr, mIdx, 0)).getUTCDate();
      return {
        key,
        start: `${yr}-${key}-01`,
        end: `${yr}-${key}-${String(lastDay).padStart(2, '0')}`,
        label: `Bulan ${BULAN[mIdx - 1]} ${yr}`,
        isTahunan: false
      };
    }
    const dates = [];
    for (const r of persediaan || []) {
      if (parseIso(r.tgl_nota)) dates.push(r.tgl_nota);
      if (parseIso(r.out_date)) dates.push(r.out_date);
    }
    dates.sort();
    const start = dates[0] || `${yr}-01-01`;
    const end = parseIso(school.tgl_cetak) ? school.tgl_cetak : (dates[dates.length - 1] || `${yr}-12-31`);
    return {
      key: 'SEMUA',
      start: start <= end ? start : `${yr}-01-01`,
      end,
      label: school.periode_label || `Tahun Anggaran ${yr}`,
      isTahunan: true
    };
  }

  /**
   * Transform flat SQLite persediaan rows into normalized items, totals, groups,
   * and grouped BAST / SPB / SPPB document batches for any selected period.
   */
  function prepareDataset(bundle, periodKey) {
    const school = bundle.school || {};
    const rawPers = Array.isArray(bundle.persediaan) ? bundle.persediaan : [];
    const range = getPeriodRange(school, rawPers, periodKey);
    const { start, end } = range;

    const items = [];
    const bastMap = new Map();
    const distMap = new Map();
    const groupMap = new Map();

    rawPers.forEach((r, idx) => {
      const vol = Number(r.vol) || 0;
      const harga = Number(r.harga_satuan) || 0;
      const volKel = Number(r.vol_keluar) || 0;
      const inDate = parseIso(r.tgl_nota) ? r.tgl_nota : start;
      const outDate = parseIso(r.out_date) ? r.out_date : (parseIso(r.tgl_kwitansi) ? r.tgl_kwitansi : inDate);

      const inBefore = inDate < start ? vol : 0;
      const outBefore = volKel > 0 && outDate < start ? volKel : 0;
      const awalQty = Math.max(0, inBefore - outBefore);
      const awalRp = awalQty * harga;

      const inPeriod = inDate >= start && inDate <= end;
      const outPeriod = volKel > 0 && outDate >= start && outDate <= end;

      const masukQty = inPeriod ? vol : 0;
      const masukRp = masukQty * harga;
      const keluarQty = outPeriod ? volKel : 0;
      const keluarRp = keluarQty * harga;

      const akhirQty = Math.max(0, awalQty + masukQty - keluarQty);
      const akhirRp = akhirQty * harga;

      // Include item if it has opening stock, movement in period, or any row when SEMUA
      if (periodKey && periodKey !== 'SEMUA' && awalQty === 0 && masukQty === 0 && keluarQty === 0) {
        return;
      }

      const txRows = [];
      let running = awalQty;
      const agendaSeq = r.agenda_no || (idx + 1);
      const docBastNo = buildDocNo(school, agendaSeq, 'BAST');
      const docSpbNo = buildDocNo(school, agendaSeq, 'SPB');
      const docSppbNo = buildDocNo(school, agendaSeq, 'SPPB');
      const docDistNo = buildDocNo(school, agendaSeq, 'BAST-DIST');

      if (masukQty > 0) {
        running += masukQty;
        txRows.push({
          jenis: 'MASUK',
          tanggal: inDate,
          saldo_awal_qty_row: awalQty,
          saldo_awal_jumlah_row: awalRp,
          ref_surat: `${r.no_bukti || docBastNo} (${r.toko || 'Toko'})`,
          masuk_qty: masukQty,
          masuk_harga: harga,
          masuk_jumlah: masukRp,
          keluar_qty: 0,
          keluar_harga: 0,
          keluar_jumlah: 0,
          sisa_qty: running,
          sisa_harga: harga,
          sisa_jumlah: running * harga,
          yang_meminta: '',
          keterangan: `Pembelian dari ${r.toko || '-'} (${r.no_bukti || '-'})`
        });
      }
      if (keluarQty > 0) {
        const prevQty = running;
        running = Math.max(0, running - keluarQty);
        txRows.push({
          jenis: 'KELUAR',
          tanggal: outDate,
          saldo_awal_qty_row: masukQty > 0 ? 0 : prevQty,
          saldo_awal_jumlah_row: masukQty > 0 ? 0 : prevQty * harga,
          ref_surat: docSppbNo,
          masuk_qty: 0,
          masuk_harga: 0,
          masuk_jumlah: 0,
          keluar_qty: keluarQty,
          keluar_harga: harga,
          keluar_jumlah: keluarRp,
          sisa_qty: running,
          sisa_harga: harga,
          sisa_jumlah: running * harga,
          yang_meminta: r.penerima || school.operator_nama || '-',
          keterangan: `Distribusi ke ${r.penerima || '-'}`
        });
      }

      const item = {
        no_urut: items.length + 1,
        raw_no: r.no_urut || idx + 1,
        kode_barang: r.kode_barang || '-',
        jenis_barang: r.jenis_barang || 'Barang Persediaan Lainnya',
        uraian: r.uraian || '-',
        satuan: r.satuan || 'buah',
        harga_satuan: harga,
        toko: r.toko || '-',
        pemilik_toko: r.pemilik_toko || '',
        no_bukti: r.no_bukti || '-',
        tgl_nota: inDate,
        out_date: outDate,
        penerima: r.penerima || school.operator_nama || '-',
        nip_penerima: r.nip_penerima || '-',
        awal_qty: awalQty,
        awal_rp: awalRp,
        masuk_qty: masukQty,
        masuk_rp: masukRp,
        keluar_qty: keluarQty,
        keluar_rp: keluarRp,
        akhir_qty: akhirQty,
        akhir_rp: akhirRp,
        rows: txRows,
        bast_no: docBastNo,
        spb_no: docSpbNo,
        sppb_no: docSppbNo,
        bast_dist_no: docDistNo
      };
      items.push(item);

      // Group for Format 8 / BASO
      const grpKey = item.jenis_barang || item.kode_barang;
      if (!groupMap.has(grpKey)) {
        groupMap.set(grpKey, {
          sub_kode: item.kode_barang,
          sub_nama: grpKey.toUpperCase(),
          items: [],
          awal_rp: 0, masuk_rp: 0, keluar_rp: 0, akhir_rp: 0
        });
      }
      const grp = groupMap.get(grpKey);
      grp.items.push(item);
      grp.awal_rp += awalRp;
      grp.masuk_rp += masukRp;
      grp.keluar_rp += keluarRp;
      grp.akhir_rp += akhirRp;

      // Batch BAST Pengadaan (Format 2)
      if (masukQty > 0) {
        const bKey = `${item.no_bukti}||${inDate}||${item.toko}`;
        if (!bastMap.has(bKey)) {
          const seq = bastMap.size + 1;
          bastMap.set(bKey, {
            key: bKey,
            seq,
            no_bpu: item.no_bukti,
            tanggal: inDate,
            toko: item.toko,
            pemilik_toko: item.pemilik_toko || '',
            nomor_surat: buildDocNo(school, r.agenda_no || seq, 'BAST'),
            items: [],
            total_vol: 0,
            total_rp: 0
          });
        }
        const b = bastMap.get(bKey);
        b.items.push({
          uraian: item.uraian,
          satuan: item.satuan,
          harga_satuan: harga,
          volume: masukQty,
          jumlah: masukRp
        });
        b.total_vol += masukQty;
        b.total_rp += masukRp;
      }

      // Batch Distribusi / SPB / SPPB (Format 3, 5, 6)
      if (keluarQty > 0) {
        const dKey = `${item.no_bukti}||${outDate}||${item.penerima}`;
        if (!distMap.has(dKey)) {
          const seq = distMap.size + 1;
          distMap.set(dKey, {
            key: dKey,
            seq,
            no_bpu: item.no_bukti,
            tanggal: outDate,
            yang_meminta: item.penerima,
            nip_peminta: item.nip_penerima,
            jabatan_peminta: r.jabatan_penerima || 'Operator / Pelaksana Kegiatan',
            spb_no: buildDocNo(school, r.agenda_no || seq, 'SPB'),
            sppb_no: buildDocNo(school, r.agenda_no || seq, 'SPPB'),
            bast_dist_no: buildDocNo(school, r.agenda_no || seq, 'BAST-DIST'),
            items: [],
            total_vol: 0,
            total_rp: 0
          });
        }
        const d = distMap.get(dKey);
        d.items.push({
          uraian: item.uraian,
          satuan: item.satuan,
          harga_satuan: harga,
          volume: keluarQty,
          jumlah: keluarRp
        });
        d.total_vol += keluarQty;
        d.total_rp += keluarRp;
      }
    });

    const totals = items.reduce((acc, it) => {
      acc.awal_qty += it.awal_qty;
      acc.awal_rp += it.awal_rp;
      acc.masuk_qty += it.masuk_qty;
      acc.masuk_rp += it.masuk_rp;
      acc.keluar_qty += it.keluar_qty;
      acc.keluar_rp += it.keluar_rp;
      acc.akhir_qty += it.akhir_qty;
      acc.akhir_rp += it.akhir_rp;
      return acc;
    }, { awal_qty: 0, awal_rp: 0, masuk_qty: 0, masuk_rp: 0, keluar_qty: 0, keluar_rp: 0, akhir_qty: 0, akhir_rp: 0 });

    const remainingGroups = [];
    for (const g of groupMap.values()) {
      const remItems = g.items.filter((x) => x.akhir_qty > 0);
      if (remItems.length) remainingGroups.push({ ...g, items: remItems });
    }

    const penerimaList = Array.isArray(bundle.penerima_list) ? bundle.penerima_list : [];
    return {
      school: { ...school, _penerimaList: penerimaList },
      range,
      printDate: school.tgl_cetak || range.end,
      items,
      groups: Array.from(groupMap.values()),
      remainingGroups,
      totals,
      bastBatches: Array.from(bastMap.values()),
      distBatches: Array.from(distMap.values()),
      rawPersFiltered: rawPers.filter((r) => {
        if (!periodKey || periodKey === 'SEMUA') return true;
        const d = parseIso(r.tgl_kwitansi) ? r.tgl_kwitansi : (parseIso(r.tgl_nota) ? r.tgl_nota : '');
        return !d || (d >= start && d <= end);
      }),
      rawJasaFiltered: (Array.isArray(bundle.jasa) ? bundle.jasa : []).filter((r) => {
        if (!periodKey || periodKey === 'SEMUA') return true;
        const d = parseIso(r.tgl) ? r.tgl : '';
        return !d || (d >= start && d <= end);
      }),
      rawPemeliharaanFiltered: (Array.isArray(bundle.pemeliharaan) ? bundle.pemeliharaan : []).filter((r) => {
        if (!periodKey || periodKey === 'SEMUA') return true;
        const d = parseIso(r.tgl) ? r.tgl : '';
        return !d || (d >= start && d <= end);
      }),
      rawNonPersFiltered: (Array.isArray(bundle.pakai_habis_non_persediaan) ? bundle.pakai_habis_non_persediaan : []).filter((r) => {
        if (!periodKey || periodKey === 'SEMUA') return true;
        const d = parseIso(r.tgl) ? r.tgl : '';
        return !d || (d >= start && d <= end);
      }),
      rawPerjadinFiltered: (Array.isArray(bundle.perjalanan_dinas) ? bundle.perjalanan_dinas : []).filter((r) => {
        if (!periodKey || periodKey === 'SEMUA') return true;
        const d = parseIso(r.tgl) ? r.tgl : '';
        return !d || (d >= start && d <= end);
      }),
      rawModalFiltered: (Array.isArray(bundle.modal) ? bundle.modal : []).filter((r) => {
        if (!periodKey || periodKey === 'SEMUA') return true;
        const d = parseIso(r.tgl) ? r.tgl : '';
        return !d || (d >= start && d <= end);
      })
    };
  }

  let krbLookupCache = null;
  function getKrbInfo(kodeRek, fallbackKelompok) {
    if (!krbLookupCache) {
      krbLookupCache = new Map();
      const list = (typeof window !== 'undefined' && window.AMBULU_REFS && Array.isArray(window.AMBULU_REFS.kodeRekening))
        ? window.AMBULU_REFS.kodeRekening
        : [];
      for (const x of list) {
        if (x && x.kode) {
          krbLookupCache.set(String(x.kode).trim(), {
            kelompok: x.kelompok || '',
            sub: x.sub || x.sub_kelompok || ''
          });
        }
      }
      if (!krbLookupCache.has('5.1.02.02.01.0066')) {
        krbLookupCache.set('5.1.02.02.01.0066', {
          kelompok: 'Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan',
          sub: 'Belanja Kursus/Pelatihan/Sosialisasi (Registrasi)'
        });
      }
    }
    const hit = krbLookupCache.get(String(kodeRek || '').trim());
    return {
      kelompok: (hit && hit.kelompok) || fallbackKelompok || '-',
      sub: (hit && hit.sub) || fallbackKelompok || '-'
    };
  }

  function resolveTahapLabel(s, range) {
    const pk = range && range.key ? String(range.key) : '';
    if (pk === 'THP_1') return '1 (Januari-Juni)';
    if (pk === 'THP_2') return '2 (Juli-Desember)';
    if (pk === 'SEMUA') return '1 & 2 (Januari-Desember)';
    if (/^\d{2}$/.test(pk)) {
      const mIdx = Number(pk);
      const monthName = BULAN[mIdx - 1] || pk;
      const baseTahap = mIdx <= 6 ? '1 (Januari-Juni)' : '2 (Juli-Desember)';
      return `${baseTahap} — Bulan ${monthName}`;
    }
    if (range && range.label) return range.label;
    return s.tahap || '-';
  }

  function formatNoKwitansi(row, dateIso, school) {
    const raw = String((row && row.no_bukti) || '').trim();
    if (!raw) return '';
    if (raw.includes('/')) return raw;
    const kegRaw = String((row && (row.kode_kegiatan || row.kode_program)) || '').trim();
    const keg = kegRaw && /^\d[\d.]*\d$/.test(kegRaw) ? `${kegRaw}.` : kegRaw;
    const p = parseIso(dateIso);
    const thp = p
      ? (p.mo >= 7 ? 'THP II' : 'THP I')
      : (/1/.test(String((school && school.tahap) || '')) && !/2/.test(String((school && school.tahap) || '')) ? 'THP I' : 'THP II');
    const yr = (p && p.y) || (school && school.tahun) || new Date().getFullYear();
    return keg ? `${raw}/${keg}/${thp}/${yr}` : `${raw}/${thp}/${yr}`;
  }

  function renderRincianHeader(s, titleLines, range) {
    const tahun = s.tahun || 2026;
    const tahapLabel = resolveTahapLabel(s, range);
    return `
      <div class="doc-title" style="margin-top:0;">${titleLines.map((t) => `<div>${esc(t)}</div>`).join('')}</div>
      <div class="doc-subtitle" style="font-weight:700;margin-bottom:6px;">TAHUN ${esc(tahun)}</div>
      <div class="rincian-meta-grid">
        <table class="rincian-meta-table">
          <tr><td>Nama Lembaga</td><td>:</td><td><strong>${esc(s.nama_lembaga || '-')}</strong></td></tr>
          <tr><td>Kecamatan</td><td>:</td><td>${esc(s.kecamatan || 'AMBULU')}</td></tr>
          <tr><td>Kabupaten</td><td>:</td><td>JEMBER</td></tr>
          <tr><td>Propinsi</td><td>:</td><td>JAWA TIMUR</td></tr>
        </table>
        <div>Tahap ke : <strong>${esc(tahapLabel)}</strong></div>
      </div>
    `;
  }

  function renderRincianFooter(s, printDate) {
    return sigStdTwo(
      s,
      ['Kepala Sekolah,'], s.ks_nama, s.ks_nip,
      printDate,
      ['Bendahara BOS,'], s.bendahara_nama, s.bendahara_nip
    );
  }

  function renderRekapPersediaan(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const rows = ds.rawPersFiltered || [];
    let sumVol = 0, sumHarga = 0, sumNota = 0, sumSisa = 0;

    const bodyHtml = rows.length === 0
      ? '<tr><td colspan="17" class="text-center" style="padding:12px;">NIHIL — Tidak ada belanja persediaan pada periode ini.</td></tr>'
      : rows.map((r, idx) => {
          const krb = getKrbInfo(r.kode_rekening, 'Belanja Barang Pakai Habis');
          const vol = Number(r.vol) || 0;
          const hrg = Number(r.harga_satuan) || 0;
          const total = Math.round(vol * hrg);
          const jmlNota = r.jumlah_nota != null && r.jumlah_nota !== '' ? Number(r.jumlah_nota) : null;
          const sisa = Number(r.sisa_vol) || 0;
          sumVol += vol;
          sumHarga += total;
          if (jmlNota != null) sumNota += jmlNota;
          sumSisa += sisa;
          return `
            <tr>
              <td class="text-center">${idx + 1}</td>
              <td>${esc(r.kode_rekening || '')}</td>
              <td>${esc(krb.kelompok)}</td>
              <td>${esc(krb.sub)}</td>
              <td class="text-center">${esc(dateSlash(r.tgl_kwitansi || r.tgl_nota || ''))}</td>
              <td>${esc(formatNoKwitansi(r, r.tgl_kwitansi || r.tgl_nota || '', s))}</td>
              <td>${esc(r.uraian || '')}</td>
              <td class="num">${num(vol)}</td>
              <td class="text-center">${esc(r.satuan || '')}</td>
              <td class="num">${num(hrg)}</td>
              <td class="num">${num(total)}</td>
              <td class="num">${jmlNota != null ? num(jmlNota) : ''}</td>
              <td class="num">0</td>
              <td>${esc(r.keterangan || '')}</td>
              <td>${esc(r.jenis_barang || '')}</td>
              <td>${esc(r.kode_barang || '')}</td>
              <td class="num">${num(sisa)}</td>
            </tr>
          `;
        }).join('');

    const stockDateIso = (ds.range && ds.range.key && ds.range.key !== 'SEMUA') ? ds.range.end : ds.printDate;

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${renderRincianHeader(s, ['RINCIAN BEBAN BARANG PERSEDIAAN DARI DANA BOS'], ds.range)}
        <table class="print-table rincian-compact">
          <thead>
            <tr style="background:#ffff00;color:#000">
              <th rowspan="2" style="background:#ffff00">No. Urut</th>
              <th rowspan="2" style="background:#ffff00">Kode Rekening Belanja</th>
              <th rowspan="2" style="background:#ffff00">Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#ffff00">Sub Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#ffff00">Tanggal Bukti Kwitansi</th>
              <th rowspan="2" style="background:#ffff00">No. Bukti Kwitansi</th>
              <th rowspan="2" style="background:#ffff00">Nama Persediaan</th>
              <th rowspan="2" style="background:#ffff00">Jumlah Barang</th>
              <th rowspan="2" style="background:#ffff00">Satuan Barang</th>
              <th style="background:#ffff00">Harga Satuan</th>
              <th style="background:#ffff00">Harga</th>
              <th style="background:#ffff00">Jumlah Harga Sesuai Nota/Kuitansi</th>
              <th style="background:#ffff00">Diluar Beban Persediaan</th>
              <th rowspan="2" style="background:#ffff00">Keterangan</th>
              <th style="background:#bdd7ee">Jenis Barang</th>
              <th rowspan="2" style="background:#bdd7ee">Kode Barang Aset Lancar</th>
              <th rowspan="2" style="background:#f4b084">Sisa Stok Barang (Jumlah Unit) per tanggal ${esc(dateIndo(stockDateIso))}</th>
            </tr>
            <tr style="color:#000">
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#bdd7ee;color:#c00000">(Kode Aset Lancar)</th>
            </tr>
            <tr class="sub-hdr" style="color:#000">
              <th style="background:#ffcc00">a</th><th style="background:#ffcc00">b</th><th style="background:#ffc000">c</th><th style="background:#ffc000">d</th><th style="background:#ffcc00">e</th><th style="background:#ffcc00">f</th><th style="background:#ffcc00">g</th><th style="background:#ffcc00">h</th><th style="background:#ffcc00">i</th><th style="background:#ffcc00">j</th><th style="background:#ffcc00">k = (h x j)</th><th style="background:#ffcc00">l</th><th style="background:#ffcc00">m</th><th style="background:#ffcc00">n</th><th style="background:#00b0f0">o</th><th style="background:#00b0f0">p</th><th style="background:#ff6600">q</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
            <tr class="tot-row">
              <td colspan="7" class="text-center">TOTAL</td>
              <td class="num">${num(sumVol)}</td>
              <td></td>
              <td></td>
              <td class="num">${num(sumHarga)}</td>
              <td class="num">${num(sumNota)}</td>
              <td class="num">0</td>
              <td></td>
              <td></td>
              <td></td>
              <td class="num">${num(sumSisa)}</td>
            </tr>
          </tbody>
        </table>
        ${renderRincianFooter(s, ds.printDate)}
      </div>
    `;
  }

  function renderRekapJasa(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const rows = ds.rawJasaFiltered || [];
    let sumVol = 0, sumHarga = 0;

    const bodyHtml = rows.length === 0
      ? '<tr><td colspan="12" class="text-center" style="padding:12px;">NIHIL — Tidak ada belanja jasa pada periode ini.</td></tr>'
      : rows.map((r, idx) => {
          const krb = getKrbInfo(r.kode_rekening, r.kelompok_rek || 'Belanja Jasa Kantor');
          const vol = Number(r.vol) || 0;
          const hrg = Number(r.harga_satuan) || 0;
          const total = Math.round(vol * hrg);
          sumVol += vol;
          sumHarga += total;
          return `
            <tr>
              <td class="text-center">${idx + 1}</td>
              <td>${esc(r.kode_rekening || '')}</td>
              <td>${esc(krb.kelompok)}</td>
              <td>${esc(krb.sub)}</td>
              <td class="text-center">${esc(dateSlash(r.tgl || ''))}</td>
              <td>${esc(formatNoKwitansi(r, r.tgl || '', s))}</td>
              <td>${esc(r.uraian || '')}</td>
              <td class="num">${num(vol)}</td>
              <td class="text-center">${esc(r.satuan || '')}</td>
              <td class="num">${num(hrg)}</td>
              <td class="num">${num(total)}</td>
              <td>${esc(r.keterangan || '')}</td>
            </tr>
          `;
        }).join('');

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${renderRincianHeader(s, ['RINCIAN BEBAN JASA KANTOR, SEWA, DAN KURSUS/PELATIHAN DARI DANA BOS'], ds.range)}
        <table class="print-table rincian-compact">
          <thead>
            <tr style="background:#ffff00;color:#000">
              <th rowspan="2" style="background:#ffff00">No. Urut</th>
              <th rowspan="2" style="background:#ffff00">Kode Rekening Belanja</th>
              <th rowspan="2" style="background:#ffff00">Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#ffff00">Sub Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#ffff00">Tanggal Bukti Kwitansi / Transaksi</th>
              <th rowspan="2" style="background:#ffff00">No. Bukti Kwitansi</th>
              <th rowspan="2" style="background:#ffff00">Nama Jasa</th>
              <th rowspan="2" style="background:#ffff00">Jumlah</th>
              <th rowspan="2" style="background:#ffff00">Satuan</th>
              <th style="background:#ffff00">Harga Satuan</th>
              <th style="background:#ffff00">Harga</th>
              <th rowspan="2" style="background:#ffff00">Keterangan</th>
            </tr>
            <tr style="color:#000">
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
            </tr>
            <tr class="sub-hdr" style="color:#000">
              <th style="background:#ffcc00">a</th><th style="background:#ffcc00">b</th><th style="background:#ffc000">c</th><th style="background:#ffc000">d</th><th style="background:#ffcc00">e</th><th style="background:#ffcc00">f</th><th style="background:#ffcc00">g</th><th style="background:#ffcc00">h</th><th style="background:#ffcc00">i</th><th style="background:#ffcc00">j</th><th style="background:#ffcc00">k = (h x j)</th><th style="background:#ffcc00">l</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
            <tr class="tot-row">
              <td colspan="7" class="text-center">TOTAL</td>
              <td class="num">${num(sumVol)}</td>
              <td></td>
              <td></td>
              <td class="num">${num(sumHarga)}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
        ${renderRincianFooter(s, ds.printDate)}
      </div>
    `;
  }

  function renderRekapPemeliharaan(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const rows = ds.rawPemeliharaanFiltered || [];
    let sumVol = 0, sumHarga = 0, sumNota = 0;

    const bodyHtml = rows.length === 0
      ? '<tr><td colspan="14" class="text-center" style="padding:12px;">NIHIL — Tidak ada belanja pemeliharaan pada periode ini.</td></tr>'
      : rows.map((r, idx) => {
          const krb = getKrbInfo(r.kode_rekening, r.kelompok_rek || 'Belanja Pemeliharaan');
          const vol = Number(r.vol) || 0;
          const hrg = Number(r.harga_satuan) || 0;
          const total = Math.round(vol * hrg);
          const jmlNota = r.jumlah_nota != null && r.jumlah_nota !== '' ? Number(r.jumlah_nota) : null;
          sumVol += vol;
          sumHarga += total;
          if (jmlNota != null) sumNota += jmlNota;
          return `
            <tr>
              <td class="text-center">${idx + 1}</td>
              <td>${esc(r.kode_rekening || '')}</td>
              <td>${esc(krb.kelompok)}</td>
              <td>${esc(krb.sub)}</td>
              <td class="text-center">${esc(dateSlash(r.tgl || ''))}</td>
              <td>${esc(formatNoKwitansi(r, r.tgl || '', s))}</td>
              <td>${esc(r.uraian || '')}</td>
              <td class="num">${num(vol)}</td>
              <td class="text-center">${esc(r.satuan || 'kegiatan')}</td>
              <td class="num">${num(hrg)}</td>
              <td class="num">${num(total)}</td>
              <td class="num">${jmlNota != null ? num(jmlNota) : ''}</td>
              <td class="num">0</td>
              <td>${esc(r.keterangan || '')}</td>
            </tr>
          `;
        }).join('');

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${renderRincianHeader(s, ['RINCIAN BEBAN PEMELIHARAAN DARI DANA BOS'], ds.range)}
        <table class="print-table rincian-compact">
          <thead>
            <tr style="background:#ffff00;color:#000">
              <th rowspan="3" style="background:#ffff00">No. Urut</th>
              <th rowspan="3" style="background:#ffff00">Kode Rekening Belanja</th>
              <th rowspan="3" style="background:#ffff00">Kelompok Rekening Belanja</th>
              <th rowspan="3" style="background:#ffff00">Sub Kelompok Rekening Belanja</th>
              <th rowspan="3" style="background:#ffff00">Tanggal Bukti Kwitansi</th>
              <th rowspan="3" style="background:#ffff00">No. Bukti Kwitansi</th>
              <th rowspan="3" style="background:#ffff00">Nama Pemeliharaan</th>
              <th rowspan="3" style="background:#ffff00">Jumlah Barang</th>
              <th rowspan="3" style="background:#ffff00">Satuan Barang</th>
              <th rowspan="2" style="background:#ffff00">Harga Satuan</th>
              <th rowspan="2" style="background:#ffff00">Harga</th>
              <th colspan="2" style="background:#ffff00">Jumlah Harga</th>
              <th rowspan="3" style="background:#ffff00">Keterangan</th>
            </tr>
            <tr style="background:#ffff00;color:#000">
              <th style="background:#ffff00">Sesuai Nota/Kuitansi</th>
              <th style="background:#ffff00">Diluar Beban Pemeliharaan</th>
            </tr>
            <tr style="background:#ffff00;color:#000">
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
              <th style="background:#ffff00">(Rp)</th>
            </tr>
            <tr class="sub-hdr" style="color:#000">
              <th style="background:#ffcc00">a</th><th style="background:#ffcc00">b</th><th style="background:#ffc000">c</th><th style="background:#ffc000">d</th><th style="background:#ffcc00">e</th><th style="background:#ffcc00">f</th><th style="background:#ffcc00">g</th><th style="background:#ffcc00">h</th><th style="background:#ffcc00">i</th><th style="background:#ffcc00">j</th><th style="background:#ffcc00">k = (h x j)</th><th style="background:#ffcc00">l</th><th style="background:#ffcc00">m</th><th style="background:#ffcc00">n</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
            <tr class="tot-row">
              <td colspan="7" class="text-center">TOTAL</td>
              <td class="num">${num(sumVol)}</td>
              <td></td>
              <td></td>
              <td class="num">${num(sumHarga)}</td>
              <td class="num">${num(sumNota)}</td>
              <td class="num">0</td>
              <td></td>
            </tr>
          </tbody>
        </table>
        ${renderRincianFooter(s, ds.printDate)}
      </div>
    `;
  }

  function renderRekapKibB(ds, opts, targetSheet) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const rows = (ds.rawModalFiltered || []).filter((m) => m.target_sheet === targetSheet);
    let sumHarga = 0, sumNota = 0;
    const seenBpuKet = new Set();

    const bodyHtml = rows.length === 0
      ? `<tr><td colspan="22" class="text-center" style="padding:12px;">NIHIL — Tidak ada belanja modal ${esc(targetSheet)} pada periode ini.</td></tr>`
      : rows.map((m, idx) => {
          const krb = getKrbInfo(m.kode_rekening, 'Belanja Modal Peralatan dan Mesin');
          const vol = Number(m.vol) || 1;
          const hrg = Number(m.harga_satuan) || 0;
          const total = Math.round(vol * hrg);
          const jmlNota = m.jumlah_nota != null && m.jumlah_nota !== '' ? Number(m.jumlah_nota) : null;
          const bpuKey = String(m.no_bukti || '').trim().toUpperCase();
          const isFirstBpu = bpuKey ? !seenBpuKet.has(bpuKey) : (jmlNota != null);
          if (bpuKey) seenBpuKet.add(bpuKey);
          const ketText = (m.keterangan === 'Kwitansi' || m.keterangan === 'Nota')
            ? m.keterangan
            : (isFirstBpu ? 'Kwitansi' : 'Nota');
          sumHarga += total;
          if (jmlNota != null) sumNota += jmlNota;
          return `
            <tr>
              <td class="text-center">${idx + 1}</td>
              <td>${esc(m.kode_rekening || '')}</td>
              <td>${esc(krb.kelompok)}</td>
              <td>${esc(krb.sub)}</td>
              <td class="text-center">${esc(dateSlash(m.tgl || ''))}</td>
              <td>${esc(formatNoKwitansi(m, m.tgl || '', s))}</td>
              <td>${esc(m.jenis || '-')}</td>
              <td>${esc(m.uraian || '')}</td>
              <td>${esc(m.merk || '-')}</td>
              <td>${esc(m.bahan || '-')}</td>
              <td class="text-center">${esc(m.tahun || s.tahun || 2026)}</td>
              <td>${esc(m.no_seri || '-')}</td>
              <td class="text-center">${esc(m.kondisi || 'Baik')}</td>
              <td class="num">${num(vol)}</td>
              <td class="text-center">${esc(m.satuan || 'unit')}</td>
              <td class="num">${num(hrg)}</td>
              <td class="num">${num(total)}</td>
              <td class="num">${jmlNota != null ? num(jmlNota) : ''}</td>
              <td class="num">0</td>
              <td class="text-center">${esc(ketText)}</td>
              <td>${esc(m.jenis || '')}</td>
              <td>${esc(m.kode_aset || '')}</td>
            </tr>
          `;
        }).join('');

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${renderRincianHeader(s, ['RINCIAN BEBAN PEROLEHAN ASET TETAP', `${targetSheet} DARI DANA BOS`], ds.range)}
        <table class="print-table rincian-compact">
          <thead>
            <tr style="background:#9999ff;color:#000">
              <th rowspan="2" style="background:#9999ff">No. Urut</th>
              <th rowspan="2" style="background:#9999ff">Kode Rekening Belanja</th>
              <th rowspan="2" style="background:#9999ff">Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#9999ff">Sub Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#9999ff">Tanggal Bukti Kwitansi</th>
              <th rowspan="2" style="background:#9999ff">No. Bukti Nota/Kwitansi</th>
              <th rowspan="2" style="background:#fce4d6">Nama Barang Sesuai PERMENDAGRI 108</th>
              <th rowspan="2" style="background:#9999ff">Nama Barang/Jenis Barang</th>
              <th rowspan="2" style="background:#9999ff">Merk/ Type</th>
              <th rowspan="2" style="background:#9999ff">Bahan</th>
              <th rowspan="2" style="background:#9999ff">Tahun Pembuatan</th>
              <th rowspan="2" style="background:#9999ff">Nomor Seri</th>
              <th rowspan="2" style="background:#9999ff">Kondisi Barang</th>
              <th rowspan="2" style="background:#9999ff">Jumlah Barang</th>
              <th rowspan="2" style="background:#9999ff">Satuan Barang</th>
              <th rowspan="2" style="background:#9999ff">Harga Satuan</th>
              <th style="background:#9999ff">Harga (Rp)</th>
              <th style="background:#9999ff">Jumlah Harga Sesuai Nota/Kuitansi</th>
              <th style="background:#9999ff">Diluar Beban Aset</th>
              <th rowspan="2" style="background:#9999ff">Keterangan</th>
              <th style="background:#9999ff">Jenis Barang</th>
              <th rowspan="2" style="background:#9999ff">Kode Barang</th>
            </tr>
            <tr style="background:#9999ff;color:#000">
              <th style="background:#9999ff">(Rp)</th>
              <th style="background:#9999ff">(Rp)</th>
              <th style="background:#9999ff">(Rp)</th>
              <th style="background:#9999ff">(Kode Aset Tetap)</th>
            </tr>
            <tr class="sub-hdr" style="background:#6666ff;color:#fff">
              <th style="background:#6666ff;color:#fff">a</th><th style="background:#6666ff;color:#fff">b</th><th style="background:#6666ff;color:#fff">c</th><th style="background:#6666ff;color:#fff">d</th><th style="background:#6666ff;color:#fff">e</th><th style="background:#6666ff;color:#fff">f</th><th style="background:#6666ff;color:#fff">g</th><th style="background:#6666ff;color:#fff">h</th><th style="background:#6666ff;color:#fff">i</th><th style="background:#6666ff;color:#fff">j</th><th style="background:#6666ff;color:#fff">k</th><th style="background:#6666ff;color:#fff">l</th><th style="background:#6666ff;color:#fff">m</th><th style="background:#6666ff;color:#fff">n</th><th style="background:#6666ff;color:#fff">o</th><th style="background:#6666ff;color:#fff">p</th><th style="background:#6666ff;color:#fff">q = (n x p)</th><th style="background:#6666ff;color:#fff">r</th><th style="background:#6666ff;color:#fff">s</th><th style="background:#6666ff;color:#fff">t</th><th style="background:#6666ff;color:#fff">u</th><th style="background:#6666ff;color:#fff">v</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
            <tr class="tot-row">
              <td colspan="16" class="text-center">TOTAL</td>
              <td class="num">${num(sumHarga)}</td>
              <td class="num">${num(sumNota)}</td>
              <td class="num">0</td>
              <td colspan="3"></td>
            </tr>
          </tbody>
        </table>
        ${renderRincianFooter(s, ds.printDate)}
      </div>
    `;
  }

  function renderRekapKibE(ds, opts, targetSheet) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const rows = (ds.rawModalFiltered || []).filter((m) => m.target_sheet === targetSheet);
    let sumHarga = 0, sumNota = 0;
    const seenBpuKetE = new Set();

    const bodyHtml = rows.length === 0
      ? `<tr><td colspan="21" class="text-center" style="padding:12px;">NIHIL — Tidak ada belanja modal ${esc(targetSheet)} pada periode ini.</td></tr>`
      : rows.map((m, idx) => {
          const krb = getKrbInfo(m.kode_rekening, 'Belanja Modal Aset Tetap Lainnya');
          const vol = Number(m.vol) || 1;
          const hrg = Number(m.harga_satuan) || 0;
          const total = Math.round(vol * hrg);
          const jmlNota = m.jumlah_nota != null && m.jumlah_nota !== '' ? Number(m.jumlah_nota) : null;
          const bpuKey = String(m.no_bukti || '').trim().toUpperCase();
          const isFirstBpu = bpuKey ? !seenBpuKetE.has(bpuKey) : (jmlNota != null);
          if (bpuKey) seenBpuKetE.add(bpuKey);
          const ketText = (m.keterangan === 'Kwitansi' || m.keterangan === 'Nota')
            ? m.keterangan
            : (isFirstBpu ? 'Kwitansi' : 'Nota');
          sumHarga += total;
          if (jmlNota != null) sumNota += jmlNota;
          return `
            <tr>
              <td class="text-center">${idx + 1}</td>
              <td>${esc(m.kode_rekening || '')}</td>
              <td>${esc(krb.kelompok)}</td>
              <td>${esc(krb.sub)}</td>
              <td class="text-center">${esc(dateSlash(m.tgl || ''))}</td>
              <td>${esc(formatNoKwitansi(m, m.tgl || '', s))}</td>
              <td>${esc(m.jenis || '-')}</td>
              <td>${esc(m.uraian || '')}</td>
              <td>${esc(m.judul || '-')}</td>
              <td>${esc(m.pencipta || '-')}</td>
              <td>${esc(m.bahan || '-')}</td>
              <td class="text-center">${esc(m.kondisi || 'Baik')}</td>
              <td class="num">${num(vol)}</td>
              <td class="text-center">${esc(m.satuan || 'eksemplar')}</td>
              <td class="num">${num(hrg)}</td>
              <td class="num">${num(total)}</td>
              <td class="num">${jmlNota != null ? num(jmlNota) : ''}</td>
              <td class="num">0</td>
              <td class="text-center">${esc(ketText)}</td>
              <td>${esc(m.jenis || '')}</td>
              <td>${esc(m.kode_aset || '')}</td>
            </tr>
          `;
        }).join('');

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${renderRincianHeader(s, ['RINCIAN BEBAN PEROLEHAN ASET TETAP', `${targetSheet} DARI DANA BOS`], ds.range)}
        <table class="print-table rincian-compact">
          <thead>
            <tr style="background:#9999ff;color:#000">
              <th rowspan="2" style="background:#9999ff">No. Urut</th>
              <th rowspan="2" style="background:#9999ff">Kode Rekening Belanja</th>
              <th rowspan="2" style="background:#9999ff">Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#9999ff">Sub Kelompok Rekening Belanja</th>
              <th rowspan="2" style="background:#9999ff">Tanggal Bukti Kwitansi</th>
              <th rowspan="2" style="background:#9999ff">No. Bukti Nota/Kwitansi</th>
              <th rowspan="2" style="background:#fce4d6">Nama Barang Sesuai PERMENDAGRI 108</th>
              <th rowspan="2" style="background:#9999ff">Nama Barang/Jenis Barang</th>
              <th rowspan="2" style="background:#9999ff">Judul</th>
              <th rowspan="2" style="background:#9999ff">Pencipta</th>
              <th rowspan="2" style="background:#9999ff">Bahan</th>
              <th rowspan="2" style="background:#9999ff">Kondisi Barang</th>
              <th rowspan="2" style="background:#9999ff">Jumlah Barang</th>
              <th rowspan="2" style="background:#9999ff">Satuan Barang</th>
              <th rowspan="2" style="background:#9999ff">Harga Satuan</th>
              <th style="background:#9999ff">Harga (Rp)</th>
              <th style="background:#9999ff">Jumlah Harga Sesuai Nota/Kuitansi</th>
              <th style="background:#9999ff">Diluar Beban Aset</th>
              <th rowspan="2" style="background:#9999ff">Keterangan</th>
              <th style="background:#9999ff">Jenis Barang</th>
              <th rowspan="2" style="background:#9999ff">Kode Barang</th>
            </tr>
            <tr style="background:#9999ff;color:#000">
              <th style="background:#9999ff">(Rp)</th>
              <th style="background:#9999ff">(Rp)</th>
              <th style="background:#9999ff">(Rp)</th>
              <th style="background:#9999ff">(Kode Aset Tetap)</th>
            </tr>
            <tr class="sub-hdr" style="background:#6666ff;color:#fff">
              <th style="background:#6666ff;color:#fff">a</th><th style="background:#6666ff;color:#fff">b</th><th style="background:#6666ff;color:#fff">c</th><th style="background:#6666ff;color:#fff">d</th><th style="background:#6666ff;color:#fff">e</th><th style="background:#6666ff;color:#fff">f</th><th style="background:#6666ff;color:#fff">g</th><th style="background:#6666ff;color:#fff">h</th><th style="background:#6666ff;color:#fff">i</th><th style="background:#6666ff;color:#fff">j</th><th style="background:#6666ff;color:#fff">k</th><th style="background:#6666ff;color:#fff">l</th><th style="background:#6666ff;color:#fff">m</th><th style="background:#6666ff;color:#fff">n</th><th style="background:#6666ff;color:#fff">o</th><th style="background:#6666ff;color:#fff">p = (m x o)</th><th style="background:#6666ff;color:#fff">q</th><th style="background:#6666ff;color:#fff">r</th><th style="background:#6666ff;color:#fff">s</th><th style="background:#6666ff;color:#fff">t</th><th style="background:#6666ff;color:#fff">u</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
            <tr class="tot-row">
              <td colspan="15" class="text-center">TOTAL</td>
              <td class="num">${num(sumHarga)}</td>
              <td class="num">${num(sumNota)}</td>
              <td class="num">0</td>
              <td colspan="3"></td>
            </tr>
          </tbody>
        </table>
        ${renderRincianFooter(s, ds.printDate)}
      </div>
    `;
  }

  function resolveSignatureImg(school, roleLines, personName) {
    if (!school) return '';
    const roleTxt = (Array.isArray(roleLines) ? roleLines.join(' ') : String(roleLines || '')).toLowerCase();
    const nm = String(personName || '').trim().toUpperCase();
    if (roleTxt.includes('kepala') || (nm && nm === String(school.ks_nama || '').trim().toUpperCase())) {
      return school.ttd_ks_dataurl || '';
    }
    if (roleTxt.includes('bendahara') || roleTxt.includes('pemeriksa') || (nm && nm === String(school.bendahara_nama || '').trim().toUpperCase())) {
      return school.ttd_bendahara_dataurl || '';
    }
    if (roleTxt.includes('pengurus') || roleTxt.includes('diperiksa') || roleTxt.includes('penyimpan') || (nm && nm === String(school.pengurus_nama || '').trim().toUpperCase())) {
      return school.ttd_pengurus_dataurl || '';
    }
    if (nm && Array.isArray(school._penerimaList)) {
      const hit = school._penerimaList.find((p) => p && String(p.nama || '').trim().toUpperCase() === nm && p.ttd_dataurl);
      if (hit) return hit.ttd_dataurl;
    }
    return '';
  }

  function renderSigSpace(school, roleLines, personName) {
    const img = resolveSignatureImg(school, roleLines, personName);
    return `<div class="sig-space">${img ? `<img src="${esc(img)}" class="sig-img" alt="TTD" />` : ''}</div>`;
  }

  function sigStdTwo(school, leftRoleLines, leftName, leftNip, rightDate, rightRoleLines, rightName, rightNip) {
    return `
      <div class="sig-grid">
        <div class="sig-box">
          <div>&nbsp;</div>
          ${leftRoleLines.map((l) => `<div>${esc(l)}</div>`).join('')}
          ${renderSigSpace(school, leftRoleLines, leftName)}
          <div class="sig-name">${esc(leftName || '..............................')}</div>
          <div>${leftNip && leftNip !== '-' ? 'NIP. ' + esc(leftNip) : 'NIP. -'}</div>
        </div>
        <div class="sig-box">
          <div class="sig-date">${esc(kotaTtd(school))}, ${esc(dateIndo(rightDate))}</div>
          ${rightRoleLines.map((l) => `<div>${esc(l)}</div>`).join('')}
          ${renderSigSpace(school, rightRoleLines, rightName)}
          <div class="sig-name">${esc(rightName || '..............................')}</div>
          <div>${rightNip && rightNip !== '-' ? 'NIP. ' + esc(rightNip) : 'NIP. -'}</div>
        </div>
      </div>
    `;
  }

  function sumFilteredRows(arr) {
    return (arr || []).reduce((acc, r) => acc + Math.round((Number(r.vol) || 1) * (Number(r.harga_satuan) || 0)), 0);
  }

  function resolveSemesterNum(s, range) {
    const pk = range && range.key ? String(range.key) : '';
    if (pk === 'THP_1') return '1';
    if (pk === 'THP_2') return '2';
    if (pk === 'SEMUA') return '1 & 2';
    if (/^\d{2}$/.test(pk)) return Number(pk) <= 6 ? '1' : '2';
    const t = String((s && s.tahap) || '');
    if (/1/.test(t) && !/2/.test(t)) return '1';
    if (/2/.test(t) && !/1/.test(t)) return '2';
    return '1 & 2';
  }

  function renderCoverRekon(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    const tahun = s.tahun || 2026;
    const semNum = resolveSemesterNum(s, ds.range);
    const leftLogo = s.logo_dinas_dataurl || 'assets/logo-jember.jpg';
    const heightClass = opts.paperSize === 'A4' ? 'cover-sheet-a4' : 'cover-sheet-f4';

    return `
      <div class="print-sheet ${orientation} ${paperClass} ${heightClass}" style="display:flex;flex-direction:column;justify-content:space-between;text-align:center;padding:18mm 14mm;">
        <div style="font-family:Arial,Helvetica,sans-serif;color:#000;line-height:1.45;">
          <div style="font-weight:800;font-size:18pt;letter-spacing:0.5px;">LAPORAN</div>
          <div style="font-weight:800;font-size:16pt;">ASET DARI DANA BOS</div>
          <div style="font-weight:800;font-size:15pt;text-transform:uppercase;">${esc(s.nama_lembaga || '-')}</div>
          <div style="font-weight:700;font-size:13pt;margin-top:4px;">SEMESTER KE ${esc(semNum)} : &nbsp;TAHUN ${esc(tahun)}</div>
        </div>

        <div style="margin:auto;">
          <img src="${esc(leftLogo)}" style="width:220px;height:220px;object-fit:contain;" alt="Logo Kabupaten Jember" />
        </div>

        <div style="font-family:Arial,Helvetica,sans-serif;color:#000;line-height:1.4;">
          <div style="font-weight:800;font-size:15pt;letter-spacing:0.5px;">PEMERINTAH KABUPATEN JEMBER</div>
          <div style="font-weight:800;font-size:14pt;">DINAS PENDIDIKAN</div>
        </div>
      </div>
    `;
  }

  function renderLembarVerifikasi(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    const tahun = s.tahun || 2026;
    const tahapLbl = resolveTahapLabel(s, ds.range);

    const modalAll = ds.rawModalFiltered || [];
    const sumModalSheet = (sheetName) => sumFilteredRows(modalAll.filter((m) => m.target_sheet === sheetName));
    const kibBKap = sumModalSheet('KIB B KAPITALISASI');
    const kibEKap = sumModalSheet('KIB E KAPITALISASI');
    const kibBNon = sumModalSheet('KIB B TIDAK KAPITALISASI');
    const kibENon = sumModalSheet('KIB E TIDAK KAPITALISASI');
    const persTot = sumFilteredRows(ds.rawPersFiltered);
    const pemTot = sumFilteredRows(ds.rawPemeliharaanFiltered);
    const jasaTot = sumFilteredRows(ds.rawJasaFiltered);
    const nonPersTot = sumFilteredRows(ds.rawNonPersFiltered);
    const perjadinTot = sumFilteredRows(ds.rawPerjadinFiltered);

    const berkasList = [
      'Sampul',
      'Lembar Verifikasi',
      'Rekapitulasi Belanja Modal',
      'Rekapitulasi Belanja Barang dan Jasa',
      'Rincian Beban KIB B Kapitalisasi + Foto Copy Nota/Kuitansi',
      'Rincian Beban KIB E Kapitalisasi + Foto Copy Nota/Kuitansi',
      'Rincian Beban KIB B Tidak Kapitalisasi + Foto Copy Nota/Kuitansi',
      'Rincian Beban KIB E Tidak Kapitalisasi + Foto Copy Nota/Kuitansi',
      'Rincian Beban Persediaan + Foto Copy Nota/Kuitansi',
      'Rincian Beban Pemeliharaan + Foto Copy Nota/Kuitansi',
      'Rincian Beban Jasa + Foto Copy Nota/Kuitansi',
      'Rincian Beban Pakai Habis non persediaan + Foto Copy Nota/Kuitansi',
      'Rincian Beban Perjalanan Dinas + Foto Copy Nota/Kuitansi',
      'Format 1 s/d Format 8 Persediaan',
      'Foto Copy Kartu Barang',
      'Foto Copy Rekening Bos',
      `Foto Copy Arkas ${tahun}`
    ];

    const blocks = [
      { title: 'JUMLAH BEBAN PEROLEHAN ASET TETAP KIB B KAPITALISASI:', form: 'FORM RINCIAN ASET TETAP KIB B KAPITALISASI', bg: '#9999ff', paguLbl: '', colTot: 'Kolom P', colNota: 'Kolom q', colLuar: 'Kolom r', luarLbl: 'Diluar Beban Aset', val: kibBKap },
      { title: 'JUMLAH BEBAN PEROLEHAN ASET TETAP KIB E KAPITALISASI:', form: 'FORM RINCIAN ASET TETAP KIB E KAPITALISASI', bg: '#ffc000', paguLbl: '', colTot: 'Kolom o', colNota: 'Kolom p', colLuar: 'Kolom q', luarLbl: 'Diluar Beban Aset', val: kibEKap },
      { title: 'JUMLAH BEBAN PEROLEHAN ASET TETAP KIB B TIDAK KAPITALISASI:', form: 'FORM RINCIAN ASET TETAP KIB B TIDAK KAPITALISASI', bg: '#9999ff', paguLbl: '', colTot: 'Kolom p', colNota: 'Kolom q', colLuar: 'Kolom r', luarLbl: 'Diluar Beban Aset', val: kibBNon },
      { title: 'JUMLAH BEBAN PEROLEHAN ASET TETAP KIB E TIDAK KAPITALISASI:', form: 'FORM RINCIAN ASET TETAP KIB E TIDAK KAPITALISASI', bg: '#ffc000', paguLbl: '', colTot: 'Kolom o', colNota: 'Kolom p', colLuar: 'Kolom q', luarLbl: 'Diluar Beban Aset', val: kibENon },
      { title: 'JUMLAH BEBAN BARANG PERSEDIAAN', form: 'FORM RINCIAN BEBAN PERSEDIAAN', bg: '#ffff00', paguLbl: '', colTot: 'Kolom k', colNota: 'Kolom l', colLuar: 'Kolom m', luarLbl: 'Diluar Beban Persediaan', val: persTot },
      { title: 'JUMLAH BEBAN BARANG PEMELIHARAAN :', form: 'FORM RINCIAN BEBAN PEMELIHARAAN', bg: '#ffff00', paguLbl: 'TOTAL PEMELIHARAAN MESIN DAN GEDUNG', colTot: 'Kolom j', colNota: 'Kolom k', colLuar: 'Kolom l', luarLbl: 'Diluar Beban Persediaan', val: pemTot },
      { title: 'JUMLAH BEBAN JASA :', form: 'FORM RINCIAN JASA', bg: '#ffff00', paguLbl: '', colTot: 'Kolom j', colNota: 'Kolom k', colLuar: 'Kolom l', luarLbl: 'Diluar Beban Persediaan', val: jasaTot },
      { title: 'JUMLAH BEBAN PAKAI HABIS NON PERSEDIAAN :', form: 'FORM RINCIAN PAKAI HABIS NON PERSEDIAAN', bg: '#ffff00', paguLbl: 'TOTAL JASA', colTot: 'Kolom j', colNota: 'Kolom k', colLuar: 'Kolom l', luarLbl: 'Diluar Beban Persediaan', val: nonPersTot },
      { title: 'JUMLAH BEBAN PERJALANAN DINAS :', form: 'FORM RINCIAN PERJALANAN DINAS', bg: '#ffff00', paguLbl: 'TOTAL JASA', colTot: 'Kolom j', colNota: 'Kolom k', colLuar: 'Kolom l', luarLbl: 'Diluar Beban Persediaan', val: perjadinTot }
    ];

    const blocksHtml = blocks.map((b) => `
      <div style="margin-top:5px;break-inside:avoid;">
        <div style="font-family:Arial,sans-serif;font-weight:700;font-size:6.8pt;margin-bottom:1px;padding-left:18%;">${esc(b.title)}</div>
        <table class="print-table" style="font-size:6.4pt;margin:0;">
          <thead>
            <tr style="background:${b.bg};color:#000;">
              <th style="background:${b.bg};width:18%;">PAGU ANGGARAN</th>
              <th colspan="4" style="background:${b.bg};">${esc(b.form)}</th>
              <th style="background:${b.bg};width:14%;">SELISIH</th>
            </tr>
            <tr style="background:#f2f2f2;color:#000;">
              <th rowspan="3" style="background:#f2f2f2;font-size:5.8pt;">${esc(b.paguLbl)}</th>
              <th rowspan="3" style="background:#f2f2f2;">Total Harga (${esc(b.colTot)})</th>
              <th rowspan="3" style="background:#f2f2f2;">Jumlah Nota</th>
              <th colspan="2" style="background:#f2f2f2;">Total Harga</th>
              <th rowspan="3" style="background:#f2f2f2;"></th>
            </tr>
            <tr style="background:#f2f2f2;color:#000;">
              <th style="background:#f2f2f2;">Sesuai Nota/Kuitansi</th>
              <th style="background:#f2f2f2;">${esc(b.luarLbl)}</th>
            </tr>
            <tr style="background:#f2f2f2;color:#000;">
              <th style="background:#f2f2f2;">(${esc(b.colNota)})</th>
              <th style="background:#f2f2f2;">(${esc(b.colLuar)})</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="num" style="background:#d6dce4;">${num(b.val)}</td>
              <td class="num">${num(b.val)}</td>
              <td class="num"></td>
              <td class="num">${num(b.val)}</td>
              <td class="num">0</td>
              <td class="num">0</td>
            </tr>
          </tbody>
        </table>
      </div>
    `).join('');

    return `
      <div class="print-sheet ${orientation} ${paperClass}" style="padding:8mm 10mm;font-family:Arial,Helvetica,sans-serif;">
        <div class="doc-title" style="margin-top:0;font-size:10.5pt;">LEMBAR VERIFIKASI</div>
        <div class="doc-subtitle" style="font-size:8.5pt;">ASET TETAP, PERSEDIAAN, PEMELIHARAAN, JASA, PAKAI HABIS, DAN PERJALANAN DINAS</div>
        <div class="doc-subtitle" style="font-size:8.5pt;margin-bottom:4px;">SEMESTER KE : ${esc(tahapLbl)} TAHUN ${esc(tahun)}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:8.5pt;margin-bottom:4px;">
          <span>${esc(s.nama_lembaga || '-')}</span>
          <span style="background:#a6a6a6;color:#ff0000;padding:1px 8px;font-size:8pt;">${esc(s.kode_lokasi || '')}</span>
        </div>

        <div style="font-weight:700;font-size:7.5pt;margin-bottom:2px;">Berkas :</div>
        <div style="font-size:6.8pt;line-height:1.3;margin-bottom:6px;">
          ${berkasList.map((b) => `<div><span style="display:inline-block;width:10px;height:10px;border:1px solid #000;vertical-align:middle;margin-right:6px;"></span>${esc(b)}</div>`).join('')}
        </div>

        ${blocksHtml}

        <table class="info-table" style="font-size:8pt;margin-top:10px;">
          <tr>
            <td style="width:110px;">Tanda Tangan</td><td style="width:10px;">:</td><td style="width:170px;"></td>
            <td style="width:110px;">Diterima Tanggal</td><td style="width:10px;">:</td><td></td>
          </tr>
          <tr>
            <td></td><td></td><td></td>
            <td>Petugas Verifikasi</td><td>:</td><td></td>
          </tr>
        </table>
      </div>
    `;
  }

  function renderRekapBarjas(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const tahun = s.tahun || 2026;
    const tahapLbl = resolveTahapLabel(s, ds.range);

    const persTot = sumFilteredRows(ds.rawPersFiltered);
    const jasaRows = ds.rawJasaFiltered || [];
    let jasaKantor = 0, jasaSewa = 0, jasaKursus = 0;
    for (const r of jasaRows) {
      const amt = Math.round((Number(r.vol) || 1) * (Number(r.harga_satuan) || 0));
      const kr = String(r.kode_rekening || '');
      const ur = String(r.uraian || '').toLowerCase();
      if (kr === '5.1.02.02.01.0066' || /kursus|pelatihan|bimtek|sosialisasi/.test(ur)) jasaKursus += amt;
      else if (/sewa/.test(ur) || /^5\.1\.02\.02\.0[456]/.test(kr)) jasaSewa += amt;
      else jasaKantor += amt;
    }
    const jasaTot = jasaKantor + jasaSewa + jasaKursus;

    const pemRows = ds.rawPemeliharaanFiltered || [];
    let pemAlat = 0, pemBangunan = 0, pemSeni = 0;
    for (const r of pemRows) {
      const amt = Math.round((Number(r.vol) || 1) * (Number(r.harga_satuan) || 0));
      const ur = String(r.uraian || '').toLowerCase();
      if (/gedung|bangunan|ruang|atap|cat|keramik/.test(ur)) pemBangunan += amt;
      else if (/seni|musik|drumband|buku/.test(ur)) pemSeni += amt;
      else pemAlat += amt;
    }
    const pemTot = pemAlat + pemBangunan + pemSeni;
    const perjadinTot = sumFilteredRows(ds.rawPerjadinFiltered);
    const grandTotal = persTot + jasaTot + pemTot + perjadinTot;

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        <div class="doc-title" style="margin-top:0;">REKAPITULASI KLASIFIKASI BELANJA BARANG DAN JASA BOS SEMESTER ${esc(tahapLbl)} TAHUN ${esc(tahun)}</div>

        <table class="print-table rincian-compact" style="margin-top:10px;">
          <thead>
            <tr style="background:#bdd7ee;color:#000;">
              <th rowspan="2" style="background:#bdd7ee;">NO</th>
              <th rowspan="2" style="background:#bdd7ee;">NAMA SEKOLAH</th>
              <th rowspan="2" style="background:#bdd7ee;">KECAMATAN</th>
              <th style="background:#bdd7ee;">BELANJA PERSEDIAAN</th>
              <th rowspan="2" style="background:#bdd7ee;">JUMLAH</th>
              <th colspan="4" style="background:#bdd7ee;">BELANJA JASA</th>
              <th colspan="4" style="background:#bdd7ee;">BELANJA PEMELIHARAAN</th>
              <th colspan="2" style="background:#bdd7ee;">BELANJA PERJALANAN DINAS</th>
              <th rowspan="2" style="background:#bdd7ee;">JUMLAH TOTAL</th>
            </tr>
            <tr style="background:#bdd7ee;color:#000;">
              <th style="background:#bdd7ee;">Belanja Barang Pakai Habis</th>
              <th style="background:#bdd7ee;">Belanja Jasa Kantor</th>
              <th style="background:#bdd7ee;">Belanja Sewa</th>
              <th style="background:#bdd7ee;">Belanja Kursus</th>
              <th style="background:#bdd7ee;">JUMLAH</th>
              <th style="background:#bdd7ee;">Belanja Pemeliharaan Alat</th>
              <th style="background:#bdd7ee;">Belanja Pemeliharaan Bangunan</th>
              <th style="background:#bdd7ee;">Belanja Pemeliharaan Barang Bercorak Kesenian</th>
              <th style="background:#bdd7ee;">JUMLAH</th>
              <th style="background:#bdd7ee;">Belanja Perjalanan Dinas Dalam Negeri</th>
              <th style="background:#bdd7ee;">JUMLAH</th>
            </tr>
            <tr class="sub-hdr" style="color:#000;">
              <th style="background:#d0cece;">a</th>
              <th style="background:#d0cece;">b</th>
              <th style="background:#d0cece;">c</th>
              <th style="background:#d0cece;">d</th>
              <th style="background:#d0cece;">e (d)</th>
              <th style="background:#fff2cc;">f</th>
              <th style="background:#fff2cc;">g</th>
              <th style="background:#fff2cc;">h</th>
              <th style="background:#fff2cc;">i (f+g+h)</th>
              <th style="background:#d0cece;">i</th>
              <th style="background:#d0cece;">j</th>
              <th style="background:#d0cece;">k</th>
              <th style="background:#d0cece;">l (i+j+k)</th>
              <th style="background:#fff2cc;">m</th>
              <th style="background:#fff2cc;">n (m)</th>
              <th style="background:#d0cece;">t (e+i+l+n)</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background:#ffffff;">
              <td class="text-center">1</td>
              <td>${esc(s.nama_lembaga || '-')}</td>
              <td class="text-center">${esc(s.kecamatan || 'AMBULU')}</td>
              <td class="num">${num(persTot)}</td>
              <td class="num">${num(persTot)}</td>
              <td class="num">${num(jasaKantor)}</td>
              <td class="num">${num(jasaSewa)}</td>
              <td class="num">${num(jasaKursus)}</td>
              <td class="num">${num(jasaTot)}</td>
              <td class="num">${num(pemAlat)}</td>
              <td class="num">${num(pemBangunan)}</td>
              <td class="num">${num(pemSeni)}</td>
              <td class="num">${num(pemTot)}</td>
              <td class="num">${num(perjadinTot)}</td>
              <td class="num">${num(perjadinTot)}</td>
              <td class="num"><strong>${num(grandTotal)}</strong></td>
            </tr>
            <tr style="background:#ffffff;font-weight:700;">
              <td colspan="3"></td>
              <td class="num">${num(persTot)}</td>
              <td class="num">${num(persTot)}</td>
              <td class="num">${num(jasaKantor)}</td>
              <td class="num">${num(jasaSewa)}</td>
              <td class="num">${num(jasaKursus)}</td>
              <td class="num">${num(jasaTot)}</td>
              <td class="num">${num(pemAlat)}</td>
              <td class="num">${num(pemBangunan)}</td>
              <td class="num">${num(pemSeni)}</td>
              <td class="num">${num(pemTot)}</td>
              <td class="num">${num(perjadinTot)}</td>
              <td class="num">${num(perjadinTot)}</td>
              <td class="num">${num(grandTotal)}</td>
            </tr>
          </tbody>
        </table>

        <div class="sig-grid">
          <div class="sig-box"></div>
          <div class="sig-box">
            <div class="sig-date">${esc(kotaTtd(s))}, ${esc(dateIndo(ds.printDate))}</div>
            <div>KEPALA SEKOLAH</div>
            <div>${esc(s.nama_lembaga || '')}</div>
            ${renderSigSpace(s, ['Kepala'], s.ks_nama)}
            <div class="sig-name">${esc(s.ks_nama || '..............................')}</div>
            <div>NIP. ${esc(s.ks_nip || '-')}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderRekapModal(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const tahun = s.tahun || 2026;
    const tahapLbl = resolveTahapLabel(s, ds.range);

    const modalAll = ds.rawModalFiltered || [];
    const sumSheet = (name) => sumFilteredRows(modalAll.filter((m) => m.target_sheet === name));
    const kibBKap = sumSheet('KIB B KAPITALISASI');
    const kibBNon = sumSheet('KIB B TIDAK KAPITALISASI');
    const kibEKap = sumSheet('KIB E KAPITALISASI');
    const kibENon = sumSheet('KIB E TIDAK KAPITALISASI');
    const totalModal = kibBKap + kibBNon + kibEKap + kibENon;

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        <div class="doc-title" style="margin-top:0;">REKAPITULASI RINCIAN BELANJA MODAL BOS SEMESTER ${esc(tahapLbl)} TAHUN ${esc(tahun)}</div>

        <table class="print-table" style="margin-top:10px;">
          <thead>
            <tr style="background:#bdd7ee;color:#000;">
              <th rowspan="3" style="background:#bdd7ee;width:36px;">NO</th>
              <th rowspan="3" style="background:#bdd7ee;">NAMA SEKOLAH</th>
              <th rowspan="3" style="background:#bdd7ee;width:110px;">KECAMATAN</th>
              <th colspan="5" style="background:#bdd7ee;">BELANJA MODAL BOS TERDIRI DARI</th>
            </tr>
            <tr style="background:#bdd7ee;color:#000;">
              <th colspan="2" style="background:#bdd7ee;">BELANJA MODAL PERALATAN DAN MESIN ( KIB B )</th>
              <th colspan="2" style="background:#bdd7ee;">BELANJA MODAL ASET TETAP LAINNYA ( KIB E )</th>
              <th rowspan="2" style="background:#bdd7ee;width:120px;">JUMLAH</th>
            </tr>
            <tr style="background:#bdd7ee;color:#000;">
              <th style="background:#bdd7ee;">Kapitalisasi</th>
              <th style="background:#bdd7ee;">Non Kapitalisasi</th>
              <th style="background:#bdd7ee;">Kapitalisasi</th>
              <th style="background:#bdd7ee;">Non Kapitalisasi</th>
            </tr>
            <tr class="sub-hdr" style="color:#000;">
              <th style="background:#d9d9d9;">a</th>
              <th style="background:#d9d9d9;">b</th>
              <th style="background:#d9d9d9;">c</th>
              <th style="background:#d9d9d9;">d</th>
              <th style="background:#d9d9d9;">e</th>
              <th style="background:#d9d9d9;">f</th>
              <th style="background:#d9d9d9;">g</th>
              <th style="background:#d9d9d9;">h ( d+e+f+g )</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background:#ffffff;">
              <td class="text-center">1</td>
              <td>${esc(s.nama_lembaga || '-')}</td>
              <td class="text-center">${esc(s.kecamatan || 'AMBULU')}</td>
              <td class="num">${num(kibBKap)}</td>
              <td class="num">${num(kibBNon)}</td>
              <td class="num">${num(kibEKap)}</td>
              <td class="num">${num(kibENon)}</td>
              <td class="num"><strong>${num(totalModal)}</strong></td>
            </tr>
            <tr style="background:#bdd7ee;color:#000;font-weight:700;">
              <td style="background:#bdd7ee;"></td>
              <td class="text-center" style="background:#bdd7ee;">JUMLAH</td>
              <td style="background:#bdd7ee;"></td>
              <td class="num" style="background:#bdd7ee;">${num(kibBKap)}</td>
              <td class="num" style="background:#bdd7ee;">${num(kibBNon)}</td>
              <td class="num" style="background:#bdd7ee;">${num(kibEKap)}</td>
              <td class="num" style="background:#bdd7ee;">${num(kibENon)}</td>
              <td class="num" style="background:#bdd7ee;">${num(totalModal)}</td>
            </tr>
          </tbody>
        </table>

        <div class="sig-grid">
          <div class="sig-box"></div>
          <div class="sig-box">
            <div class="sig-date">${esc(kotaTtd(s))}, ${esc(dateIndo(ds.printDate))}</div>
            <div>KEPALA SEKOLAH</div>
            <div>${esc(s.nama_lembaga || '')}</div>
            ${renderSigSpace(s, ['Kepala'], s.ks_nama)}
            <div class="sig-name">${esc(s.ks_nama || '..............................')}</div>
            <div>NIP. ${esc(s.ks_nip || '-')}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderFormat1Single(ds, it, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const pageBreakClass = opts.pageBreak ? 'page-break' : '';

    return `
      <div class="print-sheet ${orientation} ${paperClass} ${pageBreakClass}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 1</div>
        <div class="doc-title">KARTU PERSEDIAAN</div>
        <div class="doc-subtitle">${esc(ds.range.label)}</div>

        <table class="info-table" style="font-size:9.5pt;">
          <tr>
            <td style="width:120px;">UPTD Satuan Pendidikan</td><td style="width:10px;">:</td><td><strong>${esc(s.nama_lembaga)}</strong></td>
            <td style="width:110px;">Kode Barang</td><td style="width:10px;">:</td><td>${esc(it.kode_barang)}</td>
          </tr>
          <tr>
            <td>Nama Barang</td><td>:</td><td><strong>${esc(it.uraian)}</strong></td>
            <td>Satuan / Harga</td><td>:</td><td>${esc(it.satuan)} &nbsp;|&nbsp; Rp ${num(it.harga_satuan)}</td>
          </tr>
        </table>

        <table class="print-table print-table-f1">
          <thead>
            <tr>
              <th rowspan="2" style="width:62px;">Tanggal</th>
              <th rowspan="2" style="width:74px;">Uraian</th>
              <th colspan="3">SALDO AWAL</th>
              <th colspan="4">MASUK</th>
              <th colspan="5">KELUAR</th>
              <th colspan="3">SALDO AKHIR</th>
            </tr>
            <tr>
              <th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
              <th>No/Tgl BPU</th><th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
              <th>No/Tgl SPPB</th><th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th><th>Peminta</th>
              <th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="text-center">${dateSlash(ds.range.start)}</td>
              <td>Saldo Awal</td>
              <td class="num">${num(it.awal_qty)}</td>
              <td class="num">${it.awal_qty > 0 ? num(it.harga_satuan) : ''}</td>
              <td class="num">${num(it.awal_rp)}</td>
              <td></td><td></td><td></td><td></td>
              <td></td><td></td><td></td><td></td><td></td>
              <td class="num">${num(it.awal_qty)}</td>
              <td class="num">${it.awal_qty > 0 ? num(it.harga_satuan) : '0'}</td>
              <td class="num">${num(it.awal_rp)}</td>
            </tr>
            ${it.rows.map((r) => `
              <tr>
                <td class="text-center">${dateSlash(r.tanggal)}</td>
                <td>${r.jenis === 'MASUK' ? 'Pembelian' : 'Pemakaian'}</td>
                <td class="num">${num(r.saldo_awal_qty_row)}</td>
                <td class="num">${r.saldo_awal_qty_row > 0 ? num(it.harga_satuan) : ''}</td>
                <td class="num">${num(r.saldo_awal_jumlah_row)}</td>
                <td>${r.jenis === 'MASUK' ? esc(r.ref_surat) : ''}</td>
                <td class="num">${r.jenis === 'MASUK' ? num(r.masuk_qty) : ''}</td>
                <td class="num">${r.jenis === 'MASUK' ? num(r.masuk_harga) : ''}</td>
                <td class="num">${r.jenis === 'MASUK' ? num(r.masuk_jumlah) : ''}</td>
                <td>${r.jenis === 'KELUAR' ? esc(r.ref_surat) : ''}</td>
                <td class="num">${r.jenis === 'KELUAR' ? num(r.keluar_qty) : ''}</td>
                <td class="num">${r.jenis === 'KELUAR' ? num(r.keluar_harga) : ''}</td>
                <td class="num">${r.jenis === 'KELUAR' ? num(r.keluar_jumlah) : ''}</td>
                <td>${r.jenis === 'KELUAR' ? esc(r.yang_meminta) : ''}</td>
                <td class="num"><strong>${num(r.sisa_qty)}</strong></td>
                <td class="num">${r.sisa_qty > 0 ? num(r.sisa_harga) : ''}</td>
                <td class="num"><strong>${num(r.sisa_jumlah)}</strong></td>
              </tr>
            `).join('')}
            <tr class="tot-row">
              <td colspan="2" class="text-center">Jumlah Total</td>
              <td class="num">${num(it.awal_qty)}</td><td></td><td class="num">${num(it.awal_rp)}</td>
              <td></td><td class="num">${num(it.masuk_qty)}</td><td></td><td class="num">${num(it.masuk_rp)}</td>
              <td></td><td class="num">${num(it.keluar_qty)}</td><td></td><td class="num">${num(it.keluar_rp)}</td><td></td>
              <td class="num">${num(it.akhir_qty)}</td><td></td><td class="num">${num(it.akhir_rp)}</td>
            </tr>
          </tbody>
        </table>
        <div class="footnote-list">* Jumlah sudah termasuk pajak yang berlaku</div>
        ${sigStdTwo(
          s,
          ['Mengetahui,', 'Kepala Satuan Pendidikan', s.nama_lembaga], s.ks_nama, s.ks_nip,
          ds.printDate,
          ['Pengurus Barang Persediaan', s.nama_lembaga], s.pengurus_nama, s.pengurus_nip
        )}
      </div>
    `;
  }

  function renderFormat1(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    if (!ds.items.length) {
      return `<div class="print-sheet ${orientation} ${paperClass}">${kopHeader(s)}<div class="doc-title">FORMAT 1 — KARTU PERSEDIAAN</div><p class="text-center" style="margin-top:20px;">Belum ada data persediaan pada periode ${esc(ds.range.label)}.</p></div>`;
    }

    if (opts.f1Mode === 'summary') {
      return `
        <div class="print-sheet ${orientation} ${paperClass}">
          ${kopHeader(s)}
          <div class="doc-format-tag">FORMAT 1</div>
          <div class="doc-title">KARTU PERSEDIAAN (REKAPITULASI BARANG PAKAI HABIS)</div>
          <div class="doc-subtitle">${esc(ds.range.label)}</div>
          <table class="print-table">
            <thead>
              <tr>
                <th rowspan="2" style="width:28px;">No</th>
                <th rowspan="2" style="width:95px;">Kode Barang</th>
                <th rowspan="2">Uraian Nama Barang</th>
                <th rowspan="2" style="width:55px;">Satuan</th>
                <th rowspan="2" style="width:82px;">Harga Satuan (Rp)</th>
                <th colspan="2">Saldo Awal</th>
                <th colspan="2">Masuk</th>
                <th colspan="2">Keluar</th>
                <th colspan="2">Saldo Akhir</th>
              </tr>
              <tr>
                <th>Unit</th><th>Jumlah* (Rp)</th>
                <th>Unit</th><th>Jumlah* (Rp)</th>
                <th>Unit</th><th>Jumlah* (Rp)</th>
                <th>Unit</th><th>Jumlah* (Rp)</th>
              </tr>
            </thead>
            <tbody>
              ${ds.items.map((it) => `
                <tr>
                  <td class="text-center">${it.no_urut}</td>
                  <td>${esc(it.kode_barang)}</td>
                  <td>${esc(it.uraian)}</td>
                  <td class="text-center">${esc(it.satuan)}</td>
                  <td class="num">${num(it.harga_satuan)}</td>
                  <td class="num">${num(it.awal_qty)}</td>
                  <td class="num">${num(it.awal_rp)}</td>
                  <td class="num">${num(it.masuk_qty)}</td>
                  <td class="num">${num(it.masuk_rp)}</td>
                  <td class="num">${num(it.keluar_qty)}</td>
                  <td class="num">${num(it.keluar_rp)}</td>
                  <td class="num"><strong>${num(it.akhir_qty)}</strong></td>
                  <td class="num"><strong>${num(it.akhir_rp)}</strong></td>
                </tr>
              `).join('')}
              <tr class="tot-row">
                <td colspan="5" class="text-center">JUMLAH TOTAL</td>
                <td class="num">${num(ds.totals.awal_qty)}</td><td class="num">${num(ds.totals.awal_rp)}</td>
                <td class="num">${num(ds.totals.masuk_qty)}</td><td class="num">${num(ds.totals.masuk_rp)}</td>
                <td class="num">${num(ds.totals.keluar_qty)}</td><td class="num">${num(ds.totals.keluar_rp)}</td>
                <td class="num">${num(ds.totals.akhir_qty)}</td><td class="num">${num(ds.totals.akhir_rp)}</td>
              </tr>
            </tbody>
          </table>
          <div class="footnote-list">* Jumlah sudah termasuk pajak yang berlaku</div>
          ${sigStdTwo(
            s,
            ['Mengetahui,', 'Kepala Satuan Pendidikan', s.nama_lembaga], s.ks_nama, s.ks_nip,
            ds.printDate,
            ['Pengurus Barang Persediaan', s.nama_lembaga], s.pengurus_nama, s.pengurus_nip
          )}
        </div>
      `;
    }

    if (opts.itemKey === 'ALL' || opts.f1Mode === 'all') {
      return ds.items.map((it, idx) => renderFormat1Single(ds, it, { ...opts, pageBreak: idx < ds.items.length - 1 })).join('');
    }
    const chosen = ds.items.find((it) => String(it.no_urut) === String(opts.itemKey)) || ds.items[0];
    return renderFormat1Single(ds, chosen, opts);
  }

  function renderFormat2(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    let docs = ds.bastBatches;
    if (opts.docKey && opts.docKey !== 'ALL') docs = docs.filter((d) => d.key === opts.docKey);

    if (!docs.length) {
      return `<div class="print-sheet ${orientation} ${paperClass}">${kopHeader(s)}<div class="doc-title">FORMAT 2 — BAST PENGADAAN / PEROLEHAN</div><p class="text-center" style="margin-top:20px;">Tidak ada transaksi pengadaan pada periode ${esc(ds.range.label)}.</p></div>`;
    }

    return docs.map((d, idx) => `
      <div class="print-sheet ${orientation} ${paperClass} ${idx < docs.length - 1 ? 'page-break' : ''}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 2</div>
        <div class="doc-title">BERITA ACARA SERAH TERIMA BARANG</div>
        <div class="doc-subtitle">PENGADAAN / PEROLEHAN</div>
        <div class="doc-nomor">Nomor : ${esc(d.nomor_surat)}</div>

        <p class="doc-para">Pada ${tanggalKalimat(d.tanggal)} yang bertanda tangan di bawah ini :</p>
        <table class="info-table" style="margin-left:14px;">
          <tr><td style="width:120px;">Nama</td><td style="width:12px;">:</td><td><strong>${esc(s.pengurus_nama)}</strong></td></tr>
          <tr><td>NIP</td><td>:</td><td>${esc(s.pengurus_nip || '-')}</td></tr>
          <tr><td>Jabatan</td><td>:</td><td>Pengurus Barang Persediaan (${esc(s.nama_lembaga)})</td></tr>
        </table>

        <p class="doc-para">
          Telah menerima barang persediaan yang diserahkan oleh Pihak Ketiga (<strong>${esc(d.toko || 'Penyedia')}</strong>) sesuai bukti pembayaran <strong>${esc(d.no_bpu)}</strong> tanggal ${dateIndo(d.tanggal)} sebagaimana daftar berikut :
        </p>

        <table class="print-table">
          <thead>
            <tr>
              <th style="width:30px;">No</th>
              <th>Uraian Nama Barang</th>
              <th style="width:90px;">Harga Satuan (Rp)</th>
              <th style="width:60px;">Satuan</th>
              <th style="width:55px;">Volume</th>
              <th style="width:100px;">Jumlah (Rp)</th>
              <th style="width:95px;">Ket</th>
            </tr>
            <tr class="sub-hdr"><th>(f)</th><th>(g)</th><th>(h)</th><th>(i)</th><th>(j)</th><th>(k = h*j)</th><th>(l)</th></tr>
          </thead>
          <tbody>
            ${d.items.map((it, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td>${esc(it.uraian)}</td>
                <td class="num">${num(it.harga_satuan)}</td>
                <td class="text-center">${esc(it.satuan)}</td>
                <td class="num">${num(it.volume)}</td>
                <td class="num">${num(it.jumlah)}</td>
                <td class="text-center" style="font-size:8pt;">sesuai/<span class="coret">tidak sesuai</span></td>
              </tr>
            `).join('')}
            <tr class="tot-row">
              <td colspan="4" class="text-center">Jumlah Total</td>
              <td class="num">${num(d.total_vol)}</td>
              <td class="num">${num(d.total_rp)}</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        <p class="doc-para"><i>Terbilang : <strong>${esc(terbilang(d.total_rp))} Rupiah</strong></i></p>
        <p class="doc-para">Demikian Berita Acara Serah Terima Barang ini dibuat dalam rangkap 2 (dua) untuk digunakan sebagaimana mestinya.</p>

        ${sigStdTwo(
          s,
          ['Yang Menyerahkan,', d.toko || 'Pihak Ketiga / Penyedia'], d.pemilik_toko || d.toko || 'Penyedia', '',
          d.tanggal,
          ['Yang Menerima,', 'Pengurus Barang Persediaan'], s.pengurus_nama, s.pengurus_nip
        )}
      </div>
    `).join('');
  }

  function renderFormat3(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    let docs = ds.distBatches;
    if (opts.docKey && opts.docKey !== 'ALL') docs = docs.filter((d) => d.key === opts.docKey);

    if (!docs.length) {
      return `<div class="print-sheet ${orientation} ${paperClass}">${kopHeader(s)}<div class="doc-title">FORMAT 3 — BAST DISTRIBUSI / PENGELUARAN</div><p class="text-center" style="margin-top:20px;">Belum ada transaksi distribusi pada periode ${esc(ds.range.label)}.</p></div>`;
    }

    return docs.map((d, idx) => `
      <div class="print-sheet ${orientation} ${paperClass} ${idx < docs.length - 1 ? 'page-break' : ''}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 3</div>
        <div class="doc-title">BERITA ACARA SERAH TERIMA BARANG</div>
        <div class="doc-subtitle">DISTRIBUSI / PENGELUARAN</div>
        <div class="doc-nomor">Nomor : ${esc(d.bast_dist_no)}</div>

        <p class="doc-para">Pada ${tanggalKalimat(d.tanggal)} yang bertanda tangan di bawah ini :</p>
        <table class="info-table" style="margin-left:14px;">
          <tr><td style="width:90px;">Nama</td><td style="width:12px;">:</td><td><strong>${esc(s.pengurus_nama)}</strong> (NIP. ${esc(s.pengurus_nip || '-')})</td></tr>
          <tr><td>Jabatan</td><td>:</td><td>Pengurus Barang Persediaan — Yang Menyerahkan</td></tr>
        </table>
        <p class="doc-para">
          Berdasarkan Surat Perintah Penyaluran Barang (SPPB) dari Kepala ${esc(s.nama_lembaga)} (${esc(s.ks_nama)}) Nomor <strong>${esc(d.sppb_no)}</strong> tanggal ${dateIndo(d.tanggal)}, telah diserahkan kepada Pemakai Barang Persediaan (<strong>${esc(d.yang_meminta)}</strong>) sebagaimana daftar berikut :
        </p>

        <table class="print-table">
          <thead>
            <tr>
              <th style="width:30px;">No</th>
              <th>Uraian Nama Barang</th>
              <th style="width:90px;">Harga Satuan (Rp)</th>
              <th style="width:60px;">Satuan</th>
              <th style="width:55px;">Volume</th>
              <th style="width:100px;">Jumlah (Rp)</th>
              <th style="width:85px;">Keterangan</th>
            </tr>
            <tr class="sub-hdr"><th>(f)</th><th>(g)</th><th>(h)</th><th>(i)</th><th>(j)</th><th>(k = h*j)</th><th>(l)</th></tr>
          </thead>
          <tbody>
            ${d.items.map((it, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td>${esc(it.uraian)}</td>
                <td class="num">${num(it.harga_satuan)}</td>
                <td class="text-center">${esc(it.satuan)}</td>
                <td class="num">${num(it.volume)}</td>
                <td class="num">${num(it.jumlah)}</td>
                <td>Diterima baik</td>
              </tr>
            `).join('')}
            <tr class="tot-row">
              <td colspan="4" class="text-center">Jumlah Total</td>
              <td class="num">${num(d.total_vol)}</td>
              <td class="num">${num(d.total_rp)}</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        <p class="doc-para"><i>Terbilang : <strong>${esc(terbilang(d.total_rp))} Rupiah</strong></i></p>
        <p class="doc-para">Demikian Berita Acara Serah Terima Barang Distribusi ini dibuat dalam rangkap 2 (dua) untuk digunakan sebagaimana mestinya.</p>

        ${sigStdTwo(
          s,
          ['Yang Menyerahkan,', 'Pengurus Barang Persediaan'], s.pengurus_nama, s.pengurus_nip,
          d.tanggal,
          ['Yang Menerima,', 'Pemakai Barang Persediaan'], d.yang_meminta, d.nip_peminta
        )}
      </div>
    `).join('');
  }

  function renderFormat4(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    const docNo = buildDocNo(s, 1, 'BAST-MUTASI');

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 4</div>
        <div class="doc-title">BERITA ACARA SERAH TERIMA BARANG</div>
        <div class="doc-subtitle">DROPPING / MUTASI ANTAR UNIT KERJA</div>
        <div class="doc-nomor">Nomor : ${esc(docNo)}</div>

        <p class="doc-para">Pada ${tanggalKalimat(ds.printDate)} yang bertanda tangan di bawah ini :</p>
        <table class="info-table" style="margin-left:14px;">
          <tr><td style="width:120px;">1. Nama Pemberi</td><td style="width:12px;">:</td><td>..................................................</td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;Jabatan</td><td>:</td><td>Pengurus Barang / Pengurus Barang Pembantu Pemberi</td></tr>
          <tr><td style="padding-top:4px;">2. Nama Penerima</td><td style="padding-top:4px;">:</td><td style="padding-top:4px;"><strong>${esc(s.pengurus_nama)}</strong> (NIP. ${esc(s.pengurus_nip || '-')})</td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;Jabatan</td><td>:</td><td>Pengurus Barang Persediaan ${esc(s.nama_lembaga)}</td></tr>
        </table>

        <p class="doc-para">
          Berdasarkan Surat Perintah Penyaluran Barang (SPPB) antar unit kerja pada Dinas Pendidikan Kabupaten Jember, berikut daftar barang persediaan mutasi / dropping pada periode <strong>${esc(ds.range.label)}</strong>:
        </p>

        <table class="print-table">
          <thead>
            <tr>
              <th style="width:30px;">No</th>
              <th>Uraian Nama Barang</th>
              <th style="width:90px;">Harga Satuan (Rp)</th>
              <th style="width:60px;">Satuan</th>
              <th style="width:55px;">Volume</th>
              <th style="width:100px;">Jumlah (Rp)</th>
              <th style="width:90px;">Keterangan</th>
            </tr>
            <tr class="sub-hdr"><th>(g)</th><th>(h)</th><th>(i)</th><th>(j)</th><th>(k)</th><th>(l = i*k)</th><th>(m)</th></tr>
          </thead>
          <tbody>
            <tr><td colspan="7" class="nihil-row">- NIHIL / TIDAK ADA TRANSAKSI DROPPING / MUTASI ANTAR UNIT KERJA PADA PERIODE INI -</td></tr>
            <tr class="tot-row"><td colspan="4" class="text-center">Jumlah Total</td><td class="num">0</td><td class="num">0</td><td></td></tr>
          </tbody>
        </table>

        <p class="doc-para">Demikian Berita Acara Serah Terima Barang ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.</p>
        ${sigStdTwo(
          s,
          ['Yang Menyerahkan,', 'Pengurus Barang Pemberi'], '..................................................', '-',
          ds.printDate,
          ['Yang Menerima,', 'Pengurus Barang Penerima'], s.pengurus_nama, s.pengurus_nip
        )}
      </div>
    `;
  }

  function renderFormat5(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    let docs = ds.distBatches;
    if (opts.docKey && opts.docKey !== 'ALL') docs = docs.filter((d) => d.key === opts.docKey);

    if (!docs.length) {
      return `<div class="print-sheet ${orientation} ${paperClass}">${kopHeader(s)}<div class="doc-title">FORMAT 5 — SURAT PERMINTAAN BARANG (SPB)</div><p class="text-center" style="margin-top:20px;">Belum ada permintaan barang pada periode ${esc(ds.range.label)}.</p></div>`;
    }

    return docs.map((d, idx) => `
      <div class="print-sheet ${orientation} ${paperClass} ${idx < docs.length - 1 ? 'page-break' : ''}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 5</div>
        <div class="doc-title">SURAT PERMINTAAN BARANG (SPB)</div>
        <div class="doc-nomor">Nomor : ${esc(d.spb_no)}</div>

        <p class="doc-para">Kepada Yth.<br><strong>Kepala ${esc(s.nama_lembaga)}</strong><br>di ${esc(kotaTtd(s))}</p>
        <p class="doc-para">
          Dengan hormat, mohon diberikan barang persediaan untuk keperluan operasional kegiatan pembelajaran/kantor (${esc(d.no_bpu)}) pada ${esc(s.nama_lembaga)} sebagai berikut :
        </p>

        <table class="print-table">
          <thead>
            <tr>
              <th style="width:32px;">No.</th>
              <th>Uraian Nama Barang</th>
              <th colspan="2" style="width:125px;">Jumlah Permintaan</th>
              <th style="width:105px;">Keterangan</th>
              <th style="width:95px;">Harga Satuan (Rp)</th>
            </tr>
            <tr class="sub-hdr"><th>(a)</th><th>(b)</th><th colspan="2">(c)</th><th>(d)</th><th>(e)</th></tr>
          </thead>
          <tbody>
            ${d.items.map((it, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td>${esc(it.uraian)}</td>
                <td class="num" style="width:55px;border-right:none;">${num(it.volume)}</td>
                <td style="width:70px;border-left:none;">${esc(it.satuan)}</td>
                <td>Operasional sekolah</td>
                <td class="num">${num(it.harga_satuan)}</td>
              </tr>
            `).join('')}
            <tr class="tot-row">
              <td colspan="2" class="text-center">Jumlah Total</td>
              <td colspan="2" class="text-center">${num(d.total_vol)}</td>
              <td></td>
              <td></td>
            </tr>
          </tbody>
        </table>

        ${sigStdTwo(
          s,
          ['Mengetahui,', 'Kepala Satuan Pendidikan', s.nama_lembaga], s.ks_nama, s.ks_nip,
          d.tanggal,
          ['Yang Meminta,', d.jabatan_peminta], d.yang_meminta, d.nip_peminta
        )}
      </div>
    `).join('');
  }

  function renderFormat6(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    let docs = ds.distBatches;
    if (opts.docKey && opts.docKey !== 'ALL') docs = docs.filter((d) => d.key === opts.docKey);

    if (!docs.length) {
      return `<div class="print-sheet ${orientation} ${paperClass}">${kopHeader(s)}<div class="doc-title">FORMAT 6 — SURAT PERINTAH PENYALURAN BARANG (SPPB)</div><p class="text-center" style="margin-top:20px;">Belum ada SPPB pada periode ${esc(ds.range.label)}.</p></div>`;
    }

    return docs.map((d, idx) => `
      <div class="print-sheet ${orientation} ${paperClass} ${idx < docs.length - 1 ? 'page-break' : ''}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 6</div>
        <div class="doc-title">SURAT PERINTAH PENYALURAN BARANG</div>
        <div class="doc-subtitle">(SPPB)</div>
        <div class="doc-nomor">Nomor : ${esc(d.sppb_no)}</div>

        <p class="doc-para">Pada ${tanggalKalimat(d.tanggal)} yang bertanda tangan di bawah ini :</p>
        <table class="info-table" style="margin-left:14px;">
          <tr><td style="width:90px;">Nama</td><td style="width:12px;">:</td><td><strong>${esc(s.ks_nama)}</strong></td></tr>
          <tr><td>NIP</td><td>:</td><td>${esc(s.ks_nip || '-')}</td></tr>
          <tr><td>Jabatan</td><td>:</td><td>Kepala ${esc(s.nama_lembaga)}</td></tr>
        </table>
        <p class="doc-para">
          Berdasarkan Surat Permintaan Barang (SPB) dari <strong>${esc(d.yang_meminta)}</strong> Nomor <strong>${esc(d.spb_no)}</strong> tanggal ${dateIndo(d.tanggal)}, dengan ini memerintahkan kepada Pengurus Barang Persediaan (${esc(s.pengurus_nama)}) untuk menyalurkan barang persediaan sebagai berikut :
        </p>

        <table class="print-table">
          <thead>
            <tr>
              <th rowspan="2" style="width:30px;">No</th>
              <th rowspan="2">Uraian Nama Barang</th>
              <th colspan="2">Jumlah Barang</th>
              <th style="width:90px;">Harga Satuan</th>
              <th rowspan="2" style="width:100px;">Jumlah Harga</th>
              <th rowspan="2" style="width:85px;">Keterangan</th>
            </tr>
            <tr><th style="width:55px;">Volume</th><th style="width:65px;">Satuan</th><th>(Rp)</th></tr>
            <tr class="sub-hdr"><th>(12)</th><th>(13)</th><th>(14)</th><th>(15)</th><th>(16)</th><th>(17)=(14*16)</th><th>(18)</th></tr>
          </thead>
          <tbody>
            ${d.items.map((it, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td>${esc(it.uraian)}</td>
                <td class="num">${num(it.volume)}</td>
                <td class="text-center">${esc(it.satuan)}</td>
                <td class="num">${num(it.harga_satuan)}</td>
                <td class="num">${num(it.jumlah)}</td>
                <td>${esc(d.no_bpu)}</td>
              </tr>
            `).join('')}
            <tr class="tot-row">
              <td colspan="5" class="text-center">Jumlah Total Penyaluran</td>
              <td class="num">${num(d.total_rp)}</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        <p class="doc-para">Demikian Surat Perintah Penyaluran Barang ini dibuat dalam rangkap 2 (dua) untuk digunakan sebagaimana mestinya.</p>
        <div class="sig-grid">
          <div class="sig-box"></div>
          <div class="sig-box">
            <div class="sig-date">${esc(kotaTtd(s))}, ${dateIndo(d.tanggal)}</div>
            <div>Kepala ${esc(s.nama_lembaga)}</div>
            ${renderSigSpace(s, ['Kepala'], s.ks_nama)}
            <div class="sig-name">${esc(s.ks_nama || '..............................')}</div>
            <div>NIP. ${esc(s.ks_nip || '-')}</div>
          </div>
        </div>
      </div>
    `).join('');
  }

  function renderFormat7(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    const nomorBaso = buildDocNo(s, 1, 'BASO');
    const isNihil = ds.remainingGroups.length === 0;

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${kopHeader(s)}
        <div class="doc-format-tag">FORMAT 7</div>
        <div class="doc-title">BERITA ACARA PEMERIKSAAN FISIK</div>
        <div class="doc-subtitle">(BERITA ACARA STOCK OPNAME / BASO)</div>
        <div class="doc-nomor">Nomor : ${esc(s.no_sk_pengurus || nomorBaso)}</div>

        <p class="doc-para">Pada ${tanggalKalimat(ds.printDate)}, kami yang bertanda tangan di bawah ini :</p>
        <table class="info-table" style="margin-left:14px;">
          <tr><td style="width:90px;">1. Nama</td><td style="width:12px;">:</td><td><strong>${esc(s.ks_nama)}</strong> (NIP. ${esc(s.ks_nip || '-')})</td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;Jabatan</td><td>:</td><td>Kepala ${esc(s.nama_lembaga)}</td></tr>
          <tr><td style="padding-top:3px;">2. Nama</td><td style="padding-top:3px;">:</td><td style="padding-top:3px;"><strong>${esc(s.bendahara_nama)}</strong> (NIP. ${esc(s.bendahara_nip || '-')})</td></tr>
          <tr><td>&nbsp;&nbsp;&nbsp;&nbsp;Jabatan</td><td>:</td><td>Bendahara BOSP / Pemeriksa Barang</td></tr>
        </table>
        <p class="doc-para">
          Sesuai Peraturan Menteri Dalam Negeri Nomor 19 Tahun 2016 tentang Pedoman Pengelolaan Barang Milik Daerah, telah melakukan pemeriksaan fisik (stock opname) sisa barang persediaan Dana BOSP periode <strong>${esc(ds.range.label)}</strong> yang dikelola oleh <strong>${esc(s.pengurus_nama)}</strong> (NIP. ${esc(s.pengurus_nip || '-')}) dengan hasil sebagai berikut :
        </p>

        <table class="print-table">
          <thead>
            <tr>
              <th style="width:105px;">Kode Barang</th>
              <th>Nama Barang Persediaan</th>
              <th colspan="2" style="width:110px;">Jumlah Unit / Vol</th>
              <th style="width:90px;">Nilai Satuan (Rp)</th>
              <th style="width:100px;">Jumlah Harga (Rp)</th>
            </tr>
          </thead>
          <tbody>
            ${isNihil ? `
              <tr class="grp-row"><td>1.1.7.01</td><td colspan="5">ALAT/BAHAN UNTUK KEGIATAN KANTOR &amp; PEMBELAJARAN</td></tr>
              <tr class="nihil-row"><td colspan="6">NIHIL — Seluruh barang persediaan pada periode ini telah habis didistribusikan (Total Masuk: Rp ${num(ds.totals.masuk_rp)}, Total Keluar: Rp ${num(ds.totals.keluar_rp)})</td></tr>
            ` : ds.remainingGroups.map((g) => `
              <tr class="grp-row">
                <td>${esc(g.sub_kode)}</td>
                <td colspan="5">${esc(g.sub_nama)}</td>
              </tr>
              ${g.items.map((it) => `
                <tr>
                  <td>${esc(it.kode_barang)}</td>
                  <td>${esc(it.uraian)}</td>
                  <td class="num" style="width:50px;">${num(it.akhir_qty)}</td>
                  <td class="text-center" style="width:60px;">${esc(it.satuan)}</td>
                  <td class="num">${num(it.harga_satuan)}</td>
                  <td class="num">${num(it.akhir_rp)}</td>
                </tr>
              `).join('')}
            `).join('')}
            <tr class="tot-row">
              <td colspan="2" class="text-center">TOTAL SALDO AKHIR PERSEDIAAN</td>
              <td class="num">${num(ds.totals.akhir_qty)}</td>
              <td></td><td></td>
              <td class="num">${num(ds.totals.akhir_rp)}</td>
            </tr>
          </tbody>
        </table>

        <table class="print-table" style="margin-top:6px;">
          <tbody>
            <tr>
              <td><strong>Ringkasan Mutasi:</strong></td>
              <td>Saldo Awal: <strong>Rp ${num(ds.totals.awal_rp)}</strong></td>
              <td>Masuk: <strong>Rp ${num(ds.totals.masuk_rp)}</strong></td>
              <td>Keluar: <strong>Rp ${num(ds.totals.keluar_rp)}</strong></td>
              <td>Saldo Akhir: <strong>Rp ${num(ds.totals.akhir_rp)}</strong></td>
            </tr>
          </tbody>
        </table>

        <p class="doc-para">Demikian Berita Acara Stock Opname ini dibuat dengan penuh rasa tanggung jawab untuk dipergunakan sebagaimana mestinya.</p>

        <div class="sig-grid two">
          <div class="sig-box">
            <div>Pemeriksa<br>Bendahara</div>
            ${renderSigSpace(s, ['Pemeriksa Bendahara'], s.bendahara_nama)}
            <div class="sig-name">${esc(s.bendahara_nama || '..............................')}</div>
            <div>NIP. ${esc(s.bendahara_nip || '-')}</div>
          </div>
          <div class="sig-box">
            <div>Yang Diperiksa<br>Pengurus Barang</div>
            ${renderSigSpace(s, ['Yang Diperiksa Pengurus Barang'], s.pengurus_nama)}
            <div class="sig-name">${esc(s.pengurus_nama || '..............................')}</div>
            <div>NIP. ${esc(s.pengurus_nip || '-')}</div>
          </div>
        </div>

        <div class="sig-box" style="margin:18px auto 0;text-align:center;">
          <div>Mengetahui<br>Kepala Satuan Pendidikan<br>${esc(s.nama_lembaga || '')}</div>
          ${renderSigSpace(s, ['Kepala Satuan Pendidikan'], s.ks_nama)}
          <div class="sig-name">${esc(s.ks_nama || '..............................')}</div>
          <div>NIP. ${esc(s.ks_nip || '-')}</div>
        </div>
      </div>
    `;
  }

  function renderFormat8(ds, opts, isTahunan) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'landscape';
    const tag = isTahunan ? 'FORMAT 8 T' : 'FORMAT 8 B';
    const subtitle = isTahunan
      ? `LAPORAN MUTASI BARANG PERSEDIAAN (TAHUNAN / SEMESTER)`
      : `LAPORAN MUTASI BARANG PERSEDIAAN (BULANAN / PERIODIK)`;

    return `
      <div class="print-sheet ${orientation} ${paperClass}">
        ${kopHeader(s)}
        <div class="doc-format-tag">${tag}</div>
        <div class="doc-title">${subtitle}</div>
        <div class="doc-subtitle">PERIODE : ${esc(ds.range.label)}</div>

        <table class="print-table print-table-f8">
          <thead>
            <tr>
              <th rowspan="2" style="width:26px;">No</th>
              <th colspan="2">BARANG PERSEDIAAN</th>
              <th colspan="3">SALDO AWAL</th>
              <th colspan="3">MASUK</th>
              <th colspan="3">KELUAR</th>
              <th colspan="3">SALDO AKHIR</th>
            </tr>
            <tr>
              <th style="width:82px;">KODE</th><th>NAMA BARANG</th>
              <th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
              <th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
              <th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
              <th>Unit</th><th>Harga (Rp)</th><th>Jumlah (Rp)</th>
            </tr>
            <tr class="sub-hdr">
              <th>(1)</th><th>(2)</th><th>(3)</th>
              <th>(4)</th><th>(5)</th><th>(6)=(4*5)</th>
              <th>(7)</th><th>(8)</th><th>(9)=(7*8)</th>
              <th>(10)</th><th>(11)</th><th>(12)=(10*11)</th>
              <th>(13)</th><th>(14)</th><th>(15)=(13*14)</th>
            </tr>
          </thead>
          <tbody>
            ${ds.groups.length === 0 ? `<tr><td colspan="15" class="text-center">Tidak ada data mutasi pada periode ${esc(ds.range.label)}.</td></tr>` : ds.groups.map((g) => `
              <tr class="grp-row">
                <td></td>
                <td>${esc(g.sub_kode)}</td>
                <td>${esc(g.sub_nama)}</td>
                <td></td><td></td><td class="num">${g.awal_rp ? num(g.awal_rp) : '-'}</td>
                <td></td><td></td><td class="num">${g.masuk_rp ? num(g.masuk_rp) : '-'}</td>
                <td></td><td></td><td class="num">${g.keluar_rp ? num(g.keluar_rp) : '-'}</td>
                <td></td><td></td><td class="num">${g.akhir_rp ? num(g.akhir_rp) : '-'}</td>
              </tr>
              ${g.items.map((it) => `
                <tr>
                  <td class="text-center">${it.no_urut}</td>
                  <td>${esc(it.kode_barang)}</td>
                  <td>${esc(it.uraian)}</td>
                  <td class="num">${num(it.awal_qty)}</td>
                  <td class="num">${it.awal_qty ? num(it.harga_satuan) : ''}</td>
                  <td class="num">${it.awal_rp ? num(it.awal_rp) : '-'}</td>
                  <td class="num">${num(it.masuk_qty)}</td>
                  <td class="num">${it.masuk_qty ? num(it.harga_satuan) : ''}</td>
                  <td class="num">${it.masuk_rp ? num(it.masuk_rp) : '-'}</td>
                  <td class="num">${num(it.keluar_qty)}</td>
                  <td class="num">${it.keluar_qty ? num(it.harga_satuan) : ''}</td>
                  <td class="num">${it.keluar_rp ? num(it.keluar_rp) : '-'}</td>
                  <td class="num">${num(it.akhir_qty)}</td>
                  <td class="num">${it.akhir_qty ? num(it.harga_satuan) : ''}</td>
                  <td class="num">${it.akhir_rp ? num(it.akhir_rp) : '-'}</td>
                </tr>
              `).join('')}
            `).join('')}
            <tr class="tot-row">
              <td colspan="3" class="text-center">JUMLAH TOTAL</td>
              <td class="num">${num(ds.totals.awal_qty)}</td><td></td><td class="num">${num(ds.totals.awal_rp)}</td>
              <td class="num">${num(ds.totals.masuk_qty)}</td><td></td><td class="num">${num(ds.totals.masuk_rp)}</td>
              <td class="num">${num(ds.totals.keluar_qty)}</td><td></td><td class="num">${num(ds.totals.keluar_rp)}</td>
              <td class="num">${num(ds.totals.akhir_qty)}</td><td></td><td class="num">${num(ds.totals.akhir_rp)}</td>
            </tr>
          </tbody>
        </table>

        ${sigStdTwo(
          s,
          ['Mengetahui,', 'Kepala Satuan Pendidikan', s.nama_lembaga], s.ks_nama, s.ks_nip,
          ds.printDate,
          ['Pengurus Barang Persediaan', s.nama_lembaga], s.pengurus_nama, s.pengurus_nip
        )}
      </div>
    `;
  }

  function renderKartuSingle(ds, it, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    const pageBreakClass = opts.pageBreak ? 'page-break' : '';

    return `
      <div class="print-sheet ${orientation} ${paperClass} ${pageBreakClass}">
        ${kopHeader(s)}
        <div class="doc-format-tag">KARTU BARANG (FORMAT 9)</div>
        <table class="info-table" style="font-weight:700;margin-bottom:4px;">
          <tr><td style="width:95px;">SKPD</td><td style="width:12px;">:</td><td>${esc(s.nama_lembaga)}</td></tr>
          <tr><td>KAB / KOTA</td><td>:</td><td>KABUPATEN JEMBER</td></tr>
          <tr><td>PROPINSI</td><td>:</td><td>JAWA TIMUR</td></tr>
        </table>
        <div class="doc-title" style="margin:6px 0 10px;">KARTU BARANG</div>

        <table class="info-table" style="margin-bottom:8px;">
          <tr>
            <td style="width:95px;">Nama Barang</td><td style="width:12px;">:</td><td><strong>${esc(it.uraian)}</strong></td>
            <td style="width:95px;">Jenis / Spek</td><td style="width:12px;">:</td><td style="width:190px;">${esc(it.jenis_barang)}</td>
          </tr>
          <tr>
            <td>Satuan</td><td>:</td><td>${esc(it.satuan)}</td>
            <td>Kode / Harga</td><td>:</td><td>${esc(it.kode_barang)} &nbsp;|&nbsp; Rp ${num(it.harga_satuan)}</td>
          </tr>
        </table>

        <table class="print-table">
          <thead>
            <tr>
              <th style="width:34px;">No.</th>
              <th style="width:92px;">Tanggal</th>
              <th style="width:65px;">Masuk</th>
              <th style="width:65px;">Keluar</th>
              <th style="width:65px;">Sisa</th>
              <th>Keterangan</th>
            </tr>
            <tr class="sub-hdr"><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th></tr>
          </thead>
          <tbody>
            ${it.awal_qty > 0 ? `
              <tr>
                <td class="text-center">0</td>
                <td class="text-center">${dateSlash(ds.range.start)}</td>
                <td class="num">${num(it.awal_qty)}</td>
                <td class="num"></td>
                <td class="num">${num(it.awal_qty)}</td>
                <td>Saldo Barang Sebelumnya</td>
              </tr>
            ` : ''}
            ${it.rows.length === 0 && it.awal_qty === 0 ? `
              <tr><td colspan="6" class="text-center">Belum ada mutasi barang pada periode ini.</td></tr>
            ` : it.rows.map((r, i) => `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td class="text-center">${dateSlash(r.tanggal)}</td>
                <td class="num">${r.masuk_qty ? num(r.masuk_qty) : ''}</td>
                <td class="num">${r.keluar_qty ? num(r.keluar_qty) : ''}</td>
                <td class="num">${num(r.sisa_qty)}</td>
                <td>${esc(r.keterangan)}</td>
              </tr>
            `).join('')}
            <tr class="tot-row">
              <td colspan="2" class="text-center">TOTAL</td>
              <td class="num">${num(it.awal_qty + it.masuk_qty)}</td>
              <td class="num">${num(it.keluar_qty)}</td>
              <td class="num">${num(it.akhir_qty)}</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        ${sigStdTwo(
          s,
          ['Mengetahui,', 'Kepala Satuan Pendidikan', s.nama_lembaga], s.ks_nama, s.ks_nip,
          ds.printDate,
          ['Pengurus Barang Persediaan', s.nama_lembaga], s.pengurus_nama, s.pengurus_nip
        )}
      </div>
    `;
  }

  function renderKartuBarang(ds, opts) {
    const s = ds.school;
    const paperClass = opts.paperSize === 'A4' ? '' : 'paper-f4';
    const orientation = opts.orientation || 'portrait';
    if (!ds.items.length) {
      return `<div class="print-sheet ${orientation} ${paperClass}">${kopHeader(s)}<div class="doc-title">KARTU BARANG</div><p class="text-center" style="margin-top:20px;">Belum ada barang persediaan pada periode ${esc(ds.range.label)}.</p></div>`;
    }
    if (opts.itemKey === 'ALL' || opts.f1Mode === 'all') {
      return ds.items.map((it, idx) => renderKartuSingle(ds, it, { ...opts, pageBreak: idx < ds.items.length - 1 })).join('');
    }
    const chosen = ds.items.find((it) => String(it.no_urut) === String(opts.itemKey)) || ds.items[0];
    return renderKartuSingle(ds, chosen, opts);
  }

  const FORMAT_META = [
    { id: 'format1', label: 'Format 1 — Kartu Persediaan', orientation: 'landscape' },
    { id: 'format2', label: 'Format 2 — BAST Pengadaan', orientation: 'portrait' },
    { id: 'format3', label: 'Format 3 — BAST Distribusi', orientation: 'portrait' },
    { id: 'format4', label: 'Format 4 — Dropping / Mutasi', orientation: 'portrait' },
    { id: 'format5', label: 'Format 5 — SPB (Permintaan)', orientation: 'portrait' },
    { id: 'format6', label: 'Format 6 — SPPB (Penyaluran)', orientation: 'portrait' },
    { id: 'format7', label: 'Format 7 — BASO (Stock Opname)', orientation: 'portrait' },
    { id: 'format8b', label: 'Format 8 B — Mutasi Bulanan', orientation: 'landscape' },
    { id: 'format8t', label: 'Format 8 T — Mutasi Tahunan', orientation: 'landscape' },
    { id: 'kartu_barang', label: 'Kartu Barang (Format 9)', orientation: 'portrait' },
    { id: 'rekap_persediaan', label: 'Rincian Persediaan', orientation: 'landscape' },
    { id: 'rekap_jasa', label: 'Rincian Jasa & Sewa', orientation: 'landscape' },
    { id: 'rekap_pemeliharaan', label: 'Rincian Pemeliharaan', orientation: 'landscape' },
    { id: 'cover_rekon', label: 'Cover / Sampul', orientation: 'portrait' },
    { id: 'lembar_verifikasi', label: 'Lembar Verifikasi', orientation: 'portrait' },
    { id: 'rekap_barjas', label: 'Rekap Barjas', orientation: 'landscape' },
    { id: 'rekap_modal', label: 'Rekap Modal', orientation: 'landscape' },
    { id: 'rekap_kib_b_kap', label: 'KIB B Kapitalisasi', orientation: 'landscape' },
    { id: 'rekap_kib_b_nonkap', label: 'KIB B Tidak Kapitalisasi', orientation: 'landscape' },
    { id: 'rekap_kib_e_kap', label: 'KIB E Kapitalisasi', orientation: 'landscape' },
    { id: 'rekap_kib_e_nonkap', label: 'KIB E Tidak Kapitalisasi', orientation: 'landscape' }
  ];

  function render(formatId, bundle, opts = {}) {
    const ds = prepareDataset(bundle, opts.periodKey);
    if (formatId === 'format1') return { html: renderFormat1(ds, opts), dataset: ds };
    if (formatId === 'format2') return { html: renderFormat2(ds, opts), dataset: ds };
    if (formatId === 'format3') return { html: renderFormat3(ds, opts), dataset: ds };
    if (formatId === 'format4') return { html: renderFormat4(ds, opts), dataset: ds };
    if (formatId === 'format5') return { html: renderFormat5(ds, opts), dataset: ds };
    if (formatId === 'format6') return { html: renderFormat6(ds, opts), dataset: ds };
    if (formatId === 'format7') return { html: renderFormat7(ds, opts), dataset: ds };
    if (formatId === 'format8b') return { html: renderFormat8(ds, opts, false), dataset: ds };
    if (formatId === 'format8t') return { html: renderFormat8(ds, opts, true), dataset: ds };
    if (formatId === 'kartu_barang') return { html: renderKartuBarang(ds, opts), dataset: ds };
    if (formatId === 'rekap_persediaan') return { html: renderRekapPersediaan(ds, opts), dataset: ds };
    if (formatId === 'rekap_jasa') return { html: renderRekapJasa(ds, opts), dataset: ds };
    if (formatId === 'rekap_pemeliharaan') return { html: renderRekapPemeliharaan(ds, opts), dataset: ds };
    if (formatId === 'cover_rekon') return { html: renderCoverRekon(ds, opts), dataset: ds };
    if (formatId === 'lembar_verifikasi') return { html: renderLembarVerifikasi(ds, opts), dataset: ds };
    if (formatId === 'rekap_barjas') return { html: renderRekapBarjas(ds, opts), dataset: ds };
    if (formatId === 'rekap_modal') return { html: renderRekapModal(ds, opts), dataset: ds };
    if (formatId === 'rekap_kib_b_kap') return { html: renderRekapKibB(ds, opts, 'KIB B KAPITALISASI'), dataset: ds };
    if (formatId === 'rekap_kib_b_nonkap') return { html: renderRekapKibB(ds, opts, 'KIB B TIDAK KAPITALISASI'), dataset: ds };
    if (formatId === 'rekap_kib_e_kap') return { html: renderRekapKibE(ds, opts, 'KIB E KAPITALISASI'), dataset: ds };
    if (formatId === 'rekap_kib_e_nonkap') return { html: renderRekapKibE(ds, opts, 'KIB E TIDAK KAPITALISASI'), dataset: ds };
    return { html: '<div class="print-sheet portrait"><p class="text-center">Format cetak tidak dikenali.</p></div>', dataset: ds };
  }

  return { FORMAT_META, prepareDataset, render };
})();
