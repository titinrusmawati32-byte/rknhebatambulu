'use strict';

(function () {
  const Store = window.AmbuluStore;
  const Reconciler = window.BrowserReconciler;

  const state = {
    sessionKey: null,
    bundle: null,
    bhpItems: [],
    modalFilter: 'ALL',
    persSearch: '',
    comServerAvailable: false,
    serverMode: '',
    latestUpdateInfo: null
  };

  const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, type = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `toast ${type}`;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 4200);
  }

  function persistBundle(nextBundle) {
    if (!state.sessionKey) return;
    state.bundle = Store.saveBundle(state.sessionKey, nextBundle);
    renderBundle();
  }

  function populateLoginSelect() {
    const sel = document.getElementById('loginSchoolSelect');
    if (!sel) return;
    const refs = Store.getRefs();
    sel.innerHTML = '<option value="">-- Deteksi Otomatis dari Kode Akses --</option>' +
      (refs.schools || []).map((s) =>
        `<option value="${esc(s.key)}">${s.no}. ${esc(s.nama_lembaga)} (${esc(s.desa)})</option>`
      ).join('');
  }

  function showLoginGate() {
    document.getElementById('loginOverlay').classList.remove('hidden');
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('loginAccessCode').value = '';
  }

  function enterWorkspace(key) {
    state.sessionKey = key;
    state.bundle = Store.loadBundle(key);
    document.getElementById('loginOverlay').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    renderBundle();
    checkLiteUpdate(true);
  }

  function renderBundle() {
    const b = state.bundle;
    if (!b || !b.school) return;
    const { school, summary } = b;
    const stats = Store.getStorageStats(state.sessionKey);

    document.getElementById('sideSchoolName').textContent = school.nama_lembaga;
    document.getElementById('sideSchoolMeta').textContent = `NPSN ${school.npsn || '-'} · ${school.kode_lokasi || '-'}`;
    document.getElementById('sideStorageInfo').textContent = `Tersimpan lokal (${stats.kb} KB)`;
    const avEl = document.getElementById('sideSchoolAvatar');
    if (avEl) {
      const words = String(school.nama_lembaga || 'SD').replace(/^SDN\s+/i, '').trim().split(/\s+/);
      const init = words.length >= 2
        ? (words[0].charAt(0) + (words[1].match(/\d+/) ? words[1].slice(0, 2) : words[1].charAt(0)))
        : (words[0] || 'SD').slice(0, 2);
      avEl.textContent = init.toUpperCase();
    }

    document.getElementById('activeSchoolName').textContent = school.nama_lembaga;
    document.getElementById('activeSchoolMeta').textContent =
      `Kec. AMBULU · NPSN ${school.npsn || '-'} · Kode Lokasi ${school.kode_lokasi || '-'} · ${school.tahap || '-'}`;

    const activeStage = b.stage || Store.getActiveStage(state.sessionKey);
    const hasThp2 = Store.hasStage(state.sessionKey, 'THP2');
    const btnT1 = document.getElementById('btnStageThp1');
    const btnT2 = document.getElementById('btnStageThp2');
    const stBanner = document.getElementById('stageStatusBanner');
    if (btnT1 && btnT2) {
      btnT1.className = `btn-stage ${activeStage === 'THP1' ? 'active' : ''}`;
      btnT1.textContent = activeStage === 'THP1' ? '✓ Tahap 1 (Jan–Jun) · Aktif' : '✓ Tahap 1 (Jan–Jun) · Tersimpan';
      btnT2.className = `btn-stage ${activeStage === 'THP2' ? 'active' : (hasThp2 ? '' : 'create-mode')}`;
      btnT2.textContent = hasThp2
        ? (activeStage === 'THP2' ? '✓ Tahap 2 (Jul–Des) · Aktif' : '✓ Tahap 2 (Jul–Des) · Tersimpan')
        : '+ Create Tahap 2 (Jul–Des)';
    }
    if (stBanner) {
      stBanner.className = `stage-banner no-print ${activeStage === 'THP2' ? 'is-thp2' : ''}`;
      stBanner.innerHTML = activeStage === 'THP2'
        ? `<div><strong>Ruang Kerja Aktif: Tahap 2 (Juli – Desember)</strong> — Data <strong>Tahap 1</strong> tetap tersimpan aman di aplikasi.</div><span>Siap lanjut input / rekon Tahap 2</span>`
        : `<div><strong>Ruang Kerja Aktif: Tahap 1 (Januari – Juni)</strong> — Data tersimpan terpisah${hasThp2 ? ' dari Tahap 2' : ' (klik + Create Tahap 2 jika ingin melanjutkan ke Tahap 2)'}.</div><span>Aman · Tidak tertimpa</span>`;
    }

    const updatedStr = b.updatedAt ? new Date(b.updatedAt).toLocaleString('id-ID') : 'Baru dimuat';
    const lblSaved = document.getElementById('lblLastSaved');
    if (lblSaved) lblSaved.textContent = updatedStr;

    const pill = document.getElementById('rekonStatusBadge');
    if (summary.bkuActiveTotal === null) {
      pill.textContent = 'Data Tersimpan Lokal';
      pill.className = 'status-pill ok';
    } else if (summary.selisih === 0) {
      pill.textContent = 'KLOP vs BKU (Selisih Rp 0)';
      pill.className = 'status-pill ok';
    } else {
      pill.textContent = `Selisih ${rp(summary.selisih)}`;
      pill.className = 'status-pill warn';
    }

    document.getElementById('kpiGrand').textContent = rp(summary.grandTotal);
    document.getElementById('kpiBkuNote').textContent =
      summary.bkuActiveTotal !== null ? `BKU Belanja: ${rp(summary.bkuActiveTotal)}` : (school.periode_label || 'Tahun 2026');
    document.getElementById('kpiPers').textContent = rp(summary.persTotal);
    document.getElementById('kpiPersSub').textContent = `${summary.persCount} baris · ${summary.persNotaCount} nota`;
    const otherOpsTotal = (summary.pemeliharaanTotal || 0) + (summary.nonPersTotal || 0) + (summary.perjalananTotal || 0);
    const otherOpsCount = (summary.pemeliharaanCount || 0) + (summary.nonPersCount || 0) + (summary.perjalananCount || 0);
    document.getElementById('kpiJasa').textContent = rp(summary.jasaTotal);
    document.getElementById('kpiJasaSub').textContent = otherOpsCount > 0
      ? `${summary.jasaCount} Jasa + ${otherOpsCount} Pemeliharaan/Non-Pers/Perjadin (${rp(otherOpsTotal)})`
      : `${summary.jasaCount} baris BPU`;
    document.getElementById('kpiModal').textContent = rp(summary.modalTotal);
    document.getElementById('kpiModalSub').textContent = `${summary.modalCount} unit KIB`;

    document.getElementById('badgePers').textContent = summary.persCount;
    document.getElementById('badgeJasa').textContent = summary.jasaCount + otherOpsCount;
    document.getElementById('badgeModal').textContent = summary.modalCount;

    const k = summary.kibTotals;
    document.getElementById('dashKibBody').innerHTML = `
      <tr><td>KIB B KAPITALISASI</td><td>Non-buku &ge; batas (300rb / 500rb / 1jt)</td><td class="num"><strong>${rp(k['KIB B KAPITALISASI'])}</strong></td></tr>
      <tr><td>KIB B TIDAK KAPITALISASI</td><td>Non-buku &lt; batas kapitalisasi</td><td class="num"><strong>${rp(k['KIB B TIDAK KAPITALISASI'])}</strong></td></tr>
      <tr><td>KIB E KAPITALISASI</td><td>Khusus Buku &ge; Rp 100.000</td><td class="num"><strong>${rp(k['KIB E KAPITALISASI'])}</strong></td></tr>
      <tr><td>KIB E TIDAK KAPITALISASI</td><td>Khusus Buku &lt; Rp 100.000</td><td class="num"><strong>${rp(k['KIB E TIDAK KAPITALISASI'])}</strong></td></tr>
    `;

    const ccEl = document.getElementById('dashCrossCheck');
    if (ccEl) {
      const hasBku = summary.bkuActiveTotal !== null;
      const diffPers = hasBku ? summary.persTotal - summary.bkuPersTotal : 0;
      const diffJasa = hasBku ? summary.jasaTotal - summary.bkuJasaTotal : 0;
      const diffPem = hasBku ? (summary.pemeliharaanTotal || 0) - (summary.bkuPemeliharaanTotal || 0) : 0;
      const diffNonP = hasBku ? (summary.nonPersTotal || 0) - (summary.bkuNonPersTotal || 0) : 0;
      const diffPerj = hasBku ? (summary.perjalananTotal || 0) - (summary.bkuPerjalananTotal || 0) : 0;
      const diffMod = hasBku ? summary.modalTotal - summary.bkuModalTotal : 0;
      const optRows = [
        { label: 'Pemeliharaan (5.1.02.03)', src: 'Mengacu BKU + RKAS &rarr; Sheet PEMELIHARAAN', val: summary.pemeliharaanTotal || 0, bkuVal: summary.bkuPemeliharaanTotal || 0, diff: diffPem },
        { label: 'Pakai Habis Non Persediaan', src: 'Makan/Minum BKU + RKAS &rarr; Sheet NON PERSEDIAAN', val: summary.nonPersTotal || 0, bkuVal: summary.bkuNonPersTotal || 0, diff: diffNonP },
        { label: 'Perjalanan Dinas (5.1.02.04)', src: 'Mengacu BKU + RKAS &rarr; Sheet PERJALANAN DINAS', val: summary.perjalananTotal || 0, bkuVal: summary.bkuPerjalananTotal || 0, diff: diffPerj }
      ].filter((r) => r.val > 0 || r.bkuVal > 0);
      ccEl.innerHTML = `
        <tr><td>Persediaan (5.1.02.01)</td><td>BHP &rarr; Format 1–8 &amp; Kartu Barang</td><td class="num">${rp(summary.persTotal)}</td><td class="num">${hasBku ? rp(summary.bkuPersTotal) : '-'}</td><td class="num"><strong>${hasBku ? rp(diffPers) : '-'}</strong></td></tr>
        <tr><td>Jasa, Sewa &amp; Kursus (5.1.02.02)</td><td>Mengacu BKU + RKAS</td><td class="num">${rp(summary.jasaTotal)}</td><td class="num">${hasBku ? rp(summary.bkuJasaTotal) : '-'}</td><td class="num"><strong>${hasBku ? rp(diffJasa) : '-'}</strong></td></tr>
        ${optRows.map((r) => `<tr><td>${r.label}</td><td>${r.src}</td><td class="num">${rp(r.val)}</td><td class="num">${hasBku ? rp(r.bkuVal) : '-'}</td><td class="num"><strong>${hasBku ? rp(r.diff) : '-'}</strong></td></tr>`).join('')}
        <tr><td>Belanja Modal KIB B &amp; E (5.2)</td><td>BHM &rarr; KIB Kapitalisasi / Non-Kapitalisasi + Seri</td><td class="num">${rp(summary.modalTotal)}</td><td class="num">${hasBku ? rp(summary.bkuModalTotal) : '-'}</td><td class="num"><strong>${hasBku ? rp(diffMod) : '-'}</strong></td></tr>
        <tr style="background:#f8fafc;"><td><strong>TOTAL REKONSILIASI</strong></td><td><strong>Gabungan 4 Sumber</strong></td><td class="num"><strong>${rp(summary.grandTotal)}</strong></td><td class="num"><strong>${hasBku ? rp(summary.bkuActiveTotal) : '-'}</strong></td><td class="num"><strong>${hasBku ? rp(summary.selisih) : '-'}</strong></td></tr>
      `;
    }

    const rkasSt = document.getElementById('statusRkas');
    if (rkasSt) rkasSt.textContent = (b.rkas || []).length ? `✓ ${b.rkas.length} baris RKAS tersimpan` : 'Pilih file RKAS...';
    const bkuSt = document.getElementById('statusBku');
    if (bkuSt) bkuSt.textContent = (b.bku || []).length ? `✓ ${b.bku.length} baris BKU tersimpan` : 'Pilih file BKU...';
    const bhpSt = document.getElementById('statusBhp');
    if (bhpSt) bhpSt.textContent = (b.bhp || []).length ? `✓ ${b.bhp.length} item BHP tersimpan` : (b.persediaan?.length ? `(${b.persediaan.length} baris dari seed/BKU)` : 'Pilih file BHP...');
    const bhmSt = document.getElementById('statusBhm');
    if (bhmSt) bhmSt.textContent = (b.bhm || []).length ? `✓ ${b.bhm.length} item BHM tersimpan` : (b.modal?.length ? `(${b.modal.length} unit KIB tersimpan)` : 'Pilih file BHM...');

    const clrRkas = document.getElementById('btnClearRkas');
    if (clrRkas) clrRkas.hidden = !(b.rkas && b.rkas.length > 0);
    const clrBku = document.getElementById('btnClearBku');
    if (clrBku) clrBku.hidden = !(b.bku && b.bku.length > 0);
    const clrBhp = document.getElementById('btnClearBhp');
    if (clrBhp) clrBhp.hidden = !(b.bhp && b.bhp.length > 0);
    const clrBhm = document.getElementById('btnClearBhm');
    if (clrBhm) clrBhm.hidden = !(b.bhm && b.bhm.length > 0);

    const form = document.getElementById('formIdentitas');
    if (form) {
      form.querySelectorAll('input[name]').forEach((input) => {
        input.value = school[input.name] != null ? school[input.name] : '';
      });
    }
    const prevDinas = document.getElementById('prevLogoDinas');
    if (prevDinas) prevDinas.src = school.logo_dinas_dataurl || 'assets/logo-jember.jpg';
    const prevLembaga = document.getElementById('prevLogoLembaga');
    if (prevLembaga) prevLembaga.src = school.logo_lembaga_dataurl || 'assets/logo-tutwuri.jpg';

    const syncTtdPreview = (imgId, emptyId, dataUrl) => {
      const imgEl = document.getElementById(imgId);
      const emptyEl = document.getElementById(emptyId);
      if (!imgEl || !emptyEl) return;
      if (dataUrl) {
        imgEl.src = dataUrl;
        imgEl.classList.remove('hidden');
        emptyEl.classList.add('hidden');
      } else {
        imgEl.removeAttribute('src');
        imgEl.classList.add('hidden');
        emptyEl.classList.remove('hidden');
      }
    };
    syncTtdPreview('prevTtdKs', 'emptyTtdKs', school.ttd_ks_dataurl);
    syncTtdPreview('prevTtdBendahara', 'emptyTtdBendahara', school.ttd_bendahara_dataurl);
    syncTtdPreview('prevTtdPengurus', 'emptyTtdPengurus', school.ttd_pengurus_dataurl);

    renderPenerimaMaster();
    renderBulkPenerimaSelect();
    renderPersTable();
    renderJasaTable();
    renderModalTable();

    window.__REKON_ACTIVE_ID__ = school.key;
    window.__REKON_BUNDLE__ = b;
    window.dispatchEvent(new CustomEvent('rekon:bundle-updated', {
      detail: { activeId: school.key, bundle: b }
    }));
  }

  function getPenerimaList() {
    const b = state.bundle;
    if (!b) return [];
    return Array.isArray(b.penerima_list) ? b.penerima_list : [];
  }

  function renderPenerimaMaster() {
    const tbody = document.getElementById('tbodyPenerimaMaster');
    if (!tbody || !state.bundle) return;
    const list = getPenerimaList();
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted" style="text-align:center;padding:14px;">Belum ada nama penerima. Klik <strong>+ Tambah Penerima</strong> untuk menambahkan guru/operator.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map((it, idx) => `
      <tr data-pidx="${idx}">
        <td>${idx + 1}</td>
        <td><input class="cell-input" data-pfield="nama" value="${esc(it.nama || '')}" placeholder="Nama penerima..." style="width:100%;" /></td>
        <td><input class="cell-input" data-pfield="nip" value="${esc(it.nip || '-')}" placeholder="NIP / -" style="width:100%;" /></td>
        <td><input class="cell-input" data-pfield="jabatan" value="${esc(it.jabatan || '')}" placeholder="Mis. Guru Kelas / Operator" style="width:100%;" /></td>
        <td>
          <div style="display:flex;align-items:center;gap:6px;">
            ${it.ttd_dataurl ? `<img src="${esc(it.ttd_dataurl)}" alt="TTD" style="height:26px;max-width:60px;object-fit:contain;background:#fff;border-radius:4px;padding:2px;" />` : '<span class="muted" style="font-size:11px;">Belum</span>'}
            <label class="btn btn-primary" style="cursor:pointer;padding:4px 8px;font-size:11px;">
              Upload
              <input type="file" accept="image/*" data-ttd-penerima="${idx}" hidden />
            </label>
            ${it.ttd_dataurl ? `<button type="button" class="btn btn-secondary" data-clear-ttd-penerima="${idx}" style="padding:4px 7px;font-size:11px;" title="Hapus TTD">×</button>` : ''}
          </div>
        </td>
        <td><button type="button" class="btn btn-secondary" data-del-penerima="${idx}" style="padding:5px 10px;font-size:12px;">Hapus</button></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('[data-ttd-penerima]').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(inp.dataset.ttdPenerima);
        const file = e.target.files[0];
        e.target.value = '';
        if (!file || !state.bundle) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const scale = Math.min(1, 480 / Math.max(img.width || 1, img.height || 1));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/png');
            const nextList = getPenerimaList().map((p, i) => (i === idx ? { ...p, ttd_dataurl: dataUrl } : p));
            persistBundle({ ...state.bundle, penerima_list: nextList });
            toast('TTD Pemakai Barang berhasil disimpan', 'success');
          };
          img.onerror = () => toast('File gambar TTD tidak valid.', 'error');
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
    });

    tbody.querySelectorAll('[data-clear-ttd-penerima]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.clearTtdPenerima);
        const nextList = getPenerimaList().map((p, i) => {
          if (i !== idx) return p;
          const copy = { ...p };
          delete copy.ttd_dataurl;
          return copy;
        });
        persistBundle({ ...state.bundle, penerima_list: nextList });
        toast('TTD Pemakai Barang dihapus', 'info');
      });
    });

    tbody.querySelectorAll('[data-del-penerima]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delPenerima);
        const nextList = getPenerimaList().filter((_, i) => i !== idx);
        persistBundle({ ...state.bundle, penerima_list: nextList });
        toast('Nama penerima dihapus dari daftar', 'info');
      });
    });
  }

  function renderBulkPenerimaSelect() {
    const sel = document.getElementById('bulkPenerimaSelect');
    if (!sel) return;
    const list = getPenerimaList().filter((x) => String(x.nama || '').trim());
    sel.innerHTML = '<option value="">-- Pilih Penerima dari Daftar --</option>' +
      list.map((p) => `<option value="${esc(p.nama)}">${esc(p.nama)}${p.jabatan ? ' (' + esc(p.jabatan) + ')' : ''}</option>`).join('');
  }

  function renderPersTable() {
    const b = state.bundle;
    const tbody = document.getElementById('tbodyPers');
    if (!b || !tbody) return;
    const masterPenerima = getPenerimaList().filter((x) => String(x.nama || '').trim());
    const q = state.persSearch.trim().toLowerCase();
    const list = (b.persediaan || []).filter((p) =>
      !q || [p.uraian, p.no_bukti, p.toko, p.pemilik_toko, p.jenis_barang, p.penerima].join(' ').toLowerCase().includes(q)
    );
    tbody.innerHTML = list.map((p, idx) => {
      const curPen = String(p.penerima || '').trim();
      const inMaster = masterPenerima.some((m) => m.nama === curPen);
      const optionsHtml = [
        '<option value="">-- Pilih Penerima --</option>',
        ...masterPenerima.map((m) =>
          `<option value="${esc(m.nama)}" ${curPen === m.nama ? 'selected' : ''}>${esc(m.nama)}${m.jabatan ? ' (' + esc(m.jabatan) + ')' : ''}</option>`
        ),
        ...(curPen && !inMaster ? [`<option value="${esc(curPen)}" selected>${esc(curPen)}</option>`] : []),
        '<option value="__MANUAL__">+ Ketik Nama Baru...</option>'
      ].join('');

      return `
      <tr data-id="${p.id || idx + 1}">
        <td>${p.no_urut}</td>
        <td><input class="cell-input" type="date" data-field="tgl_kwitansi" value="${esc(p.tgl_kwitansi || '')}" /></td>
        <td><input class="cell-input" type="date" data-field="tgl_nota" value="${esc(p.tgl_nota || '')}" /></td>
        <td><code>${esc(p.no_bukti)}</code></td>
        <td>${esc(p.uraian)}</td>
        <td>${p.vol}</td>
        <td>${esc(p.satuan)}</td>
        <td class="num">${rp(p.harga_satuan)}</td>
        <td class="num"><strong>${rp(Math.round((Number(p.vol) || 0) * (Number(p.harga_satuan) || 0)))}</strong></td>
        <td><input class="cell-input" data-field="toko" value="${esc(p.toko || '')}" placeholder="Nama Toko" /></td>
        <td><input class="cell-input" data-field="pemilik_toko" value="${esc(p.pemilik_toko || '')}" placeholder="Pemilik Toko" /></td>
        <td><select class="cell-select" data-field="penerima" style="min-width:170px;">${optionsHtml}</select></td>
        <td><input class="cell-input" type="date" data-field="out_date" value="${esc(p.out_date || '')}" /></td>
        <td><input class="cell-input" type="number" data-field="vol_keluar" value="${p.vol_keluar}" style="width:64px" /></td>
        <td><small>${esc(p.jenis_barang || '-')}</small><br><code>${esc(p.kode_barang || '-')}</code></td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('input, select').forEach((el) => {
      el.addEventListener('change', () => {
        const rowId = Number(el.closest('tr').dataset.id);
        const field = el.dataset.field;
        let val = field === 'vol_keluar' ? Number(el.value || 0) : el.value;
        let extraPatch = {};

        if (field === 'penerima') {
          if (val === '__MANUAL__') {
            const custom = window.prompt('Ketik nama penerima barang:');
            if (!custom || !custom.trim()) {
              renderPersTable();
              return;
            }
            val = custom.trim();
            const curList = getPenerimaList();
            if (!curList.some((m) => m.nama.toUpperCase() === val.toUpperCase())) {
              curList.push({ nama: val, nip: '-', jabatan: 'Pemakai Barang' });
              state.bundle.penerima_list = curList;
            }
          }
          const matched = getPenerimaList().find((m) => m.nama === val);
          if (matched) {
            extraPatch = { nip_penerima: matched.nip || '-', jabatan_penerima: matched.jabatan || 'Pemakai Barang' };
          }
        }

        const nextPers = (state.bundle.persediaan || []).map((item, idx) => {
          if (Number(item.id || idx + 1) !== rowId) return item;
          const updated = { ...item, [field]: val, ...extraPatch };
          if (field === 'vol_keluar') {
            updated.sisa_vol = Math.max(0, (Number(updated.vol) || 0) - val);
          }
          return updated;
        });
        persistBundle({ ...state.bundle, persediaan: nextPers });
        toast('Persediaan disimpan di localStorage', 'success');
      });
    });
  }

  function renderOpsCard(cardId, tbodyId, bundleField, list) {
    const card = document.getElementById(cardId);
    const tbody = document.getElementById(tbodyId);
    if (!card || !tbody) return;
    const rows = Array.isArray(list) ? list : [];
    if (rows.length === 0) {
      card.classList.add('hidden');
      tbody.innerHTML = '';
      return;
    }
    card.classList.remove('hidden');
    tbody.innerHTML = rows.map((r, idx) => `
      <tr data-id="${r.id || idx + 1}">
        <td>${r.no_urut}</td>
        <td>${esc(r.tgl)}</td>
        <td><code>${esc(r.kode_rekening)}</code></td>
        <td><code>${esc(r.no_bukti)}</code></td>
        <td>${esc(r.uraian)}</td>
        <td>${r.vol}</td>
        <td>${esc(r.satuan)}</td>
        <td class="num">${rp(r.harga_satuan)}</td>
        <td class="num"><strong>${rp(Math.round((Number(r.vol) || 0) * (Number(r.harga_satuan) || 0)))}</strong></td>
        <td>${esc(r.kelompok_rek)}</td>
        <td><input class="cell-input" data-field="keterangan" value="${esc(r.keterangan || '')}" placeholder="Keterangan..." style="min-width:140px;" /></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('input[data-field="keterangan"]').forEach((el) => {
      el.addEventListener('change', () => {
        const rowId = Number(el.closest('tr').dataset.id);
        const nextArr = (state.bundle[bundleField] || []).map((item, idx) => (
          Number(item.id || idx + 1) === rowId ? { ...item, keterangan: el.value } : item
        ));
        persistBundle({ ...state.bundle, [bundleField]: nextArr });
        toast('Keterangan disimpan di localStorage', 'success');
      });
    });
  }

  function renderJasaTable() {
    const b = state.bundle;
    const tbody = document.getElementById('tbodyJasa');
    if (!b || !tbody) return;
    tbody.innerHTML = (b.jasa || []).map((j) => `
      <tr>
        <td>${j.no_urut}</td>
        <td>${esc(j.tgl)}</td>
        <td><code>${esc(j.kode_rekening)}</code></td>
        <td><code>${esc(j.no_bukti)}</code></td>
        <td>${esc(j.uraian)}</td>
        <td>${j.vol}</td>
        <td>${esc(j.satuan)}</td>
        <td class="num">${rp(j.harga_satuan)}</td>
        <td class="num"><strong>${rp(Math.round((Number(j.vol) || 0) * (Number(j.harga_satuan) || 0)))}</strong></td>
        <td>${esc(j.kelompok_rek)}</td>
      </tr>
    `).join('');

    renderOpsCard('cardPemeliharaan', 'tbodyPemeliharaan', 'pemeliharaan', b.pemeliharaan);
    renderOpsCard('cardNonPersediaan', 'tbodyNonPersediaan', 'pakai_habis_non_persediaan', b.pakai_habis_non_persediaan);
    renderOpsCard('cardPerjalananDinas', 'tbodyPerjalananDinas', 'perjalanan_dinas', b.perjalanan_dinas);
  }

  function renderModalTable() {
    const b = state.bundle;
    const tbody = document.getElementById('tbodyModal');
    if (!b || !tbody) return;
    const list = (b.modal || []).filter((m) => state.modalFilter === 'ALL' || m.target_sheet === state.modalFilter);
    tbody.innerHTML = list.map((m, idx) => `
      <tr data-id="${m.id || idx + 1}">
        <td><span class="kib-badge ${m.target_sheet.includes('TIDAK') ? 'nonkap' : 'kap'}">${esc(m.target_sheet)}</span></td>
        <td>${m.no_urut}</td>
        <td>${esc(m.tgl)}</td>
        <td><code>${esc(m.no_bukti)}</code></td>
        <td>${esc(m.uraian)}</td>
        <td><input class="cell-input" data-field="merk" value="${esc(m.merk || '')}" style="min-width:95px" /></td>
        <td><input class="cell-input mono" data-field="no_seri" value="${esc(m.no_seri || '')}" /></td>
        <td class="num"><strong>${rp(m.harga_satuan)}</strong></td>
        <td>${esc(m.jenis)}</td>
      </tr>
    `).join('');

    tbody.querySelectorAll('input').forEach((el) => {
      el.addEventListener('change', () => {
        const rowId = Number(el.closest('tr').dataset.id);
        const field = el.dataset.field;
        const nextModal = (state.bundle.modal || []).map((item, idx) => (
          Number(item.id || idx + 1) === rowId ? { ...item, [field]: el.value } : item
        ));
        persistBundle({ ...state.bundle, modal: nextModal });
        toast('Data KIB disimpan di localStorage', 'success');
      });
    });
  }

  function triggerBackupDownload() {
    if (!state.sessionKey) return;
    const payload = Store.buildBackupPayload(state.sessionKey);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = url;
    a.download = `CADANGAN_${state.sessionKey}_${stamp}.rekon.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('File cadangan berhasil diunduh. Bawa file ini jika pindah ke device lain.', 'success');
  }

  function handleRestoreFile(file) {
    if (!file || !state.sessionKey) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const restored = Store.restoreBackupText(state.sessionKey, String(reader.result || ''));
        state.bundle = restored;
        renderBundle();
        toast(`Data ${restored.school.nama_lembaga} berhasil dipulihkan ke device ini!`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    reader.readAsText(file, 'utf8');
  }

  function getApiBase() {
    return window.location.protocol === 'file:' ? 'http://127.0.0.1:3470' : '';
  }

  function switchTab(tabName) {
    document.querySelectorAll('.nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
  }

  function renderUpdatePanel(info, errMsg = '') {
    const modeEl = document.getElementById('updModeLabel');
    const curEl = document.getElementById('updCurrentVersion');
    const latEl = document.getElementById('updLatestVersion');
    const stEl = document.getElementById('updStatusLabel');
    const notesEl = document.getElementById('updNotesBox');
    const btnApply = document.getElementById('btnUpdateApplyOnline');
    const btnExe = document.getElementById('btnUpdateDownloadExe');
    const badgeUpd = document.getElementById('badgeUpdate');

    const modeMap = {
      'lite-desktop': 'Aplikasi Desktop Lite (Update ZIP aktif)',
      'electron-desktop': 'Aplikasi Desktop Electron',
      'localStorage-portable': 'Server Lokal / Browser'
    };
    if (modeEl) {
      modeEl.textContent = state.comServerAvailable
        ? (modeMap[state.serverMode] || 'Server Lokal Aktif')
        : 'Browser Lokal (Tanpa Server Desktop)';
    }
    if (!info) {
      if (errMsg && stEl) stEl.textContent = errMsg;
      return;
    }

    if (curEl) curEl.textContent = `v${info.currentVersion || '1.0.0'}`;
    if (!info.configured) {
      if (latEl) latEl.textContent = 'Belum dikonfigurasi';
      if (stEl) stEl.textContent = 'Siap (pakai Update Offline .zip atau hubungkan GitHub/feedUrl)';
      if (notesEl) notesEl.textContent = 'Server rilis online belum diisi di package.json. Anda tetap bisa melakukan update lewat file ZIP offline di bawah.';
      btnApply?.classList.add('hidden');
      btnExe?.classList.add('hidden');
      badgeUpd?.classList.add('hidden');
      return;
    }

    if (info.noReleaseYet) {
      if (latEl) latEl.textContent = 'Belum ada Release di GitHub';
      if (stEl) stEl.textContent = 'Terhubung ke GitHub (menunggu Release v1.0.0)';
      if (notesEl) notesEl.textContent = info.notes || 'Repositori GitHub sudah terhubung. Upload file rilis dari folder dist ke GitHub Releases.';
      btnApply?.classList.add('hidden');
      btnExe?.classList.add('hidden');
      badgeUpd?.classList.add('hidden');
      return;
    }

    if (latEl) latEl.textContent = `v${info.latestVersion || info.currentVersion}`;
    if (info.hasUpdate) {
      if (stEl) stEl.textContent = `Pembaruan v${info.latestVersion} tersedia!`;
      if (notesEl) notesEl.textContent = info.notes || `Versi baru v${info.latestVersion} siap dipasang.`;
      if (badgeUpd) {
        badgeUpd.textContent = `v${info.latestVersion}`;
        badgeUpd.classList.remove('hidden');
      }
      if (info.updateZipUrl && state.serverMode === 'lite-desktop') {
        btnApply?.classList.remove('hidden');
      } else {
        btnApply?.classList.add('hidden');
      }
      if (info.installerUrl && btnExe) {
        btnExe.href = info.installerUrl;
        btnExe.classList.remove('hidden');
      }
    } else {
      if (stEl) stEl.textContent = 'Sudah menggunakan versi terbaru';
      if (notesEl) notesEl.textContent = `Aplikasi sudah pada versi terbaru (v${info.currentVersion}).`;
      btnApply?.classList.add('hidden');
      btnExe?.classList.add('hidden');
      badgeUpd?.classList.add('hidden');
    }
  }

  async function detectComServer() {
    const apiBase = getApiBase();
    try {
      const res = await fetch(`${apiBase}/api/health`);
      if (res.ok) {
        const data = await res.json();
        state.serverMode = data?.mode || 'localStorage-portable';
        const verEl = document.getElementById('lblAppVersion');
        if (verEl && data?.version) verEl.textContent = `v${data.version}`;
        if (data && data.excelCom) {
          state.comServerAvailable = true;
          const btnCom = document.getElementById('btnExportExcelCom');
          if (btnCom) btnCom.title = 'Server Excel COM aktif — klik untuk mengisi & mengunduh TEMPLATE_REKON_BOSP.xlsx resmi';
          renderUpdatePanel(state.latestUpdateInfo);
          return true;
        }
      }
    } catch {
      state.comServerAvailable = false;
    }
    renderUpdatePanel(state.latestUpdateInfo);
    return false;
  }

  async function applyOnlineUpdateNow(info) {
    if (!info || !info.updateZipUrl) return;
    const okApply = window.confirm(
      `Pasang pembaruan versi ${info.latestVersion} sekarang (saat ini v${info.currentVersion})?\n\n` +
      'Aplikasi akan mengunduh paket pembaruan lalu me-restart otomatis. Data lembaga Anda tetap aman.'
    );
    if (!okApply) return;
    const apiBase = getApiBase();
    toast('Mengunduh & memasang pembaruan...', 'info');
    const applyRes = await fetch(`${apiBase}/api/apply-update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updateZipUrl: info.updateZipUrl })
    });
    const applyData = await applyRes.json();
    if (!applyRes.ok || !applyData.ok) throw new Error(applyData.error || 'Gagal menerapkan pembaruan.');
    toast('Pembaruan selesai diunduh! Aplikasi akan restart otomatis...', 'success');
    setTimeout(() => { try { window.close(); } catch {} }, 600);
  }

  async function checkLiteUpdate(silent = false) {
    const apiBase = getApiBase();
    try {
      const res = await fetch(`${apiBase}/api/update-status`);
      const info = await res.json();
      if (!res.ok || !info.ok) throw new Error(info.error || 'Gagal memeriksa pembaruan.');
      state.latestUpdateInfo = info;
      renderUpdatePanel(info);
      if (!info.configured) {
        if (!silent) toast('Server rilis online belum dikonfigurasi. Gunakan Update Offline (.zip) atau atur package.json.', 'info');
        return info;
      }
      if (info.noReleaseYet) {
        if (!silent) toast('Repositori GitHub sudah terhubung! Tinggal upload Release v1.0.0 ke GitHub.', 'info');
        return info;
      }
      if (!info.hasUpdate) {
        if (!silent) toast(`Aplikasi sudah menggunakan versi terbaru (v${info.currentVersion}).`, 'success');
        return info;
      }
      const btnUpd = document.getElementById('btnCheckUpdate');
      if (btnUpd) btnUpd.textContent = `Update Tersedia: v${info.latestVersion}`;
      if (silent) {
        toast(`Pembaruan v${info.latestVersion} tersedia! Buka menu Update Aplikasi di sidebar.`, 'info');
      } else {
        toast(`Versi baru v${info.latestVersion} tersedia. Klik "Pasang Update Sekarang".`, 'info');
      }
      return info;
    } catch (err) {
      renderUpdatePanel(null, err.message);
      if (!silent) toast(err.message, 'error');
      return null;
    }
  }

  function bindEvents() {
    populateLoginSelect();

    document.getElementById('btnToggleCodeVis')?.addEventListener('click', () => {
      const inp = document.getElementById('loginAccessCode');
      const btn = document.getElementById('btnToggleCodeVis');
      if (!inp) return;
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      btn.textContent = isPwd ? 'Sembunyi' : 'Lihat';
    });

    document.getElementById('loginForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = document.getElementById('loginErrorMsg');
      errEl.style.display = 'none';
      const schoolKey = document.getElementById('loginSchoolSelect').value;
      const code = document.getElementById('loginAccessCode').value;
      try {
        const schoolMeta = Store.verifyLogin(schoolKey, code);
        enterWorkspace(schoolMeta.key);
        toast(`Selamat datang, ${schoolMeta.nama_lembaga}`, 'success');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
      }
    });

    document.getElementById('btnLogoutSide')?.addEventListener('click', () => {
      Store.logout();
      state.sessionKey = null;
      state.bundle = null;
      showLoginGate();
    });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        if (btn.dataset.tab === 'update') {
          checkLiteUpdate(true);
        }
      });
    });

    document.getElementById('modalFilters')?.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      document.querySelectorAll('#modalFilters .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.modalFilter = chip.dataset.kib;
      renderModalTable();
    });

    document.getElementById('searchPers')?.addEventListener('input', (e) => {
      state.persSearch = e.target.value;
      renderPersTable();
    });

    const openPrintTab = (formatId) => {
      switchTab('cetak');
      if (window.PrintMenu && typeof window.PrintMenu.openFormat === 'function') {
        window.PrintMenu.openFormat(formatId);
      }
    };
    document.getElementById('btnPrintPers')?.addEventListener('click', () => openPrintTab('rekap_persediaan'));
    document.getElementById('btnPrintJasa')?.addEventListener('click', () => openPrintTab('rekap_jasa'));
    document.querySelectorAll('[data-print-format]').forEach((btn) => {
      btn.addEventListener('click', () => openPrintTab(btn.dataset.printFormat));
    });

    document.getElementById('btnShowRules')?.addEventListener('click', () => {
      document.getElementById('modalRules')?.classList.remove('hidden');
    });

    const handleLogoUpload = (fieldKey, file, label, maxDim = 220) => {
      if (!file || !state.bundle) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx2d = canvas.getContext('2d');
          ctx2d.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/png');
          persistBundle({ ...state.bundle, school: { ...state.bundle.school, [fieldKey]: dataUrl } });
          toast(`${label} berhasil diperbarui & disimpan`, 'success');
        };
        img.onerror = () => toast('File gambar logo tidak valid.', 'error');
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    };

    document.getElementById('inpLogoDinas')?.addEventListener('change', (e) => {
      handleLogoUpload('logo_dinas_dataurl', e.target.files[0], 'Logo Dinas Pendidikan');
      e.target.value = '';
    });
    document.getElementById('inpLogoLembaga')?.addEventListener('change', (e) => {
      handleLogoUpload('logo_lembaga_dataurl', e.target.files[0], 'Logo Lembaga');
      e.target.value = '';
    });
    document.getElementById('btnResetLogoDinas')?.addEventListener('click', () => {
      if (!state.bundle) return;
      const nextSchool = { ...state.bundle.school };
      delete nextSchool.logo_dinas_dataurl;
      persistBundle({ ...state.bundle, school: nextSchool });
      toast('Logo Dinas dikembalikan ke bawaan', 'info');
    });
    document.getElementById('btnResetLogoLembaga')?.addEventListener('click', () => {
      if (!state.bundle) return;
      const nextSchool = { ...state.bundle.school };
      delete nextSchool.logo_lembaga_dataurl;
      persistBundle({ ...state.bundle, school: nextSchool });
      toast('Logo Lembaga dikembalikan ke bawaan', 'info');
    });

    const bindTtdControl = (inpId, resetId, fieldKey, label) => {
      document.getElementById(inpId)?.addEventListener('change', (e) => {
        handleLogoUpload(fieldKey, e.target.files[0], label, 480);
        e.target.value = '';
      });
      document.getElementById(resetId)?.addEventListener('click', () => {
        if (!state.bundle) return;
        const nextSchool = { ...state.bundle.school };
        delete nextSchool[fieldKey];
        persistBundle({ ...state.bundle, school: nextSchool });
        toast(`${label} dihapus`, 'info');
      });
    };
    bindTtdControl('inpTtdKs', 'btnResetTtdKs', 'ttd_ks_dataurl', 'TTD Kepala Sekolah');
    bindTtdControl('inpTtdBendahara', 'btnResetTtdBendahara', 'ttd_bendahara_dataurl', 'TTD Bendahara BOSP');
    bindTtdControl('inpTtdPengurus', 'btnResetTtdPengurus', 'ttd_pengurus_dataurl', 'TTD Pengurus Barang');

    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => document.getElementById(el.dataset.close)?.classList.add('hidden'));
    });

    document.getElementById('btnSaveIdentitas')?.addEventListener('click', () => {
      const nextSchool = { ...(state.bundle.school || {}) };
      document.getElementById('formIdentitas').querySelectorAll('input[name]').forEach((inp) => {
        if (!inp.readOnly) {
          nextSchool[inp.name] = inp.name === 'tahun' ? Number(inp.value || 2026) : inp.value;
        }
      });
      persistBundle({ ...state.bundle, school: nextSchool });
      toast('Identitas sekolah disimpan ke localStorage', 'success');
    });

    const collectPenerimaFromDom = () => {
      const rows = [];
      document.querySelectorAll('#tbodyPenerimaMaster tr[data-pidx]').forEach((tr) => {
        const nama = (tr.querySelector('[data-pfield="nama"]')?.value || '').trim();
        const nip = (tr.querySelector('[data-pfield="nip"]')?.value || '-').trim() || '-';
        const jabatan = (tr.querySelector('[data-pfield="jabatan"]')?.value || '').trim();
        rows.push({ nama, nip, jabatan });
      });
      return rows;
    };

    document.getElementById('btnAddPenerimaMaster')?.addEventListener('click', () => {
      const cur = collectPenerimaFromDom();
      cur.push({ nama: '', nip: '-', jabatan: 'Guru / Pelaksana' });
      persistBundle({ ...state.bundle, penerima_list: cur });
      const inputs = document.querySelectorAll('#tbodyPenerimaMaster [data-pfield="nama"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });

    document.getElementById('btnSavePenerimaMaster')?.addEventListener('click', () => {
      const cleaned = collectPenerimaFromDom().filter((r) => r.nama !== '');
      persistBundle({ ...state.bundle, penerima_list: cleaned });
      toast(`Daftar penerima disimpan (${cleaned.length} nama tersedia di Persediaan)`, 'success');
    });

    const applyBulkPenerima = (onlyEmpty) => {
      const sel = document.getElementById('bulkPenerimaSelect');
      const chosen = sel ? sel.value : '';
      if (!chosen) {
        toast('Pilih nama penerima terlebih dahulu dari dropdown Isi Cepat.', 'error');
        return;
      }
      const meta = getPenerimaList().find((m) => m.nama === chosen) || { nama: chosen, nip: '-', jabatan: 'Pemakai Barang' };
      let changedCount = 0;
      const nextPers = (state.bundle.persediaan || []).map((p) => {
        if (onlyEmpty && String(p.penerima || '').trim() !== '') return p;
        changedCount++;
        return {
          ...p,
          penerima: meta.nama,
          nip_penerima: meta.nip || '-',
          jabatan_penerima: meta.jabatan || 'Pemakai Barang'
        };
      });
      persistBundle({ ...state.bundle, persediaan: nextPers });
      toast(`Nama penerima "${meta.nama}" diterapkan ke ${changedCount} baris persediaan.`, 'success');
    };

    document.getElementById('btnFillEmptyPenerima')?.addEventListener('click', () => applyBulkPenerima(true));
    document.getElementById('btnFillAllPenerima')?.addEventListener('click', () => {
      if (!window.confirm('Terapkan nama penerima ini ke SELURUH baris persediaan?')) return;
      applyBulkPenerima(false);
    });

    document.getElementById('btnChangeAccessCode')?.addEventListener('click', () => {
      try {
        const oldCode = document.getElementById('inpOldCode').value;
        const newCode = document.getElementById('inpNewCode').value;
        Store.changeAccessCode(state.sessionKey, oldCode, newCode);
        document.getElementById('inpOldCode').value = '';
        document.getElementById('inpNewCode').value = '';
        toast('Kode akses diperbarui! Unduh file cadangan baru jika ingin digunakan di device lain.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('btnOpenTemplateGuide')?.addEventListener('click', () => {
      document.getElementById('modalTemplateGuide')?.classList.remove('hidden');
    });

    document.querySelectorAll('[data-download-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          const kind = btn.dataset.downloadTpl;
          const fname = Reconciler.downloadTemplateXlsx(kind, state.bundle?.school);
          toast(`Template berhasil diunduh: ${fname}`, 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    document.getElementById('inpBku')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const buf = await f.arrayBuffer();
        const parsed = Reconciler.parseBkuBuffer(buf, f.name, Store.getRefs());
        const nextSchool = { ...state.bundle.school };
        for (const k of ['npsn', 'alamat', 'ks_nama', 'ks_nip', 'bendahara_nama', 'bendahara_nip']) {
          if (!nextSchool[k] && parsed.meta[k]) nextSchool[k] = parsed.meta[k];
        }

        const nextPatch = { ...state.bundle, school: nextSchool };
        if (parsed.bkuRows.length > 0) nextPatch.bku = parsed.bkuRows;
        if (parsed.bhpItems && parsed.bhpItems.length > 0) nextPatch.bhp = parsed.bhpItems;
        if (parsed.bhmItems && parsed.bhmItems.length > 0) nextPatch.bhm = parsed.bhmItems;
        if (parsed.rkasItems && parsed.rkasItems.length > 0) nextPatch.rkas = parsed.rkasItems;

        if (!parsed.bkuRows.length && !parsed.bhpItems?.length && !parsed.bhmItems?.length && !parsed.rkasItems?.length) {
          throw new Error('Tidak ada baris BKU yang terbaca. Pastikan kolom sesuai Template BKU.');
        }

        persistBundle(nextPatch);
        const parts = [];
        if (parsed.bkuRows.length > 0) parts.push(`${parsed.bkuRows.length} BKU`);
        if (parsed.bhpItems?.length > 0) parts.push(`${parsed.bhpItems.length} BHP`);
        if (parsed.bhmItems?.length > 0) parts.push(`${parsed.bhmItems.length} BHM`);
        if (parsed.rkasItems?.length > 0) parts.push(`${parsed.rkasItems.length} RKAS`);
        toast(`Berhasil dimuat: ${parts.join(', ')}`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      e.target.value = '';
    });

    document.getElementById('inpBhp')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const buf = await f.arrayBuffer();
        const parsed = Reconciler.parseBhpBuffer(buf, f.name, Store.getRefs());
        const nextSchool = { ...state.bundle.school };
        for (const k of ['npsn', 'alamat', 'ks_nama', 'ks_nip', 'bendahara_nama', 'bendahara_nip']) {
          if (!nextSchool[k] && parsed.meta[k]) nextSchool[k] = parsed.meta[k];
        }
        persistBundle({ ...state.bundle, school: nextSchool, bhp: parsed.bhpItems });
        toast(`BHP dimuat: ${parsed.bhpItems.length} item Persediaan (siap untuk Format 1–8 & Kartu)`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      e.target.value = '';
    });

    document.getElementById('inpBhm')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const buf = await f.arrayBuffer();
        const parsed = Reconciler.parseBhmBuffer(buf, f.name, Store.getRefs());
        const nextSchool = { ...state.bundle.school };
        for (const k of ['npsn', 'alamat', 'ks_nama', 'ks_nip', 'bendahara_nama', 'bendahara_nip']) {
          if (!nextSchool[k] && parsed.meta[k]) nextSchool[k] = parsed.meta[k];
        }
        persistBundle({ ...state.bundle, school: nextSchool, bhm: parsed.bhmItems });
        toast(
          parsed.bhmItems.length > 0
            ? `BHM dimuat: ${parsed.bhmItems.length} item Modal KIB`
            : 'File BHM valid dimuat (0 belanja modal pada periode ini)',
          'success'
        );
      } catch (err) {
        toast(err.message, 'error');
      }
      e.target.value = '';
    });

    document.getElementById('inpRkas')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const buf = await f.arrayBuffer();
        const parsed = Reconciler.parseRkasBuffer(buf, f.name);
        if (!parsed.rkasItems || parsed.rkasItems.length === 0) {
          document.getElementById('statusRkas').textContent = '⚠ 0 baris RKAS terbaca';
          toast('Tidak ditemukan baris kode rekening belanja (5.x...) di file RKAS ini. Pastikan format Excel/CSV RKAS benar.', 'error');
        } else {
          persistBundle({ ...state.bundle, rkas: parsed.rkasItems });
          document.getElementById('statusRkas').textContent = `✓ ${parsed.rkasItems.length} baris RKAS`;
          toast(`RKAS dimuat: ${parsed.rkasItems.length} baris`, 'success');
        }
      } catch (err) {
        toast(err.message, 'error');
      }
      e.target.value = '';
    });

    document.getElementById('inpPersediaan')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const buf = await f.arrayBuffer();
        const parsed = Reconciler.parsePersediaanExcelBuffer(buf, Store.getRefs());
        const nextSchool = { ...state.bundle.school };
        for (const [k, v] of Object.entries(parsed.identitas || {})) {
          if (v && (!nextSchool[k] || k === 'no_sk_pengurus')) nextSchool[k] = v;
        }
        persistBundle({ ...state.bundle, school: nextSchool, persediaan: parsed.items });
        document.getElementById('statusPers').textContent = `✓ ${parsed.items.length} item persediaan`;
        toast(`Persediaan & biodata APK Rekon dimuat (${parsed.items.length} barang)`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
      e.target.value = '';
    });

    const handleReconcile = () => {
      try {
        const nextBundle = Reconciler.runAutoReconcile(state.bundle, Store.getRefs(), {
          keepExistingPersediaan: false,
          autoSerials: true
        });
        persistBundle(nextBundle);
        toast(`Rekon 4 sumber selesai! Selisih vs BKU: ${rp(state.bundle.summary.selisih)}`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
    document.getElementById('btnAutoReconcile')?.addEventListener('click', handleReconcile);
    document.getElementById('btnRunReconcileTop')?.addEventListener('click', handleReconcile);

    document.querySelectorAll('[data-clear-file]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!state.sessionKey || !state.bundle) return;
        const kind = btn.dataset.clearFile;
        const labels = {
          rkas: 'RKAS Triwulan',
          bku: 'BKU Keseluruhan',
          bhp: 'BHP Persediaan',
          bhm: 'BHM Modal'
        };
        const label = labels[kind] || kind.toUpperCase();
        if (!window.confirm(
          `Hapus data upload ${label} pada Tahap aktif ini?\n\n` +
          `File upload lain, Identitas Sekolah, Logo, dan TTD tetap aman.`
        )) return;

        const next = { ...state.bundle };
        if (kind === 'rkas') {
          state.rkasRows = [];
          next.rkas = [];
          const inp = document.getElementById('inpRkas');
          if (inp) inp.value = '';
        } else if (kind === 'bku') {
          state.bkuParsed = null;
          next.bku = [];
          next.jasa = [];
          next.pemeliharaan = [];
          next.non_persediaan = [];
          next.perjalanan_dinas = [];
          if (!(next.bhp || []).length) next.persediaan = [];
          if (!(next.bhm || []).length) next.modal = [];
          const inp = document.getElementById('inpBku');
          if (inp) inp.value = '';
        } else if (kind === 'bhp') {
          state.bhpItems = [];
          next.bhp = [];
          next.persediaan = [];
          const inp = document.getElementById('inpBhp');
          if (inp) inp.value = '';
        } else if (kind === 'bhm') {
          state.bhmItems = [];
          next.bhm = [];
          next.modal = [];
          const inp = document.getElementById('inpBhm');
          if (inp) inp.value = '';
        }
        persistBundle(next);
        toast(`Data ${label} berhasil dihapus. Silakan upload ulang file yang benar.`, 'success');
      });
    });

    document.getElementById('btnResetLocalSeed')?.addEventListener('click', () => {
      if (!state.sessionKey) return;
      if (!window.confirm('Reset data di localStorage ke kondisi awal lembaga ini? Pastikan sudah mengunduh cadangan jika perlu.')) return;
      window.localStorage.removeItem(`rekon_ambulu_v1_bundle_${state.sessionKey}`);
      state.bundle = Store.loadBundle(state.sessionKey);
      renderBundle();
      toast('Data lokal direset ke data awal lembaga', 'info');
    });

    document.getElementById('btnExportExcelBrowser')?.addEventListener('click', () => {
      try {
        const fname = Reconciler.exportBundleToXlsx(state.bundle);
        toast(`Excel ${fname} berhasil dibuat dan diunduh`, 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    const runComExcelExport = async (btnEl, loadingLabel, endpoint, formatSuccessMsg) => {
      const prevText = btnEl ? btnEl.textContent : '';
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = loadingLabel;
      }
      try {
        if (!state.comServerAvailable) {
          await detectComServer();
        }
        if (!state.comServerAvailable) {
          throw new Error('Server Excel COM belum aktif. Jalankan BUKA_APLIKASI_REKON.bat (atau npm start), lalu klik tombol ini lagi.');
        }
        const apiBase = getApiBase();
        const res = await fetch(`${apiBase}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state.bundle)
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal export template COM');
        const dlPath = data.downloadUrl || `/api/exports/${encodeURIComponent(data.fileName)}`;
        const fullDlUrl = dlPath.startsWith('http') ? dlPath : `${apiBase}${dlPath}`;
        const dlRes = await fetch(fullDlUrl);
        if (!dlRes.ok) throw new Error('File selesai dibuat di server, tetapi gagal mengunduh.');
        const blob = await dlRes.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = data.fileName || 'REKON_BOSP.xlsx';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        toast(formatSuccessMsg(data), 'success');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.textContent = prevText;
        }
      }
    };

    document.getElementById('btnExportExcelCom')?.addEventListener('click', () => {
      runComExcelExport(
        document.getElementById('btnExportExcelCom'),
        'Mengisi Template Resmi...',
        '/api/export-template',
        (data) => `Template LPJ Resmi diunduh: ${data.fileName} (${data.verification.errorCount} error formula)`
      );
    });

    document.getElementById('btnExportRekapAset')?.addEventListener('click', () => {
      runComExcelExport(
        document.getElementById('btnExportRekapAset'),
        'Mengisi Rekap Aset (.xlsb)...',
        '/api/export-rekap-aset',
        (data) => {
          const v = data.verification || {};
          const klopTxt = v.allMatch ? 'KLOP TRUE semua kategori' : 'Perlu cek selisih di REKAP';
          return `Rekap Aset (.xlsb) diunduh: ${data.fileName} (Baris ${v.rowNumber || '-'}, ${klopTxt})`;
        }
      );
    });

    document.getElementById('btnDownloadBackupSide')?.addEventListener('click', triggerBackupDownload);
    document.getElementById('btnDownloadBackupDash')?.addEventListener('click', triggerBackupDownload);
    document.getElementById('btnDownloadBackupUpdate')?.addEventListener('click', triggerBackupDownload);
    document.getElementById('btnCheckUpdate')?.addEventListener('click', () => {
      switchTab('update');
      checkLiteUpdate(false);
    });
    document.getElementById('btnUpdateCheckNow')?.addEventListener('click', () => checkLiteUpdate(false));
    document.getElementById('btnUpdateApplyOnline')?.addEventListener('click', async () => {
      try {
        await applyOnlineUpdateNow(state.latestUpdateInfo);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    document.getElementById('inpOfflineUpdateZip')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (!window.confirm(`Pasang pembaruan dari file "${file.name}" sekarang?\nAplikasi akan me-restart otomatis setelah selesai.`)) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          if (!base64) throw new Error('Gagal membaca file ZIP.');
          const apiBase = getApiBase();
          const res = await fetch(`${apiBase}/api/apply-update-offline`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName: file.name, base64 })
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Gagal memasang update offline.');
          toast('Update offline diterapkan! Aplikasi akan restart otomatis...', 'success');
          setTimeout(() => { try { window.close(); } catch {} }, 600);
        } catch (err) {
          toast(err.message, 'error');
        }
      };
      reader.readAsDataURL(file);
    });
    document.getElementById('inpRestoreBackupSide')?.addEventListener('change', (e) => {
      handleRestoreFile(e.target.files[0]);
      e.target.value = '';
    });
    document.getElementById('inpRestoreBackupDash')?.addEventListener('change', (e) => {
      handleRestoreFile(e.target.files[0]);
      e.target.value = '';
    });

    const switchSchoolStage = (targetStage) => {
      if (!state.sessionKey) return;
      const current = Store.getActiveStage(state.sessionKey);
      if (current === targetStage) return;
      if (targetStage === 'THP2' && !Store.hasStage(state.sessionKey, 'THP2')) {
        const ok = window.confirm(
          'Buat ruang kerja baru untuk Tahap 2 (Juli–Desember)?\n\n' +
          'Data Tahap 1 tetap tersimpan aman dan tidak tertimpa. Identitas sekolah, logo, dan daftar penerima akan otomatis disalin ke Tahap 2.'
        );
        if (!ok) return;
      }
      state.rkasRows = [];
      state.bkuParsed = null;
      state.bhpItems = [];
      state.bhmItems = [];
      state.bundle = Store.createStage(state.sessionKey, targetStage);
      ['statusRkas', 'statusBku', 'statusBhp', 'statusBhm'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = 'Belum dipilih (atau pakai data tersimpan)';
      });
      renderBundle();
      if (window.PrintMenu) {
        const cSel = document.getElementById('cetakPeriodSelect');
        if (cSel) {
          cSel.value = targetStage === 'THP2' ? 'THP_2' : 'THP_1';
          cSel.dispatchEvent(new Event('change'));
        }
      }
      toast(
        targetStage === 'THP2'
          ? 'Berhasil membuka ruang kerja Tahap 2 (Tahap 1 tetap tersimpan aman).'
          : 'Berhasil beralih ke ruang kerja Tahap 1.',
        'success'
      );
    };
    document.getElementById('btnStageThp1')?.addEventListener('click', () => switchSchoolStage('THP1'));
    document.getElementById('btnStageThp2')?.addEventListener('click', () => switchSchoolStage('THP2'));

    // Collapsible Sidebar & Quick Menu Search
    const appShellEl = document.getElementById('appShell');
    const toggleSideBtn = document.getElementById('btnToggleSidebar');
    if (appShellEl && localStorage.getItem('rekon_sidebar_collapsed') === '1') {
      appShellEl.classList.add('sidebar-collapsed');
    }
    toggleSideBtn?.addEventListener('click', () => {
      if (!appShellEl) return;
      const isCol = appShellEl.classList.toggle('sidebar-collapsed');
      try { localStorage.setItem('rekon_sidebar_collapsed', isCol ? '1' : '0'); } catch {}
    });
    const sideSearchInp = document.getElementById('sidebarMenuSearch');
    sideSearchInp?.addEventListener('input', () => {
      const q = sideSearchInp.value.trim().toLowerCase();
      document.querySelectorAll('.nav-item').forEach((btn) => {
        const txt = btn.textContent.toLowerCase();
        btn.style.display = !q || txt.includes(q) ? '' : 'none';
      });
    });
    sideSearchInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const firstVisible = Array.from(document.querySelectorAll('.nav-item')).find((b) => b.style.display !== 'none');
        if (firstVisible) firstVisible.click();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    detectComServer();
    const sess = Store.getSession();
    if (sess && sess.key) {
      enterWorkspace(sess.key);
    } else {
      showLoginGate();
    }
  });
})();
