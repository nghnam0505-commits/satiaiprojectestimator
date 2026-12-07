import type { Material } from '@/lib/types';
import { Badge } from '@/components/ui/badge';

export function PriceStatus({ m }: { m: Material }) {
  const q = m.latestQuote;
  if (!q) return <Badge tone="red">Chưa có giá</Badge>;
  if (q.validUntil && q.validUntil.slice(0, 10) < new Date().toISOString().slice(0, 10)) return <Badge tone="amber">Báo giá hết hạn</Badge>;
  return <Badge tone="green">Có giá</Badge>;
}
