# Orsen Folio — native Windows build (PowerShell 7+ or Windows PowerShell 5.1).
# Requirements: Windows 10/11 x64, Node.js 20+ LTS, Git. Run from the repository root:  powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
param([switch]$SkipTests, [switch]$Sign)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$version = node -p "require('./package.json').version"
Write-Host "==> Orsen Folio $version (native Windows build)"
npm ci
if ($LASTEXITCODE) { throw 'npm ci failed' }
npm run typecheck; if ($LASTEXITCODE) { throw 'typecheck failed' }
if (-not $SkipTests) { npx vitest run; if ($LASTEXITCODE) { throw 'tests failed' } }
npm run build; if ($LASTEXITCODE) { throw 'build failed' }
if ($Sign -and -not $env:CSC_LINK) { throw 'Set CSC_LINK (path/base64 of the .pfx) and CSC_KEY_PASSWORD to sign.' }
if (Test-Path release-build) { Remove-Item -Recurse -Force release-build }
npx electron-builder --win nsis zip --x64 --publish never; if ($LASTEXITCODE) { throw 'packaging failed' }
New-Item -ItemType Directory -Force release | Out-Null
Copy-Item "release-build\Orsen-Folio-Setup-$version-x64.exe", "release-build\Orsen-Folio-Portable-$version-x64.zip" release\
# Native smoke check: launch the unpacked app for 15 s and make sure it stays alive.
$env:ORSEN_USER_DATA = "$env:TEMP\orsen-folio-smoke"; $env:ORSEN_NO_EXIT_BACKUP = '1'
$p = Start-Process -FilePath "release-build\win-unpacked\Orsen Folio.exe" -PassThru
Start-Sleep -Seconds 15
if ($p.HasExited) { throw "App exited early with code $($p.ExitCode)" } else { Stop-Process -Id $p.Id -Force; Write-Host 'Smoke launch OK' }
Get-ChildItem release | ForEach-Object { '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name } | Where-Object { $_ -notmatch 'SHA256SUMS' } | Set-Content release\SHA256SUMS-windows.txt
Get-ChildItem release | Format-Table Name, Length
