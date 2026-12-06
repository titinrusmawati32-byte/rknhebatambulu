$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$Pkg = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$Version = [string]$Pkg.version
$Tag = "v$Version"
$Owner = [string]$Pkg.updateConfig.githubOwner
$Repo = [string]$Pkg.updateConfig.githubRepo

Write-Host "Mengirim kode & tag $Tag ke GitHub ($Owner/$Repo) untuk memicu build Release otomatis..." -ForegroundColor Cyan
git add -A
$pending = git status --porcelain
if ($pending) {
    git commit -m "Release $Tag"
}
git push -u origin main
if ($LASTEXITCODE -ne 0) { throw "git push main gagal." }

git tag -f $Tag
git push -f origin $Tag
if ($LASTEXITCODE -ne 0) { throw "git push tag $Tag gagal." }

Write-Host ""
Write-Host "BERHASIL! GitHub Actions sedang membangun & menerbitkan Release $Tag otomatis (sekitar 1 menit)." -ForegroundColor Green
Write-Host "Pantau statusnya di: https://github.com/$Owner/$Repo/actions" -ForegroundColor Cyan
Write-Host "Halaman Release:     https://github.com/$Owner/$Repo/releases/tag/$Tag" -ForegroundColor Cyan
