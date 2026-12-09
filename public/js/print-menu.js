'use strict';

window.PrintMenu = (function () {
  const state = {
    formatId: 'format1',
    periodKey: 'SEMUA',
    f1Mode: 'summary',
    itemKey: 'ALL',
    docKey: 'ALL',
    paperSize: 'F4',
    orientation: 'landscape',
    bundle: null,
    lastKey: null
  };

  function ensurePrintPageStyle() {
    let styleEl = document.getElementById('print-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'print-page-style';
      document.head.appendChild(styleEl);
    }
    const sizeSpec = state.paperSize === 'A4'
      ? `A4 ${state.orientation}`
      : (state.orientation === 'landscape' ? '330mm 215mm' : '215mm 330mm');
    styleEl.textContent = `@page { size: ${sizeSpec}; margin: 10mm 12mm; }`;
  }

  function defaultOrientationFor(formatId) {
    const found = (window.PrintTemplates.FORMAT_META || []).find((m) => m.id === formatId);
    return found ? found.orientation : 'portrait';
  }

  function getActiveBundle(forceReload = false) {
    if (!forceReload && window.__REKON_BUNDLE__ && window.__REKON_BUNDLE__.school) {
      state.bundle = window.__REKON_BUNDLE__;
      state.lastKey = state.bundle.school.key || null;
      return state.bundle;
    }
    if (window.AmbuluStore) {
      const sess = window.AmbuluStore.getSession();
      if (sess && sess.key) {
        const b = window.AmbuluStore.loadBundle(sess.key);
        state.bundle = b;
        state.lastKey = sess.key;
        return b;
      }
    }
    return null;
  }

  function renderSubFilters(ds) {
    const subWrap = document.getElementById('cetakSubFilterWrap');
    if (!subWrap) return;

    const fid = state.formatId;
    let html = '';

    if (fid === 'format1') {
      const modeOpts = [
        ['summary', 'Rekapitulasi 1 Tabel'],
        ['all', `Semua Barang (${ds.items.length} Kartu)`],
        ['single', 'Pilih 1 Barang']
      ].map(([v, l]) => `<option value="${v}" ${state.f1Mode === v ? 'selected' : ''}>${l}</option>`).join('');

      const itemOpts = ds.items.map((it) =>
        `<option value="${it.no_urut}" ${String(state.itemKey) === String(it.no_urut) ? 'selected' : ''}>${it.no_urut}. ${it.uraian} (${it.masuk_qty || it.akhir_qty} ${it.satuan})</option>`
      ).join('');

      html = `
        <label class="cetak-filter-label">Tampilan
          <select id="cetakF1Mode">${modeOpts}</select>
        </label>
        ${state.f1Mode === 'single' ? `
          <label class="cetak-filter-label">Barang
            <select id="cetakItemSelect" style="max-width:260px;">${itemOpts}</select>
          </label>
        ` : ''}
      `;
    } else if (fid === 'kartu_barang') {
      const opts = [`<option value="ALL" ${state.itemKey === 'ALL' ? 'selected' : ''}>Semua Barang (${ds.items.length} Kartu)</option>`]
        .concat(ds.items.map((it) =>
          `<option value="${it.no_urut}" ${String(state.itemKey) === String(it.no_urut) ? 'selected' : ''}>${it.no_urut}. ${it.uraian}</option>`
        ));
      html = `
        <label class="cetak-filter-label">Pilih Barang
          <select id="cetakItemSelect" style="max-width:280px;">${opts.join('')}</select>
        </label>
      `;
    } else if (fid === 'format2') {
      const opts = [`<option value="ALL" ${state.docKey === 'ALL' ? 'selected' : ''}>Semua BAST Pengadaan (${ds.bastBatches.length} BPU)</option>`]
        .concat(ds.bastBatches.map((d) =>
          `<option value="${d.key}" ${state.docKey === d.key ? 'selected' : ''}>#${d.seq} — ${d.no_bpu} (${d.toko})</option>`
        ));
      html = `
        <label class="cetak-filter-label">Pilih BPU / Toko
          <select id="cetakDocSelect" style="max-width:280px;">${opts.join('')}</select>
        </label>
      `;
    } else if (fid === 'format3' || fid === 'format5' || fid === 'format6') {
      const opts = [`<option value="ALL" ${state.docKey === 'ALL' ? 'selected' : ''}>Semua Dokumen (${ds.distBatches.length} BPU)</option>`]
        .concat(ds.distBatches.map((d) =>
          `<option value="${d.key}" ${state.docKey === d.key ? 'selected' : ''}>#${d.seq} — ${d.no_bpu} (${d.yang_meminta})</option>`
        ));
      html = `
        <label class="cetak-filter-label">Pilih Dokumen
          <select id="cetakDocSelect" style="max-width:280px;">${opts.join('')}</select>
        </label>
      `;
    }

    subWrap.innerHTML = html;

    const f1Sel = document.getElementById('cetakF1Mode');
    if (f1Sel) {
      f1Sel.addEventListener('change', (e) => {
        state.f1Mode = e.target.value;
        if (state.f1Mode === 'single' && (!state.itemKey || state.itemKey === 'ALL') && ds.items.length) {
          state.itemKey = String(ds.items[0].no_urut);
        }
        renderPreview(false);
      });
    }

    const itemSel = document.getElementById('cetakItemSelect');
    if (itemSel) {
      itemSel.addEventListener('change', (e) => {
        state.itemKey = e.target.value;
        renderPreview(false);
      });
    }

    const docSel = document.getElementById('cetakDocSelect');
    if (docSel) {
      docSel.addEventListener('change', (e) => {
        state.docKey = e.target.value;
        renderPreview(false);
      });
    }
  }

  function renderPreview(forceReload = false) {
    const stage = document.getElementById('cetakPreviewStage');
    const summaryBar = document.getElementById('cetakSummaryInfo');
    if (!stage) return;

    ensurePrintPageStyle();
    const bundle = getActiveBundle(forceReload);
    if (!bundle || !bundle.school) {
      stage.innerHTML = '<div class="print-sheet portrait"><p class="text-center">Silakan login terlebih dahulu menggunakan kode akses lembaga.</p></div>';
      return;
    }

    const result = window.PrintTemplates.render(state.formatId, bundle, {
      periodKey: state.periodKey,
      f1Mode: state.f1Mode,
      itemKey: state.itemKey,
      docKey: state.docKey,
      paperSize: state.paperSize,
      orientation: state.orientation
    });

    renderSubFilters(result.dataset);
    stage.innerHTML = result.html;

    if (summaryBar) {
      const t = result.dataset.totals;
      const fid = state.formatId;
      if (fid === 'rekap_jasa') {
        const jRows = result.dataset.rawJasaFiltered || [];
        const jTotal = jRows.reduce((a, r) => a + Math.round((Number(r.vol) || 0) * (Number(r.harga_satuan) || 0)), 0);
        summaryBar.innerHTML = `<span><strong>${result.dataset.school.nama_lembaga}</strong></span> &nbsp;|&nbsp; <span>Rincian Jasa: <strong>${jRows.length} baris</strong></span> &nbsp;|&nbsp; <span>Total: <strong>Rp ${jTotal.toLocaleString('id-ID')}</strong></span>`;
      } else if (fid.startsWith('rekap_kib_')) {
        const sheetMap = {
          rekap_kib_b_kap: 'KIB B KAPITALISASI',
          rekap_kib_b_nonkap: 'KIB B TIDAK KAPITALISASI',
          rekap_kib_e_kap: 'KIB E KAPITALISASI',
          rekap_kib_e_nonkap: 'KIB E TIDAK KAPITALISASI'
        };
        const target = sheetMap[fid];
        const mRows = (result.dataset.rawModalFiltered || []).filter((m) => m.target_sheet === target);
        const mTotal = mRows.reduce((a, m) => a + Math.round((Number(m.vol) || 1) * (Number(m.harga_satuan) || 0)), 0);
        summaryBar.innerHTML = `<span><strong>${result.dataset.school.nama_lembaga}</strong></span> &nbsp;|&nbsp; <span>${target}: <strong>${mRows.length} unit</strong></span> &nbsp;|&nbsp; <span>Total: <strong>Rp ${mTotal.toLocaleString('id-ID')}</strong></span>`;
      } else {
        summaryBar.innerHTML = `
          <span><strong>${result.dataset.school.nama_lembaga}</strong></span> &nbsp;|&nbsp;
          <span>Periode: <strong>${result.dataset.range.label}</strong></span> &nbsp;|&nbsp;
          <span>Item: <strong>${result.dataset.items.length}</strong></span> &nbsp;|&nbsp;
          <span>Masuk: <strong>Rp ${(t.masuk_rp || 0).toLocaleString('id-ID')}</strong></span> &nbsp;|&nbsp;
          <span>Keluar: <strong>Rp ${(t.keluar_rp || 0).toLocaleString('id-ID')}</strong></span> &nbsp;|&nbsp;
          <span>Sisa: <strong>Rp ${(t.akhir_rp || 0).toLocaleString('id-ID')}</strong></span>
        `;
      }
    }
  }

  function openFormat(formatId) {
    if (!formatId) return;
    state.formatId = formatId;
    state.docKey = 'ALL';
    state.itemKey = 'ALL';
    state.orientation = defaultOrientationFor(formatId);
    const oriSel = document.getElementById('cetakOrientation');
    if (oriSel) oriSel.value = state.orientation;
    document.querySelectorAll('#cetakFormatTabs .format-tab').forEach((el) => {
      el.classList.toggle('active', el.dataset.format === formatId);
    });
    renderPreview(false);
  }

  function bindUi() {
    const pillsWrap = document.getElementById('cetakFormatTabs');
    if (pillsWrap) {
      const formats = window.PrintTemplates.FORMAT_META || [];
      pillsWrap.innerHTML = formats.map((f) =>
        `<button type="button" class="format-tab ${state.formatId === f.id ? 'active' : ''}" data-format="${f.id}">${f.label}</button>`
      ).join('');

      pillsWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('.format-tab');
        if (!btn) return;
        state.formatId = btn.dataset.format;
        state.docKey = 'ALL';
        state.itemKey = 'ALL';
        state.orientation = defaultOrientationFor(state.formatId);
        const oriSel = document.getElementById('cetakOrientation');
        if (oriSel) oriSel.value = state.orientation;
        pillsWrap.querySelectorAll('.format-tab').forEach((el) => {
          el.classList.toggle('active', el.dataset.format === state.formatId);
        });
        renderPreview(false);
      });
    }

    const periodSel = document.getElementById('cetakPeriodSelect');
    if (periodSel) {
      periodSel.addEventListener('change', (e) => {
        state.periodKey = e.target.value;
        state.docKey = 'ALL';
        state.itemKey = 'ALL';
        renderPreview(false);
      });
    }

    const paperSel = document.getElementById('cetakPaperSize');
    if (paperSel) {
      paperSel.addEventListener('change', (e) => {
        state.paperSize = e.target.value;
        renderPreview(false);
      });
    }

    const oriSel = document.getElementById('cetakOrientation');
    if (oriSel) {
      oriSel.addEventListener('change', (e) => {
        state.orientation = e.target.value;
        renderPreview(false);
      });
    }

    const btnPrint = document.getElementById('btnCetakPrintPdf');
    if (btnPrint) {
      btnPrint.addEventListener('click', () => {
        ensurePrintPageStyle();
        window.print();
      });
    }

    const btnRefresh = document.getElementById('btnCetakRefresh');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => renderPreview(true));
    }

    window.addEventListener('rekon:bundle-updated', (e) => {
      const detail = e.detail || {};
      const nextKey = detail.bundle?.school?.key || null;
      const changedSchool = nextKey && nextKey !== state.lastKey;
      state.bundle = detail.bundle || null;
      state.lastKey = nextKey;
      if (changedSchool) {
        state.docKey = 'ALL';
        state.itemKey = 'ALL';
      }
      renderPreview(false);
    });

    const cetakNavBtn = document.querySelector('.nav-item[data-tab="cetak"]');
    if (cetakNavBtn) {
      cetakNavBtn.addEventListener('click', () => renderPreview(false));
    }
  }

  document.addEventListener('DOMContentLoaded', bindUi);

  return { renderPreview, openFormat, state };
})();
