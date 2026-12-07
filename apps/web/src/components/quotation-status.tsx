import { QUOTATION_STATUS } from '@sati/shared-types';
import type { QuotationStatus } from '@/lib/types';
import { Badge } from '@/components/ui/badge';

export function QuotationStatusBadge({ status, revisionNo }: { status: QuotationStatus; revisionNo?: number }) {
  const tone = status === 'ISSUED' ? 'green' : status === 'CANCELLED' ? 'red' : 'amber';
  return <Badge tone={tone}>{QUOTATION_STATUS[status]}{status === 'ISSUED' && revisionNo ? ` · L${revisionNo}` : ''}</Badge>;
}
