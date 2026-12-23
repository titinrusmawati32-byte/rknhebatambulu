'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { URL } = require('node:url');
const liteUpdater = require('./lib/lite-updater');

const PUBLIC_DIR = path.join(__dirname, 'public');
const EXPORTS_DIR = path.join(__dirname, 'exports');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.xlsb': 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache'
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('Payload terlalu besar'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (e) {
        reject(new Error('JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

function resolveResourcesRoot(customRoot) {
  if (customRoot) return customRoot;
  if (process.env.REKON_RESOURCES_DIR) return process.env.REKON_RESOURCES_DIR;
  if (process.resourcesPath && fs.existsSync(path.join(process.resourcesPath, 'templates', 'TEMPLATE_REKON_BOSP.xlsx'))) {
    return process.resourcesPath;
  }
  return __dirname;
}

function canUseExcelExporter(resourcesRoot) {
  try {
    require.resolve('xlsx', { paths: [__dirname, path.resolve(__dirname, '../rekon-bosp-otomatis')] });
    const rootDir = resolveResourcesRoot(resourcesRoot);
    return process.platform === 'win32' && fs.existsSync(path.join(rootDir, 'templates', 'TEMPLATE_REKON_BOSP.xlsx'));
  } catch {
    return false;
  }
}

function canUseRekapAsetExporter(resourcesRoot) {
  try {
    require.resolve('xlsx', { paths: [__dirname, path.resolve(__dirname, '../rekon-bosp-otomatis')] });
    const rootDir = resolveResourcesRoot(resourcesRoot);
    return process.platform === 'win32'
      && fs.existsSync(path.join(rootDir, 'templates', 'TEMPLATE_REKAP_ASET.xlsb'))
      && fs.existsSync(path.join(rootDir, 'scripts', 'export_rekap_aset.ps1'));
  } catch {
    return false;
  }
}

function loadExporter() {
  const fallbackNodeModules = path.resolve(__dirname, '../rekon-bosp-otomatis/node_modules');
  if (!module.paths.includes(fallbackNodeModules) && fs.existsSync(fallbackNodeModules)) {
    module.paths.push(fallbackNodeModules);
  }
  return require('./lib/excel-exporter');
}

function loadRekapAsetExporter() {
  loadExporter();
  return require('./lib/rekap-aset-exporter');
}

function createServer(options = {}) {
  const resourcesRoot = resolveResourcesRoot(options.resourcesRoot);
  const exportsDir = options.exportsDir || process.env.REKON_EXPORTS_DIR || EXPORTS_DIR;
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    try {
      const u = new URL(req.url, 'http://127.0.0.1');
      const reqPath = decodeURIComponent(u.pathname);

      if (req.method === 'GET' && reqPath === '/api/health') {
        const meta = liteUpdater.readPackageMeta(resourcesRoot);
        const mode = options.isElectron
          ? 'electron-desktop'
          : (process.env.REKON_LITE_DESKTOP ? 'lite-desktop' : 'localStorage-portable');
        return sendJson(res, 200, {
          ok: true,
          mode,
          version: meta.version || '1.0.0',
          excelCom: canUseExcelExporter(resourcesRoot),
          rekapAsetCom: canUseRekapAsetExporter(resourcesRoot)
        });
      }

      if (req.method === 'GET' && reqPath === '/api/update-status') {
        const info = await liteUpdater.checkForUpdate(resourcesRoot);
        return sendJson(res, 200, info);
      }

      if (req.method === 'POST' && reqPath === '/api/apply-update') {
        if (!process.env.REKON_LITE_DESKTOP) {
          return sendJson(res, 400, { ok: false, error: 'Pembaruan otomatis langsung hanya berjalan pada aplikasi Desktop hasil install.' });
        }
        const body = await readJsonBody(req);
        if (!body || !body.updateZipUrl) {
          return sendJson(res, 400, { ok: false, error: 'URL paket pembaruan tidak tersedia.' });
        }
        await liteUpdater.applyLiteZipUpdate(body.updateZipUrl, resourcesRoot, process.env.REKON_LAUNCHER_EXE || '');
        sendJson(res, 200, { ok: true, restarting: true });
        setTimeout(() => {
          try { server.close(); } catch {}
          process.exit(0);
        }, 400);
        return;
      }

      if (req.method === 'POST' && reqPath === '/api/apply-update-offline') {
        if (!process.env.REKON_LITE_DESKTOP) {
          return sendJson(res, 400, { ok: false, error: 'Pemasangan paket update ZIP offline hanya berjalan pada aplikasi Desktop hasil install.' });
        }
        const body = await readJsonBody(req, 35 * 1024 * 1024);
        if (!body || !body.base64) {
          return sendJson(res, 400, { ok: false, error: 'File ZIP pembaruan belum dikirim.' });
        }
        const zipBuf = Buffer.from(String(body.base64), 'base64');
        liteUpdater.applyOfflineZipBuffer(zipBuf, resourcesRoot, process.env.REKON_LAUNCHER_EXE || '');
        sendJson(res, 200, { ok: true, restarting: true });
        setTimeout(() => {
          try { server.close(); } catch {}
          process.exit(0);
        }, 400);
        return;
      }

      if (req.method === 'POST' && reqPath === '/api/export-template') {
        if (!canUseExcelExporter(resourcesRoot)) {
          return sendJson(res, 400, { ok: false, error: 'Excel COM exporter tidak tersedia di environment ini.' });
        }
        const bundle = await readJsonBody(req);
        if (!bundle || !bundle.school) {
          return sendJson(res, 400, { ok: false, error: 'Data bundle sekolah tidak lengkap.' });
        }
        const exporter = loadExporter();
        const result = await exporter.runExportToTemplate(bundle, { resourcesRoot, exportsDir });
        return sendJson(res, 200, {
          ok: true,
          ...result,
          downloadUrl: `/api/exports/${encodeURIComponent(result.fileName)}`
        });
      }

      if (req.method === 'POST' && reqPath === '/api/export-rekap-aset') {
        if (!canUseRekapAsetExporter(resourcesRoot)) {
          return sendJson(res, 400, { ok: false, error: 'Rekap Aset (.xlsb) exporter tidak tersedia di environment ini.' });
        }
        const bundle = await readJsonBody(req);
        if (!bundle || !bundle.school) {
          return sendJson(res, 400, { ok: false, error: 'Data bundle sekolah tidak lengkap.' });
        }
        const rekapExporter = loadRekapAsetExporter();
        const result = await rekapExporter.runExportToRekapAset(bundle, { resourcesRoot, exportsDir });
        return sendJson(res, 200, {
          ok: true,
          ...result,
          downloadUrl: `/api/exports/${encodeURIComponent(result.fileName)}`
        });
      }

      if (req.method === 'GET' && reqPath.startsWith('/api/exports/')) {
        const rawName = reqPath.slice('/api/exports/'.length);
        const safeFile = path.basename(rawName);
        const extLow = safeFile ? path.extname(safeFile).toLowerCase() : '';
        if (!safeFile || safeFile !== rawName || (extLow !== '.xlsx' && extLow !== '.xlsb')) {
          return sendJson(res, 400, { ok: false, error: 'Nama file export tidak valid.' });
        }
        const exportPath = path.resolve(exportsDir, safeFile);
        if (!exportPath.startsWith(path.resolve(exportsDir)) || !fs.existsSync(exportPath) || fs.statSync(exportPath).isDirectory()) {
          return sendJson(res, 404, { ok: false, error: 'File export tidak ditemukan.' });
        }
        res.writeHead(200, {
          'Content-Type': MIME[extLow] || MIME['.xlsx'],
          'Content-Disposition': `attachment; filename="${safeFile}"`
        });
        fs.createReadStream(exportPath).pipe(res);
        return;
      }

      const relPath = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
      const fullPath = path.resolve(PUBLIC_DIR, relPath);
      if (!fullPath.startsWith(path.resolve(PUBLIC_DIR))) {
        return sendJson(res, 403, { ok: false, error: 'Forbidden' });
      }
      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        return sendJson(res, 404, { ok: false, error: 'Not found' });
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        'Pragma': 'no-cache'
      });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err.message });
    }
  });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3470);
  const server = createServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`REKON BOSP AMBULU siap di http://localhost:${port}`);
  });
}

module.exports = { createServer, EXPORTS_DIR, PUBLIC_DIR };
