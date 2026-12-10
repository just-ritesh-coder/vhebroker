import React from 'react';
import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import Modal from './Modal';
import { PrimaryButton, SecondaryButton } from './Buttons';
import {
  isAndroid, checkAndroidUpdate, watchAndroidUpdateProgress, watchAndroidApp,
  getAndroidUpdaterVersion,
  downloadAndroidUpdate, cancelAndroidUpdate, canInstallAndroidPackages,
  openAndroidInstallSettings, installAndroidUpdate,
} from '../services/platform.mjs';

export default function AndroidUpdateManager() {
  const [update, setUpdate] = React.useState(null);
  const [checking, setChecking] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [downloadedPath, setDownloadedPath] = React.useState(null);
  const [permissionRequired, setPermissionRequired] = React.useState(false);
  const [error, setError] = React.useState('');
  const [installed, setInstalled] = React.useState(null);
  const mounted = React.useRef(true);
  const checkingRef = React.useRef(false);
  const downloadedPathRef = React.useRef(null);

  const installDownloaded = React.useCallback(async (path) => {
    try {
      if (!await canInstallAndroidPackages()) { setPermissionRequired(true); return; }
      await installAndroidUpdate(path);
    } catch (reason) { setError(reason?.message || 'Could not open the Android installer.'); }
  }, []);

  const check = React.useCallback(async (manual = false) => {
    if (!isAndroid || checkingRef.current) return;
    checkingRef.current = true; setChecking(true); setError('');
    try {
      const result = await checkAndroidUpdate();
      if (mounted.current && result?.installedVersionCode) setInstalled({ versionName: result.installedVersionName, versionCode: result.installedVersionCode });
      if (mounted.current && result?.available) setUpdate(result);
    } catch (reason) {
      if (mounted.current && manual) {
        const message = String(reason?.message || '').replace(/https?:\/\/\S+/gi, '').trim();
        setError(message || 'Update information is temporarily unavailable.');
      }
    }
    finally { checkingRef.current = false; if (mounted.current) setChecking(false); }
  }, []);

  React.useEffect(() => {
    mounted.current = true;
    if (!isAndroid) return () => { mounted.current = false; };
    void getAndroidUpdaterVersion().then((version) => { if (mounted.current) setInstalled(version); }).catch(() => {});
    const timer = setTimeout(() => void check(), 1000);
    const manual = () => void check(true);
    window.addEventListener('tbms:check-update', manual);
    const stopResume = watchAndroidApp('resume', () => downloadedPathRef.current ? void installDownloaded(downloadedPathRef.current) : void check(false));
    const stopProgress = watchAndroidUpdateProgress(({ received = 0, total = 0 }) => {
      if (total > 0) setProgress(Math.min(100, Math.round((received / total) * 100)));
    });
    return () => { mounted.current = false; clearTimeout(timer); window.removeEventListener('tbms:check-update', manual); stopResume?.(); stopProgress?.(); };
  }, [check, installDownloaded]);

  async function startDownload() {
    if (!update || downloading) return;
    setDownloading(true); setProgress(0); setError('');
    try {
      const result = await downloadAndroidUpdate(update);
      setDownloadedPath(result.path);
      downloadedPathRef.current = result.path;
      await installDownloaded(result.path);
    } catch (reason) { setError(reason?.message || 'Update download failed.'); }
    finally { if (mounted.current) setDownloading(false); }
  }

  async function cancel() {
    await cancelAndroidUpdate(); setDownloading(false); setProgress(0);
  }

  if (!isAndroid || (!update && !checking && !error && !permissionRequired)) return null;
  return (
    <Modal isOpen title="Android update" onClose={() => !update?.mandatory && setUpdate(null)} size="md">
      <div className="mobile-pad p-6 space-y-4">
        <div className="flex items-start gap-3"><div className="w-10 h-10 rounded-xl bg-navy-50 text-navy-700 flex items-center justify-center shrink-0"><Download className="w-5 h-5" /></div><div><h2 className="font-semibold text-slate-800">{update ? `Version ${update.versionName} is available` : error ? 'Unable to check for updates' : 'Checking for updates'}</h2><p className="text-xs text-slate-500 mt-1">Installed version: {installed?.versionName || 'Unknown'}{installed?.versionCode ? ` (build ${installed.versionCode})` : ''}</p></div></div>
        {update?.releaseNotes && <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700 whitespace-pre-wrap">{update.releaseNotes}</div>}
        {update?.mandatory && <p className="text-xs font-semibold text-amber-700">This update is required to continue.</p>}
        {downloading && <div aria-live="polite"><div className="flex justify-between text-xs text-slate-600 mb-1"><span>Downloading update…</span><span>{progress}%</span></div><div className="h-2 rounded-full bg-slate-200 overflow-hidden"><div className="h-full bg-navy-600 transition-all" style={{ width: `${progress}%` }} /></div></div>}
        {permissionRequired && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><ShieldCheck className="w-4 h-4 inline mr-1" />Allow this app to install unknown apps, then return to continue.</div>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
      <div className="modal-actions flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
        {downloading ? <SecondaryButton onClick={cancel}>Cancel download</SecondaryButton> : permissionRequired ? <><SecondaryButton onClick={() => setPermissionRequired(false)}>Later</SecondaryButton><PrimaryButton onClick={async () => { await openAndroidInstallSettings(); setPermissionRequired(false); }}>Allow installation</PrimaryButton></> : update ? <>{!update.mandatory && <SecondaryButton onClick={() => setUpdate(null)}>Later</SecondaryButton>}<PrimaryButton onClick={startDownload}><Download className="w-4 h-4" /> Update Now</PrimaryButton></> : <SecondaryButton onClick={check} disabled={checking}><RefreshCw className="w-4 h-4" /> Retry</SecondaryButton>}
      </div>
    </Modal>
  );
}
