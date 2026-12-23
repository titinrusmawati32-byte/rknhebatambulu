$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $PSScriptRoot
$Pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$Version = [string]$Pkg.version
$DistDir = Join-Path $Root "dist"
$StageDir = Join-Path $DistDir "lite-stage"
$AppDir = Join-Path $StageDir "app"

if (Test-Path $StageDir) { Remove-Item -Path $StageDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $AppDir | Out-Null

# 1. Compile native Windows launcher (.exe without CMD console)
$CscExe = Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $CscExe)) {
    throw "csc.exe tidak ditemukan di $CscExe"
}
$IconPath = Join-Path $Root "build\icon.ico"
$LauncherCs = Join-Path $Root "build\Launcher.cs"
$OutLauncher = Join-Path $StageDir "REKON BOSP AMBULU.exe"
& $CscExe /nologo /optimize+ /target:winexe "/win32icon:$IconPath" "/out:$OutLauncher" /reference:System.Windows.Forms.dll $LauncherCs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $OutLauncher)) {
    throw "Gagal mengompilasi REKON BOSP AMBULU.exe"
}

# 2. Copy Node runtime & app files (excluding dev/electron bloat)
$NodeExe = (Get-Command node).Source
Copy-Item -Path $NodeExe -Destination (Join-Path $StageDir "node.exe") -Force

Copy-Item -Path (Join-Path $Root "server.js") -Destination $AppDir -Force
Copy-Item -Path (Join-Path $Root "package.json") -Destination $AppDir -Force
Copy-Item -Path (Join-Path $Root "lib") -Destination (Join-Path $AppDir "lib") -Recurse -Force
Copy-Item -Path (Join-Path $Root "public") -Destination (Join-Path $AppDir "public") -Recurse -Force
if (Test-Path (Join-Path $Root "data")) {
    Copy-Item -Path (Join-Path $Root "data") -Destination (Join-Path $AppDir "data") -Recurse -Force
}
Copy-Item -Path (Join-Path $Root "templates") -Destination (Join-Path $AppDir "templates") -Recurse -Force
New-Item -ItemType Directory -Force -Path (Join-Path $AppDir "scripts") | Out-Null
Copy-Item -Path (Join-Path $Root "scripts\export_template.ps1") -Destination (Join-Path $AppDir "scripts\export_template.ps1") -Force
Copy-Item -Path (Join-Path $Root "scripts\export_rekap_aset.ps1") -Destination (Join-Path $AppDir "scripts\export_rekap_aset.ps1") -Force

# Copy only runtime dependencies of xlsx
$RuntimeMods = @("xlsx", "adler-32", "cfb", "codepage", "crc-32", "ssf", "wmf", "word", "frac", "exit-on-epipe")
$StageNm = Join-Path $AppDir "node_modules"
New-Item -ItemType Directory -Force -Path $StageNm | Out-Null
foreach ($m in $RuntimeMods) {
    $srcMod = Join-Path $Root "node_modules\$m"
    if (Test-Path $srcMod) {
        Copy-Item -Path $srcMod -Destination (Join-Path $StageNm $m) -Recurse -Force
    }
}

# 3. Create lightweight hot-update zip (app files only, ~6 MB) + latest-lite.json
$UpdateZipName = "rekon-app-update-$Version.zip"
$UpdateZipPath = Join-Path $DistDir $UpdateZipName
if (Test-Path $UpdateZipPath) { Remove-Item $UpdateZipPath -Force }
Compress-Archive -Path "$AppDir\*" -DestinationPath $UpdateZipPath -CompressionLevel Optimal

$SetupName = "REKON-BOSP-AMBULU-Setup-$Version-Lite.exe"
$Owner = [string]$Pkg.updateConfig.githubOwner
$Repo = [string]$Pkg.updateConfig.githubRepo
$BaseDl = if ($Owner -and $Owner -ne "GANTI_USERNAME_GITHUB") { "https://github.com/$Owner/$Repo/releases/download/v$Version" } else { "https://github.com/$Owner/$Repo/releases/latest/download" }
$LatestMeta = [ordered]@{
    version      = $Version
    updateZipUrl = "$BaseDl/$UpdateZipName"
    installerUrl = "$BaseDl/$SetupName"
    notes        = "Pembaruan aplikasi REKON BOSP AMBULU v$Version"
}
$LatestMeta | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $DistDir "latest-lite.json") -Encoding UTF8

# 4. Build NSIS Lite installer
$Makensis = (Get-Command makensis -ErrorAction SilentlyContinue).Source
if (-not $Makensis -and (Test-Path "${env:ProgramFiles(x86)}\NSIS\makensis.exe")) {
    $Makensis = "${env:ProgramFiles(x86)}\NSIS\makensis.exe"
}
if (-not $Makensis -and (Test-Path "$env:ProgramFiles\NSIS\makensis.exe")) {
    $Makensis = "$env:ProgramFiles\NSIS\makensis.exe"
}
if (-not $Makensis -and (Test-Path "C:\ProgramData\chocolatey\bin\makensis.exe")) {
    $Makensis = "C:\ProgramData\chocolatey\bin\makensis.exe"
}
if (-not $Makensis -and (Test-Path "$env:LOCALAPPDATA\electron-builder\Cache")) {
    $Makensis = Get-ChildItem "$env:LOCALAPPDATA\electron-builder\Cache" -Recurse -Filter "makensis.exe" | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Makensis) {
    throw "makensis.exe tidak ditemukan (cek NSIS atau cache electron-builder)."
}
$NsiPath = Join-Path $Root "build\installer_lite.nsi"
& $Makensis "/DAPP_VERSION=$Version" "/DSTAGE_DIR=$StageDir" "/DOUT_FILE=$DistDir\$SetupName" $NsiPath
if ($LASTEXITCODE -ne 0) {
    throw "NSIS build gagal (exit $LASTEXITCODE)"
}

$OutSetup = Join-Path $DistDir $SetupName
$SetupMb = [math]::Round((Get-Item $OutSetup).Length / 1MB, 2)
$ZipMb = [math]::Round((Get-Item $UpdateZipPath).Length / 1MB, 2)
Write-Host "LITE_BUILD_OK:$SetupName (${SetupMb} MB) | UpdateZip=$UpdateZipName (${ZipMb} MB)"
