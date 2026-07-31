$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

$Files = @(git ls-files)
if ($LASTEXITCODE -ne 0) {
    throw "This directory is not a Git repository."
}

$ForbiddenPaths = @(
    '(^|/)\.env($|\.)',
    '(^|/)(node_modules|dist|reports|recordings|\.playwright-cli)/',
    '(^|/)data/(?!database/\.gitkeep$|logs/\.gitkeep$|temporary_audio/\.gitkeep$)',
    '\.(db|sqlite|sqlite3|db-wal|db-shm|wav|webm|log|bin|gguf|safetensors|onnx)$',
    '\.md$'
)
$AllowedMarkdown = @("README.md")
$AllowedGeneratedPaths = @(
    ".env.example",
    "reports/.gitkeep"
)
$SecretPatterns = [ordered]@{
    local_user_path = '(?i)[A-Z]:\\Users\\[^\\]+\\'
    discord_token = '\b[MN][A-Za-z0-9_-]{20,30}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{20,50}\b'
    google_api_key = '\bAIza[0-9A-Za-z_-]{30,45}\b'
    github_token = '\bgh[pousr]_[A-Za-z0-9]{30,255}\b'
    openai_key = '\bsk-[A-Za-z0-9_-]{20,}\b'
    aws_key = '\b(?:AKIA|ASIA)[A-Z0-9]{16}\b'
    private_key = '-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'
}

$Failures = [System.Collections.Generic.List[string]]::new()
foreach ($File in $Files) {
    $Normalised = $File.Replace('\', '/')
    foreach ($Pattern in $ForbiddenPaths) {
        if ($Normalised -match $Pattern) {
            if ($AllowedGeneratedPaths -contains $Normalised) {
                continue
            }
            if ($Pattern -eq '\.md$' -and $AllowedMarkdown -contains $Normalised) {
                continue
            }
            $Failures.Add("forbidden_path`t$Normalised")
            break
        }
    }
    try {
        $Text = Get-Content -Raw -LiteralPath $File -Encoding UTF8
    } catch {
        continue
    }
    foreach ($Entry in $SecretPatterns.GetEnumerator()) {
        if ($Text -match $Entry.Value) {
            # Public API URLs can contain /users/ but never a Windows user path.
            $Failures.Add("$($Entry.Key)`t$Normalised")
        }
    }
}

if ($Failures.Count -gt 0) {
    Write-Error ("Release safety check failed:`n" + ($Failures -join "`n"))
    exit 1
}

Write-Host "Release safety check passed for $($Files.Count) tracked files."
