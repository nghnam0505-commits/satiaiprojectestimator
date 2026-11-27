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
  alerts: { overBudgetProjects: number | null; materialsWithoutPrice: number | null; reason: string };
  recentProjects: { id: string; code: string; name: string; status: ProjectStatus; updatedAt: string; customer: { name: string } | null }[];
}
