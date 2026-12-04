<#
.SYNOPSIS
    Builds the FreeShow installer for Windows 10/11 (x64). The installer is unsigned.

.DESCRIPTION
    Run it from anywhere:   powershell -ExecutionPolicy Bypass -File scripts\windows\build-windows.ps1
    or double-click / run:  scripts\windows\build-windows.cmd

    Steps: check the tools -> npm ci -> make sure the NDI SDK is downloaded -> npm run release:local -- --win --x64.
    The installer ends up in the dist folder (FreeShow-<version>-x64.exe).

    Needs (the script checks them and says what is missing):
      - Node.js 22.12 or newer
      - Visual Studio 2019/2022 Build Tools with "Desktop development with C++" (some native modules are compiled)
      - Python 3 (used by node-gyp when a module is compiled)

.PARAMETER SkipInstall
    Skip "npm ci" when node_modules is already installed and up to date.
#>
param(
    [switch]$SkipInstall
)

$ErrorActionPreference = "Stop"

function Write-Step($text) { Write-Host ""; Write-Host "==> $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host ""; Write-Host "ERROR: $text" -ForegroundColor Red; exit 1 }

# run a command and stop when it fails (PowerShell does not stop on a failing .exe by itself)
function Run($file, [string[]]$arguments) {
    & $file @arguments
    if ($LASTEXITCODE -ne 0) { Fail "'$file $($arguments -join ' ')' failed with exit code $LASTEXITCODE" }
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repo
Write-Host "Repository: $repo"

# --- 1. tools

Write-Step "Checking tools"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Node.js was not found. Install Node.js 22.12 or newer from https://nodejs.org and open a new terminal." }
$nodeVersion = [version]((node -v).TrimStart("v"))
if ($nodeVersion -lt [version]"22.12.0") { Fail "Node.js $nodeVersion is too old. FreeShow needs 22.12.0 or newer." }
Write-Host "Node.js $nodeVersion"

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail "npm was not found. Reinstall Node.js." }

$vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
$hasBuildTools = $false
if (Test-Path $vswhere) {
    $vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($vsPath) { $hasBuildTools = $true; Write-Host "C++ build tools: $vsPath" }
}
if (-not $hasBuildTools) {
    Write-Host "WARNING: Visual Studio C++ build tools were not found. Native modules that are not prebuilt will fail to compile." -ForegroundColor Yellow
    Write-Host "         Install 'Build Tools for Visual Studio' with the 'Desktop development with C++' workload:" -ForegroundColor Yellow
    Write-Host "         https://visualstudio.microsoft.com/downloads/ (scroll to 'Tools for Visual Studio')" -ForegroundColor Yellow
}

$hasPython = $false
foreach ($candidate in @("py", "python")) {
    if (Get-Command $candidate -ErrorAction SilentlyContinue) { $hasPython = $true; break }
}
if (-not $hasPython) {
    Write-Host "WARNING: Python was not found. node-gyp needs Python 3 to compile native modules (https://www.python.org/downloads/)." -ForegroundColor Yellow
}

# --- 2. dependencies

if ($SkipInstall -and (Test-Path (Join-Path $repo "node_modules"))) {
    Write-Step "Skipping npm ci (-SkipInstall)"
} else {
    Write-Step "Installing dependencies (npm ci)"
    Run "npm" @("ci")
}

# the NDI SDK is downloaded by the grandiose package's install step: download it when that step did not run
$ndiDir = Join-Path $repo "node_modules\grandiose\ndi"
if (-not (Test-Path (Join-Path $ndiDir "lib\win-x64"))) {
    Write-Step "Downloading the NDI SDK (grandiose)"
    Push-Location (Join-Path $repo "node_modules\grandiose")
    try { Run "node" @("ndi.js") } finally { Pop-Location }
    if (-not (Test-Path (Join-Path $ndiDir "lib\win-x64"))) { Fail "The NDI SDK download did not finish. Run 'node ndi.js' inside node_modules\grandiose and read the message." }
}

# --- 3. build

Write-Step "Building the app and the installer (this takes several minutes)"
$distBefore = Get-Date
Run "npm" @("run", "release:local", "--", "--win", "--x64")

# --- 4. result

Write-Step "Done"
$installers = Get-ChildItem -Path (Join-Path $repo "dist") -Filter "*.exe" -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -ge $distBefore -and $_.Name -notmatch "uninstaller" }

if (-not $installers) { Fail "The build finished but no installer (.exe) was found in the dist folder." }

foreach ($file in $installers) {
    $sizeMb = [math]::Round($file.Length / 1MB, 1)
    Write-Host "Installer: $($file.FullName)  ($sizeMb MB)" -ForegroundColor Green
}
Write-Host ""
Write-Host "The installer is not code-signed, so Windows SmartScreen may warn: click 'More info' > 'Run anyway'."
