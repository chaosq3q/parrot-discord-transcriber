$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

if (-not (Get-Command py -ErrorAction SilentlyContinue)) {
    throw "Python launcher 'py' was not found. Install Python 3.11 first."
}
& py -3.11 -c "import sys; assert sys.version_info[:2] == (3, 11)"
if ($LASTEXITCODE -ne 0) {
    throw "Python 3.11 is not available through the 'py' launcher. Install Python 3.11 first."
}
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    throw "pnpm was not found. Install Node.js and run: npm install -g pnpm"
}

$VenvPython = Join-Path $ProjectRoot ".venv\Scripts\python.exe"
$VenvHealthy = $false
if (Test-Path $VenvPython) {
    try {
        & $VenvPython -c "import sys; assert sys.version_info[:2] == (3, 11)" 2>$null
        $VenvHealthy = $LASTEXITCODE -eq 0
    } catch {
        $VenvHealthy = $false
    }
}
if (-not $VenvHealthy) {
    $VenvPath = Join-Path $ProjectRoot ".venv"
    if (Test-Path $VenvPath) {
        $ResolvedVenv = (Resolve-Path -LiteralPath $VenvPath).Path
        if (
            (Split-Path -Parent $ResolvedVenv) -ne $ProjectRoot -or
            (Split-Path -Leaf $ResolvedVenv) -ne ".venv"
        ) {
            throw "Refusing to rebuild a virtual environment outside the project."
        }
        Write-Warning "The existing project virtual environment is invalid. Rebuilding it."
        Remove-Item -LiteralPath $ResolvedVenv -Recurse -Force
    }
    py -3.11 -m venv .venv
    if ($LASTEXITCODE -ne 0) {
        throw "Could not create the Python 3.11 virtual environment."
    }
}

& ".venv\Scripts\python.exe" -m pip install --upgrade pip
& ".venv\Scripts\python.exe" -m pip install -e ".[dev,discord,ml]"
pnpm install --recursive
pnpm build

if (-not (Test-Path ".env")) {
    Copy-Item -LiteralPath ".env.example" -Destination ".env"
    Write-Host "Created .env. Add your Discord token and replace all default secrets."
}

New-Item -ItemType Directory -Force -Path "data\database", "data\logs", "data\temporary_audio", "reports" | Out-Null
& ".venv\Scripts\python.exe" "scripts\inspect_system.py"
Write-Host "Parrot setup complete."
