import { request } from './api';

export const adminService = {
  async list(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')).toString();
    return (await request(`/admins${query ? `?${query}` : ''}`)).data;
  },
  async create(data) { return (await request('/admins', { method: 'POST', body: JSON.stringify(data) })).data; },
  async update(id, data) { return (await request(`/admins/${id}`, { method: 'PUT', body: JSON.stringify(data) })).data; },
  async setStatus(id, isActive) { return (await request(`/admins/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) })).data; },
  async resetPassword(id, password) { return (await request(`/admins/${id}/password`, { method: 'PATCH', body: JSON.stringify({ password }) })).data; },
};
