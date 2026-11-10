# Veer Hanuman Express TBMS (Transport Broker Management System)

Desktop control platform for Veer Hanuman Express transport and broker operations.

---

## Development & Local Execution

### Running Against Local Backend
1. Start local MongoDB & backend server:
   ```bash
   cd server
   npm run dev
   ```
   (Listens on `http://localhost:5000/api/v1`)
2. In the project root, start Vite & Electron:
   ```bash
   npm run electron:dev
   ```
   *Note: In development mode, Vite defaults `VITE_API_BASE_URL` to `http://localhost:5000/api/v1`.*

### Building for Production
- Production builds (`npm run build`) read from `.env.production` and bake the live cloud API endpoint (`https://vhebroker.onrender.com/api/v1`) into the static bundle.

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
