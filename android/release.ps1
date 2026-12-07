param(
    [string]$SigningDirectory = (Join-Path $env:LOCALAPPDATA 'Veer Hanuman Express/AndroidSigning'),
    [string]$OutputDirectory = (Join-Path (Split-Path $PSScriptRoot -Parent) 'dist-android-release'),
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'

function Invoke-Checked([string]$Tool, [string[]]$Arguments) {
    # Windows PowerShell can treat redirected native stderr as an error even on success.
    $ErrorActionPreference = 'Continue'
    & $Tool @Arguments 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $Tool -Leaf) failed with exit code $LASTEXITCODE." }
}

$root = Split-Path $PSScriptRoot -Parent
$keystore = Join-Path $SigningDirectory 'vhe-tbms-release.p12'
$savedCredential = Join-Path $SigningDirectory 'signing-credential.clixml'
if (!(Test-Path -LiteralPath $keystore -PathType Leaf)) {
    throw 'The TBMS release keystore is missing. Restore the existing signing key before building an update.'
}
$credential = if (Test-Path -LiteralPath $savedCredential -PathType Leaf) {
    Import-Clixml -LiteralPath $savedCredential
} else {
    Get-Credential -UserName 'vhe-tbms-release' -Message 'Enter the existing TBMS keystore password.'
}
if (!$credential -or $credential.UserName -ne 'vhe-tbms-release' -or $credential.Password.Length -eq 0) {
    throw 'The TBMS signing credential is missing or has the wrong alias.'
}

$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = $env:ANDROID_SDK_ROOT }
if (!$sdk) { $sdk = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
$buildTools = Get-ChildItem -LiteralPath (Join-Path $sdk 'build-tools') -Directory |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' -and (Test-Path (Join-Path $_.FullName 'apksigner.bat')) } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
if (!$buildTools) { throw 'Android SDK Build Tools with apksigner are required.' }
$apksigner = Join-Path $buildTools.FullName 'apksigner.bat'
$zipalign = Join-Path $buildTools.FullName 'zipalign.exe'
$version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version

Push-Location $root
try {
    Invoke-Checked 'npm.cmd' @('test')
    Invoke-Checked 'npm.cmd' @('run', 'android:sync')
    Push-Location $PSScriptRoot
    try {
        $gradleArgs = @(':app:assembleRelease', '--console=plain', '--max-workers=2')
        if ($Offline) { $gradleArgs += '--offline' }
        Invoke-Checked '.\gradlew.bat' $gradleArgs
    } finally {
        Pop-Location
    }
} finally {
    Pop-Location
}

$unsigned = Join-Path $PSScriptRoot 'app/build/outputs/apk/release/app-release-unsigned.apk'
Invoke-Checked $zipalign @('-c', '4', $unsigned)
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$temporary = Join-Path $OutputDirectory ([guid]::NewGuid().ToString() + '.apk')
$release = Join-Path $OutputDirectory "Veer-Hanuman-Express-v$version.apk"
$previousPassword = $env:VHE_TBMS_APK_SIGNING_PASSWORD
try {
    $env:VHE_TBMS_APK_SIGNING_PASSWORD = $credential.GetNetworkCredential().Password
    Invoke-Checked $apksigner @('sign', '--ks', $keystore, '--ks-key-alias', $credential.UserName,
        '--ks-pass', 'env:VHE_TBMS_APK_SIGNING_PASSWORD', '--key-pass', 'env:VHE_TBMS_APK_SIGNING_PASSWORD',
        '--v4-signing-enabled', 'false', '--out', $temporary, $unsigned)
    $env:VHE_TBMS_APK_SIGNING_PASSWORD = $previousPassword
    Invoke-Checked $apksigner @('verify', '--verbose', '--print-certs', $temporary)
    Move-Item -LiteralPath $temporary -Destination $release -Force
    Get-Item -LiteralPath $release | Select-Object FullName, Length
} finally {
    $env:VHE_TBMS_APK_SIGNING_PASSWORD = $previousPassword
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}
