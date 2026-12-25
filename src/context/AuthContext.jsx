import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { isAndroid, watchAndroidApp } from '../services/platform.mjs';
import { session, tokenExpiry } from '../services/session.mjs';
import { watchOnline } from '../services/network.mjs';
import { normalizeSectionPermissions } from '../utils/sectionPermissions.mjs';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [restoreError, setRestoreError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const retryRestore = useCallback(() => {
    setRestoreError('');
    setLoading(true);
    setRestoreAttempt(attempt => attempt + 1);
  }, []);

  // Validate existing token on mount
  useEffect(() => {
    let active = true;
    async function initAuth() {
      try {
        const token = await api.getToken();
        if (!token || !active) return;
        const res = await api.getMe();
        if (active) setUser(res?.user || (res?.admin ? { ...res.admin, accountType: 'admin' } : null));
      } catch (err) {
        if (!active) return;
        setUser(null);
        if (isAndroid && err.status !== 401) setRestoreError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    const handleUnauthorized = () => {
      setUser(null);
      setRestoreError('');
      if (isAndroid) setSessionNotice('Your session ended. Sign in again to continue.');
    };

    window.addEventListener('tbms:unauthorized', handleUnauthorized);
    initAuth();
    return () => {
      active = false;
      window.removeEventListener('tbms:unauthorized', handleUnauthorized);
    };
  }, [restoreAttempt]);

  useEffect(() => {
    if (!isAndroid || !restoreError) return;
    return watchOnline(connected => {
      if (connected) retryRestore();
    });
  }, [restoreError, retryRestore]);

  useEffect(() => {
    if (!isAndroid || !user) return;
    let active = true;
    let timer;
    let revision = 0;
    function stopExpiry() {
      revision += 1;
      window.clearTimeout(timer);
    }
    async function scheduleExpiry() {
      stopExpiry();
      const current = revision;
      try {
        const token = await api.getToken();
        if (!active || current !== revision) return;
        if (token) timer = window.setTimeout(scheduleExpiry, Math.max(0, Math.min(tokenExpiry(token) - Date.now(), 2 ** 31 - 1)));
        else setUser(null);
      } catch {
        if (!active || current !== revision) return;
        setSessionNotice('Secure session storage is unavailable. Sign in again to continue.');
        setUser(null);
      }
    }
    const stopPauseListener = watchAndroidApp('pause', () => { session.lock(); stopExpiry(); });
    const stopResumeListener = watchAndroidApp('resume', scheduleExpiry);
    void scheduleExpiry();
    return () => {
      active = false;
      stopExpiry();
      stopPauseListener();
      stopResumeListener();
    };
  }, [user]);

  // Refresh server-owned permissions when an Employee returns to the app so a
  // revoked Broker Management grant is reflected in the controls promptly.
  useEffect(() => {
    if (!user) return;
    let active = true;
    const refreshPermissions = async () => {
      try {
        const response = await api.getMe();
        if (active) setUser(response?.user || (response?.admin ? { ...response.admin, accountType: 'admin' } : null));
      } catch {
        // Normal request authorization remains server-enforced if refresh is offline.
      }
    };
    window.addEventListener('focus', refreshPermissions);
    const stopResume = isAndroid ? watchAndroidApp('resume', refreshPermissions) : () => {};
    return () => {
      active = false;
      window.removeEventListener('focus', refreshPermissions);
      stopResume();
    };
  }, [user?.accountType]);

  const login = useCallback(async (identifier, password, accountType = 'admin') => {
    const res = await api.login(identifier, password, accountType);
    if (res?.user || res?.admin) {
      setSessionNotice('');
      setUser(res.user || { ...res.admin, accountType: 'admin' });
    }
    return res;
  }, []);

  const biometricLogin = useCallback(async () => {
    if (!isAndroid) throw new Error('Biometric login is available only on Android.');
    const token = await api.getToken();
    if (!token) throw new Error('Biometric login was cancelled or is unavailable.');
    const res = await api.getMe();
    setSessionNotice('');
    setUser(res?.user || (res?.admin ? { ...res.admin, accountType: 'admin' } : null));
    return res;
  }, []);

  const logout = useCallback(async () => {
    if (!isAndroid) {
      await api.logout();
      setUser(null);
      return;
    }
    setSessionNotice('');
    // Remove authenticated UI access immediately. SecureSession.logout keeps
    // an enabled biometric record protected, but must never block the visible
    // sign-out transition if the native bridge is slow or unavailable.
    session.lock();
    setUser(null);
    try {
      await Promise.race([
        api.logout(),
        new Promise(resolve => window.setTimeout(resolve, 1500)),
      ]);
    } catch {
      setSessionNotice('The secure session could not be cleared. Restart the app and try again.');
    } finally {
      setRestoreError('');
      setUser(null);
    }
  }, []);

  const updateAdminProfile = useCallback((updates) => {
    setUser(current => current?.accountType === 'admin' ? { ...current, ...updates } : current);
  }, []);

  const value = {
    user,
    admin: user?.accountType === 'admin' ? user : null,
    loading,
    restoreError,
    retryRestore,
    sessionNotice,
    login,
    biometricLogin,
    logout,
    updateAdminProfile,
    isAuthenticated: Boolean(user),
    accountType: user?.accountType || null,
    sectionPermissions: normalizeSectionPermissions(user?.sectionPermissions),
    // Section permissions are write permissions. Employees can read all normal
    // sections; the selected keys determine which section mutations are allowed.
    hasSectionAccess: (key) => user?.accountType === 'admin' || Boolean(user?.accountType === 'employee'),
    hasSectionWriteAccess: (key) => user?.accountType === 'admin' || normalizeSectionPermissions(user?.sectionPermissions).includes(key),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

