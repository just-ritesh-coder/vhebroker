import { request } from '../services/api';

// Keep the existing VHE-Q screens' request shape while using the BMS session and transport.
export const getApiUrl = async () => '';

const endpoint = (url) => {
  if (typeof url !== 'string' || !url.startsWith('/api/')) throw new Error('Invalid quotation API path.');
  return `/vhe-q${url.slice(4)}`;
};

const send = async (url, method = 'GET', data) => ({
  data: await request(endpoint(url), method === 'GET' ? {} : { method, body: JSON.stringify(data) }),
});

export default {
  get: (url) => send(url),
  post: (url, data) => send(url, 'POST', data),
  put: (url, data) => send(url, 'PUT', data),
  delete: (url) => send(url, 'DELETE'),
};
