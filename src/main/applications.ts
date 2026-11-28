// The application tracker's data: create, read, update, delete, plus status history.

import { randomUUID } from 'node:crypto';
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationDetail,
  type ApplicationInput,
  type ApplicationStatus,
  type StatusChange,
  REPEATABLE_STATUSES,
  type RepeatableStatus,
} from '../shared/types';
import { getDb, transaction } from './db';

const COLUMNS = `
  id, company, role, status, link, location, notes,
  applied_at AS appliedAt, deadline_at AS deadlineAt,
  created_at AS createdAt, updated_at AS updatedAt
`;

function isStatus(value: unknown): value is ApplicationStatus {
  return typeof value === 'string' && (APPLICATION_STATUSES as readonly string[]).includes(value);
}

function isValidDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
}

function isRepeatable(value: unknown): value is RepeatableStatus {
  return typeof value === 'string' && (REPEATABLE_STATUSES as readonly string[]).includes(value);
}

const STAGE_RANK: Record<ApplicationStatus, number> = {
  applied: 0,
  oa: 1,
  interview: 2,
  offer: 3,
  rejected: 4,
  withdrawn: 4,
};

function requiredText(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} is required.`);
  if (value.trim().length > max) throw new Error(`${label} is too long.`);
  return value.trim();
}

function optionalText(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`Invalid ${label.toLowerCase()}.`);
  if (value.length > max) throw new Error(`${label} is too long.`);
  return value.trim();
}

function validate(input: unknown): ApplicationInput {
  const raw = (input ?? {}) as Record<string, unknown>;
  const company = requiredText(raw.company, 'Company');
  const role = requiredText(raw.role, 'Role');

  const link = optionalText(raw.link, 'Link', 2000);
  if (link && !/^https?:\/\//.test(link)) throw new Error('The link should start with http:// or https://');

  if (!isStatus(raw.status)) throw new Error('Pick a valid status.');
  if (!isValidDate(raw.appliedAt)) throw new Error('Pick a valid applied date.');
  if (raw.deadlineAt != null && !isValidDate(raw.deadlineAt)) throw new Error('Pick a valid deadline.');

  return {
    company,
    role,
    status: raw.status,
    link,
    location: optionalText(raw.location, 'Location', 200),
    notes: optionalText(raw.notes, 'Notes', 5000),
    appliedAt: new Date(raw.appliedAt).toISOString(),
    deadlineAt: raw.deadlineAt == null ? null : new Date(raw.deadlineAt as string).toISOString(),
  };
}

export function listApplications(): Application[] {
  return getDb()
    .prepare(`SELECT ${COLUMNS} FROM applications ORDER BY applied_at DESC`)
    .all() as unknown as Application[];
}

export function getApplication(id: string): ApplicationDetail | null {
  const app = getDb().prepare(`SELECT ${COLUMNS} FROM applications WHERE id = ?`).get(id) as
    | Application
    | undefined;
  if (!app) return null;

  const history = getDb()
    .prepare(
      'SELECT id, status, changed_at AS changedAt, label FROM status_history WHERE application_id = ? ORDER BY changed_at, id',
    )
    .all(id) as unknown as StatusChange[];

  return { ...app, history };
}

function recordStatus(applicationId: string, status: ApplicationStatus, changedAt: string): void {
  getDb()
    .prepare('INSERT INTO status_history (application_id, status, changed_at) VALUES (?, ?, ?)')
    .run(applicationId, status, changedAt);
}

function moveTimeline(applicationId: string, from: ApplicationStatus, to: ApplicationStatus, at: string): void {
  if (from === to) return;

  const history = getDb()
    .prepare('SELECT id, status FROM status_history WHERE application_id = ? ORDER BY changed_at, id')
    .all(applicationId) as { id: number; status: ApplicationStatus }[];

  const latest = history.findLastIndex((h) => h.status === to);
  if (latest === -1) {
    recordStatus(applicationId, to, at);
    return;
  }

  const remove = getDb().prepare('DELETE FROM status_history WHERE id = ?');
  for (const later of history.slice(latest + 1)) {
    if (STAGE_RANK[later.status] > STAGE_RANK[to]) remove.run(later.id);
  }
}

export function createApplication(input: unknown): Application {
  const clean = validate(input);
  const now = new Date().toISOString();
  const app: Application = { id: `app-${randomUUID()}`, ...clean, createdAt: now, updatedAt: now };

  transaction(() => {
    getDb()
      .prepare(
        `INSERT INTO applications
           (id, company, role, status, link, location, notes, applied_at, deadline_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        app.id,
        app.company,
        app.role,
        app.status,
        app.link,
        app.location,
        app.notes,
        app.appliedAt,
        app.deadlineAt,
        app.createdAt,
        app.updatedAt,
      );

    recordStatus(app.id, 'applied', app.appliedAt);
    if (app.status !== 'applied') recordStatus(app.id, app.status, now);
  });

  return app;
}

