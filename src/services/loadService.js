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
  async markDelivered(id) { const response = await request(`/loads/${id}/delivered`, { method: 'PATCH', body: JSON.stringify({}) }); return response.data; },
  async delete(id) { return request(`/loads/${id}`, { method: 'DELETE' }); },
  async addRemark(id, text, requestId) { const { endpoint, options } = createLoadRemarkRequest(id, text, requestId); const response = await request(endpoint, options); return response.data; },
  async uploadPod(id, file) {
    const contentBase64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Unable to read selected file.')); reader.onload = () => resolve(String(reader.result || '').split(',')[1] || ''); reader.readAsDataURL(file); });
    const response = await request(`/loads/${id}/pods`, { method: 'POST', headers: { 'Content-Type': 'application/vnd.vhe.pod+json' }, body: JSON.stringify({ filename: file.name, contentType: file.type, contentBase64 }) });
    return response.data;
  },
  async getPodContent(id, podId) { const response = await request(`/loads/${id}/pods/${encodeURIComponent(podId)}/content`); return response.data; },
  async deletePod(id, podId) { const response = await request(`/loads/${id}/pods/${encodeURIComponent(podId)}`, { method: 'DELETE' }); return response; },
};
