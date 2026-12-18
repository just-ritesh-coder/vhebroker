import { request } from './api';

export const lrPartyService = {
  async list(params = {}) {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') search.set(key, value); });
    const query = search.toString();
    const response = await request(`/lr-parties${query ? `?${query}` : ''}`);
    return response.data;
  },
};