export function updateApplication(id: string, input: unknown): void {
  const clean = validate(input);
  const now = new Date().toISOString();

  transaction(() => {
    const current = getDb().prepare('SELECT status FROM applications WHERE id = ?').get(id) as
      | { status: ApplicationStatus }
      | undefined;
    if (!current) throw new Error('That application no longer exists.');

    getDb()
      .prepare(
        `UPDATE applications
           SET company = ?, role = ?, status = ?, link = ?, location = ?, notes = ?,
               applied_at = ?, deadline_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        clean.company,
        clean.role,
        clean.status,
        clean.link,
        clean.location,
        clean.notes,
        clean.appliedAt,
        clean.deadlineAt,
        now,
        id,
      );

    moveTimeline(id, current.status, clean.status, now);

    getDb()
      .prepare("UPDATE status_history SET changed_at = ? WHERE application_id = ? AND status = 'applied'")
      .run(clean.appliedAt, id);
  });
}

export function setApplicationStatus(id: string, status: unknown, at?: unknown): void {
  if (!isStatus(status)) throw new Error('Pick a valid status.');
  if (at !== undefined && !isValidDate(at)) throw new Error('Pick a valid date.');
  const now = new Date().toISOString();
  const changedAt = at === undefined ? now : new Date(at as string).toISOString();

  transaction(() => {
    const current = getDb().prepare('SELECT status FROM applications WHERE id = ?').get(id) as
      | { status: ApplicationStatus }
      | undefined;
    if (!current) throw new Error('That application no longer exists.');
    if (current.status === status) return;

    getDb().prepare('UPDATE applications SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
    moveTimeline(id, current.status, status, changedAt);
  });
}

export function setStatusDate(historyId: unknown, date: unknown): void {
  if (typeof historyId !== 'number' || !Number.isInteger(historyId)) throw new Error('Invalid timeline entry.');
  if (!isValidDate(date)) throw new Error('Pick a valid date.');

  const result = getDb()
    .prepare("UPDATE status_history SET changed_at = ?, user_set_date = 1 WHERE id = ? AND status != 'applied'")
    .run(new Date(date).toISOString(), historyId);
  if (result.changes === 0) throw new Error('That timeline entry can’t be changed here.');
}

export function addTimelineEntry(applicationId: unknown, input: unknown): void {
  if (typeof applicationId !== 'string') throw new Error('Invalid application ID.');
  const raw = (input ?? {}) as Record<string, unknown>;
  if (!isRepeatable(raw.status)) throw new Error('Only online assessments and interviews can be added as rounds.');
  if (!isValidDate(raw.changedAt)) throw new Error('Pick a valid date.');
  const label = optionalText(raw.label, 'Name', 100);
  const status = raw.status;

  transaction(() => {
    const current = getDb().prepare('SELECT status FROM applications WHERE id = ?').get(applicationId) as
      | { status: ApplicationStatus }
      | undefined;
    if (!current) throw new Error('That application no longer exists.');

    getDb()
      .prepare('INSERT INTO status_history (application_id, status, changed_at, label, user_set_date) VALUES (?, ?, ?, ?, 1)')
      .run(applicationId, status, new Date(raw.changedAt as string).toISOString(), label);

    const isActive = STAGE_RANK[current.status] < STAGE_RANK.offer;
    if (isActive && STAGE_RANK[status] > STAGE_RANK[current.status]) {
      getDb()
        .prepare('UPDATE applications SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, new Date().toISOString(), applicationId);
    }
  });
}

export function setStatusLabel(historyId: unknown, label: unknown): void {
  if (typeof historyId !== 'number' || !Number.isInteger(historyId)) throw new Error('Invalid timeline entry.');
  const clean = optionalText(label, 'Name', 100);
  const result = getDb().prepare('UPDATE status_history SET label = ? WHERE id = ?').run(clean, historyId);
  if (result.changes === 0) throw new Error('That timeline entry no longer exists.');
}

export function deleteTimelineEntry(historyId: unknown): void {
  if (typeof historyId !== 'number' || !Number.isInteger(historyId)) throw new Error('Invalid timeline entry.');

  transaction(() => {
    const entry = getDb()
      .prepare(
        `SELECT h.application_id AS applicationId, h.status, a.status AS currentStatus
         FROM status_history h JOIN applications a ON a.id = h.application_id
         WHERE h.id = ?`,
      )
      .get(historyId) as { applicationId: string; status: ApplicationStatus; currentStatus: ApplicationStatus } | undefined;
    if (!entry) throw new Error('That timeline entry no longer exists.');
    if (entry.status === 'applied') throw new Error('The Applied entry can’t be removed.');

    if (entry.status === entry.currentStatus) {
      const { n } = getDb()
        .prepare('SELECT COUNT(*) AS n FROM status_history WHERE application_id = ? AND status = ?')
        .get(entry.applicationId, entry.status) as { n: number };
      if (n <= 1) throw new Error('This is the only entry for the current status. Change the status instead.');
    }

    getDb().prepare('DELETE FROM status_history WHERE id = ?').run(historyId);
  });
}

export function deleteApplication(id: string): void {
  getDb().prepare('DELETE FROM applications WHERE id = ?').run(id);
}

export interface TrackerEvent {
  id: string;
  kind: 'deadline' | 'round';
  applicationId: string;
  company: string;
  role: string;
  status: ApplicationStatus;
  label: string;
  at: string;
}

const ACTIVE = "('applied', 'oa', 'interview', 'offer')";

export function getTrackerEvents(from: string, to: string): TrackerEvent[] {
  const deadlines = getDb()
    .prepare(
      `SELECT 'deadline-' || id AS id, 'deadline' AS kind, id AS applicationId, company, role, status,
              '' AS label, deadline_at AS at
       FROM applications
       WHERE status IN ${ACTIVE} AND deadline_at IS NOT NULL AND deadline_at >= ? AND deadline_at < ?`,
    )
    .all(from, to) as unknown as TrackerEvent[];

  const rounds = getDb()
    .prepare(
      `SELECT 'round-' || h.id AS id, 'round' AS kind, a.id AS applicationId, a.company, a.role, h.status,
              h.label, h.changed_at AS at
       FROM status_history h JOIN applications a ON a.id = h.application_id
       WHERE h.status IN ('oa', 'interview') AND h.user_set_date = 1 AND a.status IN ${ACTIVE}
         AND h.changed_at >= ? AND h.changed_at < ?`,
    )
    .all(from, to) as unknown as TrackerEvent[];

  return [...deadlines, ...rounds];
}