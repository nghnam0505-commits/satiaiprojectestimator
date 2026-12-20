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
  finance: { totalEstimateValue: string | null; totalCost: string | null; totalExpectedProfit: string | null; averageMargin: string | null; estimatesCount?: number; reason: string };
  alerts: {
    overBudgetProjects: number | null; materialsWithoutPrice: number | null; materialsTotal?: number; reason: string;
    overBudgetList?: { id: string; code: string; name: string; budgetVnd: string; totalPayment: string; revisionNo: number }[];
  };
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

// ───────── Sprint 3: BOQ ─────────
export interface Discipline { id: string; code: string; name: string; sortOrder: number; isActive: boolean }
export type BoqItemType = 'MATERIAL' | 'EQUIPMENT' | 'LABOR' | 'CONSUMABLE' | 'SERVICE' | 'WORK_PACKAGE';
export type BoqFormulaType = 'MANUAL' | 'L_W' | 'L_W_H' | 'QTY_X_POSITIONS' | 'POINTS_X_NORM' | 'DRAWING';
export type BoqCostSource = 'NONE' | 'LIBRARY_QUOTE' | 'MANUAL' | 'LABOR_RATE';
export interface BoqCategory { id: string; sheetId: string; disciplineId: string; code: string; name: string; sortOrder: number; discipline: Discipline }
export interface BoqItemSource {
  id: string; sourceType: 'MANUAL' | 'EXCEL_IMPORT' | 'DRAWING' | 'AI_SUGGESTION' | 'DESIGN'; documentId: string | null; documentVersionNo: number | null;
  fileName: string | null; sheetOrPage: string | null; layer: string | null; reference: string | null; importRowId: string | null;
  method: string | null; confidence: string | null; verificationStatus: string; note: string | null; createdAt: string;
}
export interface BoqItem {
  id: string; sheetId: string; categoryId: string; code: string; itemType: BoqItemType; materialId: string | null;
  name: string; description: string | null; brand: string | null; model: string | null; origin: string | null; unitName: string | null;
  quantity: string | null; formulaType: BoqFormulaType; formulaParams: Record<string, string>; factor: string | null; factorConfirmed: boolean;
  formulaText: string | null; unitCost: string | null; costAmount: string | null; costSource: BoqCostSource; supplierQuoteId: string | null;
  costNote: string | null; sourceType: BoqItemSource['sourceType']; note: string | null; status: 'DRAFT' | 'APPROVED';
  approvedAt: string | null; sortOrder: number; createdAt: string; updatedAt: string; normId?: string | null;
  norm?: { id: string; code: string; version: number; name: string; value: string } | null;
  laborRateId?: string | null;
  laborRate?: { id: string; code: string; version: number; name: string; rate: string; unit: string } | null;
  sources: BoqItemSource[]; material: { id: string; code: string; name: string; unit: { name: string } } | null;
}
export interface BoqGroupTotal { total: string; lines: number; incompleteLines: number }
export interface BoqRevisionInfo { id: string; revisionNo: number; note: string | null; totalCost: string; itemCount: number; createdAt: string }
export interface BoqSheet {
  id: string; projectId: string; name: string; status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED'; currentRevisionNo: number; version: number;
  updatedAt: string; project: { id: string; code: string; name: string; status: string };
  categories: BoqCategory[]; items: BoqItem[]; revisions: BoqRevisionInfo[];
  summary: { total: BoqGroupTotal; byDiscipline: Record<string, BoqGroupTotal>; byCategory: Record<string, BoqGroupTotal> };
  hasUnsavedChanges: boolean;
}
export interface BoqSheetListItem {
  id: string; projectId: string; name: string; status: BoqSheet['status']; currentRevisionNo: number; updatedAt: string; totalCost: string;
  project: { id: string; code: string; name: string; status: string }; _count: { items: number };
}
export interface BoqRevision extends BoqRevisionInfo {
  snapshot: { categories: { id: string; code: string; name: string; discipline: { code: string; name: string } }[]; items: BoqItem[]; summary: BoqSheet['summary'] };
}

