import { request } from './api';

export const partyService = {
  async stats() {
    const response = await request('/parties/stats/summary');
    return response.data;
  },
  async list(params = {}) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') searchParams.set(key, value);
    });
    const query = searchParams.toString();
    const response = await request(`/parties${query ? `?${query}` : ''}`);
    return response.data;
  },
  async checkDuplicate(data) {
    const response = await request('/parties/check-duplicate', { method: 'POST', body: JSON.stringify(data) });
    return response.data;
  },
  async getById(id) {
    const response = await request(`/parties/${id}`);
    return response.data;
  },
  async create(data) {
    const response = await request('/parties', { method: 'POST', body: JSON.stringify(data) });
    return response.data;
  },
  async update(id, data) {
    const response = await request(`/parties/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    return response.data;
  },
  async permanentlyDelete(id, { force = false } = {}) {
    const response = await request(`/parties/${id}/permanent${force ? '?force=true' : ''}`, { method: 'DELETE' });
    return response.data;
  },
  async setStatus(id, status) {
    const response = await request(`/parties/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    return response.data;
  },
  async updateAutomation(id, action, config = {}) {
    const response = await request(`/parties/${id}/proposal-automation`, {
      method: 'PATCH',
      body: JSON.stringify({ action, config }),
    });
    return response.data;
  },
  async emailLogs(id, params = {}) {
    const searchParams = new URLSearchParams(params);
    const query = searchParams.toString();
    const response = await request(`/parties/${id}/email-logs${query ? `?${query}` : ''}`);
    return response.data;
  },
  async sendNow(id, emailFormat) {
    const response = await request(`/parties/${id}/send-now`, { method: 'POST', body: JSON.stringify({ emailFormat }) });
    return response.data;
  },
};
