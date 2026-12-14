import { request } from './api';
import { createLoadRemarkRequest } from '../utils/loadRemarks.mjs';

function query(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  });
  const value = search.toString();
  return value ? `?${value}` : '';
}

export const loadService = {
  async stats() { const response = await request('/loads/stats'); return response.data; },
  async list(params = {}) { const response = await request(`/loads${query(params)}`); return response.data; },
  async getById(id) { const response = await request(`/loads/${id}`); return response.data; },
  async create(data) { const response = await request('/loads', { method: 'POST', body: JSON.stringify(data) }); return response.data; },
  async update(id, data) { const response = await request(`/loads/${id}`, { method: 'PATCH', body: JSON.stringify(data) }); return response.data; },
  async setStatus(id, status, data = {}) { const response = await request(`/loads/${id}/status`, { method: 'PATCH', body: JSON.stringify({ ...data, status }) }); return response.data; },
  async markDelivered(id, deliveryDate, deliveryTime) { const response = await request(`/loads/${id}/delivered`, { method: 'PATCH', body: JSON.stringify({ deliveryDate, deliveryTime }) }); return response.data; },
  async addRemark(id, text) { const { endpoint, options } = createLoadRemarkRequest(id, text); const response = await request(endpoint, options); return response.data; },
};
