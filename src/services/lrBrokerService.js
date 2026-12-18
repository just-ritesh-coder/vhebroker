import { request } from './api';

export const lrBrokerService = {
  async list(params = {}) {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') search.set(key, value); });
    const query = search.toString();
    const response = await request(`/lr-brokers${query ? `?${query}` : ''}`);
    return response.data;
  },
};