// ───────── Sprint 4: dự toán, lợi nhuận, VAT, định mức ─────────
export interface TaxRate { id: string; code: string; name: string; kind: 'STANDARD' | 'ZERO' | 'EXEMPT'; rate: string | null; isActive: boolean; note: string | null }
export interface Norm {
  id: string; code: string; version: number; name: string; normType: string; value: string; unit: string; baseUnit: string;
  scope: string | null; referenceSource: string | null; confirmedBy: string | null; confirmedAt: string | null; isActive: boolean; note: string | null; createdAt: string;
}
export interface LaborRate {
  id: string; code: string; version: number; name: string; trade: string | null; unit: string; rate: string; referenceSource: string;
  effectiveFrom: string | null; scope: string | null; confirmedBy: string | null; confirmedAt: string | null; isActive: boolean; note: string | null; createdAt: string;
  _count?: { boqItems: number };
}
export type MarginSource = 'CATEGORY' | 'DISCIPLINE' | 'PROJECT' | 'MANUAL_PRICE' | 'NONE';
export interface EstimateLineCalc {
  id: string; quantity: string; directCost: string; allocatedCost: string; fullCost: string; appliedMargin: string | null; marginSource: MarginSource;
  unitSellPrice: string | null; sellAmount: string | null; discount: string; netAmount: string | null; taxRate: string | null; taxConfigured: boolean;
  vat: string | null; profit: string | null; actualMargin: string | null; belowTarget: boolean;
}
export interface GroupFinance {
  directCost: string; fullCost: string; sellAmount: string; netAmount: string; profit: string; actualMargin: string | null;
  targetMargin: string | null; costShare: string | null; lines: number;
}
export interface EstimateWarning { code: string; message: string; refs?: string[] }
export interface EstimateLine {
  boqItemId: string; code: string; name: string; description: string | null; brand: string | null; model: string | null; origin: string | null;
  unitName: string | null; itemType: BoqItemType; boqStatus: string; categoryId: string; disciplineId: string | null;
  quantity: string | null; unitCost: string | null; factor: string | null;
  taxRateId: string | null; taxCode: string | null; taxSource: 'LINE' | 'CATEGORY' | 'DISCIPLINE' | 'ITEM_TYPE' | null;
  overrideUnitSellPrice: string | null; overrideTaxRateId: string | null; overrideNote: string | null; calc: EstimateLineCalc | null;
}
export interface ProjectCost {
  id: string; kind: 'DIRECT' | 'INDIRECT'; category: string; name: string; disciplineId: string | null; mode: 'AMOUNT' | 'RATE';
  amount: string | null; rate: string | null; base: 'BOQ_DIRECT' | 'DIRECT_TOTAL' | null; note: string | null; computedAmount: string | null;
}
export interface EstimateResultSummary {
  boqDirect: string; extraDirect: string; directTotal: string; indirectTotal: string; contingency: string; totalCost: string;
  sellBeforeDiscount: string; discountRateAmount: string; discountFixedAmount: string; discountTotal: string; sellingPrice: string;
  profit: string; actualMargin: string | null; targetMargin: string | null; marginGap: string | null;
  vatTotal: string; vatByRate: { key: string; rate: string | null; base: string; vat: string }[]; vatComplete: boolean; totalPayment: string;
  incompleteLineIds: string[];
  byDiscipline: Record<string, GroupFinance>; byCategory: Record<string, GroupFinance>; byItemType: Record<string, GroupFinance>; bySupplier: Record<string, GroupFinance>;
  warnings: EstimateWarning[];
}
export interface EstimateRevisionInfo {
  id: string; revisionNo: number; note: string | null; createdAt: string; totalCost: string; sellingPrice: string; profit: string;
  actualMargin: string | null; targetMargin: string | null; vatTotal: string; totalPayment: string; boqRevisionNo: number | null;
  approvals: { id: string; action: 'APPROVE' | 'REJECT'; note: string | null; createdAt: string }[];
}
export interface Estimate {
  id: string; projectId: string; status: 'DRAFT' | 'INTERNAL_APPROVED'; approvedRevisionNo: number | null; version: number; currentRevisionNo: number;
  project: { id: string; code: string; name: string; budgetVnd: string | null; customer?: { name: string } | null };
  settings: {
    targetMargin: string | null; discountRate: string | null; discountAmount: string | null; contingencyMode: 'NONE' | 'AMOUNT' | 'RATE';
    contingencyRate: string | null; contingencyAmount: string | null; contingencyBase: 'DIRECT' | 'DIRECT_AND_INDIRECT' | null; contingencyNote: string | null; note: string | null;
  };
  boqRevisionNo: number | null;
  categories: { id: string; code: string; name: string; disciplineId: string }[];
  disciplines: { id: string; code: string; name: string; sortOrder: number }[];
  costs: ProjectCost[];
  marginRules: { id: string; scope: 'DISCIPLINE' | 'CATEGORY'; targetId: string; margin: string }[];
  taxRules: { id: string; scope: 'ITEM_TYPE' | 'DISCIPLINE' | 'CATEGORY'; targetKey: string; taxRateId: string; taxCode: string }[];
  lines: EstimateLine[];
  result: EstimateResultSummary;
  budget: { budgetVnd: string | null; overBudget: boolean };
  revisions: EstimateRevisionInfo[];
  hasUnsavedChanges: boolean;
}
export interface EstimateListItem {
  id: string; projectId: string; project: { id: string; code: string; name: string; budgetVnd: string | null }; status: Estimate['status'];
  currentRevisionNo?: number; approvedRevisionNo?: number | null; updatedAt?: string; totalCost?: string; sellingPrice?: string; profit?: string;
  actualMargin?: string | null; targetMargin?: string | null; marginGap?: string | null; vatTotal?: string; totalPayment?: string;
  overBudget?: boolean; warnings?: number; error: string | null;
}
export interface CustomerEstimate {
  project: { code: string; name: string; customer: { name: string } | null };
  disciplines: { id: string; code: string; name: string }[]; categories: { id: string; code: string; name: string; disciplineId: string }[];
  lines: { no: number; code: string; name: string; description: string | null; brand: string | null; model: string | null; origin: string | null;
    unitName: string | null; quantity: string | null; unitPrice: string | null; amount: string | null; taxCode: string | null; taxRate: string | null; categoryId: string; disciplineId: string | null }[];
  byDiscipline: Record<string, string>; byCategory: Record<string, string>;
  totals: { subtotal: string; discount: string; afterDiscount: string; vatByRate: { key: string; rate: string | null; base: string; vat: string }[]; vatTotal: string; totalPayment: string };
  notes: string[];
}

