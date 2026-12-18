import { request } from './api';

/**
 * Broker API service
 * Interacts with /api/v1/brokers endpoints
 */
export const brokerService = {
  /**
   * List brokers with server-side pagination, search, and filters
   * @param {Object} params
   */
  async list(params = {}) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'All') {
        searchParams.append(key, val);
      }
    });
    const qs = searchParams.toString();
    const endpoint = `/brokers${qs ? `?${qs}` : ''}`;
    const res = await request(endpoint);
    return res.data; // { brokers, total, page, pages, limit }
  },

  /**
   * Get overview statistics for dashboard cards
   */
  async stats() {
    const res = await request('/brokers/stats');
    return res.data; // { totalBrokers, activeBrokers, availableVehicles, activeRoutesCount }
  },

  /**
   * Get distinct route count across active brokers
   */
  async routeStats() {
    const res = await request('/brokers/route-stats');
    return res.data; // { activeRoutesCount }
  },

  /**
   * Get full 360 broker profile (broker + linked vehicles + computed summary)
   * @param {string} id - 24-character hex ObjectId
   */
  async getById(id) {
    const res = await request(`/brokers/${id}`);
    return res.data; // { broker, vehicles, summary }
  },

  /**
   * Create a new broker
   * @param {Object} data
   */
  async create(data) {
    const res = await request('/brokers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.data;
  },

  /**
   * Update an existing broker
   * @param {string} id
   * @param {Object} data
   */
  async update(id, data) {
    const res = await request(`/brokers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.data;
  },

  /**
   * Activate or deactivate broker
   * @param {string} id
   * @param {string} status - 'active' or 'inactive'
   */
  async setStatus(id, status) {
    const res = await request(`/brokers/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return res.data;
  },

  /**
   * Soft delete (archive) broker
   * @param {string} id
   */
  async archive(id) {
    const res = await request(`/brokers/${id}`, {
      method: 'DELETE',
    });
    return res.data;
  },

  /** Permanently delete a broker; force explicitly opts into approved Vehicle cleanup. */
  async permanentlyDelete(id, { force = false } = {}) {
    const res = await request(`/brokers/${id}/permanent${force ? '?force=true' : ''}`, { method: 'DELETE' });
    return res.data;
  },

  /**
   * Restore broker from archive
   * @param {string} id
   */
  async restore(id) {
    const res = await request(`/brokers/${id}/restore`, {
      method: 'POST',
    });
    return res.data;
  },

  /**
   * Convenience route: list vehicles of a specific broker
   * @param {string} id
   */
  async listByBroker(id) {
    const res = await request(`/brokers/${id}/vehicles`);
    return res.data; // { vehicles, total }
  },
};

