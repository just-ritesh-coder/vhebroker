# Android update metadata

The stable client URL is:

`https://github.com/just-ritesh-coder/vhebroker-releases/releases/latest/download/android-latest.json`

The JSON object contains:

```json
{
  "versionName": "1.1.1",
  "versionCode": 5,
  "apkUrl": "https://github.com/just-ritesh-coder/vhebroker-releases/releases/download/android-v1.1.1/Veer-Hanuman-Express-v1.1.1.apk",
  "sha256": "64-lowercase-hex-characters",
  "size": 12345678,
  "releaseNotes": "Bug fixes",
  "mandatory": false,
  "signature": "base64-ed25519-signature"
}
```

The signature covers these UTF-8 lines, in order, excluding `signature`:

```text
versionName
versionCode
apkUrl
sha256 (lowercase)
size
releaseNotes
mandatory
```

The Ed25519 private key stays outside Git and outside the APK. The embedded public key is used to reject unsigned or tampered manifests. The release APK must be signed with the existing Android release keystore.