// ───────── Sprint 5: thông tin doanh nghiệp, báo giá, xuất file ─────────
export interface CompanyInfo {
  name: string; shortName: string | null; address: string | null; taxCode: string | null; phone: string | null; email: string | null;
  website: string | null; bankAccount: string | null; bankName: string | null; representative: string | null; representativeTitle: string | null;
}
export interface CompanySettingsResponse {
  company: CompanyInfo | null;
  logo: { fileName: string; mime: string; size: number; updatedAt: string } | null;
}
export type ExportFormat = 'XLSX' | 'DOCX' | 'PDF';
export type ExportDocType = 'BOQ' | 'INTERNAL_ESTIMATE' | 'QUOTATION' | 'TECHNICAL_PROPOSAL' | 'CONSTRUCTION_PLAN';
export interface ExportLog {
  id: string; projectId: string | null; docType: ExportDocType; format: ExportFormat; refId: string | null; refRevisionNo: number | null;
  isDraft: boolean; isConfidential: boolean; fileName: string; sizeBytes: string; sha256: string; totals: Record<string, string> | null;
  createdAt: string; downloadPath: string; project?: { id: string; code: string; name: string } | null;
}
export type QuotationStatus = 'DRAFT' | 'ISSUED' | 'CANCELLED';
export interface QuotationItem {
  id: string; sortOrder: number; disciplineName: string | null; categoryName: string | null; code: string | null; name: string; description: string | null;
  brand: string | null; model: string | null; origin: string | null; unitName: string | null; quantity: string; unitPrice: string; amount: string;
  taxCode: string | null; taxRate: string | null;
}
export interface QuotationRevisionInfo { id: string; revisionNo: number; totalPayment: string; note: string | null; issuedAt: string }
export interface Quotation {
  id: string; projectId: string; code: string; estimateRevisionNo: number; title: string; status: QuotationStatus; version: number; currentRevisionNo: number;
  recipientName: string | null; recipientAddress: string | null; attentionTo: string | null; quoteDate: string; validityDays: number | null;
  paymentTerms: string | null; deliveryTerms: string | null; warrantyTerms: string | null; otherTerms: string | null; note: string | null;
  subtotal: string; discount: string; afterDiscount: string; vatTotal: string; totalPayment: string;
  vatByRate: { key: string; rate: string | null; vat: string }[];
  issuedAt: string | null; cancelledAt: string | null; cancelReason: string | null; updatedAt: string;
  project: { id: string; code: string; name: string };
  items: QuotationItem[]; revisions: QuotationRevisionInfo[];
}
export interface QuotationListItem {
  id: string; code: string; title: string; status: QuotationStatus; projectId: string; project: { id: string; code: string; name: string };
  estimateRevisionNo: number; quoteDate: string; currentRevisionNo: number; recipientName: string | null; totalPayment: string; issuedAt: string | null; updatedAt: string;
}

