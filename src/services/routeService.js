import { request } from './api';

/**
 * Route Matching & Search Service
 * Interacts with /api/v1/routes endpoints
 */
export const routeService = {
  /**
   * Search available fleet matching broker corridors and requirements
   * @param {Object} params
   * @returns {Promise<{ results: Array, totalMatched: number, criteria: Object }>}
   */
  async search(params = {}) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '' && val !== 'All') {
        searchParams.append(key, val);
      }
    });
    const qs = searchParams.toString();
    const endpoint = `/routes/search${qs ? `?${qs}` : ''}`;
    const res = await request(endpoint);
    return res.data;
  },
};

