import { CapacitorHttp } from '@capacitor/core';
import { isAndroid } from './platform.mjs';
import { session, tokenExpiry } from './session.mjs';
import { getOnline } from './network.mjs';
import { shouldInvalidateSession } from '../utils/authResponse.mjs';
import { resolveAndroidApiBaseUrl } from './apiOrigin.mjs';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:5000/api/v1' : '');
const ANDROID_API = new URL(resolveAndroidApiBaseUrl(import.meta.env));
const pendingReads = new Map();

async function invalidate(token) {
  if (await session.clear(token)) window.dispatchEvent(new Event('tbms:unauthorized'));
}

async function getToken() {
  const token = await session.read();
  if (isAndroid && token && tokenExpiry(token) <= Date.now()) {
    await invalidate(token);
    return null;
  }
  return token;
}

async function androidRequest(endpoint, options, headers) {
  if (!await getOnline()) throw new Error('You’re offline. Reconnect to the internet and try again.');
  const url = new URL(ANDROID_API + endpoint);
  if (url.origin !== ANDROID_API.origin || !url.pathname.startsWith('/api/v1/')) {
    throw new Error('Invalid API endpoint.');
  }

  try {
    const response = await CapacitorHttp.request({
      url: url.href,
      method: options.method || 'GET',
      headers,
      data: options.body,
      connectTimeout: 10000,
      readTimeout: 25000,
      disableRedirects: true,
      responseType: 'text',
    });
    return { status: response.status, data: response.data };
  } catch (error) {
    if (!await getOnline()) throw new Error('You’re offline. Reconnect to the internet and try again.');
    if (error.code === 'SocketTimeoutException') {
      throw new Error('The server is taking longer than expected. It may be waking up. Try again shortly.');
    }
    throw new Error('Cannot reach the cloud server. Check your connection and try again.');
  }
}

async function browserRequest(endpoint, options, headers) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeout || 25000);
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
    return { status: response.status, data: await response.json().catch(() => ({})) };
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Server request timed out. If the cloud server is waking up, please retry.');
    }
    throw new Error('Server unreachable. Please check if backend is running.');
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Universal API request wrapper
 */
export async function request(endpoint, options = {}) {
  const publicRequest = endpoint === '/health' || (isAndroid && endpoint === '/auth/login');
  const token = publicRequest ? null : await getToken();

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const transport = isAndroid ? androidRequest : browserRequest;
  const bareRead = Object.keys(options).length === 0;
  const writing = Boolean(options.method && !['GET', 'HEAD'].includes(options.method));
  // A refresh after a write must not join an older read.
  const existing = bareRead ? pendingReads.get(endpoint) : null;
  let response;
  if (existing && existing.token === token) {
    response = await existing.promise;
  } else {
    if (writing) pendingReads.clear();
    const promise = transport(endpoint, options, headers);
    if (bareRead) pendingReads.set(endpoint, { token, promise });
    try {
      response = await promise;
    } finally {
      if (writing) pendingReads.clear();
      else if (pendingReads.get(endpoint)?.promise === promise) pendingReads.delete(endpoint);
    }
  }
  const { status, data } = response;
  if (status < 200 || status >= 300) {
    if (shouldInvalidateSession(status, data) && (!isAndroid || token)) await invalidate(token);

    const unavailable = isAndroid && status >= 500;
    const error = new Error(unavailable
      ? 'The cloud server is temporarily unavailable. It may be waking up. Try again shortly.'
      : data?.error?.message || data?.message || `Request failed with status ${status}`);
    error.status = status;
    if (!unavailable) error.data = data;
    throw error;
  }

  if (isAndroid && (!data || typeof data !== 'object')) {
    throw new Error('The cloud server did not return a valid response. Try again shortly.');
  }
  return data;
}

export const api = {
  // Auth endpoints
  async login(identifier, password, accountType = 'admin') {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, email: identifier, password, accountType }),
    });
    if (isAndroid && (!res.user && !res.admin || typeof res.token !== 'string' || tokenExpiry(res.token) <= Date.now())) {
      throw new Error('The cloud server did not return a valid session. Try again.');
    }
    if (res.token) await session.write(res.token);
    return res;
  },

  async getMe() {
    return await request('/auth/me');
  },

  async updateAdminCredentials(credentials) {
    return await request('/auth/admin-credentials', {
      method: 'PATCH',
      body: JSON.stringify(credentials),
    });
  },

  async logout() {
    if (isAndroid) {
      await session.logout();
      pendingReads.clear();
      return;
    }
    try {
      await request('/auth/logout', { method: 'POST' });
    } catch (_) {
      // Ignore network errors on logout
    } finally {
      await session.clear();
    }
  },

  getToken,
};

