# Android release automation (A3)

No APK or release is produced by this chunk. Future releases must use the existing keystore and a monotonically increasing `versionCode`.

## 1. Build and sign

```powershell
npm ci
.\android\release.ps1
```

The signing script produces `dist-android-release\Veer-Hanuman-Express-v<package-version>.apk` and verifies its APK signature. Confirm the certificate fingerprint matches the currently distributed APK before continuing.

Production Android clients use one metadata URL:
`https://github.com/just-ritesh-coder/vhebroker-releases/releases/latest/download/android-latest.json`

For an isolated test build, set `VITE_ANDROID_METADATA_URL` only for that build to a test-release metadata asset. Never commit that override or use it for production.

## 2. Generate signed metadata

The metadata private key must remain outside Git, for example:
`%LOCALAPPDATA%\Veer Hanuman Express\AndroidSigning\android-update-metadata-private.pem`.

```powershell
node scripts/generateAndroidMetadata.mjs `
  --apk dist-android-release\Veer-Hanuman-Express-v1.1.0.apk `
  --apk-url https://github.com/just-ritesh-coder/vhebroker-releases/releases/download/android-v1.1.0/Veer-Hanuman-Express-v1.1.0.apk `
  --release-notes-file release-notes\android-1.1.0.txt `
  --output android-latest.json
```

The script reads `versionName`, `versionCode` and application ID from the signed APK with Android SDK `aapt2`, calculates exact size/SHA-256, signs deterministic metadata with Ed25519 and verifies the signature before writing.

Use `--mandatory` when the update must be installed. Use `--dry-run` to print verified metadata without writing a file.

## 3. Dry-run release validation

```powershell
$env:GH_TOKEN = '<short-lived-token-in-your-shell-only>'
.\scripts\publishAndroidRelease.ps1 `
  -Apk dist-android-release\Veer-Hanuman-Express-v1.1.0.apk `
  -Metadata android-latest.json
```

The publisher validates SHA-256, size, HTTPS URL and duplicate release tags. It does not publish unless `-Publish` is supplied.

## 4. Publish

```powershell
.\scripts\publishAndroidRelease.ps1 `
  -Apk dist-android-release\Veer-Hanuman-Express-v1.1.0.apk `
  -Metadata android-latest.json `
  -Publish
```

The release-only repository must be public or the Android client needs a secure authenticated proxy. Never embed `GH_TOKEN`, keystore passwords or the Ed25519 private key in source or APK assets.
