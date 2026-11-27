import type { ProjectStatus } from '@sati/shared-types';
import { Badge } from '@/components/ui/badge';
import { STATUS_TONE, statusLabel } from '@/lib/status';

export function StatusBadge({ status }: { status: ProjectStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{statusLabel(status)}</Badge>;
}
