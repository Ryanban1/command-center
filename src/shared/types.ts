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

export interface DashboardItem {
  id: string;
  title: string;
  course: string;
  dueAt: string;
  url: string | null;
  source: 'canvas' | 'manual';
  done: boolean;
}

export interface DashboardData {
  items: DashboardItem[];
  canvasError: string | null;
  fetchedAt: string;
}

export type FetchResult<T> =
  | { ok: true; items: T[]; fetchedAt: string }
  | { ok: false; error: string };