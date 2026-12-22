$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

$PidFile = Join-Path $ProjectRoot "data\parrot.pid.json"

# Check required files.
if (-not (Test-Path ".env")) {
    throw "Missing .env. Run scripts\setup.ps1 first."
}

if (-not (Test-Path ".venv\Scripts\python.exe")) {
    throw "Missing Python environment. Run scripts\setup.ps1 first."
}

# Read environment configuration.
$EnvText = Get-Content -Raw -LiteralPath ".env"

# Only check that the required variables exist and are not empty.
# Default values such as "change-this" are allowed for local development.
$RequiredVariables = @(
    "PARROT_VIEWER_CODE",
    "PARROT_ADMIN_PASSWORD",
    "PARROT_SESSION_SECRET"
)

foreach ($Variable in $RequiredVariables) {
    $Pattern = "(?m)^$([regex]::Escape($Variable))=.+$"

    if ($EnvText -notmatch $Pattern) {
        throw "Missing or empty $Variable in .env."
    }
}

# Check whether Parrot is already running.
if (Test-Path $PidFile) {
    try {
        $ExistingState = Get-Content -Raw -LiteralPath $PidFile |
            ConvertFrom-Json

        $ExistingProcess = Get-Process `
            -Id ([int]$ExistingState.backend_pid) `
            -ErrorAction SilentlyContinue

        if ($ExistingProcess) {
            throw "Parrot is already running. Run scripts\stop.ps1 first."
        }

        Remove-Item -LiteralPath $PidFile -Force

        Write-Warning `
            "Removed a stale Parrot PID file left by an earlier crash."
    }
    catch {
        if ($_.Exception.Message -eq `
            "Parrot is already running. Run scripts\stop.ps1 first.") {
            throw
        }

        Remove-Item `
            -LiteralPath $PidFile `
            -Force `
            -ErrorAction SilentlyContinue

        Write-Warning `
            "Removed an invalid Parrot PID file."
    }
}

# Create required data directories.
New-Item `
    -ItemType Directory `
    -Force `
    -Path `
        "data\database",
        "data\logs",
        "data\temporary_audio" |
    Out-Null

# Check whether the backend port is available.
$PortInUse = Get-NetTCPConnection `
    -LocalPort 8765 `
    -State Listen `
    -ErrorAction SilentlyContinue

if ($PortInUse) {
    throw "Port 8765 is already in use."
}

# Check whether LM Studio is available.
try {
    Invoke-RestMethod `
        -Uri "http://127.0.0.1:1234/v1/models" `
        -TimeoutSec 5 |
        Out-Null
}
catch {
    Write-Warning `
        "LM Studio is not reachable at 127.0.0.1:1234. Original transcripts can run, but translations will wait."
}

# Apply database migrations.
& ".venv\Scripts\python.exe" `
    -m alembic upgrade head

if ($LASTEXITCODE -ne 0) {
    throw "Database migration failed."
}

# Start the backend.
#
# Using 127.0.0.1 means only this computer can access Parrot.
# This is recommended when default credentials are allowed.
$Process = Start-Process `
    -FilePath ".venv\Scripts\python.exe" `
    -ArgumentList `
        "-m",
        "uvicorn",
        "parrot_caption.main:app",
        "--host",
        "127.0.0.1",
        "--port",
        "8765" `
    -WorkingDirectory $ProjectRoot `
    -RedirectStandardOutput "data\logs\backend.stdout.log" `
    -RedirectStandardError "data\logs\backend.stderr.log" `
    -NoNewWindow `
    -PassThru

# Save process information.
@{
    backend_pid = $Process.Id
    started_at  = (Get-Date).ToString("o")
} |
    ConvertTo-Json |
    Set-Content `
        -LiteralPath $PidFile `
        -Encoding UTF8

# Wait for the backend to become ready.
$Ready = $false

for ($Attempt = 0; $Attempt -lt 60; $Attempt++) {
    # Stop waiting immediately if the backend process has exited.
    $RunningProcess = Get-Process `
        -Id $Process.Id `
        -ErrorAction SilentlyContinue

    if (-not $RunningProcess) {
        break
    }

    try {
        $Health = Invoke-RestMethod `
            -Uri "http://127.0.0.1:8765/api/health/ready" `
            -TimeoutSec 2

        if ($Health.status -eq "ready") {
            $Ready = $true
            break
        }
    }
    catch {
        # The backend may still be starting.
    }

    Start-Sleep -Seconds 1
}

if (-not $Ready) {
    # Clean up the PID file if startup failed.
    Remove-Item `
        -LiteralPath $PidFile `
        -Force `
        -ErrorAction SilentlyContinue

    throw `
        "Parrot did not become ready. Inspect data\logs\backend.stderr.log."
}

# Open the application.
Start-Process "http://127.0.0.1:8765"

Write-Host ""
Write-Host "Parrot is ready at http://127.0.0.1:8765"
Write-Host "Keep this CMD open while Parrot is running. Closing it stops Parrot."

# Keep the backend attached to this CMD. This makes closing the console close
# the backend process as well; startup recovery handles sessions if Windows
# terminates the process before FastAPI can run its graceful shutdown hook.
try {
    Wait-Process -Id $Process.Id
}
finally {
    Remove-Item `
        -LiteralPath $PidFile `
        -Force `
        -ErrorAction SilentlyContinue
}
