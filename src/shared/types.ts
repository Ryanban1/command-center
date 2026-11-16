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