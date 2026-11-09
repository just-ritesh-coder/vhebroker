import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, TOKEN_KEY } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);

  // Validate existing token on mount
  useEffect(() => {
    async function initAuth() {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await api.getMe();
        if (res?.admin) {
          setAdmin(res.admin);
        } else {
          setAdmin(null);
        }
      } catch (err) {
        setAdmin(null);
      } finally {
        setLoading(false);
      }
    }

    initAuth();

    // Listen to global 401 unauthorized events
    const handleUnauthorized = () => {
      setAdmin(null);
    };

    window.addEventListener('tbms:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('tbms:unauthorized', handleUnauthorized);
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await api.login(email, password);
    if (res?.admin) {
      setAdmin(res.admin);
    }
    return res;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setAdmin(null);
  }, []);

  const value = {
    admin,
    loading,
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

