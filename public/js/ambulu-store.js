'use strict';

window.AmbuluStore = (function () {
  const PREFIX = 'rekon_ambulu_v1';
  const SESSION_KEY = `${PREFIX}_session`;

  function getRefs() {
    return window.AMBULU_REFS || { schools: [], kobarLancar: [], kobarTetap: [], kodeRekening: [], seeds: {} };
  }

  // Pure JS UTF-8 + SHA-256 (works identically on file://, http://, https://)
  function sha256Hex(asciiInput) {
    const str = unescape(encodeURIComponent(String(asciiInput || '')));
    const rightRotate = (v, amount) => (v >>> amount) | (v << (32 - amount));
    const maxWord = Math.pow(2, 32);
    const words = [];
    const asciiBitLength = str.length * 8;
    let hash = [];
    let k = [];
    let primeCounter = 0;

    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    let padded = str + '\x80';
    while ((padded.length % 64) - 56) padded += '\x00';
    for (let i = 0; i < padded.length; i++) {
      const j = padded.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ (~e & hash[6]))
          + k[i]
          + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }

    let result = '';
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j >= 0; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function storageGet(k) {
    try { return window.localStorage.getItem(k); } catch { return null; }
  }

  function storageSet(k, v) {
    window.localStorage.setItem(k, v);
  }

  function storageRemove(k) {
    try { window.localStorage.removeItem(k); } catch {}
  }

  function getCustomHash(key) {
    return storageGet(`${PREFIX}_codehash_${key}`);
  }

  function getActiveCodeHash(schoolMeta) {
    return getCustomHash(schoolMeta.key) || schoolMeta.access_code_hash;
  }

  function verifyLogin(schoolKey, rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) throw new Error('Masukkan kode akses lembaga.');
    const refs = getRefs();
    const candidates = schoolKey
      ? refs.schools.filter((s) => s.key === schoolKey)
      : refs.schools;

    for (const s of candidates) {
      const candidateHash = sha256Hex(`${s.key}::${code}`);
      if (candidateHash === getActiveCodeHash(s)) {
        const session = { key: s.key, nama_lembaga: s.nama_lembaga, loggedAt: new Date().toISOString() };
        storageSet(SESSION_KEY, JSON.stringify(session));
        return s;
      }
    }
    throw new Error(schoolKey ? 'Kode akses tidak cocok untuk lembaga ini.' : 'Kode akses tidak dikenali.');
  }

  function getSession() {
    const raw = storageGet(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      const refs = getRefs();
      const s = refs.schools.find((x) => x.key === parsed.key);
      return s ? { ...parsed, schoolMeta: s } : null;
    } catch {
      return null;
    }
  }

  function logout() {
    storageRemove(SESSION_KEY);
  }

  function changeAccessCode(key, oldCode, newCode) {
    const oldClean = String(oldCode || '').trim().toUpperCase();
    const newClean = String(newCode || '').trim().toUpperCase();
    if (newClean.length < 6) throw new Error('Kode akses baru minimal 6 karakter.');
    const refs = getRefs();
    const s = refs.schools.find((x) => x.key === key);
    if (!s) throw new Error('Lembaga tidak ditemukan.');
    if (sha256Hex(`${key}::${oldClean}`) !== getActiveCodeHash(s)) {
      throw new Error('Kode akses lama tidak sesuai.');
    }
    const newHash = sha256Hex(`${key}::${newClean}`);
    storageSet(`${PREFIX}_codehash_${key}`, newHash);
    return newHash;
  }

  function computeSummary(bundle) {
    const pers = Array.isArray(bundle.persediaan) ? bundle.persediaan : [];
    const jasa = Array.isArray(bundle.jasa) ? bundle.jasa : [];
    const pemeliharaan = Array.isArray(bundle.pemeliharaan) ? bundle.pemeliharaan : [];
    const nonPers = Array.isArray(bundle.pakai_habis_non_persediaan) ? bundle.pakai_habis_non_persediaan : [];
    const perjalanan = Array.isArray(bundle.perjalanan_dinas) ? bundle.perjalanan_dinas : [];
    const modal = Array.isArray(bundle.modal) ? bundle.modal : [];
    const bku = Array.isArray(bundle.bku) ? bundle.bku : [];
    const bhp = Array.isArray(bundle.bhp) ? bundle.bhp : [];
    const bhm = Array.isArray(bundle.bhm) ? bundle.bhm : [];

    const sumItems = (arr) => arr.reduce((acc, x) => acc + Math.round((Number(x.vol) || 0) * (Number(x.harga_satuan) || 0)), 0);
    const persTotal = sumItems(pers);
    const persNotaCount = new Set(pers.map((p) => p.no_bukti).filter(Boolean)).size;
    const jasaTotal = sumItems(jasa);
    const pemeliharaanTotal = sumItems(pemeliharaan);
    const nonPersTotal = sumItems(nonPers);
    const perjalananTotal = sumItems(perjalanan);

    const kibTotals = {
      'KIB B KAPITALISASI': 0,
      'KIB B TIDAK KAPITALISASI': 0,
      'KIB E KAPITALISASI': 0,
      'KIB E TIDAK KAPITALISASI': 0
    };
    let modalTotal = 0;
    for (const m of modal) {
      const amt = Math.round((Number(m.vol) || 1) * (Number(m.harga_satuan) || 0));
      modalTotal += amt;
      if (Object.prototype.hasOwnProperty.call(kibTotals, m.target_sheet)) {
        kibTotals[m.target_sheet] += amt;
      }
    }
    const grandTotal = persTotal + jasaTotal + pemeliharaanTotal + nonPersTotal + perjalananTotal + modalTotal;

    const bkuActive = bku.filter((b) => !b.is_ignored);
    const bkuActiveTotal = bkuActive.length
      ? bkuActive.reduce((acc, b) => acc + Math.round(Number(b.pengeluaran) || 0), 0)
      : null;
    const sumBkuCat = (kat) => bkuActive.filter((b) => b.kategori === kat).reduce((a, b) => a + Math.round(Number(b.pengeluaran) || 0), 0);
    const bkuPersTotal = sumBkuCat('PERSEDIAAN');
    const bkuJasaTotal = sumBkuCat('JASA');
    const bkuPemeliharaanTotal = sumBkuCat('PEMELIHARAAN');
    const bkuNonPersTotal = sumBkuCat('NON_PERSEDIAAN');
    const bkuPerjalananTotal = sumBkuCat('PERJALANAN_DINAS');
    const bkuModalTotal = sumBkuCat('MODAL');

    const bhpTotal = bhp.reduce((acc, p) => acc + Math.round((Number(p.vol) || 0) * (Number(p.harga_satuan) || 0)), 0);
    const bhmTotal = bhm.reduce((acc, m) => acc + Math.round((Number(m.vol) || 0) * (Number(m.harga_satuan) || 0)), 0);

    return {
      persTotal,
      persCount: pers.length,
      persNotaCount,
      jasaTotal,
      jasaCount: jasa.length,
      pemeliharaanTotal,
      pemeliharaanCount: pemeliharaan.length,
      nonPersTotal,
      nonPersCount: nonPers.length,
      perjalananTotal,
      perjalananCount: perjalanan.length,
      modalTotal,
      modalCount: modal.length,
      kibTotals,
      grandTotal,
      bkuActiveTotal,
      bkuPersTotal,
      bkuJasaTotal,
      bkuPemeliharaanTotal,
      bkuNonPersTotal,
      bkuPerjalananTotal,
      bkuModalTotal,
      bhpTotal,
      bhmTotal,
      selisih: bkuActiveTotal === null ? 0 : grandTotal - bkuActiveTotal
    };
  }

  function buildEmptyBundle(schoolMeta) {
    return {
      school: {
        id: schoolMeta.no,
        key: schoolMeta.key,
        nama_lembaga: schoolMeta.nama_lembaga,
        kecamatan: 'AMBULU',
        kode_lokasi: schoolMeta.kode_lokasi || '',
        npsn: '',
        alamat: '',
        desa: schoolMeta.desa || '',
        tahun: 2026,
        tahap: '2 (Juli-Desember)',
        kode_surat: '028',
        kode_wilayah: '02',
        ks_nama: '',
        ks_nip: '',
        bendahara_nama: '',
        bendahara_nip: '',
        pengurus_nama: '',
        pengurus_nip: '',
        no_sk_pengurus: '',
        operator_nama: '',
        operator_nip: '',
        tgl_cetak: '2026-10-31',
        periode_label: 'Tahun Anggaran 2026'
      },
      rkas: [],
      bku: [],
      bhp: [],
      bhm: [],
      penerima_list: [],
      persediaan: [],
      jasa: [],
      pemeliharaan: [],
      pakai_habis_non_persediaan: [],
      perjalanan_dinas: [],
      modal: [],
      updatedAt: null
    };
  }

  function buildDefaultPenerimaList(bundle) {
    if (Array.isArray(bundle.penerima_list) && bundle.penerima_list.length > 0) {
      return bundle.penerima_list;
    }
    const s = bundle.school || {};
    const out = [];
    const seen = new Set();
    const pushIf = (nama, nip, jabatan) => {
      const cleanNama = String(nama || '').trim();
      if (!cleanNama || seen.has(cleanNama.toUpperCase())) return;
      seen.add(cleanNama.toUpperCase());
      out.push({ nama: cleanNama, nip: String(nip || '-').trim() || '-', jabatan: jabatan || 'Pelaksana / Guru' });
    };
    pushIf(s.operator_nama, s.operator_nip, 'Operator Sekolah');
    pushIf(s.pengurus_nama, s.pengurus_nip, 'Pengurus Barang');
    pushIf(s.bendahara_nama, s.bendahara_nip, 'Bendahara BOSP');
    pushIf(s.ks_nama, s.ks_nip, 'Kepala Sekolah');
    for (const p of bundle.persediaan || []) {
      pushIf(p.penerima, p.nip_penerima, p.jabatan_penerima || 'Pemakai Barang');
    }
    return out;
  }

  function getBundleStorageKey(key, stage) {
    return stage === 'THP2' ? `${PREFIX}_bundle_${key}_THP2` : `${PREFIX}_bundle_${key}`;
  }

  function getActiveStage(key) {
    const val = storageGet(`${PREFIX}_active_stage_${key}`);
    return val === 'THP2' ? 'THP2' : 'THP1';
  }

  function setActiveStage(key, stage) {
    const clean = stage === 'THP2' ? 'THP2' : 'THP1';
    storageSet(`${PREFIX}_active_stage_${key}`, clean);
    return clean;
  }

  function hasStage(key, stage) {
    if (stage === 'THP2') return Boolean(storageGet(getBundleStorageKey(key, 'THP2')));
    const refs = getRefs();
    return Boolean(storageGet(getBundleStorageKey(key, 'THP1')) || (refs.seeds && refs.seeds[key]));
  }

  function loadBundle(key, stage) {
    const refs = getRefs();
    const meta = refs.schools.find((s) => s.key === key);
    if (!meta) throw new Error('Lembaga tidak terdaftar di Kecamatan Ambulu.');

    const targetStage = stage || getActiveStage(key);
    const storageKey = getBundleStorageKey(key, targetStage);
    const raw = storageGet(storageKey);
    let bundle = null;
    if (raw) {
      try { bundle = JSON.parse(raw); } catch { bundle = null; }
    }

    if (!bundle) {
      if (targetStage === 'THP2') {
        return createStage(key, 'THP2');
      }
      const seed = refs.seeds && refs.seeds[key];
      if (seed) {
        bundle = JSON.parse(JSON.stringify(seed));
        bundle.updatedAt = bundle.school?.updated_at || new Date().toISOString();
      } else {
        bundle = buildEmptyBundle(meta);
        bundle.school.tahap = '1 (Januari-Juni)';
      }
      bundle.penerima_list = buildDefaultPenerimaList(bundle);
      saveBundle(key, bundle, true, 'THP1');
    }

    if (!Array.isArray(bundle.penerima_list) || bundle.penerima_list.length === 0) {
      bundle.penerima_list = buildDefaultPenerimaList(bundle);
    }
    bundle.school.key = key;
    bundle.stage = targetStage;
    bundle.summary = computeSummary(bundle);
    return bundle;
  }

  function createStage(key, stage) {
    const refs = getRefs();
    const meta = refs.schools.find((s) => s.key === key);
    if (!meta) throw new Error('Lembaga tidak terdaftar di Kecamatan Ambulu.');
    const targetStage = stage === 'THP2' ? 'THP2' : 'THP1';
    const existingRaw = storageGet(getBundleStorageKey(key, targetStage));
    if (existingRaw) {
      setActiveStage(key, targetStage);
      return loadBundle(key, targetStage);
    }

    if (targetStage === 'THP2') {
      const thp1 = loadBundle(key, 'THP1');
      const yr = Number((thp1.school && thp1.school.tahun) || 2026);
      const next = buildEmptyBundle(meta);
      next.school = {
        ...(thp1.school || next.school),
        key,
        tahap: '2 (Juli-Desember)',
        tgl_cetak: `${yr}-12-31`
      };
      next.penerima_list = Array.isArray(thp1.penerima_list) ? JSON.parse(JSON.stringify(thp1.penerima_list)) : [];
      next.stage = 'THP2';
      setActiveStage(key, 'THP2');
      return saveBundle(key, next, false, 'THP2');
    }

    setActiveStage(key, 'THP1');
    return loadBundle(key, 'THP1');
  }

  function saveBundle(key, bundle, silentTimestamp = false, stage) {
    const targetStage = stage || bundle.stage || getActiveStage(key);
    const next = {
      stage: targetStage,
      school: { ...(bundle.school || {}), key },
      rkas: Array.isArray(bundle.rkas) ? bundle.rkas : [],
      bku: Array.isArray(bundle.bku) ? bundle.bku : [],
      bhp: Array.isArray(bundle.bhp) ? bundle.bhp : [],
      bhm: Array.isArray(bundle.bhm) ? bundle.bhm : [],
      penerima_list: Array.isArray(bundle.penerima_list) ? bundle.penerima_list : [],
      persediaan: Array.isArray(bundle.persediaan) ? bundle.persediaan : [],
      jasa: Array.isArray(bundle.jasa) ? bundle.jasa : [],
      pemeliharaan: Array.isArray(bundle.pemeliharaan) ? bundle.pemeliharaan : [],
      pakai_habis_non_persediaan: Array.isArray(bundle.pakai_habis_non_persediaan) ? bundle.pakai_habis_non_persediaan : [],
      perjalanan_dinas: Array.isArray(bundle.perjalanan_dinas) ? bundle.perjalanan_dinas : [],
      modal: Array.isArray(bundle.modal) ? bundle.modal : [],
      updatedAt: silentTimestamp && bundle.updatedAt ? bundle.updatedAt : new Date().toISOString()
    };
    const json = JSON.stringify(next);
    try {
      storageSet(getBundleStorageKey(key, targetStage), json);
    } catch (e) {
      throw new Error('Penyimpanan localStorage penuh. Unduh cadangan data terlebih dahulu atau bersihkan data browser lain.');
    }
    next.summary = computeSummary(next);
    return next;
  }

  function buildBackupPayload(key) {
    const activeStage = getActiveStage(key);
    const thp1 = loadBundle(key, 'THP1');
    const thp2 = hasStage(key, 'THP2') ? loadBundle(key, 'THP2') : null;
    const bundle = activeStage === 'THP2' && thp2 ? thp2 : thp1;
    const refs = getRefs();
    const meta = refs.schools.find((s) => s.key === key);
    const stripSummary = (b) => ({
      school: b.school,
      rkas: b.rkas || [],
      bku: b.bku || [],
      bhp: b.bhp || [],
      bhm: b.bhm || [],
      penerima_list: b.penerima_list || [],
      persediaan: b.persediaan || [],
      jasa: b.jasa || [],
      pemeliharaan: b.pemeliharaan || [],
      pakai_habis_non_persediaan: b.pakai_habis_non_persediaan || [],
      perjalanan_dinas: b.perjalanan_dinas || [],
      modal: b.modal || [],
      updatedAt: b.updatedAt
    });
    return {
      app: 'REKON_BOSP_AMBULU_V1',
      schoolKey: key,
      activeStage,
      namaLembaga: meta ? meta.nama_lembaga : bundle.school.nama_lembaga,
      npsn: bundle.school.npsn || '',
      customCodeHash: getCustomHash(key) || null,
      exportedAt: new Date().toISOString(),
      checksum: sha256Hex(`${key}::${bundle.persediaan.length}::${bundle.modal.length}::${bundle.summary.grandTotal}`),
      bundle: stripSummary(bundle),
      stages: {
        THP1: stripSummary(thp1),
        ...(thp2 ? { THP2: stripSummary(thp2) } : {})
      }
    };
  }

  function restoreBackupText(activeKey, text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch {
      throw new Error('File cadangan tidak valid (bukan format JSON Rekon BOSP Ambulu).');
    }
    if (!parsed || parsed.app !== 'REKON_BOSP_AMBULU_V1' || !parsed.bundle || !parsed.schoolKey) {
      throw new Error('Format file cadangan tidak dikenali.');
    }
    if (parsed.schoolKey !== activeKey) {
      throw new Error(`File cadangan ini milik ${parsed.namaLembaga || parsed.schoolKey}, tidak cocok dengan lembaga yang sedang login.`);
    }
    if (parsed.customCodeHash) {
      storageSet(`${PREFIX}_codehash_${activeKey}`, parsed.customCodeHash);
    }
    if (parsed.stages && (parsed.stages.THP1 || parsed.stages.THP2)) {
      if (parsed.stages.THP1) saveBundle(activeKey, parsed.stages.THP1, false, 'THP1');
      if (parsed.stages.THP2) saveBundle(activeKey, parsed.stages.THP2, false, 'THP2');
      const target = parsed.activeStage === 'THP2' && parsed.stages.THP2 ? 'THP2' : 'THP1';
      setActiveStage(activeKey, target);
      return loadBundle(activeKey, target);
    }
    return saveBundle(activeKey, parsed.bundle, false, getActiveStage(activeKey));
  }

  function getStorageStats(key) {
    const raw1 = storageGet(getBundleStorageKey(key, 'THP1')) || '';
    const raw2 = storageGet(getBundleStorageKey(key, 'THP2')) || '';
    const totalBytes = raw1.length + raw2.length;
    return {
      hasSavedData: Boolean(raw1 || raw2),
      hasThp2: Boolean(raw2),
      activeStage: getActiveStage(key),
      bytes: totalBytes,
      kb: Math.round((totalBytes / 1024) * 10) / 10
    };
  }

  return {
    sha256Hex,
    getRefs,
    verifyLogin,
    getSession,
    logout,
    changeAccessCode,
    getActiveStage,
    setActiveStage,
    hasStage,
    createStage,
    loadBundle,
    saveBundle,
    computeSummary,
    buildBackupPayload,
    restoreBackupText,
    getStorageStats
  };
})();
