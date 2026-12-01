export const WEBSITE_STATUSES = [
  'NO_WEBSITE_FOUND',
  'WEBSITE_FOUND',
  'WEBSITE_UNAVAILABLE',
  'OUTDATED_WEBSITE',
  'NEEDS_MANUAL_REVIEW',
] as const;
export type WebsiteStatus = (typeof WEBSITE_STATUSES)[number];

export const WEBSITE_STATUS_LABEL: Record<WebsiteStatus, string> = {
  NO_WEBSITE_FOUND: 'No website found',
  WEBSITE_FOUND: 'Website found',
  WEBSITE_UNAVAILABLE: 'Website unavailable',
  OUTDATED_WEBSITE: 'Outdated website',
  NEEDS_MANUAL_REVIEW: 'Needs manual review',
};

export const STAGES = [
  'new_lead',
  'analyzed',
  'preview_created',
  'ready_for_contact',
  'contacted',
  'interested',
  'negotiation',
  'client',
  'lost',
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  new_lead: 'New Lead',
  analyzed: 'Analyzed',
  preview_created: 'Website Preview Created',
  ready_for_contact: 'Ready for Contact',
  contacted: 'Contacted',
  interested: 'Interested',
  negotiation: 'Negotiation',
  client: 'Client',
  lost: 'Lost',
};

export const SITE_STYLES = ['modern', 'minimalist', 'luxury', 'corporate', 'creative'] as const;
export type SiteStyle = (typeof SITE_STYLES)[number];

export const JOB_TYPES = ['discovery', 'csv_import', 'website_check', 'ai_analysis', 'scheduled_scan'] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const JOB_TYPE_LABEL: Record<JobType, string> = {
  discovery: 'Business discovery',
  csv_import: 'CSV import',
  website_check: 'Website verification',
  ai_analysis: 'AI analysis',
  scheduled_scan: 'Scheduled scan',
};

export const DRAFT_KINDS = ['proposal', 'message', 'improvements', 'preview_description', 'pricing'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];

export const DRAFT_KIND_LABEL: Record<DraftKind, string> = {
  proposal: 'Business proposal',
  message: 'Sales message',
  improvements: 'Website improvement suggestions',
  preview_description: 'Preview description',
  pricing: 'Suggested pricing',
};
