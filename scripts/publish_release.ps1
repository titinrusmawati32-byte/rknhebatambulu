param(
    [string]$Token = $env:GITHUB_TOKEN
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$Pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$Version = [string]$Pkg.version
$Tag = "v$Version"
$Owner = [string]$Pkg.updateConfig.githubOwner
$Repo = [string]$Pkg.updateConfig.githubRepo

Write-Host "1. Push kode & tag $Tag ke GitHub ($Owner/$Repo)..."
git push -u origin main
if ($LASTEXITCODE -ne 0) { throw "git push main gagal." }
git tag -f $Tag
git push -f origin $Tag
if ($LASTEXITCODE -ne 0) { throw "git push tag $Tag gagal." }

$DistDir = Join-Path $Root "dist"
$Files = @(
    "REKON-BOSP-AMBULU-Setup-$Version-Lite.exe",
    "rekon-app-update-$Version.zip",
    "latest-lite.json"
)
foreach ($f in $Files) {
    if (-not (Test-Path (Join-Path $DistDir $f))) {
        throw "File dist/$f belum ada. Jalankan 'npm run build:lite' terlebih dahulu."
    }
}

if (-not $Token) {
    Write-Host ""
    Write-Host "Push git berhasil! Untuk upload 3 file Release ke GitHub via PowerShell, set token terlebih dahulu:" -ForegroundColor Yellow
    Write-Host '  $env:GITHUB_TOKEN = "ghp_TOKEN_ANDA"' -ForegroundColor Cyan
    Write-Host "  powershell -ExecutionPolicy Bypass -File scripts\publish_release.ps1" -ForegroundColor Cyan
    Write-Host "Atau upload manual 3 file di folder dist\ ke: https://github.com/$Owner/$Repo/releases/new?tag=$Tag" -ForegroundColor Green
    exit 0
}

$Headers = @{
    Authorization = "Bearer $Token"
    Accept        = "application/vnd.github+json"
    "User-Agent"  = "rekon-bosp-ambulu-publisher"
}

Write-Host "2. Membuat/mengambil GitHub Release $Tag..."
$Rel = $null
try {
    $Rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases/tags/$Tag" -Headers $Headers -Method Get
} catch {
    $Body = @{
        tag_name   = $Tag
        name       = "REKON BOSP AMBULU $Tag"
        body       = "Rilis aplikasi REKON BOSP KECAMATAN AMBULU $Tag"
        draft      = $false
        prerelease = $false
    } | ConvertTo-Json
    $Rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases" -Headers $Headers -Method Post -Body $Body -ContentType "application/json"
}

$UploadBase = ($Rel.upload_url -replace '\{\?name,label\}$', '')
foreach ($f in $Files) {
    $FullPath = Join-Path $DistDir $f
    # Delete existing asset with same name if updating same tag
    $Existing = $Rel.assets | Where-Object { $_.name -eq $f }
    if ($Existing) {
        Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases/assets/$($Existing.id)" -Headers $Headers -Method Delete | Out-Null
    }
    $ContentType = if ($f.EndsWith(".json")) { "application/json" } elseif ($f.EndsWith(".zip")) { "application/zip" } else { "application/octet-stream" }
    Write-Host "   Mengunggah $f..."
    Invoke-RestMethod -Uri "$UploadBase?name=$([uri]::EscapeDataString($f))" -Headers $Headers -Method Post -InFile $FullPath -ContentType $ContentType | Out-Null
}

Write-Host "RELEASE_OK: https://github.com/$Owner/$Repo/releases/tag/$Tag" -ForegroundColor Green
