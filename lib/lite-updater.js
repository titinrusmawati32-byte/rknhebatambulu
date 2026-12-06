'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function readPackageMeta(rootDir) {
  try {
    const raw = fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return { version: '1.0.0', updateConfig: {} };
  }
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function resolveFeedUrl(meta) {
  const cfg = meta.updateConfig || {};
  if (cfg.feedUrl && /^https?:\/\//i.test(cfg.feedUrl)) {
    return cfg.feedUrl;
  }
  const owner = String(cfg.githubOwner || '').trim();
  const repo = String(cfg.githubRepo || '').trim();
  if (!owner || !repo || owner === 'GANTI_USERNAME_GITHUB') {
    return '';
  }
  return `https://github.com/${owner}/${repo}/releases/latest/download/latest-lite.json`;
}

async function checkForUpdate(rootDir) {
  const meta = readPackageMeta(rootDir);
  const currentVersion = meta.version || '1.0.0';
  const feedUrl = resolveFeedUrl(meta);
  if (!feedUrl) {
    return {
      ok: true,
      configured: false,
      currentVersion,
      hasUpdate: false
    };
  }

  const res = await fetch(feedUrl, { headers: { 'Cache-Control': 'no-cache' } });
  if (res.status === 404) {
    return {
      ok: true,
      configured: true,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      noReleaseYet: true,
      feedUrl,
      notes: 'Repositori GitHub sudah terhubung, menunggu Release pertama (tag v1.0.0) diunggah.'
    };
  }
  if (!res.ok) {
    throw new Error(`Server pembaruan merespons HTTP ${res.status}`);
  }
  const remote = await res.json();
  const latestVersion = String(remote.version || '').trim();
  const hasUpdate = Boolean(latestVersion && compareSemver(latestVersion, currentVersion) > 0);
  return {
    ok: true,
    configured: true,
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    hasUpdate,
    updateZipUrl: remote.updateZipUrl || '',
    installerUrl: remote.installerUrl || '',
    notes: remote.notes || ''
  };
}

function spawnZipApplyScript(buf, appDir, launcherExe) {
  if (!Buffer.isBuffer(buf) || buf.length < 1024 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error('File pembaruan tidak valid (bukan arsip ZIP).');
  }

  const stamp = Date.now();
  const zipPath = path.join(os.tmpdir(), `rekon_update_${stamp}.zip`);
  const stageDir = path.join(os.tmpdir(), `rekon_stage_${stamp}`);
  const psPath = path.join(os.tmpdir(), `rekon_apply_update_${stamp}.ps1`);
  fs.writeFileSync(zipPath, buf);

  const q = (s) => String(s || '').replace(/'/g, "''");
  const scriptLines = [
    '$ErrorActionPreference = "Stop"',
    'Start-Sleep -Seconds 2',
    `New-Item -ItemType Directory -Force -Path '${q(stageDir)}' | Out-Null`,
    `Expand-Archive -Path '${q(zipPath)}' -DestinationPath '${q(stageDir)}' -Force`,
    `$valid = (Test-Path '${q(path.join(stageDir, 'server.js'))}') -and (Test-Path '${q(path.join(stageDir, 'public', 'index.html'))}')`,
    'if ($valid) {',
    `  Get-Process -Name "REKON BOSP AMBULU" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue`,
    '  Start-Sleep -Milliseconds 600',
    `  Copy-Item -Path '${q(stageDir)}\\*' -Destination '${q(appDir)}' -Recurse -Force`,
    '}',
    `Remove-Item -Path '${q(zipPath)}' -Force -ErrorAction SilentlyContinue`,
    `Remove-Item -Path '${q(stageDir)}' -Recurse -Force -ErrorAction SilentlyContinue`,
    launcherExe && fs.existsSync(launcherExe)
      ? `if ($valid) { Start-Process -FilePath '${q(launcherExe)}' }`
      : ''
  ].filter(Boolean);
  fs.writeFileSync(psPath, scriptLines.join('\r\n'), 'utf8');

  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const child = spawn(psExe, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psPath], {
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
}

async function applyLiteZipUpdate(updateZipUrl, appDir, launcherExe) {
  if (!updateZipUrl || !/^https:\/\//i.test(updateZipUrl)) {
    throw new Error('URL paket pembaruan harus menggunakan HTTPS.');
  }
  const res = await fetch(updateZipUrl);
  if (!res.ok) {
    throw new Error(`Gagal mengunduh pembaruan (HTTP ${res.status}).`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  spawnZipApplyScript(buf, appDir, launcherExe);
}

function applyOfflineZipBuffer(zipBuffer, appDir, launcherExe) {
  spawnZipApplyScript(zipBuffer, appDir, launcherExe);
}

module.exports = {
  readPackageMeta,
  compareSemver,
  resolveFeedUrl,
  checkForUpdate,
  applyLiteZipUpdate,
  applyOfflineZipBuffer
};
