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

export type AssignmentsResult =
  | { ok: true; assignments: Assignment[]; fetchedAt: string }
  | { ok: false; error: string };