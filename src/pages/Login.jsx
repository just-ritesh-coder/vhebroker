import React, { useState, useEffect } from 'react';
import { Lock, Eye, EyeOff, AlertCircle, Loader2, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getDesktopVersion, isAndroid } from '../services/platform.mjs';
import { session } from '../services/session.mjs';
import useOnline from '../hooks/useOnline';
import { version } from '../../package.json';

export default function Login() {
  const { login, biometricLogin, sessionNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [accountType, setAccountType] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [waitingForServer, setWaitingForServer] = useState(false);
  const online = useOnline();
  const [appVersion, setAppVersion] = useState(version);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);

  useEffect(() => {
    getDesktopVersion().then((v) => { if (v) setAppVersion(v); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAndroid) return undefined;
    let active = true;
    Promise.all([session.biometricStatus(), session.biometricEnabled()]).then(([status, enabled]) => {
      if (active) { setBiometricAvailable(Boolean(status?.available)); setBiometricEnabled(Boolean(enabled)); }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isAndroid || !submitting) return;
    const timer = window.setTimeout(() => setWaitingForServer(true), 4000);
    return () => window.clearTimeout(timer);
  }, [submitting]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setWaitingForServer(false);

    if (!email.trim() || !password) {
      setErrorMessage('Please enter your username or email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(email, password, accountType);
    } catch (err) {
      if (err.status === 429) {
        setErrorMessage('Too many failed attempts. Please wait 15 minutes and try again.');
      } else if (err.status === 401) {
        setErrorMessage('Invalid username/email or password. Please check your credentials.');
      } else if (err.message && err.message.includes('unreachable')) {
        setErrorMessage(isAndroid
          ? 'Cannot connect to the cloud server. Check your connection and try again.'
          : 'Cannot connect to the backend server. Check your connection and try again.');
      } else {
        setErrorMessage(err.message || 'An unexpected error occurred. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBiometricLogin = async () => {
    setErrorMessage('');
    setBiometricBusy(true);
    try {
      await biometricLogin();
    } catch (err) {
      setErrorMessage(err.message || 'Biometric login was not completed.');
    } finally {
      setBiometricBusy(false);
    }
  };

  return (
    <div className="login-screen min-h-screen bg-slate-900 flex flex-col justify-center items-center px-4 py-12 select-none">
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-gradient-to-b from-navy-950 via-slate-900 to-slate-950 pointer-events-none" />

      <div className="relative w-full max-w-md z-10">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className="mx-auto mb-4 flex h-[76px] w-[76px] items-center justify-center overflow-hidden rounded-[22px] bg-white p-1.5 shadow-xl shadow-black/20 ring-4 ring-white/10">
            <img src="./icon.png" alt="Veer Hanuman Express" className="h-full w-full rounded-[17px] object-cover object-[50%_38%]" />
          </div>
          <h1 className="text-[26px] font-bold leading-tight tracking-tight text-white">Veer Hanuman Express</h1>
          <p className="text-xs uppercase tracking-widest text-navy-400 font-semibold mt-1">
            Transport Broker Management System
          </p>
          <div className="mt-3 inline-flex rounded-full border border-white/10 bg-white/5 px-3 py-1">
            <span className="text-xs text-slate-300 font-medium">{accountType === 'admin' ? 'Admin Portal' : 'Employee Portal'}</span>
          </div>
        </div>

        {/* Card */}
        <div className="login-card bg-white rounded-2xl shadow-2xl p-8 border border-slate-100">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-slate-900">Sign in to your account</h2>
            <p className="text-xs text-slate-500 mt-1">Sign in to the secure BMS account portal.</p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 mb-5" aria-label="Account type">
            <button type="button" onClick={() => setAccountType('admin')} className={`rounded-lg px-3 py-2 text-xs font-semibold ${accountType === 'admin' ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500'}`}>Admin</button>
            <button type="button" onClick={() => setAccountType('employee')} className={`rounded-lg px-3 py-2 text-xs font-semibold ${accountType === 'employee' ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500'}`}>Employee</button>
          </div>

          {isAndroid && !online && (
            <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              You’re offline. Reconnect to sign in.
            </p>
          )}

          {/* Error Alert Banner */}
          {(errorMessage || sessionNotice) && (
            <div role="alert" className="mb-5 flex items-start gap-3 p-3.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" />
              <div className="flex-1 leading-relaxed">{errorMessage || sessionNotice}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email Field */}
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                {accountType === 'admin' ? 'Username or Email' : 'Employee User ID or Email'}
              </label>
              <div className="relative">
                <UserRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  id="login-email"
                  required
                  autoFocus={!isAndroid}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint={isAndroid ? 'next' : undefined}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={accountType === 'admin' ? 'username or admin@veerhanuman.com' : 'employee username or email'}
                  className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-600 focus:bg-white transition-all"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="login-password"
                  required
                  autoComplete="current-password"
                  enterKeyHint={isAndroid ? 'go' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-navy-600 focus:bg-white transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="password-toggle absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded transition-colors"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting || (isAndroid && !online)}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-navy-600 hover:bg-navy-700 text-white font-semibold text-sm rounded-xl shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying credentials...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>
              {submitting && waitingForServer && (
                <p role="status" className="mt-2 text-sm text-slate-600">
                  The cloud server may be waking up. Keep this screen open.
                </p>
              )}
            </div>
            {isAndroid && biometricAvailable && biometricEnabled && (
              <button
                type="button"
                onClick={handleBiometricLogin}
                disabled={biometricBusy || submitting}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-navy-300 text-navy-800 font-semibold text-sm rounded-xl hover:bg-navy-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {biometricBusy ? 'Verifying biometric...' : 'Login with fingerprint / face'}
              </button>
            )}
          </form>
        </div>

        {/* Footer info */}
        <p className="text-center text-xs text-slate-500 mt-6">
          Veer Hanuman Express TBMS v{appVersion} &bull; {isAndroid ? 'Android' : 'Desktop Control Platform'}
        </p>
      </div>
    </div>
  );
}

