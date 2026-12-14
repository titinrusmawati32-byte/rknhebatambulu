'use strict';

window.PrintMenu = (function () {
  const state = {
    categoryId: 'pers',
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

  const FORMAT_GROUPS = [
    {
      id: 'pers',
      label: '📦 Persediaan (Format 1–9)',
      ids: ['format1', 'format2', 'format3', 'format4', 'format5', 'format6', 'format7', 'format8b', 'format8t', 'kartu_barang']
    },
    {
      id: 'rincian',
      label: '📋 Rincian Belanja',
      ids: ['rekap_persediaan', 'rekap_jasa', 'rekap_pemeliharaan']
    },
    {
      id: 'kib',
      label: '🏛️ Modal / KIB (B & E)',
      ids: ['rekap_kib_b_kap', 'rekap_kib_b_nonkap', 'rekap_kib_e_kap', 'rekap_kib_e_nonkap']
    },
    {
      id: 'lpj',
      label: '📁 Sampul, Verifikasi & Rekap',
      ids: ['cover_rekon', 'lembar_verifikasi', 'rekap_barjas', 'rekap_modal']
    }
  ];

  const SHORT_CODE_MAP = {
    format1: 'F1',
    format2: 'F2',
    format3: 'F3',
    format4: 'F4',
    format5: 'F5',
    format6: 'F6',
    format7: 'F7',
    format8b: 'F8B',
    format8t: 'F8T',
    kartu_barang: 'F9',
    rekap_persediaan: 'RP',
    rekap_jasa: 'RJ',
    rekap_pemeliharaan: 'RM',
    rekap_kib_b_kap: 'KIB B+',
    rekap_kib_b_nonkap: 'KIB B-',
    rekap_kib_e_kap: 'KIB E+',
    rekap_kib_e_nonkap: 'KIB E-',
    cover_rekon: 'CV',
    lembar_verifikasi: 'LV',
    rekap_barjas: 'RBJ',
    rekap_modal: 'RMD'
  };

  function shortLabel(meta) {
    return String(meta.label || meta.id)
      .replace(/^Format \d+(\s*[BT])?\s*[—-]\s*/i, '')
      .replace(/\s*\(Format 9\)/i, '');
  }

  function findGroupFor(formatId) {
    return FORMAT_GROUPS.find((g) => g.ids.includes(formatId)) || FORMAT_GROUPS[FORMAT_GROUPS.length - 1];
  }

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

  function getGroupedFormats() {
    const allMeta = window.PrintTemplates?.FORMAT_META || [];
    const byId = new Map(allMeta.map((m) => [m.id, m]));
    const used = new Set();
    const groups = FORMAT_GROUPS.map((g) => {
      const items = g.ids.map((id) => byId.get(id)).filter(Boolean);
      items.forEach((it) => used.add(it.id));
      return { ...g, items };
    });
    const extras = allMeta.filter((m) => !used.has(m.id));
    if (extras.length && groups.length) {
      groups[groups.length - 1].items.push(...extras);
    }
    return groups;
  }

  function renderFormatSelector() {
    const groups = getGroupedFormats();
    const activeGroup = groups.find((g) => g.id === state.categoryId) || groups[0];
    if (activeGroup) state.categoryId = activeGroup.id;

    const catWrap = document.getElementById('cetakCatTabs');
    if (catWrap) {
      catWrap.innerHTML = groups.map((g) => `
        <button type="button" class="cetak-cat-tab ${g.id === state.categoryId ? 'active' : ''}" data-cat="${g.id}">
          <span>${g.label}</span>
          <span class="cat-count">${g.items.length}</span>
        </button>
      `).join('');
    }

    const pillsWrap = document.getElementById('cetakFormatTabs');
    if (pillsWrap && activeGroup) {
      pillsWrap.innerHTML = activeGroup.items.map((f) => {
        const badge = SHORT_CODE_MAP[f.id] || f.id.slice(0, 4).toUpperCase();
        return `<button type="button" class="format-tab ${state.formatId === f.id ? 'active' : ''}" data-format="${f.id}">
          <span class="format-code-badge">${badge}</span>
          <span>${shortLabel(f)}</span>
        </button>`;
      }).join('');
    }

    const quickSel = document.getElementById('cetakQuickJump');
    if (quickSel) {
      quickSel.innerHTML = groups.map((g) => `
        <optgroup label="${g.label}">
          ${g.items.map((f) => `<option value="${f.id}" ${state.formatId === f.id ? 'selected' : ''}>${f.label}</option>`).join('')}
        </optgroup>
      `).join('');
    }
  }

  function openFormat(formatId) {
    if (!formatId) return;
    state.formatId = formatId;
    state.categoryId = findGroupFor(formatId).id;
    state.docKey = 'ALL';
    state.itemKey = 'ALL';
    state.orientation = defaultOrientationFor(formatId);
    const oriSel = document.getElementById('cetakOrientation');
    if (oriSel) oriSel.value = state.orientation;
    renderFormatSelector();
    renderPreview(false);
  }

  function bindUi() {
    renderFormatSelector();

    const catWrap = document.getElementById('cetakCatTabs');
    if (catWrap) {
      catWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('.cetak-cat-tab');
        if (!btn) return;
        const catId = btn.dataset.cat;
        const groups = getGroupedFormats();
        const grp = groups.find((g) => g.id === catId);
        if (!grp || !grp.items.length) return;
        state.categoryId = grp.id;
        if (!grp.items.some((it) => it.id === state.formatId)) {
          openFormat(grp.items[0].id);
        } else {
          renderFormatSelector();
        }
      });
    }

    const quickSel = document.getElementById('cetakQuickJump');
    if (quickSel) {
      quickSel.addEventListener('change', (e) => {
        if (e.target.value) openFormat(e.target.value);
      });
    }

    const pillsWrap = document.getElementById('cetakFormatTabs');
    if (pillsWrap) {
      pillsWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('.format-tab');
        if (!btn) return;
        openFormat(btn.dataset.format);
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
