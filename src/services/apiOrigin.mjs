export const ANDROID_PRODUCTION_API_BASE_URL = 'https://vhebroker.onrender.com/api/v1';

function validateApiBaseUrl(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} must be a valid HTTP(S) URL.`); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !url.pathname.replace(/\/$/, '').endsWith('/api/v1')) {
    throw new Error(`${label} must be an HTTP(S) API URL ending in /api/v1 without credentials, a query, or a fragment.`);
  }
  return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
}

export function resolveAndroidApiBaseUrl(env = {}) {
  const isAndroidDevelopment = env.VITE_ANDROID_BUILD_ENV === 'development' || env.MODE === 'android-development';
  if (isAndroidDevelopment) {
    const configured = validateApiBaseUrl(env.VITE_ANDROID_API_BASE_URL, 'VITE_ANDROID_API_BASE_URL');
    if (configured === ANDROID_PRODUCTION_API_BASE_URL) throw new Error('Android development builds must not target the production API.');
    return configured;
  }
  if (env.VITE_ANDROID_API_BASE_URL && env.VITE_ANDROID_API_BASE_URL !== ANDROID_PRODUCTION_API_BASE_URL) {
    throw new Error('Production Android API origin is fixed and cannot be overridden.');
  }
  return ANDROID_PRODUCTION_API_BASE_URL;
}
