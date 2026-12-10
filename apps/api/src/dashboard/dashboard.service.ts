import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { STATUS_GROUPS, type ProjectListQuery } from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { buildProjectWhere } from '../projects/projects.service';
import { requestContext } from '../auth/request-context';

/**
 * Dashboard tổng quan (Module 01).
 * Các chỉ số tài chính (giá trị dự toán, giá vốn, lợi nhuận, margin, vượt ngân sách, vật tư chưa có giá)
 * phụ thuộc Module BOQ/Cost/Profit (Sprint 2–4). Khi chưa có dữ liệu, API trả về null kèm lý do –
 * KHÔNG trả số 0 hay số giả để tránh hiểu nhầm.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(filter: Partial<ProjectListQuery>) {
    // Dashboard tính cả dự án lưu trữ trong tổng số, trừ khi lọc theo trạng thái cụ thể.
    const base = buildProjectWhere({ ...filter, includeArchived: true });
    const count = (statuses?: string[]) =>
      this.prisma.project.count({
        where: statuses ? { AND: [base, { status: { in: statuses as Prisma.EnumProjectStatusFilter['in'] } }] } : base,
      });

    const [total, active, estimating, pendingApproval, submitted, byStatus, budget, recent] = await Promise.all([
      count(),
      count(STATUS_GROUPS.active),
      count(STATUS_GROUPS.estimating),
      count(STATUS_GROUPS.pendingApproval),
      count(STATUS_GROUPS.submitted),
      this.prisma.project.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
      this.prisma.project.aggregate({ where: base, _sum: { budgetVnd: true }, _count: { budgetVnd: true } }),
      this.prisma.project.findMany({
        where: base,
        orderBy: { updatedAt: 'desc' },
        take: 8,
        select: { id: true, code: true, name: true, status: true, updatedAt: true, customer: { select: { name: true } } },
      }),
    ]);

    // Vật tư chưa có giá: tính trên toàn thư viện (không phụ thuộc bộ lọc dự án)
    const activeMaterial: Prisma.MaterialWhereInput = { deletedAt: null, isActive: true };
    const [materialsTotal, materialsWithoutPrice] = await Promise.all([
      this.prisma.material.count({ where: activeMaterial }),
      this.prisma.material.count({ where: { ...activeMaterial, quotes: { none: { isVoided: false } } } }),
    ]);

    // Tài chính: lấy từ PHIÊN BẢN DỰ TOÁN ĐÃ LƯU gần nhất của từng dự án (số liệu cố định, có thể đối chiếu).
    // Sprint 9: giá trị dự toán, giá vốn, lợi nhuận chỉ trả cho người có quyền cost.read.
    const canSeeCost = requestContext.getStore()?.user?.permissions.has('cost.read') ?? false;
    const estimates = !canSeeCost ? [] : await this.prisma.estimate.findMany({
      where: { project: base, revisions: { some: {} } },
      select: {
        status: true,
        project: { select: { id: true, code: true, name: true, budgetVnd: true } },
        revisions: { orderBy: { revisionNo: 'desc' }, take: 1, select: { revisionNo: true, totalCost: true, sellingPrice: true, profit: true, totalPayment: true } },
      },
    });
    const zero = new Prisma.Decimal(0);
    let totalValue = zero;
    let totalCost = zero;
    let totalProfit = zero;
    const overBudget: { id: string; code: string; name: string; budgetVnd: string; totalPayment: string; revisionNo: number }[] = [];
    for (const e of estimates) {
      const r = e.revisions[0];
      totalValue = totalValue.add(r.sellingPrice);
      totalCost = totalCost.add(r.totalCost);
      totalProfit = totalProfit.add(r.profit);
      if (e.project.budgetVnd && r.totalPayment.gt(e.project.budgetVnd)) {
        overBudget.push({ id: e.project.id, code: e.project.code, name: e.project.name, budgetVnd: e.project.budgetVnd.toString(), totalPayment: r.totalPayment.toString(), revisionNo: r.revisionNo });
      }
    }
    const hasFinance = estimates.length > 0;
    return {
      projects: { total, active, estimating, pendingApproval, submitted },
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count._all })),
      budget: {
        /** Tổng ngân sách dự kiến do người dùng nhập ở thông tin dự án (không phải giá trị dự toán). */
        totalBudgetVnd: budget._sum.budgetVnd?.toString() ?? null,
        projectsWithBudget: budget._count.budgetVnd,
      },
      finance: {
        /** Giá bán chưa VAT (sau chiết khấu) theo phiên bản dự toán gần nhất */
        totalEstimateValue: hasFinance ? totalValue.toString() : null,
        totalCost: hasFinance ? totalCost.toString() : null,
        totalExpectedProfit: hasFinance ? totalProfit.toString() : null,
        /** Margin bình quân gia quyền = Tổng lợi nhuận / Tổng giá bán */
        averageMargin: hasFinance && totalValue.gt(0) ? totalProfit.div(totalValue).toDecimalPlaces(6).toString() : null,
        estimatesCount: estimates.length,
        restricted: !canSeeCost,
        reason: !canSeeCost
          ? 'Bạn không có quyền xem giá trị dự toán, giá vốn và lợi nhuận'
          : hasFinance ? 'Theo phiên bản dự toán đã lưu gần nhất của từng dự án' : 'Chưa có dự án nào lưu phiên bản dự toán',
      },
      alerts: {
        overBudgetProjects: hasFinance ? overBudget.length : null,
        overBudgetList: overBudget,
        materialsWithoutPrice,
        materialsTotal,
        reason: 'Vượt ngân sách: tổng thanh toán (gồm VAT) của phiên bản dự toán gần nhất > ngân sách dự kiến. Vật tư chưa có giá: tính trên toàn thư viện vật tư.',
      },
      recentProjects: recent,
    };
  }
}
