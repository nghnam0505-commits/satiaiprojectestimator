import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient | PrismaService;

/** Ghi lịch sử sửa đổi (audit trail). Gọi trong cùng transaction với thao tác nghiệp vụ. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(
    params: { entityType: string; entityId: string; action: string; before?: unknown; after?: unknown; userId?: string | null },
    tx: Tx = this.prisma,
  ) {
    await tx.auditLog.create({
      data: {
        entityType: params.entityType,
        entityId: params.entityId,
        action: params.action,
        before: toJson(params.before),
        after: toJson(params.after),
        userId: params.userId ?? null,
      },
    });
  }

  list(entityType: string, entityId: string) {
    return this.prisma.auditLog.findMany({ where: { entityType, entityId }, orderBy: { createdAt: 'desc' }, take: 200 });
  }
}

function toJson(v: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (v === undefined || v === null) return Prisma.JsonNull;
  return JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'bigint' ? val.toString() : val)));
}
