param(
    [Parameter(Mandatory=$true)][string]$WindowsInstaller,
    [Parameter(Mandatory=$true)][string]$WindowsBlockmap,
    [Parameter(Mandatory=$true)][string]$WindowsLatestYml,
    [Parameter(Mandatory=$true)][string]$AndroidApk,
    [Parameter(Mandatory=$true)][string]$AndroidMetadata,
    [string]$Repository = 'just-ritesh-coder/vhebroker-releases',
    [string]$Tag = 'v1.1.3',
    [string]$ReleaseNotes = 'Combined Windows and Android production release',
    [switch]$Publish,
    [switch]$Draft,
    [switch]$Finalize
)

$ErrorActionPreference = 'Stop'
if ($Tag -notmatch '^v\d+\.\d+\.\d+$') { throw 'Combined production tags must use vMAJOR.MINOR.PATCH.' }
foreach ($path in @($WindowsInstaller, $WindowsBlockmap, $WindowsLatestYml, $AndroidApk, $AndroidMetadata)) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Release asset not found: $path" }
}

$installerName = Split-Path -Leaf $WindowsInstaller
$androidName = Split-Path -Leaf $AndroidApk
$latest = Get-Content -LiteralPath $WindowsLatestYml -Raw
$latestVersion = [regex]::Match($latest, '(?m)^version:\s*(.+)$').Groups[1].Value.Trim()
$latestPath = [regex]::Match($latest, '(?m)^path:\s*(.+)$').Groups[1].Value.Trim()
$latestUrl = [regex]::Match($latest, '(?m)^\s*- url:\s*(.+)$').Groups[1].Value.Trim()
$latestSize = [int64]([regex]::Match($latest, '(?m)^\s*size:\s*(\d+)$').Groups[1].Value)
$latestSha = [regex]::Match($latest, '(?m)^sha512:\s*(.+)$').Groups[1].Value.Trim()
$installerSize = (Get-Item -LiteralPath $WindowsInstaller).Length
$installerSha = [Convert]::ToBase64String(([Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes((Resolve-Path $WindowsInstaller)))) )
if ($latestVersion -ne $Tag.Substring(1)) { throw "Windows latest.yml version $latestVersion does not match $Tag." }
if ($latestPath -ne $installerName -or $latestUrl -ne $installerName) { throw 'Windows latest.yml does not point to the installer asset.' }
if ($latestSize -ne $installerSize -or $latestSha -ne $installerSha) { throw 'Windows latest.yml checksum or size does not match the installer.' }

$android = Get-Content -LiteralPath $AndroidMetadata -Raw | ConvertFrom-Json
$androidHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $AndroidApk).Hash.ToLowerInvariant()
$androidSize = (Get-Item -LiteralPath $AndroidApk).Length
if ([int64]$android.versionCode -le 0 -or !$android.signature) { throw 'Android metadata is missing version or signature.' }
if ($android.sha256.ToLowerInvariant() -ne $androidHash -or [int64]$android.size -ne $androidSize) { throw 'Android metadata checksum or size does not match the APK.' }
$expectedAndroidUrl = "https://github.com/$Repository/releases/download/$Tag/$androidName"
if ($android.apkUrl -ne $expectedAndroidUrl) { throw "Android metadata URL must be $expectedAndroidUrl" }

Write-Host "Validated combined release $Tag"
Write-Host "Windows: $installerName ($installerSize bytes)"
Write-Host "Android: $androidName ($androidSize bytes, SHA-256 $androidHash)"
if ($Draft -and $Finalize) { throw 'Choose either -Draft or -Finalize, not both.' }
if (!$Publish) { Write-Host 'Dry run only. Add -Publish -Draft to create a draft, then -Publish -Finalize after validation.'; exit 0 }

$ghCommand = (Get-Command gh.exe, gh -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source)
if (!$ghCommand) {
    $knownGh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
    if (Test-Path -LiteralPath $knownGh) { $ghCommand = $knownGh }
}
if (!$ghCommand) { throw 'GitHub CLI (gh) is required for publishing.' }
& $ghCommand auth status 2>$null
if ($LASTEXITCODE -ne 0) { throw 'GitHub CLI is not authenticated. Run gh auth login securely.' }
$previousErrorAction = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$existingJson = & $ghCommand release view $Tag --repo $Repository --json tagName,isDraft 2>$null
$existingExitCode = $LASTEXITCODE
$ErrorActionPreference = $previousErrorAction
if ($Finalize) {
    if ($existingExitCode -ne 0) { throw "Draft release $Tag was not found." }
    $existing = $existingJson | ConvertFrom-Json
    if (!$existing.isDraft) { throw "Release $Tag is already published; refusing to modify it." }
    & $ghCommand release edit $Tag --repo $Repository --draft=false --latest
    if ($LASTEXITCODE -ne 0) { throw "Release finalization failed with exit code $LASTEXITCODE." }
    Write-Host "Published draft $Tag as production latest in $Repository"
    exit 0
}
if ($existingExitCode -eq 0) { throw "Release $Tag already exists; use -Finalize only for its draft." }

if ($Draft) {
    & $ghCommand release create $Tag $WindowsInstaller $WindowsBlockmap $WindowsLatestYml $AndroidApk $AndroidMetadata --repo $Repository --title "Veer Hanuman Express $($Tag.Substring(1))" --notes $ReleaseNotes --draft
} else {
    & $ghCommand release create $Tag $WindowsInstaller $WindowsBlockmap $WindowsLatestYml $AndroidApk $AndroidMetadata --repo $Repository --title "Veer Hanuman Express $($Tag.Substring(1))" --notes $ReleaseNotes --latest
}
if ($LASTEXITCODE -ne 0) { throw "Combined release publish failed with exit code $LASTEXITCODE." }
Write-Host $(if ($Draft) { "Created draft release $Tag in $Repository" } else { "Published combined release $Tag to $Repository" })
