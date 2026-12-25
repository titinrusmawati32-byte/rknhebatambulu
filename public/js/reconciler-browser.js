'use strict';

window.BrowserReconciler = (function () {
  const BULAN_ID = [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  function cleanStr(val) {
    if (val === null || val === undefined) return '';
    return String(val).replace(/\s+/g, ' ').trim();
  }

  function serialToIso(serial) {
    const n = Number(serial);
    if (!Number.isFinite(n) || n < 20000 || n > 80000) return '';
    const utcMs = Math.round((n - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function normalizeDate(val) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'number' && val > 20000 && val < 80000) return serialToIso(val);
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, '0');
      const d = String(val.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    const mIndo = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
    if (mIndo) {
      const idx = BULAN_ID.findIndex((b) => b.toLowerCase() === mIndo[2].toLowerCase());
      if (idx > 0) return `${mIndo[3]}-${String(idx).padStart(2, '0')}-${mIndo[1].padStart(2, '0')}`;
    }
    return '';
  }

  function parseIndoNumber(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val) : 0;
    const s = String(val || '').replace(/Rp/gi, '').trim();
    if (!s || s === '-') return 0;
    const cleaned = s.replace(/\./g, '').replace(/,/g, '.').replace(/[^\d.-]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }

  function normalizeKodeRek(s) {
    return String(s || '').replace(/\s+/g, '').replace(/\.+$/, '');
  }

  function formatMonthRangeTitle(dates) {
    const valid = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (valid.length === 0) return 'Tahun Anggaran 2026';
    const first = valid[0].split('-').map(Number);
    const last = valid[valid.length - 1].split('-').map(Number);
    const mStart = BULAN_ID[first[1]];
    const mEnd = BULAN_ID[last[1]];
    if (first[0] === last[0] && first[1] === last[1]) return `Bulan : ${mStart} ${last[0]}`;
    return `Bulan : ${mStart} - ${mEnd} ${last[0]}`;
  }

  function detectCsvDelimiter(text) {
    const sample = String(text || '').split(/\r?\n/).slice(0, 10).join('\n');
    let commas = 0, semis = 0, tabs = 0, inQ = false;
    for (let i = 0; i < sample.length; i++) {
      const ch = sample[i];
      if (ch === '"') inQ = !inQ;
      else if (!inQ) {
        if (ch === ',') commas++;
        else if (ch === ';') semis++;
        else if (ch === '\t') tabs++;
      }
    }
    if (tabs > commas && tabs >= semis) return '\t';
    if (semis > commas) return ';';
    return ',';
  }

  function parseFullCsv(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '');
    const delim = detectCsvDelimiter(text);
    const rows = [];
    let row = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (inQ && text[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === delim && !inQ) {
        row.push(cur); cur = '';
      } else if ((ch === '\r' || ch === '\n') && !inQ) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.length > 0 || row.length > 0) { row.push(cur); rows.push(row); }
    return rows;
  }

  function normalizeScaledIndoCells(ws) {
    if (!ws || !ws['!ref']) return;
    for (const addr of Object.keys(ws)) {
      if (addr[0] === '!') continue;
      const cell = ws[addr];
      if (!cell || cell.t !== 'n' || !Number.isFinite(cell.v)) continue;
      const fmt = String(cell.z || '').trim();
      if (!/^(?:0\.000|#*,?##0\.000)$/.test(fmt)) continue;
      const scaled = Math.round(cell.v * 1000);
      cell.v = scaled;
      cell.w = String(scaled);
      cell.z = '#,##0';
    }
  }

  function readTabularBuffer(arrayBuffer, filename) {
    const bytes = new Uint8Array(arrayBuffer);
    const isZip = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOle = bytes.length >= 2 && bytes[0] === 0xd0 && bytes[1] === 0xcf;
    const headText = new TextDecoder('utf-8').decode(bytes.slice(0, 512)).trim().toLowerCase();
    const looksLikeMarkupExcel = /^(<\?xml|<!doctype|<html|<table|<workbook|<ss:workbook)/i.test(headText)
      || /<(table|workbook|worksheet|ss:workbook)\b/i.test(headText);
    const isExcelExt = /\.(xlsx|xlsm|xlsb|xls|ods)$/i.test(filename || '');

    if (isZip || isOle || looksLikeMarkupExcel || isExcelExt) {
      try {
        const wb = window.XLSX.read(bytes, { type: 'array', cellDates: false, cellNF: true });
        if (wb && Array.isArray(wb.SheetNames) && wb.SheetNames.length > 0) {
          const sheets = wb.SheetNames.map((name) => {
            const ws = wb.Sheets[name];
            normalizeScaledIndoCells(ws);
            return {
              name,
              rows: window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' })
            };
          });
          if (sheets.some((s) => s.rows && s.rows.length > 0)) return sheets;
        }
      } catch (_err) {
        if (isZip || isOle) throw _err;
      }
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    return [{ name: 'CSV', rows: parseFullCsv(text) }];
  }

  function inferKobarLancar(uraian, kodeRek, kobarLancar) {
    const u = uraian.toUpperCase();
    const findByCode = (code) => {
      const f = (kobarLancar || []).find((x) => x.kode === code);
      return f ? { jenis_barang: f.nama, kode_barang: f.kode } : null;
    };
    if (/MATERAI/.test(u)) return findByCode('1.1.7.1.3.4.1');
    if (/TINTA\s*(STEMPEL|TULIS|BAK)/.test(u)) return findByCode('1.1.7.1.3.1.2');
    if (/TINTA\s*CETAK/.test(u)) return findByCode('1.1.7.1.3.3.2');
    if (/TINTA|TONER|CARTRIDGE/.test(u)) return findByCode('1.1.7.1.3.6.4');
    if (/FLASH\s*DISK|FLASHDISK|USB/.test(u)) return findByCode('1.1.7.1.3.6.6');
    if (/MOUSE/.test(u)) return findByCode('1.1.7.1.3.6.10');
    if (/HVS/.test(u)) return findByCode('1.1.7.1.3.2.1');
    if (/KERTAS\s*COVER/.test(u)) return findByCode('1.1.7.1.3.2.3');
    if (/KOP\s*SURAT/.test(u)) return findByCode('1.1.7.1.3.2.5');
    if (/BUFFALO|MANILA|KERTAS|FOLIO BERGARIS/.test(u)) return findByCode('1.1.7.1.3.2.2');
    if (/AMPLOP/.test(u)) return findByCode('1.1.7.1.3.2.4');
    if (/BUKU TULIS|BUKU GAMBAR|BUKU KAS/.test(u)) return findByCode('1.1.7.1.3.1.5');
    if (/MAP|SNEL|SNELL|ORDNER|STOPMAP/.test(u)) return findByCode('1.1.7.1.3.1.6');
    if (/CUTTER/.test(u)) return findByCode('1.1.7.1.3.1.8');
    if (/LAKBAN|PLAKBAN|LEM|PEREKAT|SOLASI|ISOLASI/.test(u)) return findByCode('1.1.7.1.3.1.10');
    if (/PENGGARIS/.test(u)) return findByCode('1.1.7.1.3.1.7');
    if (/PENGHAPUS|TIPE[- ]?X|KOREKTOR/.test(u)) return findByCode('1.1.7.1.3.1.4');
    if (/ISI STAPLES|ISI HECHTER/.test(u)) return findByCode('1.1.7.1.3.1.13');
    if (/STAPLER|HECHTER/.test(u)) return findByCode('1.1.7.1.3.1.12');
    if (/KLIP|CLIP|PENJEPIT/.test(u)) return findByCode('1.1.7.1.3.1.3');
    if (/SPIDOL|BALLPOINT|BOLPOINT|BULPEN|PULPEN|PENSIL/.test(u)) return findByCode('1.1.7.1.3.1.1');
    if (/FOTOCOPY|FOTO COPY|CETAK|BANNER|SAMPUL|BROSUR|PIAGAM|IJAZAH|SPANDUK/.test(u)) return findByCode('1.1.7.1.3.1.14');
    if (/BOLA SEPAK|BOLA KAKI/.test(u)) return findByCode('1.1.7.1.3.11.5');
    if (/BOLA BASKET/.test(u)) return findByCode('1.1.7.1.3.11.6');
    if (/BOLA VOLLY|BOLA VOLI/.test(u)) return findByCode('1.1.7.1.3.11.7');
    if (/SHUTTLECOCK|BULU TANGKIS/.test(u)) return findByCode('1.1.7.1.3.11.8');
    if (/TENIS MEJA|PINGPONG|PIMPONG/.test(u)) return findByCode('1.1.7.1.3.11.4');
    if (/KOSTUM|SERAGAM OLAH/.test(u)) return findByCode('1.1.7.1.3.11.2');
    if (/RAKET|CATUR|MATRAS|NET |TROPY|PIALA/.test(u)) return findByCode('1.1.7.1.3.11.9');
    if (/LAMPU|LED/.test(u)) return findByCode('1.1.7.1.3.8.2');
    if (/KABEL/.test(u)) return findByCode('1.1.7.1.3.8.1');
    if (/STOP KONTAK/.test(u)) return findByCode('1.1.7.1.3.8.3');
    if (/SAKLAR/.test(u)) return findByCode('1.1.7.1.3.8.4');
    if (/BATERAI|BATERE/.test(u)) return findByCode('1.1.7.1.3.8.10');
    if (/VITTING|FITTING/.test(u)) return findByCode('1.1.7.1.3.8.8');
    if (/SAPU|SIKAT|KEMOCENG/.test(u)) return findByCode('1.1.7.1.3.7.1');
    if (/KAIN LAP|PEL|TISU/.test(u)) return findByCode('1.1.7.1.3.7.2');
    if (/EMBER|SLANG|SELANG|GAYUNG/.test(u)) return findByCode('1.1.7.1.3.7.3');
    if (/KESET|TEMPAT SAMPAH|TONG SAMPAH/.test(u)) return findByCode('1.1.7.1.3.7.4');
    if (/KUNCI|KRAN|SEMPROTAN|GEMBOK/.test(u)) return findByCode('1.1.7.1.3.7.5');
    if (/KUAS/.test(u)) return findByCode('1.1.7.1.3.7.13');
    if (/VIXAL|SUNLIGHT|MAMA LEMON|LIFEBOUY|PEMBERSIH|SABUN|DETERJEN|KARBOL/.test(u)) return findByCode('1.1.7.1.3.7.8');
    if (/PENGHARUM|STELLA|STELA/.test(u)) return findByCode('1.1.7.1.3.7.12');
    if (/BETADIN|MINYAK KAYU PUTIH|ALKOHOL|CAIR|SIRUP|SLRUP|OBAT FLU|LOTION/.test(u)) return findByCode('1.1.7.1.4.1.1');
    if (/OBAT|KASA|KAPAS|PERBAN|PLESTER|PARACETAMOL/.test(u)) return findByCode('1.1.7.1.4.1.2');
    if (/THINNER|MINYAK CAT/.test(u)) return findByCode('1.1.7.1.1.1.21');
    if (/SEMEN/.test(u)) return findByCode('1.1.7.1.1.1.2');
    if (/PASIR/.test(u)) return findByCode('1.1.7.1.1.1.4');
    if (/\bCAT\b/.test(u)) return findByCode('1.1.7.1.1.1.6');
    if (/ELPIJI|LPG|GAS/.test(u)) return findByCode('1.1.7.1.1.10.2');
    if (/PIPA|PARALON|PVC/.test(u)) return findByCode('1.1.7.2.2.6.1');

    // Pencocokan langsung nama jenis barang dari tabel Kobar Aset Lancar
    if (Array.isArray(kobarLancar)) {
      const direct = kobarLancar.find((x) => x && x.nama && !/^Dst-/i.test(x.nama) && u.includes(String(x.nama).toUpperCase()));
      if (direct) return { jenis_barang: direct.nama, kode_barang: direct.kode };
    }

    if (kodeRek.endsWith('.0025')) return findByCode('1.1.7.1.3.2.6');
    if (kodeRek.endsWith('.0026')) return findByCode('1.1.7.1.3.1.14');
    if (kodeRek.endsWith('.0027')) return findByCode('1.1.7.1.3.4.1');
    if (kodeRek.endsWith('.0029')) return findByCode('1.1.7.1.3.6.12');
    if (kodeRek.endsWith('.0030')) return findByCode('1.1.7.1.3.7.15');
    if (kodeRek.endsWith('.0031')) return findByCode('1.1.7.1.3.8.12');
    if (kodeRek.endsWith('.0034')) return findByCode('1.1.7.1.3.11.9');
    if (kodeRek.endsWith('.0036')) return findByCode('1.1.7.1.3.13.1');
    if (kodeRek.endsWith('.0037')) return findByCode('1.1.7.1.4.1.8');
    return findByCode('1.1.7.1.3.1.16') || { jenis_barang: 'Dst-ALAT TULIS KANTOR', kode_barang: '1.1.7.1.3.1.16' };
  }

  function isElectronicOrDrumband(uraian, kodeRek) {
    const u = uraian.toUpperCase();
    if (kodeRek && kodeRek.startsWith('5.2.05.01.')) return false;
    if (/BENDERA|TONGKAT|PAPAN TULIS|WHITEBOARD/.test(u)) return false;
    if (/SOUND|SPEAKER|SALON|AMPLI|MIC|MICROPHONE|WIRELESS|KEYBOARD|CASIO|PIANO|ORGAN|DRUM|TRIOTOM|SNARE|MARCHING|CYMBAL|KIPAS ANGIN|STAND FAN|FAN|AC |PRINTER|SCANNER|LAPTOP|NOTEBOOK|KOMPUTER|PC |MONITOR|PROJECTOR|PROYEKTOR|LCD|TV|TELEVISI|KAMERA|GENSET|UPS|ROUTER|MESIN/.test(u)) {
      return true;
    }
    if (/MEJA|KURSI|BANGKU|LEMARI|RAK /.test(u)) return false;
    return kodeRek === '5.2.02.10.01.0002' || kodeRek === '5.2.02.05.02.0004';
  }

  function buildSerialPrefix(uraian, kodeRek, schoolTag) {
    const u = uraian.toUpperCase();
    if (/SOUND|SPEAKER|SALON|AMPLI/.test(u)) return `SND-26${schoolTag}`;
    if (/KEYBOARD|CASIO/.test(u)) return `CTK700-26${schoolTag}`;
    if (/BASS DRUM/.test(u)) return `DB-BD26-${schoolTag}`;
    if (/TRIOTOM/.test(u)) return `DB-TT26-${schoolTag}`;
    if (/DRUM|SNARE|MARCHING/.test(u)) return `DB-26${schoolTag}`;
    if (/KIPAS ANGIN|MASPION/.test(u)) return `MSP-26${schoolTag}`;
    if (/PRINTER|EPSON|CANON/.test(u)) return `PRT-26${schoolTag}`;
    if (/LAPTOP|NOTEBOOK|KOMPUTER/.test(u)) return `PC-26${schoolTag}`;
    if (/TV|TELEVISI/.test(u)) return `TV-26${schoolTag}`;
    if (/PROYEKTOR|PROJECTOR/.test(u)) return `PRJ-26${schoolTag}`;
    if (kodeRek && kodeRek.startsWith('5.2.05.02.')) return `MSK-26${schoolTag}`;
    return `ELK-26${schoolTag}`;
  }

  function assignUniqueSerialsForModal(modalItems, npsn) {
    const schoolTag = String(npsn || '').slice(-4) || '0000';
    const counters = new Map();
    const used = new Set();
    return modalItems.map((it) => {
      if (!isElectronicOrDrumband(it.uraian, it.kode_rekening)) {
        return { ...it, no_seri: it.no_seri && it.no_seri !== '' ? it.no_seri : '-' };
      }
      const prefix = buildSerialPrefix(it.uraian, it.kode_rekening, schoolTag);
      let seq = (counters.get(prefix) || 0) + 1;
      let sn = `${prefix}-${String(seq).padStart(2, '0')}`;
      while (used.has(sn)) {
        seq++;
        sn = `${prefix}-${String(seq).padStart(2, '0')}`;
      }
      counters.set(prefix, seq);
      used.add(sn);
      return { ...it, no_seri: sn };
    });
  }

  function classifyModalRule(uraian, kodeRek, hargaSatuan, kobarTetap) {
    const u = uraian.toUpperCase();
    const katByNama = new Map((kobarTetap || []).map((x) => [x.nama, x]));
    const pickTetap = (nama, fallbackKode = '') => katByNama.get(nama) || { nama, kode: fallbackKode };

    if (kodeRek.startsWith('5.2.05.01.')) {
      const targetSheet = hargaSatuan >= 100000 ? 'KIB E KAPITALISASI' : 'KIB E TIDAK KAPITALISASI';
      let kobar;
      if (kodeRek === '5.2.05.01.01.0003') kobar = pickTetap('BUKU AGAMA Lain-Lain');
      else if (kodeRek === '5.2.05.01.01.0004') kobar = pickTetap('BUKU ILMU SOSIAL Lain-Lain');
      else if (kodeRek === '5.2.05.01.01.0005') kobar = pickTetap('BUKU ILMU BAHASA Lain-Lain');
      else if (kodeRek === '5.2.05.01.01.0006') kobar = pickTetap('BUKU MATEMATIKA DAN PENGETAHUAN ALAM Lain-Lain');
      else if (kodeRek === '5.2.05.01.01.0007') kobar = pickTetap('BUKU ILMU PENGETAHUAN PRAKTIS Lain-Lain');
      else if (kodeRek === '5.2.05.01.01.0008') kobar = pickTetap('BUKU ARSITEKTUR, KESENIAN, OLAH RAGA Lain-Lain');
      else kobar = pickTetap('BUKU UMUM Lain-Lain');
      return { targetSheet, jenis: kobar.nama, kode_aset: kobar.kode, bahan: 'Kertas', merk: '-', pencipta: 'Kemdikbud', judul: uraian };
    }

    let threshold = 300000;
    if (kodeRek.startsWith('5.2.02.10.') || /KOMPUTER|LAPTOP|PRINTER|SCANNER|PROJECTOR|PROYEKTOR|ALAT PERAGA|LABORATORIUM/.test(u)) {
      threshold = 500000;
    } else if (kodeRek.startsWith('5.2.05.02.') || /DRUM|KEYBOARD|CASIO|SOUND|SPEAKER|KESENIAN|BENDERA/.test(u)) {
      threshold = 500000;
    } else if (/STUDIO|KAMERA|MIXER AUDIO/.test(u)) {
      threshold = 1000000;
    }
    const targetSheet = hargaSatuan >= threshold ? 'KIB B KAPITALISASI' : 'KIB B TIDAK KAPITALISASI';

    let kobar;
    let bahan = '-';
    let merk = '-';
    if (/KIPAS ANGIN/.test(u)) {
      kobar = pickTetap('Kipas Angin', '1.3.2.05.02.04.006'); bahan = 'Plastik / Logam';
      if (/MASPION/.test(u)) merk = 'Maspion';
    } else if (/\bAC\b|AIR CONDITIONER/.test(u)) {
      kobar = pickTetap('A.C. Split', '1.3.2.05.02.04.004'); bahan = 'Plastik / Logam / Elektronik';
    } else if (/LEMARI ES|KULKAS/.test(u)) {
      kobar = pickTetap('Lemari Es', '1.3.2.05.02.04.001'); bahan = 'Logam / Elektronik';
    } else if (/DISPENSER/.test(u)) {
      kobar = pickTetap('Dispenser', '1.3.2.05.02.06.038'); bahan = 'Plastik / Elektronik';
    } else if (/PRINTER/.test(u)) {
      kobar = pickTetap('Printer (Peralatan Personal Komputer)', '1.3.2.10.02.03.003'); bahan = 'Plastik / Elektronik';
      if (/EPSON/.test(u)) merk = 'Epson';
      else if (/CANON/.test(u)) merk = 'Canon';
      else if (/BROTHER/.test(u)) merk = 'Brother';
    } else if (/SCANNER/.test(u)) {
      kobar = pickTetap('Scanner (Peralatan Personal Komputer)', '1.3.2.10.02.03.004'); bahan = 'Plastik / Elektronik';
    } else if (/LAPTOP|NOTEBOOK/.test(u)) {
      kobar = pickTetap('Lap Top', '1.3.2.10.01.02.002'); bahan = 'Elektronik / Logam';
    } else if (/KOMPUTER|\bPC\b|ALL IN ONE/.test(u)) {
      kobar = pickTetap('P.C Unit', '1.3.2.10.01.02.001'); bahan = 'Elektronik / Logam';
    } else if (/MONITOR/.test(u)) {
      kobar = pickTetap('Monitor', '1.3.2.10.02.03.002'); bahan = 'Plastik / Elektronik';
    } else if (/\bUPS\b/.test(u)) {
      kobar = pickTetap('Uninterruptible Power Supply (UPS)', '1.3.2.06.01.01.048'); bahan = 'Logam / Elektronik';
    } else if (/PROYEKTOR|PROJECTOR|INFOCUS/.test(u)) {
      if (/LAYAR|SCREEN/.test(u)) kobar = pickTetap('Focusing Screen/Layar LCD Projector', '1.3.2.05.01.05.053');
      else kobar = pickTetap('LCD Projector/Infocus', '1.3.2.05.01.05.043');
      bahan = 'Plastik / Elektronik';
    } else if (/CCTV/.test(u)) {
      kobar = pickTetap('CCTV - Camera Control Television System', '1.3.2.05.01.05.002'); bahan = 'Plastik / Elektronik';
    } else if (/KAMERA|CAMERA/.test(u)) {
      kobar = pickTetap('Camera Digital', '1.3.2.06.01.02.126'); bahan = 'Plastik / Elektronik';
    } else if (/FOTOCOPY|FOTOKOPI/.test(u)) {
      kobar = pickTetap('Mesin Fotocopy Folio', '1.3.2.05.01.03.007'); bahan = 'Logam / Elektronik';
    } else if (/LAMINATING/.test(u)) {
      kobar = pickTetap('Mesin Laminating', '1.3.2.05.01.05.039'); bahan = 'Logam / Plastik';
    } else if (/ABSENSI|FINGERPRINT|SIDIK JARI/.test(u)) {
      kobar = pickTetap('Mesin Absensi', '1.3.2.05.01.05.012'); bahan = 'Plastik / Elektronik';
    } else if (/PENGHANCUR KERTAS/.test(u)) {
      kobar = pickTetap('Alat Penghancur Kertas', '1.3.2.05.01.05.010'); bahan = 'Logam / Plastik';
    } else if (/PEMOTONG KERTAS/.test(u)) {
      kobar = pickTetap('Alat Pemotong Kertas', '1.3.2.05.01.05.019'); bahan = 'Logam / Kayu';
    } else if (/POTONG RUMPUT/.test(u)) {
      kobar = pickTetap('Mesin Pemotong Rumput', '1.3.2.05.02.03.003'); bahan = 'Logam / Plastik';
    } else if (/VACUUM|PENGHISAP DEBU/.test(u)) {
      kobar = pickTetap('Mesin Penghisap Debu/Vacuum Cleaner', '1.3.2.05.02.03.001'); bahan = 'Plastik / Elektronik';
    } else if (/APAR|PEMADAM KEBAKARAN/.test(u)) {
      kobar = pickTetap('Alat Pemadam/Portable', '1.3.2.05.02.07.001'); bahan = 'Logam / Tabung';
    } else if (/KEYBOARD|CASIO|ORGEN|ORGAN/.test(u)) {
      kobar = pickTetap('Orgen/Electrone', '1.3.2.08.03.10.004'); bahan = 'Plastik / Elektronik';
      if (/CTK-700/.test(u)) merk = 'Casio CTK-700';
      else if (/CASIO/.test(u)) merk = 'Casio';
    } else if (/GITAR/.test(u)) {
      kobar = pickTetap('Gitar Sopanish', '1.3.2.08.03.10.001'); bahan = 'Kayu';
    } else if (/PIANIKA/.test(u)) {
      kobar = pickTetap('Pianika', '1.3.2.08.03.10.008'); bahan = 'Plastik';
    } else if (/ANGKLUNG/.test(u)) {
      kobar = pickTetap('Angklung', '1.3.2.08.03.10.011'); bahan = 'Bambu';
    } else if (/GAMELAN/.test(u)) {
      kobar = pickTetap('Gamelan', '1.3.2.08.03.10.010'); bahan = 'Logam / Kayu';
    } else if (/TV|TELEVISI/.test(u)) {
      kobar = pickTetap('Televisi', '1.3.2.05.02.06.002'); bahan = 'Plastik / Elektronik';
    } else if (/SOUND|SPEAKER/.test(u)) {
      kobar = pickTetap('Sound System', '1.3.2.05.02.06.008'); bahan = 'Plastik / Logam / Elektronik';
    } else if (/MICROPHONE|MIC\b/.test(u)) {
      kobar = /WIRELESS/.test(u)
        ? pickTetap('Microphone/Wireless MIC', '1.3.2.06.01.01.036')
        : pickTetap('Microphone', '1.3.2.05.02.06.014');
      bahan = 'Logam / Plastik';
    } else if (/AMPLIFIER/.test(u)) {
      kobar = pickTetap('Amplifier', '1.3.2.05.02.06.005'); bahan = 'Logam / Elektronik';
    } else if (/FILING CABINET/.test(u)) {
      kobar = pickTetap('Filing Cabinet Besi', '1.3.2.05.01.04.005'); bahan = 'Besi / Metal';
    } else if (/LOCKER|LOKER/.test(u)) {
      kobar = pickTetap('Locker', '1.3.2.05.01.04.015'); bahan = 'Besi / Metal';
    } else if (/LEMARI BUKU|PERPUSTAKAAN/.test(u)) {
      kobar = pickTetap('Lemari Buku Untuk Perpustakaan', '1.3.2.05.03.07.006'); bahan = 'Kayu / Metal';
    } else if (/LEMARI/.test(u)) {
      kobar = /BESI|METAL/.test(u)
        ? pickTetap('Lemari Besi/Metal', '1.3.2.05.01.04.001')
        : pickTetap('Lemari Kayu', '1.3.2.05.01.04.002');
      bahan = /BESI|METAL/.test(u) ? 'Besi / Metal' : 'Kayu';
    } else if (/\bRAK\b/.test(u)) {
      kobar = /BESI|METAL/.test(u)
        ? pickTetap('Rak Besi', '1.3.2.05.01.04.003')
        : pickTetap('Rak Kayu', '1.3.2.05.01.04.004');
      bahan = /BESI|METAL/.test(u) ? 'Besi / Metal' : 'Kayu';
    } else if (/MEJA GURU|MEJA KERJA/.test(u)) {
      kobar = pickTetap('Meja Kerja Kayu', '1.3.2.05.02.01.002'); bahan = /KAYU/.test(u) ? 'Kayu' : 'Kayu / Metal';
    } else if (/MEJA KOMPUTER/.test(u)) {
      kobar = pickTetap('Meja Komputer', '1.3.2.05.02.01.039'); bahan = 'Kayu / Metal';
    } else if (/MEJA RAPAT/.test(u)) {
      kobar = pickTetap('Meja Rapat', '1.3.2.05.02.01.008'); bahan = 'Kayu';
    } else if (/MEJA KURSI|BANGKU SEKOLAH/.test(u)) {
      kobar = pickTetap('Bangku Sekolah', '1.3.2.05.02.01.034'); bahan = /METAL|PLYWOOD/.test(u) ? 'Metal dan Plywood' : 'Kayu';
    } else if (/MEJA/.test(u)) {
      kobar = pickTetap('Meja Sekolah', '1.3.2.05.02.01.023'); bahan = 'Kayu';
    } else if (/SOFA/.test(u)) {
      kobar = pickTetap('Sofa', '1.3.2.05.02.01.048'); bahan = 'Busa / Kain / Kayu';
    } else if (/KURSI LIPAT/.test(u)) {
      kobar = pickTetap('Kursi Lipat', '1.3.2.05.02.01.036'); bahan = 'Besi / Metal';
    } else if (/KURSI PUTAR/.test(u)) {
      kobar = pickTetap('Kursi Putar', '1.3.2.05.02.01.032'); bahan = 'Logam / Busa';
    } else if (/KURSI/.test(u)) {
      kobar = /BESI|METAL/.test(u)
        ? pickTetap('Kursi Besi/Metal', '1.3.2.05.02.01.003')
        : pickTetap('Kursi Kayu', '1.3.2.05.02.01.004');
      bahan = /BESI|METAL/.test(u) ? 'Besi / Metal' : 'Kayu';
    } else if (/WHITE ?BOARD/.test(u)) {
      kobar = pickTetap('White Board', '1.3.2.05.01.05.005'); bahan = 'Multiplek / Aluminium';
    } else if (/PAPAN TULIS/.test(u)) {
      kobar = pickTetap('Papan Tulis', '1.3.2.05.01.05.078'); bahan = 'Multiplek / Kayu';
    } else if (/PAPAN NAMA/.test(u)) {
      kobar = pickTetap('Papan Nama Instansi', '1.3.2.05.01.05.076'); bahan = 'Logam / Akrilik';
    } else if (/PAPAN PENGUMUMAN/.test(u)) {
      kobar = pickTetap('Papan Pengumuman', '1.3.2.05.01.05.077'); bahan = 'Kayu / Kaca';
    } else if (/TIANG BENDERA/.test(u)) {
      kobar = pickTetap('Tiang Bendera', '1.3.2.05.02.06.032'); bahan = 'Besi / Stainless';
    } else if (/GARUDA/.test(u)) {
      kobar = pickTetap('Lambang Garuda Pancasila', '1.3.2.05.02.06.028'); bahan = 'Logam / Fiber';
    } else if (/MATRAS/.test(u)) {
      kobar = pickTetap('Matras', '1.3.2.19.01.03.003'); bahan = 'Busa / Kulit Sintetis';
    } else if (/TENIS MEJA/.test(u)) {
      kobar = pickTetap('Alat Tenis Meja', '1.3.2.19.01.02.001'); bahan = 'Kayu / Logam';
    } else if (/VOLLEY|VOLI/.test(u)) {
      kobar = pickTetap('Alat Volley', '1.3.2.19.01.02.002'); bahan = 'Campuran';
    } else if (/BADMINTON|BULUTANGKIS/.test(u)) {
      kobar = pickTetap('Alat Badminton', '1.3.2.19.01.02.004'); bahan = 'Logam / Campuran';
    } else if (/BASKET/.test(u)) {
      kobar = pickTetap('Alat Basket', '1.3.2.19.01.02.006'); bahan = 'Logam / Campuran';
    } else if (/GLOBE/.test(u)) {
      kobar = pickTetap('Globe', '1.3.2.05.01.05.011'); bahan = 'Plastik / Logam';
    } else if (/PETA\b/.test(u)) {
      kobar = pickTetap('Peta', '1.3.2.05.01.05.009'); bahan = 'Kertas / Vinyl';
    } else if (/MIKROSKOP/.test(u)) {
      kobar = pickTetap('Mikroskop', '1.3.2.08.03.05.055'); bahan = 'Logam / Kaca';
    } else {
      const matchedTetap = (kobarTetap || []).find((x) => x.nama && x.nama.length > 3 && u.includes(x.nama.toUpperCase()));
      kobar = matchedTetap || pickTetap('ALAT PERAGA PRAKTEK SEKOLAH BIDANG STUDI : KESENIAN Lain-Lain', '1.3.2.08.03.10.999');
      bahan = 'Logam / Campuran';
    }

    if (!kobar || !kobar.kode) {
      const fb = (kobarTetap || []).find((x) => x.kode && x.kode.startsWith('1.3.2.'))
        || { nama: 'ALAT PERAGA PRAKTEK SEKOLAH BIDANG STUDI : KESENIAN Lain-Lain', kode: '1.3.2.08.03.10.999' };
      kobar = fb;
    }

    return {
      targetSheet,
      jenis: kobar.nama,
      kode_aset: kobar.kode,
      bahan,
      merk,
      pencipta: '-',
      judul: '-'
    };
  }

  function normalizeBpuKey(s) {
    return cleanStr(s).split('/')[0].replace(/\s+/g, '').toUpperCase();
  }

  function extractHeaderMeta(rows, refs, meta) {
    for (let i = 0; i < rows.length; i++) {
      const cols = rows[i];
      const joined = cols.map((c) => cleanStr(c)).join(' | ');
      const c0 = cleanStr(cols[0]);
      if (/^NPSN$/i.test(c0)) {
        const val = cleanStr(cols[2] || cols[3]).replace(/^:\s*/, '');
        if (val && !meta.npsn) meta.npsn = val;
      } else if (/\bNPSN\b\s*:?\s*(\d{8})/i.test(c0)) {
        const mNpsn = c0.match(/\bNPSN\b\s*:?\s*(\d{8})/i);
        if (mNpsn && !meta.npsn) meta.npsn = mNpsn[1];
      } else if (/^Nama Sekolah$/i.test(c0)) {
        const val = cleanStr(cols[2] || cols[3]).replace(/^:\s*/, '');
        if (val) {
          const norm = val.toUpperCase().replace(/.*SDN\s+/, 'SDN ');
          const dl = (refs.schools || []).find((l) => l.nama_lembaga.toUpperCase() === norm);
          if (dl) meta.nama_lembaga = dl.nama_lembaga;
        }
      } else if (/^Desa\/Kecamatan$/i.test(c0) || /^Alamat$/i.test(c0)) {
        const val = cleanStr(cols[2] || cols[3]).replace(/^:\s*/, '');
        if (val && !meta.alamat) meta.alamat = val;
      }
      if (/NIP\.\s*\d{10,}/i.test(joined)) {
        const prev = rows[i - 1] || rows[i - 2] || [];
        const nipKs = cleanStr(cols[0]).replace(/^NIP\.?\s*/i, '').replace(/\s+/g, '');
        const namaKs = cleanStr(prev[0]);
        if (nipKs && namaKs && !/bendahara|kepala/i.test(namaKs) && !meta.ks_nama) {
          meta.ks_nama = namaKs;
          meta.ks_nip = nipKs;
        }
        for (let colIdx = 3; colIdx <= 7; colIdx++) {
          const nB = cleanStr(cols[colIdx]).replace(/^NIP\.?\s*/i, '').replace(/\s+/g, '');
          if (/^\d{10,}$/.test(nB) && !meta.bendahara_nip) {
            meta.bendahara_nip = nB;
            meta.bendahara_nama = cleanStr(prev[colIdx] || prev[5] || prev[4]);
          }
        }
      }
    }
  }

  function parseBhpOrBhmRow(cols, isModal, hasTglNotaCol = false) {
    const iso0 = normalizeDate(cols[0]);
    if (!iso0) return null;

    // Detect 2-date layout: [Tgl Kwitansi, Tgl Nota, Kd Keg, Kd Rek (5.x), No Bukti, ID Brg, Uraian, Vol, Harga, Realisasi, Toko, Pemilik]
    const looksTwoDate = hasTglNotaCol || (!isModal && /^5\./.test(normalizeKodeRek(cols[3])) && !/^5\./.test(normalizeKodeRek(cols[2])));
    if (looksTwoDate) {
      const tglNota = normalizeDate(cols[1]) || iso0;
      const kr = normalizeKodeRek(cols[3]);
      const ur = cleanStr(cols[6]);
      if (!ur || /^jumlah/i.test(ur)) return null;
      const vol = parseIndoNumber(cols[7]) || 1;
      const harga = parseIndoNumber(cols[8]);
      const real = parseIndoNumber(cols[9]) || Math.round(vol * harga);
      return {
        tanggal: tglNota,
        tgl_nota: tglNota,
        tgl_kwitansi: iso0,
        kode_kegiatan: cleanStr(cols[2]),
        kode_rekening: kr,
        no_bukti: cleanStr(cols[4]).replace(/\s+/g, ''),
        id_barang: cleanStr(cols[5]).replace(/\s+/g, ''),
        uraian: ur,
        vol,
        harga_satuan: harga || Math.round(real / vol),
        realisasi: real,
        toko: cleanStr(cols[10] || ''),
        pemilik_toko: cleanStr(cols[11] || ''),
        penerima: cleanStr(cols[13] || ''),
        merk: '',
        bahan: ''
      };
    }

    const kr = normalizeKodeRek(cols[2]);
    const ur = cleanStr(cols[5]);
    if (!ur || /^jumlah/i.test(ur)) return null;
    const vol = parseIndoNumber(cols[6]) || 1;
    const harga = parseIndoNumber(cols[7]);
    const real = parseIndoNumber(cols[8]) || Math.round(vol * harga);
    return {
      tanggal: iso0,
      tgl_nota: iso0,
      tgl_kwitansi: iso0,
      kode_kegiatan: cleanStr(cols[1]),
      kode_rekening: kr,
      no_bukti: cleanStr(cols[3]).replace(/\s+/g, ''),
      id_barang: cleanStr(cols[4]).replace(/\s+/g, ''),
      uraian: ur,
      vol,
      harga_satuan: harga || Math.round(real / vol),
      realisasi: real,
      toko: !isModal ? cleanStr(cols[9] || '') : '',
      pemilik_toko: !isModal ? cleanStr(cols[10] || '') : '',
      penerima: !isModal ? cleanStr(cols[11] || '') : '',
      merk: isModal ? cleanStr(cols[9] || '') : '',
      bahan: isModal ? cleanStr(cols[10] || '') : ''
    };
  }

  function parseBkuBuffer(arrayBuffer, filename, refs) {
    const sheets = readTabularBuffer(arrayBuffer, filename);
    const bkuRows = [];
    const bhpMonthItems = [];
    const bhpPerBpuItems = [];
    const bhmItems = [];
    const rkasItems = [];
    const tokoOwners = new Map();
    const meta = {
      npsn: '', nama_lembaga: '', alamat: '',
      ks_nama: '', ks_nip: '', bendahara_nama: '', bendahara_nip: ''
    };

    const hasPerBpuSheet = sheets.some((s) => /per\s*bpu/i.test(s.name));

    for (const sheet of sheets) {
      if (hasPerBpuSheet && /^AllPages$/i.test(sheet.name)) continue;
      const rows = sheet.rows;
      extractHeaderMeta(rows, refs, meta);

      let section = /rkas|kertas\s*kerja/i.test(sheet.name) ? 'RKAS'
        : (/bhm|modal/i.test(sheet.name) ? 'BHM'
        : (/tabel\s*toko/i.test(sheet.name) ? 'TOKO'
        : (/per\s*bpu/i.test(sheet.name) ? 'PER_BPU'
        : (/bhp/i.test(sheet.name) ? 'BHP_MONTH' : 'BKU'))));
      let hasTglNotaCol = false;
      let rkasColMap = section === 'RKAS' ? detectRkasColumnMap(rows, 0) : null;

      for (let i = 0; i < rows.length; i++) {
        const cols = rows[i];
        const c0 = cleanStr(cols[0]);
        const c1 = cleanStr(cols[1]);

        if (/KERTAS KERJA RENCANA KEGIATAN DAN ANGGARAN SEKOLAH/i.test(c0) || /^B\.\s*BELANJA$/i.test(c0)) { section = 'RKAS'; rkasColMap = detectRkasColumnMap(rows, i + 1); continue; }
        if (/REKAPITULASI REALISASI BELANJA.*BARANG MODAL/i.test(c0) || /\bBHM\b/i.test(cleanStr(cols[8]))) { section = 'BHM'; continue; }
        if (/REKAPITULASI REALISASI BELANJA DANA BOSP.*PER BPU/i.test(c0)) { section = 'PER_BPU'; hasTglNotaCol = false; continue; }
        if (/REKAPITULASI REALISASI BELANJA DANA BOSP/i.test(c0)) { section = 'BHP_MONTH'; hasTglNotaCol = false; continue; }
        if (/TABEL TOKO/i.test(c0)) { section = 'TOKO'; continue; }
        if (/KETERANGAN NOTA/i.test(c0)) { section = 'SKIP'; continue; }
        if (/^B U K U\s+K A S\s+U M U M/i.test(c0)) { section = 'BKU'; continue; }
        if (/tanggal\s*kwitansi/i.test(c0) && /tanggal\s*nota/i.test(c1)) { hasTglNotaCol = true; continue; }
        if (section === 'SKIP') continue;
        if (section === 'TOKO') {
          if (/^\d+$/.test(c0) && c1 && cleanStr(cols[2])) {
            tokoOwners.set(c1.toUpperCase(), cleanStr(cols[2]));
          }
          continue;
        }

        if (section === 'RKAS') {
          const item = parseRkasRow(cols, rkasColMap);
          if (item) rkasItems.push({ id: rkasItems.length + 1, ...item });
          continue;
        }

        if (section === 'BKU') {
          const iso = normalizeDate(cols[0]);
          if (!iso) continue;
          const kode_kegiatan = cleanStr(cols[1]);
          const kode_rekening = normalizeKodeRek(cols[2]);
          const no_bukti = cleanStr(cols[3]);
          const uraian = cleanStr(cols[4]);
          const penerimaan = parseIndoNumber(cols[5]);
          const pengeluaran = parseIndoNumber(cols[6]);

          const isTaxPass = !no_bukti && /(terima|setor)\s+(ppn|pph)/i.test(uraian);
          const isCashMove = !kode_rekening || /tarik tunai|pergeseran uang|saldo |bunga bank|pajak bunga|terima dana/i.test(uraian);
          const isIgnored = (!kode_rekening.startsWith('5.') || pengeluaran <= 0 || isTaxPass || isCashMove) ? 1 : 0;

          let kategori = 'NON_BELANJA';
          if (isTaxPass) kategori = 'PAJAK_TITIPAN';
          else if (!isIgnored) {
            if (kode_rekening.startsWith('5.1.02.01.')) {
              kategori = /^5\.1\.02\.01\.01\.005\d$/.test(kode_rekening) ? 'NON_PERSEDIAAN' : 'PERSEDIAAN';
            }
            else if (kode_rekening.startsWith('5.1.02.02.')) kategori = 'JASA';
            else if (kode_rekening.startsWith('5.1.02.03.')) kategori = 'PEMELIHARAAN';
            else if (kode_rekening.startsWith('5.1.02.04.')) kategori = 'PERJALANAN_DINAS';
            else if (kode_rekening.startsWith('5.2.')) kategori = 'MODAL';
            else kategori = 'NON_PERSEDIAAN';
          }

          bkuRows.push({
            id: bkuRows.length + 1,
            tanggal: iso,
            kode_kegiatan,
            kode_rekening,
            no_bukti,
            uraian,
            penerimaan,
            pengeluaran,
            kategori,
            is_ignored: isIgnored
          });
        } else if (section === 'PER_BPU') {
          const item = parseBhpOrBhmRow(cols, false, hasTglNotaCol);
          if (item) {
            if (item.toko && item.pemilik_toko) tokoOwners.set(item.toko.toUpperCase(), item.pemilik_toko);
            bhpPerBpuItems.push(item);
          }
        } else if (section === 'BHP_MONTH') {
          const item = parseBhpOrBhmRow(cols, false, hasTglNotaCol);
          if (item) {
            if (item.toko && item.pemilik_toko) tokoOwners.set(item.toko.toUpperCase(), item.pemilik_toko);
            bhpMonthItems.push(item);
          }
        } else if (section === 'BHM') {
          const item = parseBhpOrBhmRow(cols, true, false);
          if (item) bhmItems.push(item);
        }
      }
    }
    const bhpItems = (bhpPerBpuItems.length > 0 ? bhpPerBpuItems : bhpMonthItems).map((it) => ({
      ...it,
      pemilik_toko: it.pemilik_toko || (it.toko ? (tokoOwners.get(it.toko.toUpperCase()) || '') : '')
    }));
    return { bkuRows, bhpItems, bhmItems, rkasItems, meta };
  }

  function parseBhpBuffer(arrayBuffer, filename, refs) {
    const sheets = readTabularBuffer(arrayBuffer, filename);
    const meta = { npsn: '', nama_lembaga: '', alamat: '', ks_nama: '', ks_nip: '', bendahara_nama: '', bendahara_nip: '' };
    const bhpMonthItems = [];
    const bhpPerBpuItems = [];
    const tokoOwners = new Map();
    const hasPerBpuSheet = sheets.some((s) => /per\s*bpu/i.test(s.name));
    for (const sheet of sheets) {
      if (hasPerBpuSheet && /^AllPages$/i.test(sheet.name)) continue;
      if (/keterangan\s*nota/i.test(sheet.name)) continue;
      extractHeaderMeta(sheet.rows, refs, meta);
      let section = /tabel\s*toko/i.test(sheet.name) ? 'TOKO' : (/per\s*bpu/i.test(sheet.name) ? 'PER_BPU' : 'BHP_MONTH');
      let hasTglNotaCol = false;
      for (const cols of sheet.rows) {
        const c0 = cleanStr(cols[0]);
        const c1 = cleanStr(cols[1]);
        if (/TABEL TOKO/i.test(c0)) { section = 'TOKO'; continue; }
        if (/KETERANGAN NOTA/i.test(c0)) { section = 'SKIP'; continue; }
        if (/REKAPITULASI REALISASI BELANJA.*BARANG MODAL/i.test(c0)) { section = 'SKIP'; continue; }
        if (/REKAPITULASI REALISASI BELANJA DANA BOSP.*PER BPU/i.test(c0)) { section = 'PER_BPU'; continue; }
        if (/REKAPITULASI REALISASI BELANJA DANA BOSP/i.test(c0)) { section = 'BHP_MONTH'; hasTglNotaCol = false; continue; }
        if (/tanggal\s*kwitansi/i.test(c0) && /tanggal\s*nota/i.test(c1)) { hasTglNotaCol = true; continue; }
        if (section === 'TOKO') {
          if (/^\d+$/.test(c0) && c1 && cleanStr(cols[2])) {
            tokoOwners.set(c1.toUpperCase(), cleanStr(cols[2]));
          }
          continue;
        }
        if (section === 'SKIP') continue;
        const item = parseBhpOrBhmRow(cols, false, hasTglNotaCol);
        if (item && (!item.kode_rekening || item.kode_rekening.startsWith('5.1.02.01.') || !item.kode_rekening.startsWith('5.2.'))) {
          if (item.toko && item.pemilik_toko) tokoOwners.set(item.toko.toUpperCase(), item.pemilik_toko);
          if (section === 'PER_BPU') bhpPerBpuItems.push(item);
          else bhpMonthItems.push(item);
        }
      }
    }
    const chosen = (bhpPerBpuItems.length > 0 ? bhpPerBpuItems : bhpMonthItems).map((it) => ({
      ...it,
      pemilik_toko: it.pemilik_toko || (it.toko ? (tokoOwners.get(it.toko.toUpperCase()) || '') : '')
    }));
    return { bhpItems: chosen, meta };
  }

  function parseBhmBuffer(arrayBuffer, filename, refs) {
    const sheets = readTabularBuffer(arrayBuffer, filename);
    const meta = { npsn: '', nama_lembaga: '', alamat: '', ks_nama: '', ks_nip: '', bendahara_nama: '', bendahara_nip: '' };
    const bhmItems = [];
    let isBhmDoc = /bhm/i.test(filename || '');
    for (const sheet of sheets) {
      extractHeaderMeta(sheet.rows, refs, meta);
      for (const cols of sheet.rows) {
        const joined = cols.map((c) => cleanStr(c)).join(' ');
        if (/BARANG MODAL|BHM/i.test(joined)) isBhmDoc = true;
        const item = parseBhpOrBhmRow(cols, true);
        if (item && (isBhmDoc || (item.kode_rekening && item.kode_rekening.startsWith('5.2.')))) {
          bhmItems.push(item);
        }
      }
    }
    return { bhmItems, isBhmDoc, meta };
  }

  function normalizeRkasRek(val) {
    const s = normalizeKodeRek(val);
    if (!s) return '';
    if (/^5\.\d+\.\d+/.test(s)) return s;
    if (/^5\d{11}$/.test(s)) {
      return `${s[0]}.${s[1]}.${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}.${s.slice(8, 12)}`;
    }
    if (s.length <= 32) {
      const m = s.match(/^(5(?:\.\d+){2,5})/);
      if (m) return m[1];
    }
    return '';
  }

  function detectRkasColumnMap(rows, startRow = 0) {
    const emptyMap = () => ({ rek: -1, prog: -1, uraian: -1, vol: -1, satuan: -1, harga: -1, jumlah: -1 });
    const scanLabels = (row, map) => {
      if (!Array.isArray(row)) return 0;
      let hits = 0;
      for (let j = 0; j < row.length; j++) {
        const lbl = cleanStr(row[j]).toLowerCase();
        if (!lbl) continue;
        if (map.rek < 0 && (/kode\s*rek|kode\s*belanja|rekening|\bkorek\b/.test(lbl))) { map.rek = j; hits++; }
        else if (map.prog < 0 && (/kode\s*(prog|keg|sub)|prog.*keg|^kegiatan$|^kode\s*kegiatan$/.test(lbl))) { map.prog = j; hits++; }
        else if (map.uraian < 0 && (/uraian|nama\s*(barang|kegiatan)|rincian|komponen/.test(lbl))) { map.uraian = j; hits++; }
        else if (map.vol < 0 && (/jumlah\s*barang|volume|\bvol\b|kuantitas|\bqty\b/.test(lbl))) { map.vol = j; hits++; }
        else if (map.harga < 0 && (/harga\s*satuan|tarif|^harga$/.test(lbl))) { map.harga = j; hits++; }
        else if (map.satuan < 0 && (/^satuan$|\bsatuan\b|\bsat\b/.test(lbl))) { map.satuan = j; hits++; }
        else if (map.jumlah < 0 && (/jumlah\s*(harga|total|anggaran|biaya)?|^total$|^anggaran$|^nilai$/.test(lbl))) { map.jumlah = j; hits++; }
      }
      return hits;
    };
    const limit = Math.min(rows.length, startRow + 50);
    for (let i = startRow; i < limit; i++) {
      const map = emptyMap();
      const hits = scanLabels(rows[i], map);
      if (hits >= 2 && (map.rek >= 0 || map.uraian >= 0)) {
        if (i + 1 < rows.length) scanLabels(rows[i + 1], map);
        if (map.rek >= 0) return { headerIdx: i, colMap: map };
      }
    }
    return null;
  }

  function parseRkasRow(cols, detected) {
    if (!Array.isArray(cols) || cols.length === 0) return null;
    const colMap = detected ? detected.colMap : null;

    let rekIdx = -1;
    let kr = '';
    if (colMap && colMap.rek >= 0) {
      const k = normalizeRkasRek(cols[colMap.rek]);
      if (k) { rekIdx = colMap.rek; kr = k; }
    }
    if (!kr) {
      const k1 = normalizeRkasRek(cols[1]);
      if (k1) { rekIdx = 1; kr = k1; }
    }
    if (!kr) {
      for (let j = 0; j < cols.length; j++) {
        const kj = normalizeRkasRek(cols[j]);
        if (kj) { rekIdx = j; kr = kj; break; }
      }
    }
    if (!kr || rekIdx < 0) return null;

    let kode_program = '';
    let uraian = '';
    let volume = 1;
    let satuan = 'unit';
    let tarif_harga = 0;
    let jumlah = 0;

    if (colMap && rekIdx === colMap.rek) {
      kode_program = colMap.prog >= 0 ? cleanStr(cols[colMap.prog]) : '';
      if (!kode_program) {
        const left = rekIdx > 0 ? cleanStr(cols[rekIdx - 1]) : '';
        const right = rekIdx + 1 < cols.length ? cleanStr(cols[rekIdx + 1]) : '';
        if (/^\d{1,2}\.\d{2}/.test(left)) kode_program = left;
        else if (/^\d{1,2}\.\d{2}/.test(right)) kode_program = right;
      }
      uraian = colMap.uraian >= 0 ? cleanStr(cols[colMap.uraian]) : '';
      if (!uraian) {
        const endSearch = colMap.vol >= 0 ? colMap.vol : Math.min(cols.length, rekIdx + 5);
        for (let j = Math.max(rekIdx + 1, colMap.uraian >= 0 ? colMap.uraian : rekIdx + 1); j < endSearch; j++) {
          if (j === colMap.prog) continue;
          const t = cleanStr(cols[j]);
          if (t && !/^\d{1,2}\.\d{2}/.test(t) && !/^\d+([.,]\d+)?$/.test(t)) { uraian = t; break; }
        }
      }
      if (colMap.vol >= 0) {
        const volRaw = String(cols[colMap.vol] || '').replace(',', '.').replace(/[^\d.]/g, '');
        volume = Number(volRaw) || 1;
      }
      satuan = (colMap.satuan >= 0 ? cleanStr(cols[colMap.satuan]) : '') || 'unit';
      tarif_harga = colMap.harga >= 0 ? parseIndoNumber(cols[colMap.harga]) : 0;
      jumlah = colMap.jumlah >= 0 ? parseIndoNumber(cols[colMap.jumlah]) : 0;
    } else if (rekIdx === 1 && cleanStr(cols[3])) {
      kode_program = cleanStr(cols[2]);
      uraian = cleanStr(cols[3]);
      const volRaw = String(cols[4] || '').replace(',', '.').replace(/[^\d.]/g, '');
      volume = Number(volRaw) || 1;
      satuan = cleanStr(cols[5]) || 'unit';
      tarif_harga = parseIndoNumber(cols[6]);
      jumlah = parseIndoNumber(cols[7]);
    } else {
      const left = rekIdx > 0 ? cleanStr(cols[rekIdx - 1]) : '';
      let cursor = rekIdx + 1;
      if (/^\d{1,2}\.\d{2}/.test(left)) {
        kode_program = left;
      } else if (cursor < cols.length && /^\d{1,2}\.\d{2}/.test(cleanStr(cols[cursor]))) {
        kode_program = cleanStr(cols[cursor]);
        cursor++;
      } else if (cursor + 1 < cols.length && cleanStr(cols[cursor]) && cleanStr(cols[cursor + 1]) && cleanStr(cols[cursor]).length <= 20) {
        kode_program = cleanStr(cols[cursor]);
        cursor++;
      }
      const nonEmpty = [];
      for (let j = cursor; j < cols.length; j++) {
        const s = cleanStr(cols[j]);
        if (s !== '') nonEmpty.push({ raw: cols[j], str: s });
      }
      if (nonEmpty.length > 0) {
        uraian = nonEmpty[0].str;
        const nums = [];
        for (let k = 1; k < nonEmpty.length; k++) {
          const item = nonEmpty[k];
          const isNumericCell = typeof item.raw === 'number' || /^[-+]?[\d.,\sRp]+$/i.test(item.str);
          if (!isNumericCell && satuan === 'unit' && item.str.length <= 24) {
            satuan = item.str;
          } else if (isNumericCell) {
            nums.push(item);
          }
        }
        if (nums.length >= 1) {
          const vRaw = String(nums[0].raw || '').replace(',', '.').replace(/[^\d.]/g, '');
          volume = Number(vRaw) || 1;
        }
        if (nums.length >= 2) tarif_harga = parseIndoNumber(nums[1].raw);
        if (nums.length >= 3) jumlah = parseIndoNumber(nums[2].raw);
      }
    }

    if (!jumlah && tarif_harga > 0) jumlah = Math.round(volume * tarif_harga);
    if (!tarif_harga && jumlah > 0 && volume > 0) tarif_harga = Math.round(jumlah / volume);
    if (/^(uraian|kode rekening)$/i.test(uraian)) return null;
    if (!uraian && jumlah <= 0 && tarif_harga <= 0) return null;

    return { kode_rekening: kr, kode_program, uraian, volume, satuan, tarif_harga, jumlah };
  }

  function parseRkasBuffer(arrayBuffer, filename) {
    const sheets = readTabularBuffer(arrayBuffer, filename);
    const rkasItems = [];
    for (const sheet of sheets) {
      const detected = detectRkasColumnMap(sheet.rows, 0);
      const startIdx = detected ? detected.headerIdx + 1 : 0;
      for (let i = startIdx; i < sheet.rows.length; i++) {
        const item = parseRkasRow(sheet.rows[i], detected);
        if (item) {
          rkasItems.push({ id: rkasItems.length + 1, ...item });
        }
      }
    }
    return { rkasItems };
  }

  function parsePersediaanExcelBuffer(arrayBuffer, refs) {
    const wb = window.XLSX.read(new Uint8Array(arrayBuffer), { type: 'array', cellDates: false });
    if (!wb.Sheets['PK & PERMINTAAN']) {
      throw new Error('Sheet "PK & PERMINTAAN" tidak ditemukan pada file Excel ini. Gunakan .xlsm/.xlsx APK Rekon.');
    }
    const bioRows = wb.Sheets['BIODATA'] ? window.XLSX.utils.sheet_to_json(wb.Sheets['BIODATA'], { header: 1, defval: '' }) : [];
    const pemintaDefault = {
      nama: cleanStr(bioRows[1]?.[7] || ''),
      nip: cleanStr(bioRows[1]?.[8] || '-')
    };
    let noSk = '';
    if (wb.Sheets['FORMAT 7']) {
      const f7 = window.XLSX.utils.sheet_to_json(wb.Sheets['FORMAT 7'], { header: 1, defval: '' });
      for (const r of f7.slice(0, 30)) {
        const hit = r.find((c) => /000\.3\.2\.3\//.test(String(c)));
        if (hit) {
          const m = String(hit).match(/000\.3\.2\.3\/[^\s]+/);
          if (m) { noSk = m[0]; break; }
        }
      }
    }

    const kalMap = new Map((refs.kobarLancar || []).map((x) => [x.kode, x.nama]));
    const pk = window.XLSX.utils.sheet_to_json(wb.Sheets['PK & PERMINTAAN'], { header: 1, defval: '' });
    const masuk = [];
    const keluar = [];
    for (let i = 5; i < pk.length; i++) {
      const r = pk[i];
      const kPk = cleanStr(r[6]);
      const urM = cleanStr(r[7]);
      if (kPk && urM) {
        masuk.push({
          itemKey: cleanStr(r[2]),
          korek: normalizeKodeRek(r[4]),
          kode_barang: cleanStr(r[5]),
          kode_pk: kPk,
          uraian: urM,
          vol: Number(r[8] || 1) || 1,
          satuan: cleanStr(r[9]) || 'unit',
          harga_satuan: Math.round(Number(r[10] || 0)),
          toko: cleanStr(r[12]),
          tgl_nota: normalizeDate(r[14])
        });
      }
      const urK = cleanStr(r[17]);
      if (urK) {
        keluar.push({
          itemKey: cleanStr(r[45]),
          uraian: urK,
          vol: Number(r[18] || 1) || 1,
          harga_satuan: Math.round(Number(r[20] || 0)),
          out_date: normalizeDate(r[21]),
          penerima: cleanStr(r[22]) || pemintaDefault.nama,
          nip_penerima: cleanStr(r[23]) || pemintaDefault.nip
        });
      }
    }

    const bpuTotals = new Map();
    const bpuAgenda = new Map();
    let ag = 0;
    for (const m of masuk) {
      if (!bpuTotals.has(m.kode_pk)) {
        bpuTotals.set(m.kode_pk, 0);
        ag++;
        bpuAgenda.set(m.kode_pk, ag);
      }
      bpuTotals.set(m.kode_pk, bpuTotals.get(m.kode_pk) + m.vol * m.harga_satuan);
    }

    const usedK = new Set();
    const seenNota = new Set();
    const items = masuk.map((m, idx) => {
      let ki = keluar.findIndex((k, x) => !usedK.has(x) && m.itemKey && k.itemKey === m.itemKey);
      if (ki < 0) ki = keluar.findIndex((k, x) => !usedK.has(x) && k.uraian === m.uraian && k.vol === m.vol && k.harga_satuan === m.harga_satuan);
      const km = ki >= 0 ? (usedK.add(ki), keluar[ki]) : null;
      let jumlah_nota = null;
      if (!seenNota.has(m.kode_pk)) {
        seenNota.add(m.kode_pk);
        jumlah_nota = Math.round(bpuTotals.get(m.kode_pk));
      }
      return {
        id: idx + 1,
        no_urut: idx + 1,
        tgl_nota: m.tgl_nota,
        tgl_kwitansi: km ? km.out_date : m.tgl_nota,
        kode_rekening: m.korek,
        no_bukti: m.kode_pk,
        uraian: m.uraian,
        vol: m.vol,
        satuan: m.satuan,
        harga_satuan: m.harga_satuan,
        jumlah_nota,
        toko: m.toko,
        penerima: km ? km.penerima : pemintaDefault.nama,
        nip_penerima: km ? km.nip_penerima : pemintaDefault.nip,
        jenis_barang: kalMap.get(m.kode_barang) || '',
        kode_barang: m.kode_barang,
        agenda_no: bpuAgenda.get(m.kode_pk) || 1,
        out_date: km ? km.out_date : m.tgl_nota,
        vol_keluar: km ? km.vol : m.vol,
        sisa_vol: 0
      };
    });

    return {
      identitas: {
        npsn: bioRows[4]?.[1] ? String(bioRows[4][1]) : '',
        ks_nama: cleanStr(bioRows[5]?.[1] || ''),
        ks_nip: cleanStr(bioRows[6]?.[1] || ''),
        bendahara_nama: cleanStr(bioRows[7]?.[1] || ''),
        bendahara_nip: cleanStr(bioRows[8]?.[1] || ''),
        pengurus_nama: cleanStr(bioRows[9]?.[1] || ''),
        pengurus_nip: cleanStr(bioRows[10]?.[1] || ''),
        operator_nama: cleanStr(bioRows[11]?.[1] || pemintaDefault.nama),
        operator_nip: cleanStr(bioRows[12]?.[1] || pemintaDefault.nip),
        alamat: cleanStr(bioRows[16]?.[1] || ''),
        desa: cleanStr(bioRows[17]?.[1] || ''),
        kecamatan: cleanStr(bioRows[18]?.[1] || ''),
        no_sk_pengurus: noSk
      },
      items
    };
  }

  function matchRkasForBkuRow(bkuRow, rkasList) {
    const sameKr = rkasList.filter((r) => r.kode_rekening === bkuRow.kode_rekening);
    if (sameKr.length === 0) return null;
    const uLower = bkuRow.uraian.toLowerCase();
    const exact = sameKr.find((r) => (r.jumlah === bkuRow.pengeluaran || (r.tarif_harga > 0 && bkuRow.pengeluaran % r.tarif_harga === 0)) && r.uraian.toLowerCase().slice(0, 20) === uLower.slice(0, 20));
    if (exact) return exact;
    const divisible = sameKr.filter((r) => r.tarif_harga > 0 && bkuRow.pengeluaran % r.tarif_harga === 0 && bkuRow.pengeluaran / r.tarif_harga <= r.volume);
    if (divisible.length > 0) {
      const scored = divisible.map((r) => {
        const rU = r.uraian.toLowerCase();
        let score = 0;
        for (const word of uLower.split(/\W+/)) {
          if (word.length >= 3 && rU.includes(word)) score += 2;
        }
        if (r.kode_program === bkuRow.kode_kegiatan) score += 3;
        return { r, score };
      }).sort((a, b) => b.score - a.score);
      return scored[0].r;
    }
    return sameKr.find((r) => r.uraian.toLowerCase().includes(uLower.slice(0, 12))) || sameKr[0];
  }

  function runAutoReconcile(bundle, refs, options = {}) {
    const { keepExistingPersediaan = true, autoSerials = true } = options;
    const krbMap = new Map((refs.kodeRekening || []).map((x) => [x.kode, x.kelompok]));
    const school = { ...(bundle.school || {}) };
    const rkasRows = bundle.rkas || [];
    const bkuActive = (bundle.bku || []).filter((b) => !b.is_ignored).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    const bhpList = Array.isArray(bundle.bhp) && bundle.bhp.length ? bundle.bhp : (options.bhpItems || []);
    const bhmList = Array.isArray(bundle.bhm) ? bundle.bhm : [];

    if (bkuActive.length === 0 && bhpList.length === 0 && bhmList.length === 0) {
      throw new Error('Belum ada data BKU, BHP, atau BHM untuk direkonsiliasi.');
    }

    const allDates = [
      ...bkuActive.map((b) => b.tanggal),
      ...bhpList.map((b) => b.tanggal),
      ...bhmList.map((b) => b.tanggal)
    ];
    school.periode_label = formatMonthRangeTitle(allDates);

    // 1. PERSEDIAAN: utamakan BHP jika sudah diunggah (agar Format 1-8 & Kartu Barang pakai detail BHP); jika belum ada BHP, pakai BKU + RKAS
    const bkuPersRows = bkuActive.filter((r) => r.kategori === 'PERSEDIAAN');
    const bkuPersSum = bkuPersRows.reduce((s, r) => s + (Number(r.pengeluaran) || 0), 0);
    const bhpSum = bhpList.reduce((s, b) => s + (Number(b.realisasi) || Math.round((Number(b.vol) || 0) * (Number(b.harga_satuan) || 0))), 0);
    const targetPersSum = bhpList.length > 0 ? bhpSum : bkuPersSum;

    const existingPers = Array.isArray(bundle.persediaan) ? bundle.persediaan : [];
    const existingPersSum = existingPers.reduce((s, p) => s + Math.round((Number(p.vol) || 0) * (Number(p.harga_satuan) || 0)), 0);

    let persediaan = existingPers;
    if (!keepExistingPersediaan || existingPers.length === 0 || existingPersSum !== targetPersSum) {
      const sourcePers = bhpList.length > 0
        ? bhpList.map((b) => ({
            tanggal: b.tgl_nota || b.tanggal,
            tgl_nota: b.tgl_nota || b.tanggal,
            tgl_kwitansi: b.tgl_kwitansi || b.tanggal,
            kode_kegiatan: b.kode_kegiatan || '',
            kode_rekening: b.kode_rekening || '5.1.02.01.01.0024',
            no_bukti: b.no_bukti,
            uraian: b.uraian,
            vol: b.vol,
            harga_satuan: b.harga_satuan,
            pengeluaran: b.realisasi || Math.round((Number(b.vol) || 1) * (Number(b.harga_satuan) || 0)),
            toko: b.toko || '',
            pemilik_toko: b.pemilik_toko || '',
            penerima: b.penerima || '',
            fromBhp: true
          }))
        : bkuPersRows.map((r) => ({ ...r, fromBhp: false }));

      const bpuTotals = new Map();
      const bpuAgenda = new Map();
      let ag = 0;
      for (const r of sourcePers) {
        const bKey = normalizeBpuKey(r.no_bukti) || r.no_bukti;
        if (!bpuTotals.has(bKey)) {
          bpuTotals.set(bKey, 0);
          ag++;
          bpuAgenda.set(bKey, ag);
        }
        bpuTotals.set(bKey, bpuTotals.get(bKey) + r.pengeluaran);
      }

      const seenBpu = new Set();
      persediaan = sourcePers.map((r, idx) => {
        const rm = matchRkasForBkuRow({ ...r, kode_rekening: r.kode_rekening, pengeluaran: r.pengeluaran }, rkasRows);
        let vol = r.fromBhp ? (Number(r.vol) || 1) : 1;
        let harga_satuan = r.fromBhp ? (Number(r.harga_satuan) || r.pengeluaran) : r.pengeluaran;
        let satuan = rm && rm.satuan ? rm.satuan : 'unit';

        if (!r.fromBhp && rm && rm.tarif_harga > 0 && r.pengeluaran % rm.tarif_harga === 0) {
          vol = r.pengeluaran / rm.tarif_harga;
          harga_satuan = rm.tarif_harga;
        }
        const kobar = inferKobarLancar(r.uraian, r.kode_rekening, refs.kobarLancar)
          || { jenis_barang: 'Dst-ALAT TULIS KANTOR', kode_barang: '1.1.7.1.3.1.16' };
        const rBpuKey = normalizeBpuKey(r.no_bukti);
        const bhpMatch = !r.fromBhp
          ? bhpList.find((b) => normalizeBpuKey(b.no_bukti) === rBpuKey && b.uraian.toLowerCase().slice(0, 15) === r.uraian.toLowerCase().slice(0, 15))
          : null;
        if (bhpMatch && vol === 1 && bhpMatch.vol > 1 && bhpMatch.harga_satuan * bhpMatch.vol === r.pengeluaran) {
          vol = bhpMatch.vol;
          harga_satuan = bhpMatch.harga_satuan;
        }
        const toko = r.toko || (bhpMatch ? bhpMatch.toko : '');
        const pemilik_toko = r.pemilik_toko || (bhpMatch ? bhpMatch.pemilik_toko : '') || '';
        const penerima = r.penerima || (bhpMatch ? bhpMatch.penerima : '') || school.operator_nama || school.pengurus_nama || '';
        const matchedMasterPen = (bundle.penerima_list || []).find((m) => String(m.nama || '').trim().toUpperCase() === penerima.trim().toUpperCase());
        const tglKwit = r.tgl_kwitansi || (bhpMatch ? bhpMatch.tgl_kwitansi : '') || r.tanggal;
        const tglNota = r.tgl_nota || (bhpMatch ? bhpMatch.tgl_nota : '') || tglKwit;
        const bkuMatchPers = bkuPersRows.find((bk) => normalizeBpuKey(bk.no_bukti) === rBpuKey);
        const kodeKegiatan = r.kode_kegiatan || (bkuMatchPers && bkuMatchPers.kode_kegiatan) || (rm && rm.kode_program) || '';

        let jumlah_nota = null;
        if (!seenBpu.has(rBpuKey)) {
          seenBpu.add(rBpuKey);
          jumlah_nota = bpuTotals.get(rBpuKey);
        }
        return {
          id: idx + 1,
          no_urut: idx + 1,
          tgl_nota: tglNota,
          tgl_kwitansi: tglKwit,
          kode_kegiatan: kodeKegiatan,
          kode_rekening: r.kode_rekening,
          no_bukti: r.no_bukti,
          uraian: r.uraian,
          vol,
          satuan,
          harga_satuan,
          jumlah_nota,
          toko,
          pemilik_toko,
          penerima,
          nip_penerima: (matchedMasterPen && matchedMasterPen.nip) || school.operator_nip || '-',
          jenis_barang: kobar.jenis_barang,
          kode_barang: kobar.kode_barang,
          agenda_no: bpuAgenda.get(rBpuKey) || 1,
          out_date: tglKwit,
          vol_keluar: vol,
          sisa_vol: 0
        };
      });
    }

    // 2. JASA & SEWA: mengacu penuh pada BKU + RKAS
    const bkuJasa = bkuActive.filter((r) => r.kategori === 'JASA');
    const jasa = bkuJasa.map((r, idx) => {
      const rm = matchRkasForBkuRow(r, rkasRows);
      let vol = 1;
      let satuan = /listrik|internet/i.test(r.uraian) ? 'bulan' : 'kegiatan';
      let harga_satuan = r.pengeluaran;
      if (rm && rm.tarif_harga > 0 && r.pengeluaran % rm.tarif_harga === 0) {
        vol = r.pengeluaran / rm.tarif_harga;
        satuan = rm.satuan || satuan;
        harga_satuan = rm.tarif_harga;
      }
      let kelompok_rek = krbMap.get(r.kode_rekening) || 'Belanja Jasa Kantor';
      if (r.kode_rekening === '5.1.02.02.01.0066') {
        kelompok_rek = 'Belanja Kursus/Pelatihan, Sosialisasi, Bimbingan Teknis serta Pendidikan dan Pelatihan';
      }
      return {
        id: idx + 1,
        no_urut: idx + 1,
        kode_kegiatan: r.kode_kegiatan || (rm && rm.kode_program) || '',
        kode_rekening: r.kode_rekening,
        tgl: r.tanggal,
        no_bukti: r.no_bukti,
        uraian: r.uraian,
        vol,
        satuan,
        harga_satuan,
        kelompok_rek
      };
    });

    // 2b. PEMELIHARAAN (5.1.02.03), PAKAI HABIS NON PERSEDIAAN, PERJALANAN DINAS (5.1.02.04)
    const buildOperationalCategoryRows = (rows, fallbackKelompok, defaultSatuan) => {
      const bpuSums = new Map();
      for (const r of rows) {
        const bk = normalizeBpuKey(r.no_bukti) || r.no_bukti;
        bpuSums.set(bk, (bpuSums.get(bk) || 0) + (Number(r.pengeluaran) || 0));
      }
      const seen = new Set();
      return rows.map((r, idx) => {
        const rm = matchRkasForBkuRow(r, rkasRows);
        let vol = 1;
        let satuan = rm && rm.satuan ? rm.satuan : defaultSatuan;
        let harga_satuan = r.pengeluaran;
        if (rm && rm.tarif_harga > 0 && r.pengeluaran % rm.tarif_harga === 0) {
          vol = r.pengeluaran / rm.tarif_harga;
          harga_satuan = rm.tarif_harga;
        }
        const bk = normalizeBpuKey(r.no_bukti) || r.no_bukti;
        let jumlah_nota = null;
        if (!seen.has(bk)) {
          seen.add(bk);
          jumlah_nota = bpuSums.get(bk);
        }
        return {
          id: idx + 1,
          no_urut: idx + 1,
          kode_kegiatan: r.kode_kegiatan || (rm && rm.kode_program) || '',
          kode_rekening: r.kode_rekening,
          tgl: r.tanggal,
          no_bukti: r.no_bukti,
          uraian: r.uraian,
          vol,
          satuan,
          harga_satuan,
          jumlah_nota,
          kelompok_rek: krbMap.get(r.kode_rekening) || fallbackKelompok,
          keterangan: ''
        };
      });
    };

    const pemeliharaan = buildOperationalCategoryRows(
      bkuActive.filter((r) => r.kategori === 'PEMELIHARAAN'),
      'Belanja Pemeliharaan',
      'kegiatan'
    );
    const pakai_habis_non_persediaan = buildOperationalCategoryRows(
      bkuActive.filter((r) => r.kategori === 'NON_PERSEDIAAN'),
      'Belanja Barang Pakai Habis',
      'paket'
    );
    const perjalanan_dinas = buildOperationalCategoryRows(
      bkuActive.filter((r) => r.kategori === 'PERJALANAN_DINAS'),
      'Belanja Perjalanan Dinas Dalam Negeri',
      'kali'
    );

    // 3. MODAL (KIB B & KIB E): utamakan BHM jika diunggah; jika belum ada BHM, fallback dari BKU Modal + RKAS
    const bkuModal = bkuActive.filter((r) => r.kategori === 'MODAL');
    const sourceModal = bhmList.length > 0
      ? bhmList.map((m) => ({
          tanggal: m.tanggal,
          kode_kegiatan: m.kode_kegiatan || '',
          kode_rekening: m.kode_rekening || '5.2.02.05.02.0001',
          no_bukti: m.no_bukti,
          uraian: m.uraian,
          vol: Number(m.vol) || 1,
          harga_satuan: Number(m.harga_satuan) || m.realisasi,
          pengeluaran: m.realisasi || Math.round((Number(m.vol) || 1) * (Number(m.harga_satuan) || 0)),
          merk: m.merk || '',
          bahan: m.bahan || '',
          fromBhm: true
        }))
      : bkuModal.map((r) => ({ ...r, fromBhm: false }));

    const modalBpuTotals = new Map();
    for (const r of sourceModal) {
      const bk = normalizeBpuKey(r.no_bukti) || r.no_bukti;
      modalBpuTotals.set(bk, (modalBpuTotals.get(bk) || 0) + r.pengeluaran);
    }
    let rawModalList = [];
    const seenModalNota = new Set();
    const sheetCounts = {
      'KIB B KAPITALISASI': 0,
      'KIB B TIDAK KAPITALISASI': 0,
      'KIB E KAPITALISASI': 0,
      'KIB E TIDAK KAPITALISASI': 0
    };

    for (const r of sourceModal) {
      const rm = matchRkasForBkuRow(r, rkasRows);
      let qty = r.fromBhm ? (Number(r.vol) || 1) : 1;
      let unitPrice = r.fromBhm ? (Number(r.harga_satuan) || r.pengeluaran) : r.pengeluaran;
      let satuan = r.kode_rekening.startsWith('5.2.05.01.') ? 'eksemplar' : (rm && rm.satuan ? rm.satuan : 'unit');
      if (!r.fromBhm && rm && rm.tarif_harga > 0 && r.pengeluaran % rm.tarif_harga === 0) {
        qty = r.pengeluaran / rm.tarif_harga;
        unitPrice = rm.tarif_harga;
        satuan = rm.satuan || satuan;
      }
      const cls = classifyModalRule(r.uraian, r.kode_rekening, unitPrice, refs.kobarTetap);
      const bk = normalizeBpuKey(r.no_bukti) || r.no_bukti;
      for (let u = 1; u <= qty; u++) {
        sheetCounts[cls.targetSheet]++;
        let jumlah_nota = null;
        if (!seenModalNota.has(bk)) {
          seenModalNota.add(bk);
          jumlah_nota = modalBpuTotals.get(bk);
        }
        const bkuMatchMod = bkuModal.find((bm) => normalizeBpuKey(bm.no_bukti) === bk);
        rawModalList.push({
          id: rawModalList.length + 1,
          target_sheet: cls.targetSheet,
          no_urut: sheetCounts[cls.targetSheet],
          kode_kegiatan: r.kode_kegiatan || (bkuMatchMod && bkuMatchMod.kode_kegiatan) || (rm && rm.kode_program) || '',
          kode_rekening: r.kode_rekening,
          tgl: r.tanggal,
          no_bukti: r.no_bukti,
          uraian: r.uraian,
          merk: r.merk || cls.merk,
          judul: cls.judul,
          pencipta: cls.pencipta,
          bahan: r.bahan || cls.bahan,
          tahun: school.tahun || 2026,
          no_seri: '-',
          kondisi: 'Baik',
          vol: 1,
          satuan,
          harga_satuan: unitPrice,
          jumlah_nota,
          keterangan: jumlah_nota != null ? 'Kwitansi' : 'Nota',
          jenis: cls.jenis,
          kode_aset: cls.kode_aset
        });
      }
    }
    if (autoSerials) {
      rawModalList = assignUniqueSerialsForModal(rawModalList, school.npsn);
    }

    return {
      ...bundle,
      school,
      persediaan,
      jasa,
      pemeliharaan,
      pakai_habis_non_persediaan,
      perjalanan_dinas,
      modal: rawModalList
    };
  }

  function exportBundleToXlsx(bundle) {
    const XLSX = window.XLSX;
    if (!XLSX) throw new Error('Library Excel (SheetJS) belum termuat.');
    const s = bundle.school || {};
    const sum = bundle.summary || window.AmbuluStore.computeSummary(bundle);
    const wb = XLSX.utils.book_new();

    const idRows = [
      ['IDENTITAS LEMBAGA REKONSILIASI BOSP - KECAMATAN AMBULU'],
      ['Nama Lembaga', s.nama_lembaga],
      ['Kecamatan', s.kecamatan || 'AMBULU'],
      ['Desa / Alamat', `${s.desa || ''} - ${s.alamat || ''}`],
      ['NPSN', s.npsn || ''],
      ['Kode Lokasi', s.kode_lokasi || ''],
      ['Tahun / Tahap', `${s.tahun || 2026} / ${s.tahap || ''}`],
      ['Periode', s.periode_label || ''],
      ['Kepala Sekolah', s.ks_nama || '', 'NIP', s.ks_nip || ''],
      ['Bendahara BOSP', s.bendahara_nama || '', 'NIP', s.bendahara_nip || ''],
      ['Pengurus Barang', s.pengurus_nama || '', 'NIP', s.pengurus_nip || ''],
      ['No. SK Pengurus', s.no_sk_pengurus || ''],
      ['Operator / Pelaksana', s.operator_nama || '', 'NIP', s.operator_nip || ''],
      [''],
      ['REKAPITULASI REKON'],
      ['Persediaan (5.1.02.01)', sum.persTotal],
      ['Jasa & Sewa (5.1.02.02)', sum.jasaTotal],
      ...(sum.pemeliharaanTotal ? [['Pemeliharaan (5.1.02.03)', sum.pemeliharaanTotal]] : []),
      ...(sum.nonPersTotal ? [['Pakai Habis Non Persediaan', sum.nonPersTotal]] : []),
      ...(sum.perjalananTotal ? [['Perjalanan Dinas (5.1.02.04)', sum.perjalananTotal]] : []),
      ['Modal KIB B & E (5.2)', sum.modalTotal],
      ['Total Belanja Rekon', sum.grandTotal],
      ['Total Belanja BKU Aktif', sum.bkuActiveTotal == null ? sum.grandTotal : sum.bkuActiveTotal],
      ['Selisih', sum.selisih]
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(idRows), 'IDENTITAS_REKON');

    const persSheetRows = [
      ['No', 'Tgl Kwitansi', 'Tgl Nota', 'Kode Rekening', 'No Bukti', 'Uraian', 'Vol', 'Satuan', 'Harga Satuan', 'Jumlah', 'Nama Toko', 'Pemilik Toko', 'Penerima', 'Jenis Barang', 'Kode Barang', 'Agenda', 'Tgl Keluar', 'Vol Keluar', 'Sisa']
    ].concat((bundle.persediaan || []).map((p, i) => [
      i + 1, p.tgl_kwitansi, p.tgl_nota, p.kode_rekening, p.no_bukti, p.uraian,
      p.vol, p.satuan, p.harga_satuan, Math.round((Number(p.vol) || 0) * (Number(p.harga_satuan) || 0)),
      p.toko, p.pemilik_toko || '', p.penerima, p.jenis_barang, p.kode_barang, p.agenda_no, p.out_date, p.vol_keluar, p.sisa_vol
    ]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(persSheetRows), 'PERSEDIAAN');

    const jasaSheetRows = [
      ['No', 'Kode Rekening', 'Tanggal', 'No Bukti', 'Uraian', 'Vol', 'Satuan', 'Harga Satuan', 'Jumlah', 'Kelompok Rekening']
    ].concat((bundle.jasa || []).map((j, i) => [
      i + 1, j.kode_rekening, j.tgl, j.no_bukti, j.uraian,
      j.vol, j.satuan, j.harga_satuan, Math.round((Number(j.vol) || 0) * (Number(j.harga_satuan) || 0)),
      j.kelompok_rek
    ]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(jasaSheetRows), 'JASA_DAN_SEWA');

    const extraOps = [
      ['PEMELIHARAAN', bundle.pemeliharaan || []],
      ['PAKAI HABIS NON PERSEDIAAN', bundle.pakai_habis_non_persediaan || []],
      ['PERJALANAN DINAS', bundle.perjalanan_dinas || []]
    ];
    for (const [shName, rowsList] of extraOps) {
      if (!rowsList.length) continue;
      const opsRows = [
        ['No', 'Kode Rekening', 'Tanggal', 'No Bukti', 'Uraian', 'Vol', 'Satuan', 'Harga Satuan', 'Jumlah', 'Kelompok', 'Keterangan']
      ].concat(rowsList.map((r, i) => [
        i + 1, r.kode_rekening, r.tgl, r.no_bukti, r.uraian,
        r.vol, r.satuan, r.harga_satuan, Math.round((Number(r.vol) || 0) * (Number(r.harga_satuan) || 0)),
        r.kelompok_rek, r.keterangan || ''
      ]));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(opsRows), shName.slice(0, 31));
    }

    const kibSheets = ['KIB B KAPITALISASI', 'KIB B TIDAK KAPITALISASI', 'KIB E KAPITALISASI', 'KIB E TIDAK KAPITALISASI'];
    for (const shName of kibSheets) {
      const items = (bundle.modal || []).filter((m) => m.target_sheet === shName);
      const rows = [
        ['No', 'Kode Rekening', 'Tanggal', 'No Bukti', 'Uraian', 'Merk', 'No Seri', 'Bahan', 'Tahun', 'Kondisi', 'Vol', 'Satuan', 'Harga Satuan', 'Jenis Aset', 'Kode Aset']
      ].concat(items.map((m, idx) => [
        idx + 1, m.kode_rekening, m.tgl, m.no_bukti, m.uraian, m.merk, m.no_seri,
        m.bahan, m.tahun, m.kondisi, 1, m.satuan, m.harga_satuan, m.jenis, m.kode_aset
      ]));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), shName.slice(0, 31));
    }

    const safeName = String(s.nama_lembaga || s.key || 'LEMBAGA').replace(/[^A-Za-z0-9]+/g, '_');
    const outName = `REKON_BOSP_${s.tahun || 2026}_${safeName}.xlsx`;
    XLSX.writeFile(wb, outName);
    return outName;
  }

  function buildBkuSampleRows(school) {
    const s = school || {};
    const thn = s.tahun || 2026;
    return [
      ['B U K U   K A S   U M U M', '', '', '', '', '', '', ''],
      [`BULAN : AGUSTUS TAHUN : ${thn}`, '', '', '', '', '', '', 'BKU'],
      ['NPSN', '', `: ${s.npsn || '2052XXXX'}`, '', '', '', '', ''],
      ['Nama Sekolah', '', `: UNIT PELAKSANA TEKNIS DAERAH (UPTD) SATUAN PENDIDIKAN ${s.nama_lembaga || 'SDN AMBULU XX'}`, '', '', '', '', ''],
      ['Desa/Kecamatan', '', `: ${s.desa || 'AMBULU'}, Kec. Ambulu`, '', '', '', '', ''],
      ['Kabupaten / Kota', '', ': Kab. Jember', '', '', '', '', ''],
      ['Provinsi', '', ': Prov. Jawa Timur', '', '', '', '', ''],
      ['Sumber Dana', '', ': BOSP Reguler', '', '', '', '', ''],
      ['TANGGAL', 'KODE KEGIATAN', 'KODE REKENING', 'NO. BUKTI', 'URAIAN', 'PENERIMAAN', 'PENGELUARAN', 'SALDO'],
      [1, 2, 3, 4, 5, 6, 7, 8],
      [`01-08-${thn}`, '', '', '', 'Saldo Bank Bulan Juli', 0, 0, 0],
      [`06-08-${thn}`, '', '', 'BBU01', 'Terima Dana BOSP Tahap 2', 50000000, 0, 50000000],
      [`13-08-${thn}`, '06.05.08.', '5.1.02.01.01.0025', 'BPU001', 'KERTAS HVS-HVS A4 SINAR DUNIA 70 GSM', 0, 330000, 49670000],
      [`13-08-${thn}`, '06.07.01.', '5.1.02.02.01.0061', 'BPU002', 'Belanja Tagihan Listrik Prabayar', 0, 203000, 49467000],
      [`14-08-${thn}`, '03.03.07.', '5.2.05.02.01.0001', 'BPU003', 'KEYBOARD-CASIO, CTK-700', 0, 2000000, 47467000]
    ];
  }

  function buildBhpSampleRows(school) {
    const s = school || {};
    const thn = s.tahun || 2026;
    return [
      ['REKAPITULASI REALISASI BELANJA DANA BOSP ( BARANG HABIS PAKAI ) - PER BPU', '', '', '', '', '', '', '', '', '', '', ''],
      [`PERIODE : AGUSTUS - OKTOBER TAHUN : ${thn}`, '', '', '', '', '', '', '', '', 'BHP', '', ''],
      [`${s.nama_lembaga || 'SDN AMBULU XX'}  |  NPSN : ${s.npsn || '2052XXXX'}  |  Sumber Dana : BOSP Reguler`, '', '', '', '', '', '', '', '', '', '', ''],
      ['Tanggal Kwitansi', 'Tanggal Nota', 'Kode Kegiatan', 'Kode Rekening', 'No. Bukti', 'ID Barang', 'Uraian', 'Jumlah Barang', 'Harga Satuan', 'Realisasi', 'Nama Toko', 'Pemilik Toko'],
      [`${thn}-08-13`, `${thn}-07-14`, '06.05.08.', '5.1.02.01.01.0025', 'BPU001', '1.1.12.01.03.0002.001', 'KERTAS HVS-HVS A4 SINAR DUNIA 70 GSM', 6, 55000, 330000, 'ALHIKAM', 'Ahmad Fajar'],
      [`${thn}-08-13`, `${thn}-07-14`, '07.05.01.', '5.1.02.01.01.0027', 'BPU004', '1.1.12.01.03.0004.000', 'Materai 10.000-Materai 10.000', 25, 12000, 300000, 'TUGU PLURU', 'Eko Santoso']
    ];
  }

  function buildRkasSampleRows(school) {
    const s = school || {};
    const thn = s.tahun || 2026;
    return [
      ['KERTAS KERJA RENCANA KEGIATAN DAN ANGGARAN SEKOLAH (RKAS) PER TRIWULAN', '', '', '', '', '', '', '', '', '', '', ''],
      [`TAHUN ANGGARAN : ${thn}`, '', '', '', '', '', '', '', '', '', '', ''],
      ['NPSN', '', '', `: ${s.npsn || '2052XXXX'}`, '', '', '', '', '', '', '', ''],
      ['Nama Sekolah', '', '', `: UNIT PELAKSANA TEKNIS DAERAH (UPTD) SATUAN PENDIDIKAN ${s.nama_lembaga || 'SDN AMBULU XX'}`, '', '', '', '', '', '', '', ''],
      ['Alamat', '', '', `: ${s.desa || 'AMBULU'}, Kec. Ambulu`, '', '', '', '', '', '', '', ''],
      ['B. BELANJA', '', '', '', '', '', '', '', '', '', '', ''],
      ['No. Urut', 'Kode Rekening', 'Kode Program', 'Uraian', 'Volume', 'Satuan', 'Tarif Harga', 'Jumlah', 'Triwulan 1', 'Triwulan 2', 'Triwulan 3', 'Triwulan 4'],
      ['1.', '5.1.02.01.01.0025', '06.05.08.', 'KERTAS HVS-HVS A4 SINAR DUNIA 70 GSM', 6, 'rim', 55000, 330000, 0, 0, 330000, 0],
      ['2.', '5.1.02.02.01.0061', '06.07.01.', 'Belanja Tagihan Listrik Prabayar', 6, 'bulan', 203000, 1218000, 0, 0, 609000, 609000],
      ['3.', '5.2.05.02.01.0001', '03.03.07.', 'KEYBOARD-CASIO, CTK-700', 1, 'unit', 2000000, 2000000, 0, 0, 2000000, 0]
    ];
  }

  function buildBhmSampleRows(school) {
    const s = school || {};
    const thn = s.tahun || 2026;
    return [
      ['REKAPITULASI REALISASI BELANJA DANA BOSP ( BARANG MODAL / ASET )', '', '', '', '', '', '', '', '', '', ''],
      [`BULAN : OKTOBER TAHUN : ${thn}`, '', '', '', '', '', '', '', 'BHM', '', ''],
      ['NPSN', '', `: ${s.npsn || '2052XXXX'}`, '', '', '', '', '', '', '', ''],
      ['Nama Sekolah', '', `: UNIT PELAKSANA TEKNIS DAERAH (UPTD) SATUAN PENDIDIKAN ${s.nama_lembaga || 'SDN AMBULU XX'}`, '', '', '', '', '', '', '', ''],
      ['Desa/Kecamatan', '', `: ${s.desa || 'AMBULU'}, Kec. Ambulu`, '', '', '', '', '', '', '', ''],
      ['Tanggal', 'Kode Kegiatan', 'Kode Rekening', 'No. Bukti', 'ID Barang', 'Uraian', 'Jumlah Barang', 'Harga Satuan', 'Realisasi', 'Merk (Opsional)', 'Bahan (Opsional)'],
      [`14-08-${thn}`, '03.03.07.', '5.2.05.02.01.0001', 'BPU003', '1.3.2.08.03.10.001', 'KEYBOARD-CASIO, CTK-700', 1, 2000000, 2000000, 'Casio CTK-700', 'Plastik / Elektronik']
    ];
  }

  function downloadTemplateXlsx(kind, school) {
    const XLSX = window.XLSX;
    if (!XLSX) throw new Error('Library Excel (SheetJS) belum termuat.');
    const s = school || {};
    const safeName = String(s.nama_lembaga || s.key || 'SEKOLAH').replace(/[^A-Za-z0-9]+/g, '_');
    const wb = XLSX.utils.book_new();
    let fileName = `TEMPLATE_${kind.toUpperCase()}_${safeName}.xlsx`;

    if (kind === 'bku') {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBkuSampleRows(s)), 'BKU');
      fileName = `TEMPLATE_BKU_${safeName}.xlsx`;
    } else if (kind === 'bhp') {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBhpSampleRows(s)), 'BHP');
      fileName = `TEMPLATE_BHP_${safeName}.xlsx`;
    } else if (kind === 'bhm') {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBhmSampleRows(s)), 'BHM');
      fileName = `TEMPLATE_BHM_${safeName}.xlsx`;
    } else if (kind === 'rkas') {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildRkasSampleRows(s)), 'RKAS_TRIWULAN');
      fileName = `TEMPLATE_RKAS_TRIWULAN_${safeName}.xlsx`;
    } else {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildRkasSampleRows(s)), 'RKAS_TRIWULAN');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBkuSampleRows(s)), 'BKU');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBhpSampleRows(s)), 'BHP');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(buildBhmSampleRows(s)), 'BHM');
      fileName = `TEMPLATE_PAKET_4_SUMBER_${safeName}.xlsx`;
    }
    XLSX.writeFile(wb, fileName);
    return fileName;
  }

  return {
    parseBkuBuffer,
    parseBhpBuffer,
    parseBhmBuffer,
    parseRkasBuffer,
    parsePersediaanExcelBuffer,
    runAutoReconcile,
    exportBundleToXlsx,
    downloadTemplateXlsx
  };
})();
