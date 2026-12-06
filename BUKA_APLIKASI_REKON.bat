@echo off
cd /d "%~dp0"
echo Menjalankan Server REKON BOSP AMBULU (Excel COM Aktif)...
start "" http://localhost:3470
node server.js
pause
