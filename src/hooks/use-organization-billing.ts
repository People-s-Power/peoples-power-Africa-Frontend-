import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { SERVER_URL } from '@/utils/constants';

export function useOrganizationBilling(orgId?: string) {
  const query = useQuery({
    queryKey: ['organization-billing', orgId],
    enabled: !!orgId,
    queryFn: async () => (await axios.get(`${SERVER_URL}/api/v5/organization/get-availability`, { params: { orgId } })).data,
  });
  return { currency: String(query.data?.billingCurrency || 'USD'), country: String(query.data?.billingCountry || ''), loading: query.isLoading, resolved: !!query.data?.billingCurrency };
}
