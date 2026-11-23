import { request } from './api';

export const routeService = {
  async findBrokers(from, to) {
    const searchParams = new URLSearchParams({ from, to });
    const res = await request(`/routes/enquiry?${searchParams}`);
    return res.data;
  },
};

