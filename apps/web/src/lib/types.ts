import type { ProjectStatus, DocumentCategory } from '@sati/shared-types';

export interface Contact { id: string; fullName: string; position: string | null; phone: string | null; email: string | null; isPrimary: boolean; note: string | null }
export interface Customer {
  id: string; code: string; name: string; customerType: 'COMPANY' | 'GOVERNMENT' | 'INDIVIDUAL' | 'OTHER';
  taxCode: string | null; address: string | null; phone: string | null; email: string | null; note: string | null;
  contacts: Contact[]; _count?: { projects: number };
  projects?: { id: string; code: string; name: string; status: ProjectStatus }[];
}
export interface Project {
  id: string; code: string; name: string; status: ProjectStatus;
  customerId: string | null; contactId: string | null;
  customer: { id: string; code: string; name: string } | null;
  contact?: { id: string; fullName: string; phone: string | null; email: string | null; position: string | null } | null;
  location: string | null; siteAddress: string | null; projectType: string | null; projectGroup: string | null;
  areaM2: string | null; floors: number | null; headcount: number | null; durationDays: number | null;
  budgetVnd: string | null; startDate: string | null; expectedEndDate: string | null; managerName: string | null;
  scopeOfWork: string | null; note: string | null; createdAt: string; updatedAt: string;
  statusHistory?: { id: string; fromStatus: ProjectStatus | null; toStatus: ProjectStatus; note: string | null; changedAt: string }[];
  _count?: { documents: number };
}
export interface Paged<T> { total: number; page: number; pageSize: number; items: T[] }
export interface DocumentVersion {
  id: string; versionNo: number; originalFileName: string; extension: string; mimeType: string;
  sizeBytes: string; sha256: string; note: string | null; createdAt: string;
}
export interface ProjectDocument {
  id: string; title: string; category: DocumentCategory; description: string | null; isConfidential: boolean;
  currentVersionNo: number; createdAt: string; latestVersion: DocumentVersion | null; versions?: DocumentVersion[];
  duplicateOf?: { documentId: string; title: string; versionNo: number } | null;
}
export interface AuditEntry { id: string; action: string; createdAt: string; before: unknown; after: unknown }
export interface Dashboard {
  projects: { total: number; active: number; estimating: number; pendingApproval: number; submitted: number };
  byStatus: { status: ProjectStatus; count: number }[];
  budget: { totalBudgetVnd: string | null; projectsWithBudget: number };
  finance: { totalEstimateValue: string | null; totalCost: string | null; totalExpectedProfit: string | null; averageMargin: string | null; reason: string };
  alerts: { overBudgetProjects: number | null; materialsWithoutPrice: number | null; materialsTotal?: number; reason: string };
  recentProjects: { id: string; code: string; name: string; status: ProjectStatus; updatedAt: string; customer: { name: string } | null }[];
}

