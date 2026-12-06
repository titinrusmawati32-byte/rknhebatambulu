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

$DistDir = Join-Path $Root "dist"
$Files = @(
    "REKON-BOSP-AMBULU-Setup-$Version-Lite.exe",
    "rekon-app-update-$Version.zip",
    "latest-lite.json"
)
foreach ($f in $Files) {
    if (-not (Test-Path (Join-Path $DistDir $f))) {
        throw "File dist\$f belum ada. Jalankan 'npm run build:lite' terlebih dahulu."
    }
}

Write-Host "1. Sinkronisasi branch main & tag $Tag ke GitHub ($Owner/$Repo)..."
git push -u origin main
if ($LASTEXITCODE -ne 0) { throw "git push main gagal." }
git tag -f $Tag
git push -f origin $Tag
if ($LASTEXITCODE -ne 0) { throw "git push tag $Tag gagal." }

if (-not $Token) {
    Write-Host ""
    Write-Host "Untuk upload 3 file Release (.exe, .zip, .json) lewat PowerShell, dibutuhkan GitHub Token (izin 'repo')." -ForegroundColor Yellow
    Write-Host "Link buat token (otomatis tercentang 'repo'):" -ForegroundColor Cyan
    Write-Host "  https://github.com/settings/tokens/new?description=REKON_BOSP_AMBULU&scopes=repo" -ForegroundColor Cyan
    Write-Host ""
    $Token = (Read-Host "Tempel GitHub Token Anda di sini lalu tekan Enter").Trim()
    if (-not $Token) {
        throw "Token tidak boleh kosong."
    }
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
    $Existing = $Rel.assets | Where-Object { $_.name -eq $f }
    if ($Existing) {
        Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases/assets/$($Existing.id)" -Headers $Headers -Method Delete | Out-Null
    }
    $ContentType = if ($f.EndsWith(".json")) { "application/json" } elseif ($f.EndsWith(".zip")) { "application/zip" } else { "application/octet-stream" }
    Write-Host "   Mengunggah $f..."
    Invoke-RestMethod -Uri "$UploadBase?name=$([uri]::EscapeDataString($f))" -Headers $Headers -Method Post -InFile $FullPath -ContentType $ContentType | Out-Null
}

Write-Host ""
Write-Host "BERHASIL! Release sudah aktif di:" -ForegroundColor Green
Write-Host "https://github.com/$Owner/$Repo/releases/tag/$Tag" -ForegroundColor Green