// ───────── Sprint 6: AI ─────────
export type AiProviderCode = 'ANTHROPIC' | 'GEMINI' | 'GROQ' | 'OLLAMA' | 'OPENAI';
export interface AiModel {
  id: string; providerId: string; modelId: string; displayName: string | null; supportsVision: boolean; supportsJson: boolean; supportsReasoning: boolean;
  contextWindow: number | null; priceInPerMTok: string | null; priceOutPerMTok: string | null; capabilityVerified: boolean; source: string; isActive: boolean;
}
export interface AiProvider {
  id: string; code: AiProviderCode; name: string; enabled: boolean; baseUrl: string; apiKeyLast4: string | null; apiKeyUpdatedAt: string | null;
  monthlyTokenLimit: string | null; blockOverLimit: boolean; lastTestAt: string | null; lastTestOk: boolean | null; lastTestMessage: string | null;
  hasApiKey: boolean; needsKey: boolean; external: boolean; usedTokensThisMonth: number; overLimit: boolean; models: AiModel[];
}
export interface AiRouting { primaryModelId: string | null; fallbackModelIds: string[]; visionModelId: string | null }
export interface AiProvidersResponse { providers: AiProvider[]; encryptionConfigured: boolean; routing: AiRouting }
export interface AiUsageLog {
  id: string; providerCode: AiProviderCode; modelId: string; task: string; projectId: string | null; status: 'SUCCESS' | 'ERROR'; errorCode: string | null;
  errorMessage: string | null; inputTokens: number | null; outputTokens: number | null; totalTokens: number | null; latencyMs: number; estimatedCost: string | null;
  attemptNo: number; isFallback: boolean; createdAt: string;
}
export interface AiUsageResponse {
  monthStart: string; logs: AiUsageLog[];
  summary: { providerCode: AiProviderCode; status: 'SUCCESS' | 'ERROR'; calls: number; inputTokens: number; outputTokens: number; totalTokens: number; estimatedCost: string | null }[];
}
export type AiOrigin = 'EXTRACTED' | 'INFERRED' | 'USER_INPUT' | 'UNVERIFIED';
export interface AiPoint { text: string; origin: AiOrigin; source: string | null }
export type AiTask = 'CHAT' | 'ANALYZE' | 'BOQ_SUGGEST';
export interface AiAttachmentMeta { documentId: string; versionNo: number; fileName: string; mode: 'TEXT' | 'IMAGE' | 'OCR'; pages: number[]; notes: string[] }
export interface AiMessage {
  id: string; conversationId: string; role: 'USER' | 'ASSISTANT'; task: AiTask; content: string; result: Record<string, unknown> | null;
  attachments: AiAttachmentMeta[]; providerCode: AiProviderCode | null; modelId: string | null; status: 'OK' | 'ERROR' | 'PARSE_ERROR'; errorMessage: string | null; createdAt: string;
}
export interface AiBoqPayload {
  discipline: string | null; category: string | null; itemType: BoqItemType; name: string; description: string | null; unit: string | null;
  quantity: string | null; quantityBasis: string | null; origin: AiOrigin; source: string | null; quantityDropped: boolean;
}
export interface AiSuggestion {
  id: string; projectId: string; conversationId: string; messageId: string; kind: string; status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  payload: AiBoqPayload; boqItemId: string | null; decidedAt: string | null; decisionNote: string | null; createdAt: string;
}
export interface AiConversation { id: string; projectId: string; title: string; createdAt: string; updatedAt: string; _count?: { messages: number } }
export interface AiConversationDetail extends AiConversation { messages: AiMessage[]; suggestions: AiSuggestion[]; project: { id: string; code: string; name: string } }
export interface AiSendResponse {
  userMessage: AiMessage; assistantMessage: AiMessage; suggestions: AiSuggestion[];
  attempts: { provider: string; model: string; ok: boolean; errorCode?: string; message?: string }[]; warnings: string[];
}

