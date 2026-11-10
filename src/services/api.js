const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const TOKEN_KEY = 'tbms_auth_token';

/**
 * Universal API request wrapper
 */
export async function request(endpoint, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const timeoutMs = options.timeout || 25000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
  } catch (netErr) {
    if (netErr.name === 'AbortError') {
      throw new Error('Server request timed out. If the cloud server is waking up, please retry.');
    }
    throw new Error('Server unreachable. Please check if backend is running.');
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    // 401 Unauthorized: clear invalid/expired token and trigger re-auth
    if (response.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new CustomEvent('tbms:unauthorized'));
    }

    const error = new Error(
      data?.error?.message || data?.message || `Request failed with status ${response.status}`
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  // Auth endpoints
  async login(email, password) {
    const res = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (res.token) {
      localStorage.setItem(TOKEN_KEY, res.token);
    }
    return res;
  },

  async getMe() {
    return await request('/auth/me', {
      method: 'GET',
    });
  },

  async logout() {
    try {
      await request('/auth/logout', { method: 'POST' });
    } catch (_) {
      // Ignore network errors on logout
    } finally {
      localStorage.removeItem(TOKEN_KEY);
    }
  },

  getToken() {
    return localStorage.getItem(TOKEN_KEY);
  },
};

