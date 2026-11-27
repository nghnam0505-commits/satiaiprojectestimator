import { PROJECT_STATUS_LABELS, type ProjectStatus } from '@sati/shared-types';
import type { BadgeTone } from '@/components/ui/badge';

export const STATUS_TONE: Record<ProjectStatus, BadgeTone> = {
  DRAFT: 'slate', INFORMATION_COMPLETED: 'blue', DOCUMENT_UPLOADED: 'blue', AI_ANALYSIS: 'navy',
  DESIGN_REVIEW: 'amber', BOQ_REVIEW: 'amber', COSTING: 'navy', ESTIMATING: 'navy', INTERNAL_APPROVAL: 'amber',
  QUOTATION_READY: 'green', SUBMITTED: 'blue', AWARDED: 'green', LOST: 'red', COMPLETED: 'green', ARCHIVED: 'slate',
};
export const statusLabel = (s: ProjectStatus) => PROJECT_STATUS_LABELS[s];