// ───────── Sprint 7: Phương án thiết kế ─────────
export type DesignStatus = 'AI_DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
export interface DesignItem { name: string; spec: string | null; itemType: BoqItemType; unit: string | null; quantity: string | null; quantityBasis: string | null; origin: AiOrigin; source: string | null }
export interface DesignPhase { phase: string; durationDays: number | null; note: string | null; origin: AiOrigin }
export interface DesignContent {
  summary: string; requirements: AiPoint[]; solution: AiPoint[]; items: DesignItem[]; standards: AiPoint[]; constructionSteps: AiPoint[];
  schedule: DesignPhase[]; risks: AiPoint[]; engineeringChecks: AiPoint[];
}
export interface DesignRevision {
  id: string; optionId: string; revisionNo: number; content: DesignContent; source: 'AI' | 'USER'; providerCode: AiProviderCode | null; modelId: string | null;
  usageLogId: string | null; attachments: AiAttachmentMeta[]; note: string | null; createdAt: string;
}
export interface DesignApproval { id: string; revisionNo: number; action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'TRANSFER_BOQ'; approverName: string | null; note: string | null; createdAt: string }
export interface DesignOptionSummary {
  id: string; projectId: string; disciplineId: string; code: string; title: string; status: DesignStatus; currentRevisionNo: number;
  approvedRevisionNo: number | null; transferredRevisionNo: number | null; version: number; createdAt: string; updatedAt: string;
  discipline: { id: string; code: string; name: string };
}
export interface DesignOption extends DesignOptionSummary { revisions: DesignRevision[]; approvals: DesignApproval[] }
export interface OcrPage { page: number; text: string; chars: number; words: number; low_confidence_words: number; mean_confidence: number | null; lang: string }
export interface OcrResponse { version: { versionNo: number; originalFileName: string }; data: { page_count: number; pages: OcrPage[]; low_confidence_threshold: number } }

// ───────── Sprint 8: bản vẽ CAD ─────────
export interface CadSummary {
  layers: number; blocks: number; blockTypes: number; lengthLayers: number; areaLayers: number; texts: number; dimensions: number;
  warnings: number; units: string | null; convertedFrom: string | null;
}
export interface CadAnalysisListItem {
  id: string; projectId: string; documentId: string; documentVersionNo: number; fileName: string; sourceFormat: string;
  unitName: string | null; toMeter: string | null; createdAt: string; documentTitle: string; summary: CadSummary; boqLinks: number;
}
export interface CadBoqLink {
  reference: string | null; layer: string | null; createdAt: string;
  item: { id: string; code: string; name: string; quantity: string | null; unitName: string | null; status: 'DRAFT' | 'APPROVED'; deletedAt: string | null };
}
export interface CadAnalysis extends Omit<CadAnalysisListItem, 'summary' | 'boqLinks'> {
  result: import('@sati/shared-types').CadResult; documentDeleted: boolean; boqLinks: CadBoqLink[];
}
