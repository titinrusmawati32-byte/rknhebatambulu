'use strict';

const BULAN_ID = [
  '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const HARI_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function toExcelSerial(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return 0;
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utc - epoch) / 86400000);
}

function serialToIso(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 1) return '';
  const epoch = Date.UTC(1899, 11, 30);
  const dt = new Date(epoch + n * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDate(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 20000 && val < 70000) {
    return serialToIso(val);
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const num = Number(s);
  if (Number.isFinite(num) && num > 20000 && num < 70000) {
    return serialToIso(num);
  }
  return '';
}

function parseIndoNumber(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return 0;
    const s = String(val);
    if (s.includes('.')) {
      const p = s.split('.');
      if (p[1] && p[1].length === 3) return Math.round(val * 1000);
    }
    return Math.round(val);
  }
  const s = String(val).replace(/Rp\.?\s*/gi, '').trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    return Number(s.replace(/\./g, ''));
  }
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    return Math.round(Number(s.replace(/\./g, '').replace(',', '.')));
  }
  const clean = s.replace(/[^\d]/g, '');
  return clean ? Number(clean) : 0;
}

function terbilangAngka(n) {
  const num = Math.floor(Math.abs(Number(n) || 0));
  const satuan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  if (num < 12) return satuan[num];
  if (num < 20) return `${terbilangAngka(num - 10)} Belas`;
  if (num < 100) return `${terbilangAngka(Math.floor(num / 10))} Puluh${num % 10 ? ' ' + terbilangAngka(num % 10) : ''}`;
  if (num < 200) return `Seratus${num % 100 ? ' ' + terbilangAngka(num % 100) : ''}`;
  if (num < 1000) return `${terbilangAngka(Math.floor(num / 100))} Ratus${num % 100 ? ' ' + terbilangAngka(num % 100) : ''}`;
  if (num < 2000) return `Seribu${num % 1000 ? ' ' + terbilangAngka(num % 1000) : ''}`;
  return `${terbilangAngka(Math.floor(num / 1000))} Ribu${num % 1000 ? ' ' + terbilangAngka(num % 1000) : ''}`;
}

function formatBasoHeaderSentence(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate || '')) {
    return 'Pada hari ini Sabtu, Tanggal Tiga Puluh Satu Bulan Oktober Tahun Dua Ribu Dua Puluh Enam yang bertandatangan di bawah ini :';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const hari = HARI_ID[dt.getUTCDay()];
  return `Pada hari ini ${hari}, Tanggal ${terbilangAngka(d)} Bulan ${BULAN_ID[m]} Tahun ${terbilangAngka(y)} yang bertandatangan di bawah ini :`;
}

function cleanStr(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeKodeRek(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\s+/g, '').trim();
}

function formatMonthRangeTitle(bkuDates) {
  if (!bkuDates || bkuDates.length === 0) return 'Bulan : Juli - Oktober 2026';
  const sorted = [...bkuDates].filter(Boolean).sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const [fy, fm] = first.split('-').map(Number);
  const [ly, lm] = last.split('-').map(Number);
  if (fm === lm && fy === ly) return `Bulan : ${BULAN_ID[fm]} ${fy}`;
  return `Bulan : ${BULAN_ID[fm]} - ${BULAN_ID[lm]} ${ly}`;
}

module.exports = {
  BULAN_ID,
  HARI_ID,
  toExcelSerial,
  serialToIso,
  normalizeDate,
  parseIndoNumber,
  terbilangAngka,
  formatBasoHeaderSentence,
  cleanStr,
  normalizeKodeRek,
  formatMonthRangeTitle
};
