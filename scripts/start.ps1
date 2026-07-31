$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot
$PidFile = Join-Path $ProjectRoot "data\parrot.pid.json"

if (-not (Test-Path ".env")) { throw "Missing .env. Run scripts\setup.ps1 first." }
if (-not (Test-Path ".venv\Scripts\python.exe")) { throw "Missing Python environment. Run scripts\setup.ps1 first." }
$EnvText = Get-Content -Raw -LiteralPath ".env"
$RequiredSecrets = [ordered]@{
    "viewer code (at least 8 characters)" = '(?m)^PARROT_VIEWER_CODE=.{8,}$'
    "admin password (at least 12 characters)" = '(?m)^PARROT_ADMIN_PASSWORD=.{12,}$'
    "session secret (at least 32 characters)" = '(?m)^PARROT_SESSION_SECRET=.{32,}$'
}
foreach ($Requirement in $RequiredSecrets.GetEnumerator()) {
    if ($EnvText -notmatch $Requirement.Value) {
        throw "Set a non-default $($Requirement.Key) in .env before starting."
    }
}
if ($EnvText -match '(?m)^PARROT_(VIEWER_CODE|ADMIN_PASSWORD|SESSION_SECRET)=change-this') {
    throw "Replace all default access credentials in .env before starting."
}
if (Test-Path $PidFile) {
    $ExistingState = Get-Content -Raw -LiteralPath $PidFile | ConvertFrom-Json
    $ExistingProcess = Get-Process -Id ([int]$ExistingState.backend_pid) -ErrorAction SilentlyContinue
    if ($ExistingProcess) {
        throw "Parrot is already running. Run scripts\stop.ps1 first."
    }
    Remove-Item -LiteralPath $PidFile
    Write-Warning "Removed a stale Parrot PID file left by an earlier crash."
}

New-Item -ItemType Directory -Force -Path "data\database", "data\logs", "data\temporary_audio" | Out-Null

$PortInUse = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
if ($PortInUse) { throw "Port 8765 is already in use." }

try {
    Invoke-RestMethod -Uri "http://127.0.0.1:1234/v1/models" -TimeoutSec 5 | Out-Null
} catch {
    Write-Warning "LM Studio is not reachable at 127.0.0.1:1234. Original transcripts can run, but translations will wait."
}

& ".venv\Scripts\python.exe" -m alembic upgrade head

$Process = Start-Process -FilePath ".venv\Scripts\python.exe" `
    -ArgumentList "-m", "uvicorn", "parrot_caption.main:app", "--host", "0.0.0.0", "--port", "8765" `
    -WorkingDirectory $ProjectRoot `
    -RedirectStandardOutput "data\logs\backend.stdout.log" `
    -RedirectStandardError "data\logs\backend.stderr.log" `
    -WindowStyle Hidden `
    -PassThru

@{ backend_pid = $Process.Id; started_at = (Get-Date).ToString("o") } |
    ConvertTo-Json | Set-Content -LiteralPath $PidFile -Encoding UTF8

$Ready = $false
for ($Attempt = 0; $Attempt -lt 60; $Attempt++) {
    try {
        $Health = Invoke-RestMethod -Uri "http://127.0.0.1:8765/api/health/ready" -TimeoutSec 2
        if ($Health.status -eq "ready") { $Ready = $true; break }
    } catch {}
    Start-Sleep -Seconds 1
}

if (-not $Ready) {
    throw "Parrot did not become ready. Inspect data\logs\backend.stderr.log."
}

Start-Process "http://127.0.0.1:8765"
Write-Host "Parrot is ready at http://127.0.0.1:8765"
