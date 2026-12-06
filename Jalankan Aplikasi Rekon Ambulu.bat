@echo off
title REKON BOSP KECAMATAN AMBULU - Server Lokal
cd /d "%~dp0"
echo Menjalankan REKON BOSP KECAMATAN AMBULU (40 SDN)...
start "" "http://localhost:3470"
node server.js
pause
