import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  boqItemSchema, cadLineReference, CAD_QUANTITY_KINDS, ELECTRICAL_CHECK_TEXT, isElectricalDiscipline, textLooksElectrical,
  type CadResult, type CadToBoqInput, type CadToBoqLine,
} from '@sati/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentUserService } from '../common/current-user.service';
import { DocumentsService } from '../documents/documents.service';
import { BoqService } from '../boq/boq.service';

const Dec = Prisma.Decimal;
/** Tên layer/block thường dùng cho hệ điện (không dấu, viết tắt) */
const CAD_ELEC_RE = /dien|elec|power|socket|o_?cam|\bcb\b|\bmcb\b|\bdb\b|tu_?dien|cap_?dien/i;
const CHECK_NOTE = 'Số đo hình học trên bản vẽ – cần kiểm tra (đoạn đi đứng, hao hụt, đối tượng trong block) trước khi duyệt';

function fmt(d: Prisma.Decimal): string {
  return d.toDecimalPlaces(4).toFixed().replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

@Injectable()
export class CadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly currentUser: CurrentUserService,
    private readonly docs: DocumentsService,
    private readonly boq: BoqService,
  ) {}

  /** Phân tích một phiên bản bản vẽ và LƯU kết quả (mỗi lần phân tích là một bản ghi mới, không ghi đè). */
  async analyze(projectId: string, documentId: string, versionNo: number) {
    const { version, data } = await this.docs.cadAnalyze(projectId, documentId, versionNo);
    const result = data as unknown as CadResult;
    const userId = await this.currentUser.getId();
    const row = await this.prisma.$transaction(async (tx) => {
      const r = await tx.cadAnalysis.create({
        data: {
          projectId, documentId, documentVersionNo: version.versionNo, fileName: version.originalFileName,
          sourceFormat: version.extension.toUpperCase(), unitName: result.units?.name ?? null,
          toMeter: result.units?.toMeter != null ? new Dec(String(result.units.toMeter)) : null,
          result: result as unknown as Prisma.InputJsonValue, createdBy: userId,
        },
      });
      await this.audit.log({ entityType: 'cad_analysis', entityId: r.id, action: 'CREATE', after: { documentId, versionNo: version.versionNo, fileName: version.originalFileName, summary: summarize(result) }, userId }, tx);
      return r;
    });
    return this.get(projectId, row.id);
  }

  async list(projectId: string) {
    await this.assertProject(projectId);
    const rows = await this.prisma.cadAnalysis.findMany({
      where: { projectId, document: { deletedAt: null } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { document: { select: { title: true } }, _count: { select: { sources: true } } },
    });
    return rows.map(({ result, _count, document, ...r }) => ({ ...r, documentTitle: document.title, summary: summarize(result as unknown as CadResult), boqLinks: _count.sources }));
  }

  async get(projectId: string, id: string) {
    const a = await this.prisma.cadAnalysis.findFirst({
      where: { id, projectId },
      include: {
        document: { select: { title: true, deletedAt: true, isConfidential: true } },
        sources: { orderBy: { createdAt: 'asc' }, select: { reference: true, layer: true, createdAt: true, item: { select: { id: true, code: true, name: true, quantity: true, unitName: true, status: true, deletedAt: true } } } },
      },
    });
    if (!a) throw new NotFoundException('Không tìm thấy kết quả phân tích bản vẽ');
    const { document, sources, ...rest } = a;
    return {
      ...rest,
      documentTitle: document.title,
      documentDeleted: !!document.deletedAt,
      boqLinks: sources.map((s) => ({ reference: s.reference, layer: s.layer, createdAt: s.createdAt, item: s.item })),
    };
  }

  /** Người dùng chọn số liệu → tạo dòng BOQ (trạng thái nháp). Khối lượng tính lại từ kết quả đã lưu, không nhận từ trình duyệt. */
  async toBoq(projectId: string, id: string, input: CadToBoqInput) {
    const a = await this.get(projectId, id);
    if (a.documentDeleted) throw new BadRequestException('Bản vẽ đã bị xóa – không dùng làm cơ sở khối lượng');
    const result = a.result as unknown as CadResult;
    const needsUnit = input.lines.some((l) => l.kind !== 'BLOCK_COUNT');
    let toMeter: Prisma.Decimal | null = a.toMeter ? new Dec(a.toMeter) : null;
    let unitByUser = false;
    if (!toMeter && needsUnit) {
      if (!input.unitToMeter || !input.unitConfirmed || new Dec(input.unitToMeter).lte(0)) {
        throw new BadRequestException('Bản vẽ không ghi đơn vị – nhập và xác nhận số mét cho 1 đơn vị bản vẽ trước khi lấy chiều dài/diện tích');
      }
      toMeter = new Dec(input.unitToMeter);
      unitByUser = true;
    }
    const sheet = await this.prisma.boqSheet.findUnique({ where: { projectId }, select: { id: true } });
    if (!sheet) throw new BadRequestException('Dự án chưa có BOQ – tạo BOQ trước');
    const catIds = [...new Set(input.lines.map((l) => l.categoryId))];
    const cats = await this.prisma.boqCategory.findMany({ where: { id: { in: catIds }, sheetId: sheet.id, deletedAt: null }, include: { discipline: { select: { code: true, name: true } } } });
    const catById = new Map(cats.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const unitNote = unitByUser ? ` (đơn vị do người dùng xác nhận: 1 đơn vị bản vẽ = ${input.unitToMeter} m)` : '';

    const inputs = input.lines.map((line) => {
      const key = `${line.kind}|${line.layer}|${line.block ?? ''}|${line.categoryId}`;
      if (seen.has(key)) throw new BadRequestException(`Số liệu “${cadLineReference(line.kind, line.layer, line.block)}” bị chọn trùng`);
      seen.add(key);
      const cat = catById.get(line.categoryId);
      if (!cat) throw new BadRequestException('Nhóm không thuộc BOQ của dự án');
      const { qty, basis } = this.quantityOf(result, line, toMeter, a.unitName ?? 'đơn vị bản vẽ');
      if (qty.lte(0)) throw new BadRequestException(`Số liệu “${cadLineReference(line.kind, line.layer, line.block)}” bằng 0 – không tạo dòng BOQ`);
      const reference = cadLineReference(line.kind, line.layer, line.block);
      const elec = isElectricalDiscipline(cat.discipline) || textLooksElectrical(line.name) || CAD_ELEC_RE.test(`${line.layer} ${line.block ?? ''}`);
      const basisFull = `Cơ sở khối lượng: ${basis}${unitNote} – ${a.fileName} v${a.documentVersionNo}`;
      const note = [basisFull, line.note, CHECK_NOTE, elec ? ELECTRICAL_CHECK_TEXT : null].filter(Boolean).join('\n');
      const item = boqItemSchema.parse({
        categoryId: line.categoryId, itemType: line.itemType, name: line.name,
        unitName: line.unitName ?? CAD_QUANTITY_KINDS[line.kind].defaultUnit,
        formulaType: 'DRAWING', formulaParams: { quantity: fmt(qty) }, factor: line.factor, factorConfirmed: line.factorConfirmed,
        drawingRef: `${a.fileName} v${a.documentVersionNo} · ${reference}`.slice(0, 255), costSource: 'NONE', note,
      });
      return {
        input: item, reference,
        note: [basisFull, elec ? ELECTRICAL_CHECK_TEXT : null].filter(Boolean).join('\n'),
        drawing: { documentId: a.documentId, documentVersionNo: a.documentVersionNo, fileName: a.fileName, layer: line.layer, cadAnalysisId: a.id },
      };
    });

    const items = await this.boq.createItemsBatch(projectId, inputs, {
      sourceType: 'DRAWING', method: 'Phân tích bản vẽ CAD – người dùng chọn và xác nhận', reference: a.fileName, note: null,
      afterCreate: async (tx, itemIds, userId) => {
        await this.audit.log({ entityType: 'cad_analysis', entityId: a.id, action: 'TO_BOQ', after: { lines: input.lines, unitToMeter: unitByUser ? input.unitToMeter : null, boqItemIds: itemIds }, userId }, tx);
      },
    });
    return { analysis: await this.get(projectId, id), items };
  }

  private quantityOf(result: CadResult, line: CadToBoqLine, toMeter: Prisma.Decimal | null, unitName: string): { qty: Prisma.Decimal; basis: string } {
    const ref = cadLineReference(line.kind, line.layer, line.block);
    if (line.kind === 'BLOCK_COUNT') {
      const b = result.blocks.find((x) => x.block === line.block && x.layer === line.layer);
      if (!b) throw new BadRequestException(`Không có ${ref} trong kết quả phân tích`);
      return { qty: new Dec(b.count), basis: `đếm ${b.count} block "${b.block}" trên layer ${b.layer}` };
    }
    if (line.kind === 'LAYER_LENGTH') {
      const r = result.lengths.find((x) => x.layer === line.layer);
      if (!r) throw new BadRequestException(`Không có ${ref} trong kết quả phân tích`);
      const qty = new Dec(String(r.length)).mul(toMeter!);
      return { qty, basis: `tổng chiều dài ${r.entityCount} đối tượng trên layer ${r.layer} = ${r.length} ${unitName} = ${fmt(qty)} m` };
    }
    const r = result.areas.find((x) => x.layer === line.layer);
    if (!r) throw new BadRequestException(`Không có ${ref} trong kết quả phân tích`);
    const qty = new Dec(String(r.area)).mul(toMeter!).mul(toMeter!);
    return { qty, basis: `diện tích ${r.count} polyline kín trên layer ${r.layer} = ${r.area} ${unitName}² = ${fmt(qty)} m²` };
  }

  private async assertProject(projectId: string) {
    const p = await this.prisma.project.findFirst({ where: { id: projectId, deletedAt: null }, select: { id: true } });
    if (!p) throw new NotFoundException('Không tìm thấy dự án');
  }
}

function summarize(r: CadResult) {
  return {
    layers: r.layers?.length ?? 0,
    blocks: r.blocks?.reduce((s, b) => s + b.count, 0) ?? 0,
    blockTypes: r.blocks?.length ?? 0,
    lengthLayers: r.lengths?.length ?? 0,
    areaLayers: r.areas?.length ?? 0,
    texts: r.textTotal ?? 0,
    dimensions: r.dimensionTotal ?? 0,
    warnings: r.warnings?.length ?? 0,
    units: r.units?.name ?? null,
    convertedFrom: r.convertedFrom ?? null,
  };
}
