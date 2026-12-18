'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const { classifyNavigation, packagedAppUrl } = require('./navigationPolicy');

let mainWindow = null;

// ── Simple Safe Logger for Auto-Updater ────────────────────────────────────────
function logUpdater(message) {
  try {
    const logsDir = app.getPath('logs');
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    const logFile = path.join(logsDir, 'updater.log');
    // Ensure tokens or secrets are never logged
    const cleanMessage = String(message).replace(/ghp_[a-zA-Z0-9]+/g, '[REDACTED_TOKEN]');
    fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${cleanMessage}\n`);
  } catch (_) {
    // Non-blocking error logging
  }
}

// ── Window Creation ────────────────────────────────────────────────────────────
function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Veer Hanuman Express TBMS',
    icon: path.join(__dirname, '../build/icon.ico'),
    backgroundColor: '#0f172a',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setMenuBarVisibility(false);

  const appFilePath = path.resolve(__dirname, '../dist/index.html');
  const routeNavigation = (url) => classifyNavigation(url, { isPackaged: app.isPackaged, appFilePath });

  // Keep the privileged renderer on the local app while sending web links outside Electron.
  win.webContents.on('will-navigate', (event, url) => {
    const destination = routeNavigation(url);
    if (destination === 'app') return;
    event.preventDefault();
    if (destination === 'external') {
      shell.openExternal(url).catch((error) => logUpdater(`Could not open external link: ${error?.message || error}`));
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (routeNavigation(url) === 'external') {
      shell.openExternal(url).catch((error) => logUpdater(`Could not open external link: ${error?.message || error}`));
    }
    return { action: 'deny' };
  });

  if (!app.isPackaged && process.env.NODE_ENV === 'development') {
    // Dev mode: load Vite dev server
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    // Packaged / Production: load bundled files
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.once('ready-to-show', () => {
    win.show();
    win.maximize();
  });

  return win;
}

// ── Auto-Updater Setup (Only when app is packaged) ────────────────────────────
function setupAutoUpdater(win) {
  if (!app.isPackaged) {
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    logUpdater('Checking for updates...');
  });

  autoUpdater.on('update-available', (info) => {
    logUpdater(`Update available: version ${info?.version || 'unknown'}`);
  });

  autoUpdater.on('update-not-available', (info) => {
    logUpdater(`App is up to date: version ${info?.version || app.getVersion()}`);
  });

  autoUpdater.on('error', (err) => {
    // Log error safely without crashing or interrupting the user
    logUpdater(`Updater error: ${err?.message || err}`);
  });

  autoUpdater.on('update-downloaded', (info) => {
    logUpdater(`Update downloaded: version ${info?.version || 'new'}`);

    if (win && !win.isDestroyed()) {
      dialog
        .showMessageBox(win, {
          type: 'info',
          title: 'Update Ready',
          message: `A new version (${info?.version || 'update'}) of Veer Hanuman Express TBMS is ready.`,
          detail: 'Restart now to apply the update, or choose "Later" to update automatically when you close the app.',
          buttons: ['Restart now', 'Later'],
          defaultId: 0,
          cancelId: 1,
        })
        .then(({ response }) => {
          if (response === 0) {
            autoUpdater.quitAndInstall();
          }
        })
        .catch(() => {});
    }
  });

  // Initial update check after window displays
  setTimeout(() => {
    autoUpdater.checkForUpdatesAndNotify().catch((err) => {
      logUpdater(`Initial check error: ${err?.message}`);
    });
  }, 3000);

  // Periodic update check every 4 hours while running
  const FOUR_HOURS = 4 * 60 * 60 * 1000;
  setInterval(() => {
    autoUpdater.checkForUpdatesAndNotify().catch((err) => {
      logUpdater(`Periodic check error: ${err?.message}`);
    });
  }, FOUR_HOURS);
}

// ── IPC Handlers ───────────────────────────────────────────────────────────────
ipcMain.handle('app:getVersion', () => app.getVersion());
ipcMain.handle('quote:savePdf', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !event.sender.getURL().includes('#/vhe-q/create-quotation')) {
    throw new Error('Quotation PDF is available only from the quotation screen.');
  }
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Save Quotation PDF',
    defaultPath: 'VHE_Quotation.pdf',
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
  await fs.promises.writeFile(filePath, pdf);
  return { filePath };
});
ipcMain.handle('load:savePdf', async (event, { fileName, data } = {}) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !event.sender.getURL().includes('#/loads')) {
    throw new Error('Load PDF is available only from Load Management.');
  }
  if (typeof data !== 'string' || data.length > 12_000_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
    throw new Error('Invalid Load PDF data.');
  }
  const pdf = Buffer.from(data, 'base64');
  if (pdf.length < 5 || pdf.length > 8_000_000 || pdf.subarray(0, 5).toString() !== '%PDF-') {
    throw new Error('Invalid Load PDF data.');
  }
  const safeName = typeof fileName === 'string' && /^[A-Za-z0-9-]{1,140}\.pdf$/i.test(fileName) ? fileName : 'Load-Details.pdf';
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Save Load PDF', defaultPath: safeName,
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  await fs.promises.writeFile(filePath, pdf);
  return { filePath };
});

// ── App Lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  mainWindow = createWindow();
  setupAutoUpdater(mainWindow);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow = createWindow();
    setupAutoUpdater(mainWindow);
  }
});
