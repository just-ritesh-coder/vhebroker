import { request } from './api';

export const routeService = {
  async findBrokers(from, to, options = {}) {
    const searchParams = new URLSearchParams({ from, to });
    if (options.vehicleType) searchParams.set('vehicleType', options.vehicleType);
    if (options.minCapacity) searchParams.set('minCapacity', options.minCapacity);
    const res = await request(`/routes/enquiry?${searchParams}`);
    return res.data;
  },
};

