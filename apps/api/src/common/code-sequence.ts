import { Prisma } from '@prisma/client';

/** Tăng bộ đếm nguyên tử và trả về giá trị mới. Phải gọi trong transaction. */
export async function nextSequence(tx: Prisma.TransactionClient, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ last_value: number }[]>`
    INSERT INTO code_sequences (key, last_value, updated_at) VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET last_value = code_sequences.last_value + 1, updated_at = now()
    RETURNING last_value`;
  return Number(rows[0].last_value);
}

export function formatProjectCode(year: number, seq: number): string {
  return `DA-${year}-${String(seq).padStart(4, '0')}`;
}

export function formatCustomerCode(seq: number): string {
  return `KH-${String(seq).padStart(4, '0')}`;
}

export function formatSupplierCode(seq: number): string {
  return `NCC-${String(seq).padStart(4, '0')}`;
}

export function formatMaterialCode(seq: number): string {
  return `VT-${String(seq).padStart(5, '0')}`;
}
