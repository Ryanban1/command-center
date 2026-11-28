export interface PublicSettings {
  canvasUrl: string;
  hasCanvasFeed: boolean;
}

export interface Assignment {
  id: string;
  title: string;
  course: string;
  dueAt: string;
  url: string;
}

export interface ManualItemInput {
  title: string;
  course: string;
  dueAt: string;
}

export interface DashboardData {
  items: DashboardItem[];
  canvasError: string | null;
  fetchedAt: string;
}

export type FetchResult<T> =
  | { ok: true; items: T[]; fetchedAt: string }
  | { ok: false; error: string };

export const APPLICATION_STATUSES = ['applied', 'oa', 'interview', 'offer', 'rejected', 'withdrawn'] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  applied: 'Applied',
  oa: 'Online Assessment',
  interview: 'Interviewing',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export interface ApplicationInput {
  company: string;
  role: string;
  status: ApplicationStatus;
  link: string;
  location: string;
  notes: string;
  appliedAt: string;
  deadlineAt: string | null;
}

export interface Application extends ApplicationInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export const STAGE_RANK: Record<ApplicationStatus, number> = {
  applied: 0,
  oa: 1,
  interview: 2,
  offer: 3,
  rejected: 4,
  withdrawn: 4,
};

export const REPEATABLE_STATUSES = ['oa', 'interview'] as const satisfies readonly ApplicationStatus[];
export type RepeatableStatus = (typeof REPEATABLE_STATUSES)[number];

export interface StatusChange {
  id: number;
  status: ApplicationStatus;
  changedAt: string;
  label: string;
}

export interface TimelineEntryInput {
  status: RepeatableStatus;
  changedAt: string;
  label: string;
}

export interface ApplicationDetail extends Application {
  history: StatusChange[];
}

export interface DashboardItem {
  id: string;
  title: string;
  course: string;
  dueAt: string;
  url: string | null;
  source: 'canvas' | 'manual' | 'application';
  applicationId?: string;
  allDay: boolean;
  done: boolean;
}

export interface GoogleAccount {
  email: string;
  connectedAt: string;
  needsReconnect: boolean;
  lastSyncedAt: string | null;
}

export interface FoundEmail {
  account: string;
  id: string;
  threadId: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  snippet: string;
  receivedAt: string;
}

export interface SyncResult {
  email: string;
  added: number;
  error?: string;
}

export const EMAIL_KINDS = ['confirmation', 'oa', 'interview', 'offer', 'rejection', 'other'] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export const EMAIL_KIND_LABELS: Record<EmailKind, string> = {
  confirmation: 'Applied',
  oa: 'OA',
  interview: 'Interview',
  offer: 'Offer',
  rejection: 'Rejected',
  other: 'Other',
};

export type Suggestion =
  | { type: 'create'; company: string; role: string; appliedAt: string }
  | { type: 'status'; applicationId: string; status: ApplicationStatus };

export interface ClassifiedEmail extends FoundEmail {
  kind: EmailKind;
  rule: string | null;
  applicationId: string | null;
  company: string | null;
  suggestion: Suggestion | null;
}

export interface AiVerdict {
  kind: Exclude<EmailKind, 'other'> | 'unrelated';
  company: string | null;
  model: string;
}

export type AiStatus =
  | { state: 'ready'; model: string }
  | { state: 'not-running' }
  | { state: 'model-missing'; model: string };

export interface SuggestionEdits {
  company?: string;
  role?: string;
}

export interface FlowNode {
  id: string;
  label: string;
  column: number;
  value: number;
  kind: 'stage' | 'rejected' | 'withdrawn' | 'waiting';
  status?: ApplicationStatus;
}

export interface FlowLink {
  source: string;
  target: string;
  value: number;
}

export interface Stats {
  total: number;
  active: number;
  responseRate: number | null;
  interviewRate: number | null;
  offers: number;
  medianDaysToResponse: number | null;
  medianDaysToInterview: number | null;
  appliedLast7Days: number;
  appliedLast30Days: number;
  noReplyOver30Days: number;
  nodes: FlowNode[];
  links: FlowLink[];
}