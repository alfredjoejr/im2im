$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
$appUrl = "http://127.0.0.1:5173/"
$alreadyRunning = $false

try {
    $response = Invoke-WebRequest -Uri $appUrl -UseBasicParsing -TimeoutSec 2
    $alreadyRunning = $response.Content.Contains("<title>Im2Im Studio</title>")
} catch {
    $alreadyRunning = $false
}

if (-not $alreadyRunning) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
        throw "Node.js and npm are required. Install them from https://nodejs.org, then run start.ps1 again."
    }

    if (-not (Test-Path (Join-Path $projectRoot "node_modules\vite"))) {
        Write-Host "Installing app dependencies..."
        Push-Location $projectRoot
        try {
            npm install
            if ($LASTEXITCODE -ne 0) {
                throw "npm install failed with exit code $LASTEXITCODE."
            }
        } finally {
            Pop-Location
        }
    }

    $quotedRoot = $projectRoot.Replace("'", "''")
    $devCommand = "Set-Location -LiteralPath '$quotedRoot'; npm run dev -- --host 127.0.0.1 --strictPort"
    Start-Process -FilePath "powershell.exe" `
        -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $devCommand) `
        -WorkingDirectory $projectRoot

    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Seconds 1
        try {
            $response = Invoke-WebRequest -Uri $appUrl -UseBasicParsing -TimeoutSec 2
            if ($response.Content.Contains("<title>Im2Im Studio</title>")) {
                $alreadyRunning = $true
                break
            }
        } catch {
            # Vite may still be starting.
        }
    }
}

if (-not $alreadyRunning) {
    throw "The React app did not start. Check the Vite terminal for errors."
}

Start-Process $appUrl
Write-Host "Im2Im Studio is open at $appUrl"
Write-Host "Colab backend runs remotely: start the notebook's API + ngrok cell, then connect with its URL and API key."
