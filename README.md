# Veer Hanuman Express TBMS (Transport Broker Management System)

Transport and broker operations platform for Veer Hanuman Express.

## VHE-Q integration

After signing in, use the BMS / VHE-Q switch in the sidebar or mobile navigation. VHE-Q uses the same BMS admin session and reads the existing quotation and customer collections from a separate MongoDB connection. Set `VHEQ_MONGODB_URI` in `server/.env` for local development and in the Render backend environment before deploying. Keep the VHE-Q database name in the URI; `MONGODB_URI` still points to the BMS database.

The VHE-Q dashboard, customer directory, settings, quotation form and PDF template are bundled into the BMS desktop and Android apps. Desktop uses Electron's Save PDF dialog; Android saves the PDF to Documents/VHE_Quotations and opens the share sheet. The standalone VHE-Q apps will be retired. Deploy the BMS backend with `VHEQ_MONGODB_URI`, verify existing data and a new quotation through BMS, release the BMS desktop and Android updates, then disable the old VHE-Q Render backend. Keep the VHE-Q MongoDB database: BMS continues to use it. The old backend has unauthenticated quotation endpoints, so do not leave it running after cutover.

---

## Development Modes

Install the frontend and backend dependencies once:

```powershell
npm install
npm install --prefix server
```

### Electron and web preview

- `npm run dev` starts the v1.1.11 Vite frontend and Electron, using the deployed VHE API. It does not start local Express or require local MongoDB.
- `npm run dev:web` starts a browser-only Vite preview using the deployed VHE API.
- Preview actions may affect live data. Use this mode for visual/UI verification and avoid business-data changes.

### Full local development

Create ignored local environment files from the safe examples, install/start MongoDB locally, then run `npm run dev:local`:

```powershell
Copy-Item .env.example .env
Copy-Item server/.env.example server/.env
npm run dev:local
```

The server example targets the local MongoDB database `vhe_tbms_dev`. The local backend blocks non-local BMS and VHE-Q MongoDB URIs and uses a local-only JWT fallback if `JWT_SECRET` is unset. Never deploy the example or fallback key.

### Development command map

- `npm run dev` — Vite + Electron preview using the deployed VHE API.
- `npm run dev:web` — Vite browser preview using the deployed VHE API.
- `npm run dev:local` — local Express + Vite + Electron; Electron waits for backend health and frontend readiness.
- `npm run dev:local:web` — local Express + Vite without Electron.
- `npm run dev:server` — local Express only.

Preview and local modes use Vite at `http://localhost:5173`. The local backend API is `http://localhost:5000/api/v1` and health is `http://localhost:5000/api/v1/health`. Press Ctrl+C to stop either combined dev session; it stops only child processes started by that session.

### Building for Production
- Production builds (`npm run build`) read from `.env.production` and bake the live cloud API endpoint (`https://vhebroker.onrender.com/api/v1`) into the static bundle.

### Android project setup

- For Android development, run `npm run android:sync` from the repository root to build the shared React app into `dist-android/` and copy it into Capacitor, then run `npm run android:open` to open Android Studio. This is the supported bundled-asset workflow; no live-reload device networking is configured. Windows desktop development uses `npm run dev`.
- Capacitor 8.6.3 requires Node.js 22 or newer. Use JDK 21, Android Studio Otter 2025.2.1 or newer, Android SDK Platform 36 and SDK Build-Tools 35.0.0 or newer. The project includes the Gradle 8.14.3 wrapper and uses Android Gradle Plugin 8.13.0. Set the Android SDK location through Android Studio or `ANDROID_HOME`.
- The app sets a minimum of Android 8.0 (API 26) and targets API 36. TBMS requires Chrome-based WebView 90 or newer. Android 8 and 9 devices may need an updated Google Chrome installation.
- Android sends API requests to `https://vhebroker.onrender.com/api/v1` through Capacitor's native HTTPS client. The WebView's `https://localhost` origin serves bundled assets only. Browser preflights from that origin are still rejected by Render.
- Android stores the admin JWT encrypted at rest with Android Keystore and validates it with the server before restoring protected screens. The login screen accepts existing admin credentials. On network failure, retry when the connection or server recovers. Failed writes are never queued for replay.
- Android Settings reads backend and database health from `/api/v1/health` and shows the installed app version and build code. Back closes the open dialog, follows in-app history, or backgrounds TBMS at the dashboard. Enquiry drafts stay available while the signed-in app is still running, including while WhatsApp is open.
- Database backup and restore remain administrator operations through the existing `server/` scripts. Android does not expose database files, backup, restore, or Windows desktop updates.

### Android release APK

On Windows PowerShell, run these commands from the repository root.

```powershell
npm ci
.\android\release.ps1
```

The script tests the app, synchronizes Capacitor, builds the Android release variant, and signs and verifies the APK. Look for `dist-android-release/Veer-Hanuman-Express-v<version>.apk`. For an update, increase Android's `versionCode` in `android/app/build.gradle`, update `package.json` and its lockfile for the new release version, and keep the application ID and signing key.

The release keystore is stored under `%LOCALAPPDATA%\Veer Hanuman Express\AndroidSigning`, outside the repository. Keep two copies of `vhe-tbms-release.p12` on separate encrypted offline media, and store its password separately in a trusted password manager. The Windows credential file can be opened only from the original Windows user account on the original computer. On a replacement machine, restore the keystore and run the script without that credential file to enter the existing password at its private prompt. Verify the restored keystore's certificate fingerprint against the current release before distributing an update.

---

## Releasing a new version

1. **Make changes and test**: Ensure all unit/integration tests and local verification scripts pass before packaging.
2. **Bump version in package.json**: Increment the version field (e.g., `1.0.0` to `1.0.1`). Releases with identical versions are ignored by `electron-updater`.
3. **Set GH_TOKEN in the terminal session**: Set a GitHub Personal Access Token (with `repo` write permissions) in your current shell session only. **Never put GH_TOKEN in any file, config, or git commit.**
   - PowerShell:
     ```powershell
     $env:GH_TOKEN="your_personal_access_token_here"
     ```
   - Bash:
     ```bash
     export GH_TOKEN="your_personal_access_token_here"
     ```
4. **Publish Release**: Run:
   ```bash
   npm run release
   ```
   This compiles the React bundle, packages the Windows NSIS installer, and automatically uploads the installer executable (`.exe`), blockmap (`.blockmap`), and `latest.yml` metadata to the `just-ritesh-coder/vhebroker-releases` GitHub repository. Depending on repo configuration, this publishes as a draft release—open GitHub and click **Publish Release** if marked as draft.
5. **Auto-Update on Client Machines**: Installed desktop applications will automatically detect the new release on the next app launch (or during the periodic 4-hour background check), download the delta/installer silently in the background, and prompt the user to restart or install automatically when the app is closed.

### Key Deployment Notes
- **First Install**: The initial client setup is a one-time manual installation using the `.exe` installer. All subsequent updates are automatic.
- **Application ID (`appId`)**: Never modify `"appId": "com.jhaprojects.vhebroker"` in `package.json`. Changing the appId breaks registry persistence and prevents installed clients from identifying updates.
- **Windows SmartScreen**: Since executables are currently built without an EV code-signing certificate, Windows SmartScreen will display an "Unknown Publisher" prompt on initial run. Code signing can be configured when a hardware token or signing certificate is acquired.
