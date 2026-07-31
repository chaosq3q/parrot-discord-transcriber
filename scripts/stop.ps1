$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PidFile = Join-Path $ProjectRoot "data\parrot.pid.json"

if (-not (Test-Path $PidFile)) {
    Write-Host "Parrot is not running (no PID file)."
    exit 0
}

$State = Get-Content -Raw -LiteralPath $PidFile | ConvertFrom-Json
$BackendPid = [int]$State.backend_pid
$Process = Get-Process -Id $BackendPid -ErrorAction SilentlyContinue
if ($Process) {
    $KnownIds = [System.Collections.Generic.HashSet[int]]::new()
    [void]$KnownIds.Add($BackendPid)
    do {
        $PreviousCount = $KnownIds.Count
        Get-CimInstance Win32_Process |
            Where-Object { $KnownIds.Contains([int]$_.ParentProcessId) } |
            ForEach-Object { [void]$KnownIds.Add([int]$_.ProcessId) }
    } while ($KnownIds.Count -gt $PreviousCount)

    $KnownIds |
        Where-Object { $_ -ne $BackendPid } |
        ForEach-Object { Stop-Process -Id $_ -ErrorAction SilentlyContinue }
    Stop-Process -Id $BackendPid -ErrorAction SilentlyContinue
}

Remove-Item -LiteralPath $PidFile
Get-ChildItem -LiteralPath (Join-Path $ProjectRoot "data\temporary_audio") -File |
    Remove-Item -Force
Write-Host "Parrot stopped. Temporary audio files were removed."