// ───────── Sprint 2: vật tư, NCC, giá vốn, import ─────────
export interface Unit { id: string; code: string; name: string }
export interface MaterialCategory { id: string; code: string; name: string; parentId: string | null; disciplineCode: string | null; _count?: { materials: number } }
export interface SupplierRef { id: string; code?: string; name: string }
export interface SupplierQuote {
  id: string; materialId: string; supplierId: string | null; unitId: string; quoteDate: string; validUntil: string | null;
  purchasePrice: string; priceIncludesVat: boolean; vatRate: string | null; discountMode: 'RATE' | 'AMOUNT' | null; discountValue: string | null;
  shippingPerUnit: string; shippingIncludedInPrice: boolean; costBasis: CostBasis; unitCost: string;
  costBreakdown: LandedCost & { conversionFactor?: string }; leadTimeDays: number | null; paymentTerms: string | null; warrantyMonths: number | null;
  quotedBrand: string | null; quotedModel: string | null; quotedOrigin: string | null; sourceType: 'MANUAL' | 'IMPORT';
  note: string | null; isVoided: boolean; voidedReason: string | null; voidedAt: string | null; createdAt: string;
  supplier?: SupplierRef | null; unit?: Unit; material?: { id: string; code: string; name: string };
}
export type CostBasis = 'EX_VAT' | 'INC_VAT' | 'DELIVERED_SITE' | 'WAREHOUSE' | 'WITH_SHIPPING';
export interface LandedCost {
  quotedPrice: string; discountPerUnit: string; netQuotedPrice: string; priceExVat: string; vatPerUnit: string;
  shippingPerUnit: string; unitCost: string; basis: CostBasis; explanation: string[];
}
export interface PriceHistory {
  id: string; priceType: 'PURCHASE' | 'MARKET_REFERENCE' | 'AWARDED_BID_REFERENCE' | 'SELLING_REFERENCE';
  unitPrice: string; unitCost: string | null; effectiveDate: string; source: string; note: string | null; createdAt: string; supplierQuoteId: string | null;
}
export interface Material {
  id: string; code: string; name: string; categoryId: string | null; disciplineCode: string | null; brandId: string | null; model: string | null;
  specification: string | null; origin: string | null; unitId: string; description: string | null; isActive: boolean; createdAt: string; updatedAt: string;
  unit: Unit; category: { id: string; code: string; name: string } | null; brand: { id: string; name: string } | null;
  latestQuote?: SupplierQuote | null; _count?: { suppliers: number };
  quotes?: SupplierQuote[]; priceHistory?: PriceHistory[];
}
export interface Supplier {
  id: string; code: string; name: string; taxCode: string | null; address: string | null; phone: string | null; email: string | null;
  contactName: string | null; paymentTerms: string | null; deliveryTerms: string | null; warrantyTerms: string | null; note: string | null;
  isActive: boolean; _count?: { quotes: number; materials: number }; quotes?: SupplierQuote[];
}
export interface SupplierComparison {
  materialId: string; unit: string; note: string;
  rows: {
    quoteId: string; supplier: { id: string; code: string; name: string } | null; quoteDate: string; validUntil: string | null; expired: boolean;
    unitCost: string; purchasePrice: string; costBasis: CostBasis; brand: string | null; model: string | null; origin: string | null;
    leadTimeDays: number | null; paymentTerms: string | null; warrantyMonths: number | null;
  }[];
}
export interface ImportIssue { field: string; cell?: string; message: string }
export interface ImportRow {
  id: string; rowNumber: number; mergedRows: number[]; lineNo: string | null; parentLineNo: string | null; isGroup: boolean;
  parsed: {
    name: string | null; specification: string | null; materialCode: string | null; origin: string | null; brand: string | null; model: string | null;
    unit: string | null; unitCode: string | null; note: string | null; numbers: Record<string, string | null>;
  };
  errors: ImportIssue[]; warnings: ImportIssue[]; matchedMaterialId: string | null; matchReason: string | null;
  decision: 'CREATE_NEW' | 'LINK_EXISTING' | 'SKIP'; resultMaterialId: string | null;
  matchedMaterial: { id: string; code: string; name: string; model: string | null; unit: Unit } | null;
  resultMaterial: { id: string; code: string; name: string } | null;
}
export interface ImportSummary {
  dataRows: number; items: number; groups: number; mergedContinuationRows: number; skippedRows: { row: number; reason: string }[];
  rowsWithErrors: number; rowsWithWarnings: number; matchedByCode: number; matchedByName: number; proposedNew: number; withPurchasePrice: number;
  result?: { created: number; linked: number; skipped: number; unitsCreated: string[]; quotes: number; references: number; priceSkipped: string[] };
}
export interface ImportBatch {
  id: string; projectId: string | null; documentId: string; documentVersionNo: number; fileName: string; sheetName: string; headerRow: number;
  dataStartRow: number; dataEndRow: number | null; columnMapping: Record<string, string>; status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED';
  summary: ImportSummary; createdAt: string; confirmedAt: string | null; rows?: ImportRow[];
}
