import { request } from './api';

export const employeeService = {
  async list(params = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')).toString();
    const response = await request(`/employees${query ? `?${query}` : ''}`);
    return response.data;
  },
  async get(id) { return (await request(`/employees/${id}`)).data; },
  async getPermissions(id) { return (await request(`/employees/${id}/permissions`)).data; },
  async updatePermissions(id, sectionPermissions) { return (await request(`/employees/${id}/permissions`, { method: 'PUT', body: JSON.stringify({ sectionPermissions }) })).data; },
  async create(data) { return (await request('/employees', { method: 'POST', body: JSON.stringify(data) })).data; },
  async update(id, data) { return (await request(`/employees/${id}`, { method: 'PUT', body: JSON.stringify(data) })).data; },
  async setStatus(id, status) { return (await request(`/employees/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })).data; },
  async resetPassword(id, password) { return (await request(`/employees/${id}/password`, { method: 'PATCH', body: JSON.stringify({ password }) })).data; },
};
