'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { TAX_KINDS } from '@sati/shared-types';
import { api } from '@/lib/api';
import { percentToRate, rateToPercent } from '@/lib/format';
import type { TaxRate } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { Table, Td, Th } from '@/components/ui/table';
import { Empty, ErrorBox, Loading } from '@/components/ui/states';
import { useTaxRates } from '@/components/estimate-panels';

/** Danh mục thuế suất VAT – không có thuế suất nào được tạo sẵn; người dùng khai báo theo quy định hiện hành. */
export function TaxRatesCard() {
  const q = useTaxRates();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<TaxRate | 'new' | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>Thuế suất VAT</CardTitle><Button size="sm" variant="outline" onClick={() => setEdit('new')}>+ Thêm thuế suất</Button></CardHeader>
      {q.isLoading && <Loading />}
      {q.error && <ErrorBox error={q.error} className="m-3" />}
      {q.data?.length === 0 && <Empty>Chưa khai báo thuế suất nào. Hệ thống không đặt sẵn thuế suất – hãy khai báo theo quy định hiện hành (ví dụ VAT10 = 10%, KCT = không chịu thuế).</Empty>}
      {q.data && q.data.length > 0 && (
        <Table>
          <thead><tr><Th>Mã</Th><Th>Tên</Th><Th>Loại</Th><Th className="text-right">Thuế suất</Th><Th>Trạng thái</Th><Th /></tr></thead>
          <tbody>
            {q.data.map((t) => (
              <tr key={t.id}>
                <Td className="font-mono">{t.code}</Td><Td>{t.name}</Td><Td className="text-xs">{TAX_KINDS[t.kind]}</Td>
                <Td className="num text-right">{t.rate === null ? '—' : `${rateToPercent(t.rate) || '0'}%`}</Td>
                <Td>{t.isActive ? <Badge tone="green">Đang dùng</Badge> : <Badge>Ngừng dùng</Badge>}</Td>
                <Td><button className="text-xs text-accent hover:underline" onClick={() => setEdit(t)}>Sửa</button></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {edit && <TaxDialog rate={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); qc.invalidateQueries({ queryKey: ['tax-rates'] }); }} />}
    </Card>
  );
}

function TaxDialog({ rate, onClose, onSaved }: { rate: TaxRate | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ code: rate?.code ?? '', name: rate?.name ?? '', kind: rate?.kind ?? 'STANDARD', rate: rateToPercent(rate?.rate), isActive: rate?.isActive ?? true });
  const save = useMutation({
    mutationFn: () => {
      const body = { code: f.code, name: f.name, kind: f.kind, rate: f.kind === 'STANDARD' ? percentToRate(f.rate) || null : null, isActive: f.isActive };
      return rate ? api(`/tax-rates/${rate.id}`, { method: 'PUT', json: body }) : api('/tax-rates', { method: 'POST', json: body });
    },
    onSuccess: onSaved,
  });
  return (
    <Dialog open onClose={onClose} title={rate ? `Sửa thuế suất ${rate.code}` : 'Thêm thuế suất'}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mã"><Input aria-label="Mã thuế suất" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required /></Field>
          <Field label="Loại">
            <Select aria-label="Loại thuế" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as TaxRate['kind'] })}>
              {Object.entries(TAX_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Tên"><Input aria-label="Tên thuế suất" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        {f.kind === 'STANDARD' && <Field label="Thuế suất (%)"><Input aria-label="Thuế suất %" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} required /></Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Đang dùng</label>
        {rate && <p className="text-xs text-slate-500">Thuế suất đã dùng trong dự toán không đổi được loại/tỷ lệ – hãy tạo mã mới và ngừng dùng mã cũ.</p>}
        {save.error && <ErrorBox error={save.error} />}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={save.isPending}>Lưu</Button></div>
      </form>
    </Dialog>
  );
}
