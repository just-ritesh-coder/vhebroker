import { request } from './api';
import { buildRouteEnquirySearchParams } from '../utils/routeEnquiry.mjs';

export const routeService = {
  async findBrokers(from, to, options = {}) {
    const searchParams = buildRouteEnquirySearchParams(from, to, options);
    const res = await request(`/routes/enquiry?${searchParams}`);
    return res.data;
  },
};

