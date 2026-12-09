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

function buildUpdateScript(opts) {
  const {
    zipPath,
    stageDir,
    appDir,
    launcherExe,
    logPath,
    oldNodePid,
    port = 3470
  } = opts;
  const q = (s) => String(s || '').replace(/'/g, "''");
  const launcherDir = launcherExe ? path.dirname(launcherExe) : path.dirname(appDir);

  return [
    '$ErrorActionPreference = "Stop"',
    `$logPath = '${q(logPath)}'`,
    `$logDir = Split-Path -Parent $logPath`,
    'if ($logDir -and !(Test-Path $logDir)) { New-Item -ItemType Directory -Force -Path $logDir | Out-Null }',
    'function Write-UpdLog([string]$msg) {',
    '  try { Add-Content -LiteralPath $logPath -Value ("[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss.fff"), $msg) -Encoding UTF8 } catch {}',
    '}',
    `Write-UpdLog "START appDir=${q(appDir)} zip=${q(zipPath)} oldNodePid=${oldNodePid}"`,
    'try {',
    '  Start-Sleep -Milliseconds 900',
    `  $oldPid = ${Number(oldNodePid) || 0}`,
    '  if ($oldPid -gt 0) {',
    '    for ($i = 0; $i -lt 15; $i++) {',
    '      $p = Get-Process -Id $oldPid -ErrorAction SilentlyContinue',
    '      if (!$p) { break }',
    '      Start-Sleep -Milliseconds 250',
    '    }',
    '    $p = Get-Process -Id $oldPid -ErrorAction SilentlyContinue',
    '    if ($p) { Stop-Process -Id $oldPid -Force -ErrorAction SilentlyContinue }',
    '  }',
    `  $instPrefix = '${q(launcherDir)}'`,
    '  Get-Process -ErrorAction SilentlyContinue | Where-Object {',
    '    $_.ProcessName -in @("REKON BOSP AMBULU", "node") -and $_.Path -and $_.Path.StartsWith($instPrefix, [System.StringComparison]::OrdinalIgnoreCase)',
    '  } | ForEach-Object {',
    '    if ($_.Id -ne $PID) { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }',
    '  }',
    `  $waitPort = ${Number(port) || 0}`,
    '  if ($waitPort -gt 0) {',
    '    for ($w = 0; $w -lt 20; $w++) {',
    '      $busy = Get-NetTCPConnection -LocalPort $waitPort -State Listen -ErrorAction SilentlyContinue',
    '      if (!$busy) { break }',
    '      Start-Sleep -Milliseconds 200',
    '    }',
    '  }',
    '  Write-UpdLog "WAIT_EXIT_DONE"',
    `  if (Test-Path '${q(stageDir)}') { Remove-Item -LiteralPath '${q(stageDir)}' -Recurse -Force -ErrorAction SilentlyContinue }`,
    `  New-Item -ItemType Directory -Force -Path '${q(stageDir)}' | Out-Null`,
    '  Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `  [System.IO.Compression.ZipFile]::ExtractToDirectory('${q(zipPath)}', '${q(stageDir)}')`,
    `  $valid = (Test-Path '${q(path.join(stageDir, 'server.js'))}') -and (Test-Path '${q(path.join(stageDir, 'public', 'index.html'))}') -and (Test-Path '${q(path.join(stageDir, 'package.json'))}')`,
    '  Write-UpdLog ("EXTRACT_OK valid=" + $valid)',
    '  if (!$valid) { throw "Paket ZIP pembaruan tidak lengkap (server.js / public/index.html / package.json hilang)." }',
    '  $copied = $false',
    '  for ($try = 1; $try -le 3; $try++) {',
    '    try {',
    `      Copy-Item -Path '${q(stageDir)}\\*' -Destination '${q(appDir)}' -Recurse -Force`,
    '      $copied = $true',
    '      break',
    '    } catch {',
    '      Write-UpdLog ("COPY_RETRY_" + $try + ": " + $_.Exception.Message)',
    '      if ($try -eq 3) { throw }',
    '      Start-Sleep -Seconds 1',
    '    }',
    '  }',
    '  if ($copied) { Write-UpdLog "COPY_OK" }',
    '} catch {',
    '  Write-UpdLog ("ERROR: " + $_.Exception.Message)',
    '} finally {',
    `  Remove-Item -LiteralPath '${q(zipPath)}' -Force -ErrorAction SilentlyContinue`,
    `  Remove-Item -LiteralPath '${q(stageDir)}' -Recurse -Force -ErrorAction SilentlyContinue`,
    '}',
    launcherExe && fs.existsSync(launcherExe)
      ? `if ($copied) { Write-UpdLog "RELAUNCH ${q(launcherExe)}"; Start-Process -FilePath '${q(launcherExe)}' }`
      : '',
    'Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue'
  ].filter(Boolean).join('\r\n');
}

function spawnZipApplyScript(buf, appDir, launcherExe, options = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 1024 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error('File pembaruan tidak valid (bukan arsip ZIP).');
  }
  if (process.platform !== 'win32') {
    throw new Error('Pemasangan pembaruan ZIP desktop otomatis hanya didukung di Windows.');
  }

  const stamp = Date.now();
  const zipPath = path.join(os.tmpdir(), `rekon_update_${stamp}.zip`);
  const stageDir = path.join(os.tmpdir(), `rekon_stage_${stamp}`);
  const psPath = path.join(os.tmpdir(), `rekon_apply_update_${stamp}.ps1`);
  const localAppData = process.env.LOCALAPPDATA || os.tmpdir();
  const logPath = options.logPath || path.join(localAppData, 'RekonBospAmbulu', 'update.log');
  fs.writeFileSync(zipPath, buf);

  const scriptText = buildUpdateScript({
    zipPath,
    stageDir,
    appDir,
    launcherExe,
    logPath,
    oldNodePid: options.oldNodePid !== undefined ? options.oldNodePid : process.pid,
    port: options.port !== undefined ? options.port : Number(process.env.PORT || 3470)
  });
  fs.writeFileSync(psPath, scriptText, 'utf8');

  if (!options.dryRun) {
    const sys32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
    const cmdExe = path.join(sys32, 'cmd.exe');
    const psExe = path.join(sys32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    // Note: spawning powershell.exe directly with detached:true exits 0 immediately without running the script on Windows;
    // launching via cmd /d /s /c "start "" /min ..." detaches cleanly and survives Node exiting.
    const cmdLine = `"start "" /min "${psExe}" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "${psPath}""`;
    const child = spawn(cmdExe, ['/d', '/s', '/c', cmdLine], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments: true
    });
    child.unref();
  }

  return { zipPath, stageDir, psPath, logPath };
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
  buildUpdateScript,
  spawnZipApplyScript,
  applyLiteZipUpdate,
  applyOfflineZipBuffer
};
