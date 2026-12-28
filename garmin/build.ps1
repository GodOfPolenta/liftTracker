# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds the watch app for one model with the kit installed by Garmin's SDK Manager:
#   .\build.ps1 fenix7            -> bin\liftTracker-fenix7.prg
#   .\build.ps1 fenix7 -Simulate  also opens it in the simulator
param(
    [Parameter(Mandatory)][string]$Device,
    [switch]$Simulate
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$kit = Join-Path $env:APPDATA 'Garmin\ConnectIQ'
$current = Join-Path $kit 'current-sdk.cfg'
if (-not (Test-Path $current)) { throw "No Connect IQ SDK found. Install one with Garmin's SDK Manager first." }
$sdk = (Get-Content $current -Raw).Trim()
if (-not (Test-Path (Join-Path $kit "Devices\$Device"))) { throw "Download the device '$Device' in the SDK Manager first." }

# The key signs the app. An update must be signed with the same one, so it lives outside the repository.
$key = Join-Path $env:USERPROFILE '.lifttracker\garmin_developer_key.der'
if (-not (Test-Path $key)) {
    New-Item -ItemType Directory -Force (Split-Path $key) | Out-Null
    $rsa = [System.Security.Cryptography.RSACng]::new(4096)
    $bytes = $rsa.Key.Export([System.Security.Cryptography.CngKeyBlobFormat]::Pkcs8PrivateBlob)
    [System.IO.File]::WriteAllBytes($key, $bytes)
    Write-Host "Made a new signing key: $key. Keep a copy of it."
}

New-Item -ItemType Directory -Force bin | Out-Null
$app = "bin\liftTracker-$Device.prg"
& (Join-Path $sdk 'bin\monkeyc.bat') -f monkey.jungle -d $Device -y $key -o $app -w -r
if ($LASTEXITCODE -ne 0) { throw 'The build failed.' }
Write-Host "Built $app"

if ($Simulate) {
    Start-Process (Join-Path $sdk 'bin\connectiq.bat')
    Start-Sleep -Seconds 8
    & (Join-Path $sdk 'bin\monkeydo.bat') $app $Device
}
