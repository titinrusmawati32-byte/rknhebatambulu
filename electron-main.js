'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { createServer } = require('./server');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const FIXED_PORT = Number(process.env.REKON_PORT || 3470);
let mainWindow = null;
let localServer = null;
let activeBaseUrl = `http://127.0.0.1:${FIXED_PORT}`;
let manualUpdateCheck = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function appendUpdaterLog(msg) {
  try {
    const logPath = path.join(app.getPath('userData'), 'updater.log');
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch {}
}

function getResourcesRoot() {
  if (app.isPackaged && fs.existsSync(path.join(process.resourcesPath, 'templates', 'TEMPLATE_REKON_BOSP.xlsx'))) {
    return process.resourcesPath;
  }
  return __dirname;
}

function getWritableExportsDir() {
  return path.join(app.getPath('userData'), 'exports');
}

function checkHealth(port) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: '127.0.0.1', port, path: '/api/health', timeout: 1200 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve(Boolean(data && data.ok));
        } catch {
          resolve(false);
        }
      });
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function startEmbeddedServer() {
  const resourcesRoot = getResourcesRoot();
  const exportsDir = getWritableExportsDir();
  fs.mkdirSync(exportsDir, { recursive: true });

  const server = createServer({ resourcesRoot, exportsDir, isElectron: true });
  return new Promise((resolve, reject) => {
    server.once('error', async (err) => {
      if (err.code === 'EADDRINUSE') {
        const alive = await checkHealth(FIXED_PORT);
        if (alive) {
          resolve({ url: `http://127.0.0.1:${FIXED_PORT}`, owned: false });
          return;
        }
        const fallbackSrv = createServer({ resourcesRoot, exportsDir, isElectron: true });
        fallbackSrv.listen(0, '127.0.0.1', () => {
          localServer = fallbackSrv;
          resolve({ url: `http://127.0.0.1:${fallbackSrv.address().port}`, owned: true });
        });
        return;
      }
      reject(err);
    });
    server.listen(FIXED_PORT, '127.0.0.1', () => {
      localServer = server;
      resolve({ url: `http://127.0.0.1:${FIXED_PORT}`, owned: true });
    });
  });
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Buka Folder Hasil Export Excel',
          click: () => {
            const dir = getWritableExportsDir();
            fs.mkdirSync(dir, { recursive: true });
            shell.openPath(dir);
          }
        },
        { type: 'separator' },
        { role: 'quit', label: 'Keluar' }
      ]
    },
    {
      label: 'Tampilan',
      submenu: [
        { role: 'reload', label: 'Muat Ulang' },
        { role: 'forceReload', label: 'Muat Ulang Paksa' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom Normal' },
        { role: 'zoomIn', label: 'Perbesar' },
        { role: 'zoomOut', label: 'Perkecil' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Layar Penuh' }
      ]
    },
    {
      label: 'Bantuan',
      submenu: [
        {
          label: 'Cek Pembaruan Aplikasi...',
          click: () => triggerUpdateCheck(true)
        },
        { type: 'separator' },
        {
          label: `Tentang REKON BOSP AMBULU (v${app.getVersion()})`,
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Tentang Aplikasi',
              message: `REKON BOSP KECAMATAN AMBULU v${app.getVersion()}`,
              detail: 'Aplikasi Rekonsiliasi & Pengisian Otomatis Template LPJ BOSP 40 SDN Kecamatan Ambulu.\nMode Desktop + Excel COM + Auto-Update.'
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupAutoUpdater() {
  if (!autoUpdater) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => appendUpdaterLog('Checking for update...'));
  autoUpdater.on('update-available', (info) => {
    appendUpdaterLog(`Update available: ${info?.version || ''}`);
    if (manualUpdateCheck && mainWindow) {
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: 'Pembaruan Ditemukan',
        message: `Versi baru (${info?.version || 'terbaru'}) sedang diunduh di latar belakang.`,
        detail: 'Anda akan diminta me-restart aplikasi setelah unduhan selesai.'
      });
    }
  });

  autoUpdater.on('update-not-available', () => {
    appendUpdaterLog('No update available.');
    if (manualUpdateCheck && mainWindow) {
      manualUpdateCheck = false;
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: 'Tidak Ada Pembaruan',
        message: `Aplikasi sudah menggunakan versi terbaru (v${app.getVersion()}).`
      });
    }
  });

  autoUpdater.on('update-downloaded', async (info) => {
    manualUpdateCheck = false;
    appendUpdaterLog(`Update downloaded: ${info?.version || ''}`);
    if (!mainWindow) return;
    const res = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      buttons: ['Restart & Update Sekarang', 'Nanti Saat Tutup'],
      defaultId: 0,
      cancelId: 1,
      title: 'Pembaruan Siap Dipasang',
      message: `Versi terbaru (${info?.version || 'baru'}) sudah selesai diunduh.`,
      detail: 'Data lembaga Anda di aplikasi tetap aman. Restart aplikasi sekarang untuk menerapkan pembaruan?'
    });
    if (res.response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on('error', (err) => {
    appendUpdaterLog(`Updater error: ${err?.message || err}`);
    if (manualUpdateCheck && mainWindow) {
      manualUpdateCheck = false;
      dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Cek Pembaruan Gagal',
        message: 'Tidak dapat menghubungi server pembaruan saat ini.',
        detail: 'Pastikan laptop terhubung internet dan server rilis sudah dipublikasikan.\n\nDetail: ' + (err?.message || 'Unknown error')
      });
    }
  });
}

function triggerUpdateCheck(isManual = false) {
  manualUpdateCheck = Boolean(isManual);
  if (!app.isPackaged) {
    if (isManual && mainWindow) {
      manualUpdateCheck = false;
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: 'Mode Pengembangan',
        message: 'Auto-update hanya aktif pada aplikasi installer (.exe) yang sudah di-build.'
      });
    }
    return;
  }
  if (!autoUpdater) return;
  autoUpdater.checkForUpdatesAndNotify().catch((err) => appendUpdaterLog(`checkForUpdates error: ${err.message}`));
}

function createMainWindow() {
  const iconPath = path.join(__dirname, 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1300,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    title: 'REKON BOSP KECAMATAN AMBULU',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  mainWindow.webContents.session.on('will-download', (_event, item) => {
    const fileName = item.getFilename() || 'REKON_BOSP.xlsx';
    item.setSaveDialogOptions({
      title: 'Simpan File REKON BOSP',
      defaultPath: path.join(app.getPath('downloads'), fileName)
    });
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !url.startsWith('http://127.0.0.1')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(activeBaseUrl);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    const srvInfo = await startEmbeddedServer();
    activeBaseUrl = srvInfo.url;
    buildAppMenu();
    setupAutoUpdater();
    createMainWindow();
    if (app.isPackaged) {
      setTimeout(() => triggerUpdateCheck(false), 4000);
    }
  } catch (err) {
    dialog.showErrorBox('Gagal Memulai Aplikasi', err.message || String(err));
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (localServer) {
    try { localServer.close(); } catch {}
    localServer = null;
  }
  app.quit();
});
