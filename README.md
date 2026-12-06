# REKON BOSP KECAMATAN AMBULU

Aplikasi Rekonsiliasi & Pengisian Otomatis Template LPJ BOSP (`TEMPLATE_REKON_BOSP.xlsx`) untuk 40 SDN Kecamatan Ambulu, Kabupaten Jember.

## Fitur Utama
- Login kode akses unik per lembaga + penyimpanan lokal (`localStorage`) + cadangan `.rekon.json`.
- Rekonsiliasi 4 sumber data ARKAS (RKAS Triwulan, BKU, BHP, BHM) + pengelompokan otomatis KIB B/E + Pemeliharaan, Pakai Habis Non Persediaan, & Perjalanan Dinas.
- Pengisian otomatis `TEMPLATE_REKON_BOSP.xlsx` melalui Excel COM Desktop.
- Cetak Format 1–8 & Kartu Barang.
- Installer Desktop Lite Windows (`npm run build:lite`) dengan menu **Update Aplikasi** (Online via GitHub Releases & Offline via file `.zip`).
