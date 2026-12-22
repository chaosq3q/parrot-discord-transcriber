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
    # Ask the API to flush transcription, leave Discord, and mark the session
    # stopped before the process tree is cleaned up below.
    try {
        $EnvText = Get-Content -Raw -LiteralPath (Join-Path $ProjectRoot ".env")
        $AdminMatch = [regex]::Match($EnvText, '(?m)^PARROT_ADMIN_PASSWORD=(.*)$')
        if ($AdminMatch.Success) {
            $WebSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
            $LoginBody = @{
                code = $AdminMatch.Groups[1].Value.Trim()
                role = "admin"
            } | ConvertTo-Json
            Invoke-RestMethod `
                -Method Post `
                -Uri "http://127.0.0.1:8765/api/auth/login" `
                -WebSession $WebSession `
                -ContentType "application/json" `
                -Body $LoginBody |
                Out-Null
            $Sessions = @(Invoke-RestMethod `
                -Uri "http://127.0.0.1:8765/api/sessions" `
                -WebSession $WebSession)
            foreach ($Conversation in $Sessions) {
                if ($Conversation.status -in @("starting", "active", "stopping")) {
                    $StopBody = @{ save_to_history = $true } | ConvertTo-Json
                    Invoke-RestMethod `
                        -Method Post `
                        -Uri "http://127.0.0.1:8765/api/sessions/$($Conversation.id)/stop" `
                        -WebSession $WebSession `
                        -ContentType "application/json" `
                        -Body $StopBody |
                        Out-Null
                }
            }
        }
    }
    catch {
        Write-Warning "Graceful session stop failed; the backend will be terminated and recovered on next start."
    }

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
