import { request } from './api';

/**
 * Vehicle API Service
 * Interacts with /api/v1/vehicles and broker vehicle endpoints
 */
export const vehicleService = {
  /**
   * List vehicles with server-side pagination, search, and filters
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
    const endpoint = `/vehicles${qs ? `?${qs}` : ''}`;
    const res = await request(endpoint);
    return res.data; // { vehicles, total, page, pages, limit }
  },

  /**
   * Get fleet breakdown statistics by vehicle type
   */
  async stats() {
    const res = await request('/vehicles/stats');
    return res.data; // { breakdown, totalVehicles }
  },

  /**
   * Get single vehicle by ID
   * @param {string} id - 24-character hex ObjectId
   */
  async getById(id) {
    const res = await request(`/vehicles/${id}`);
    return res.data;
  },

  /**
   * Create a new vehicle record
   * @param {Object} data
   */
  async create(data) {
    const res = await request('/vehicles', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.data;
  },

  /**
   * Update an existing vehicle record
   * @param {string} id
   * @param {Object} data
   */
  async update(id, data) {
    const res = await request(`/vehicles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    return res.data;
  },

  /**
   * Update exact total & available quantities
   * @param {string} id
   * @param {Object} quantities - { totalQuantity, availableQuantity } or { quantity, available_quantity }
   */
  async setQuantity(id, quantities) {
    const res = await request(`/vehicles/${id}/quantity`, {
      method: 'PATCH',
      body: JSON.stringify(quantities),
    });
    return res.data;
  },

  /**
   * Atomically book vehicle count
   * @param {string} id
   * @param {number} count
   */
  async book(id, count = 1) {
    const res = await request(`/vehicles/${id}/book`, {
      method: 'PATCH',
      body: JSON.stringify({ count }),
    });
    return res.data;
  },

  /**
   * Atomically release booked vehicle count back to available
   * @param {string} id
   * @param {number} count
   */
  async release(id, count = 1) {
    const res = await request(`/vehicles/${id}/release`, {
      method: 'PATCH',
      body: JSON.stringify({ count }),
    });
    return res.data;
  },

  /**
   * Toggle or set vehicle active status
   * @param {string} id
   * @param {boolean} [isActive]
   */
  async setActive(id, isActive) {
    const body = isActive !== undefined ? { isActive } : {};
    const res = await request(`/vehicles/${id}/active`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return res.data;
  },

  /**
   * Delete a vehicle record permanently
   * @param {string} id
   */
  async remove(id) {
    const res = await request(`/vehicles/${id}`, {
      method: 'DELETE',
    });
    return res.data || res;
  },

  /**
   * List vehicles belonging to a specific broker
   * @param {string} brokerId
   */
  async listByBroker(brokerId) {
    const res = await request(`/brokers/${brokerId}/vehicles`);
    return res.data;
  },
};

