# Installs production dependencies in this repository, starts the server with a temporary
# database, checks GET /health and stops the server again. With -KeepRunning, the server
# is left running if the check passes.
# Note: "npm install --omit=dev" removes dev dependencies; run "npm install" to restore them.
param([switch]$KeepRunning)
$ErrorActionPreference = 'Stop'

$port = 3000
$url = "http://localhost:$port/health"
$root = Split-Path $PSScriptRoot -Parent

$nodeVersion = node -v
Write-Host "node -v: $nodeVersion"
if ([int]($nodeVersion -replace '^v(\d+).*', '$1') -lt 22) {
    Write-Warning 'Node.js 22 or later is required by package.json. Continuing anyway.'
}

# Otherwise another program could answer the health check.
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    throw "Port $port is already in use."
}

$tempDir = Join-Path ([IO.Path]::GetTempPath()) "task-tracker-$([guid]::NewGuid())"
$oldPort = $env:PORT
$oldDbFile = $env:DB_FILE
$server = $null
$keep = $false

Push-Location $root
try {
    Write-Host 'npm install --omit=dev'
    npm install --omit=dev
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed. See Prerequisites in README.md.' }

    New-Item -ItemType Directory $tempDir | Out-Null
    $env:PORT = $port
    $env:DB_FILE = Join-Path $tempDir 'tasks.db'
    $server = Start-Process node -ArgumentList 'server.js' -WorkingDirectory $root -NoNewWindow -PassThru
    Write-Host "Started server.js (PID $($server.Id)), DB_FILE=$env:DB_FILE"

    $response = $null
    for ($attempt = 1; $attempt -le 20 -and -not $response; $attempt++) {
        if ($server.HasExited) { throw 'The server exited before answering.' }
        Start-Sleep -Milliseconds 500
        try {
            $response = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5
        } catch {
            # An HTTP error status (such as 503) throws too; anything else means not listening yet.
            if ($_.Exception.Response) {
                throw "GET $url returned $([int]$_.Exception.Response.StatusCode) $($_.ErrorDetails.Message)"
            }
        }
    }
    if (-not $response) { throw "No answer from $url." }

    Write-Host "GET $url -> $($response.StatusCode) $($response.Content)"
    if ($response.StatusCode -ne 200) { throw 'Health check failed.' }

    if ($KeepRunning) {
        $keep = $true
        Write-Host "Server left running at http://localhost:$port (PID $($server.Id))"
        Write-Host "Stop it with: Stop-Process -Id $($server.Id)"
        Write-Host "Temporary database folder, to delete after stopping: $tempDir"
    }
} finally {
    if (-not $keep -and $server -and -not $server.HasExited) {
        Stop-Process -Id $server.Id -Force
        $server.WaitForExit()
        Write-Host "Stopped server (PID $($server.Id))"
    }
    $env:PORT = $oldPort
    $env:DB_FILE = $oldDbFile
    if (-not $keep -and (Test-Path $tempDir)) { Remove-Item -Recurse -Force $tempDir }
    Pop-Location
}
