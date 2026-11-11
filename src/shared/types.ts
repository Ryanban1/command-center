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

export interface DashboardItem extends Assignment {
  done: boolean;
}

export type FetchResult<T> =
  | { ok: true; items: T[]; fetchedAt: string }
  | { ok: false; error: string };