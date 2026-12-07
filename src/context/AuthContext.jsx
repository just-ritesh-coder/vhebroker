import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { isAndroid, watchAndroidApp } from '../services/platform.mjs';
import { tokenExpiry } from '../services/session.mjs';
import { watchOnline } from '../services/network.mjs';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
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
        if (active) setAdmin(res?.admin || null);
      } catch (err) {
        if (!active) return;
        setAdmin(null);
        if (isAndroid && err.status !== 401) setRestoreError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    const handleUnauthorized = () => {
      setAdmin(null);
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
    if (!isAndroid || !admin) return;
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
        else setAdmin(null);
      } catch {
        if (!active || current !== revision) return;
        setSessionNotice('Secure session storage is unavailable. Sign in again to continue.');
        setAdmin(null);
      }
    }
    const stopPauseListener = watchAndroidApp('pause', stopExpiry);
    const stopResumeListener = watchAndroidApp('resume', scheduleExpiry);
    void scheduleExpiry();
    return () => {
      active = false;
      stopExpiry();
      stopPauseListener();
      stopResumeListener();
    };
  }, [admin]);

  const login = useCallback(async (email, password) => {
    const res = await api.login(email, password);
    if (res?.admin) {
      setSessionNotice('');
      setAdmin(res.admin);
    }
    return res;
  }, []);

  const logout = useCallback(async () => {
    if (!isAndroid) {
      await api.logout();
      setAdmin(null);
      return;
    }
    setSessionNotice('');
    try {
      await api.logout();
    } catch {
      setSessionNotice('The secure session could not be cleared. Restart the app and try again.');
    } finally {
      setRestoreError('');
      setAdmin(null);
    }
  }, []);

  const value = {
    admin,
    loading,
    restoreError,
    retryRestore,
    sessionNotice,
    login,
    logout,
    isAuthenticated: Boolean(admin),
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

