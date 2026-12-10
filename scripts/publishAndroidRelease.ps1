param(
    [Parameter(Mandatory=$true)][string]$Apk,
    [Parameter(Mandatory=$true)][string]$Metadata,
    [string]$Repository = 'just-ritesh-coder/vhebroker-releases',
    [string]$Tag,
    [switch]$Publish,
    [switch]$Mandatory,
    [switch]$Prerelease
)

$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $Apk -PathType Leaf)) { throw "APK not found: $Apk" }
if (!(Test-Path -LiteralPath $Metadata -PathType Leaf)) { throw "Metadata not found: $Metadata" }

$json = Get-Content -LiteralPath $Metadata -Raw | ConvertFrom-Json
$apkHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $Apk).Hash.ToLowerInvariant()
$apkSize = (Get-Item -LiteralPath $Apk).Length
if ($json.sha256.ToLowerInvariant() -ne $apkHash) { throw 'Metadata SHA-256 does not match the APK.' }
if ([int64]$json.size -ne [int64]$apkSize) { throw 'Metadata size does not match the APK.' }
if ([int64]$json.versionCode -le 0) { throw 'Metadata versionCode is invalid.' }
if (!$json.apkUrl.StartsWith('https://')) { throw 'Metadata APK URL must use HTTPS.' }
if (!$Tag) { $Tag = "android-v$($json.versionName)" }
if ($Tag -like 'android-test-*' -and !$Prerelease) {
    throw 'Isolated android-test releases must be published with -Prerelease.'
}

if (!$Publish) {
    Write-Host "Validated Android release $Tag"
    Write-Host "APK: $Apk ($apkSize bytes)"
    Write-Host "SHA-256: $apkHash"
    Write-Host 'Dry run only. Add -Publish after independent APK/signature verification.'
    exit 0
}
$ghCommand = (Get-Command gh.exe, gh -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source)
if (!$ghCommand) {
    $knownGh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
    if (Test-Path -LiteralPath $knownGh) { $ghCommand = $knownGh }
}
if (!$ghCommand) { throw 'GitHub CLI (gh) is required for publishing.' }
$authCheck = & $ghCommand auth status 2>$null
if ($LASTEXITCODE -ne 0) { throw 'GitHub CLI is not authenticated. Run gh auth login securely.' }

$previousErrorAction = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
& $ghCommand release view $Tag --repo $Repository --json tagName,assets 2>$null
$existingExitCode = $LASTEXITCODE
$ErrorActionPreference = $previousErrorAction
if ($existingExitCode -eq 0) { throw "Release $Tag already exists; refusing duplicate publish." }

Write-Host "Metadata: $Metadata"

$releaseNotes = if ($json.releaseNotes) { $json.releaseNotes } else { 'Android update' }
if ($Prerelease) {
    & $ghCommand release create $Tag $Apk $Metadata --repo $Repository --title "Android $($json.versionName) (test)" --notes $releaseNotes --prerelease --latest=false
} else {
    & $ghCommand release create $Tag $Apk $Metadata --repo $Repository --title "Android $($json.versionName)" --notes $releaseNotes
}
if ($LASTEXITCODE -ne 0) { throw "GitHub release publish failed with exit code $LASTEXITCODE." }
Write-Host "Published $Tag to $Repository"
