// The application tracker's data: create, read, update, delete, plus status history.

import { randomUUID } from 'node:crypto';
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationDetail,
  type ApplicationInput,
  type ApplicationStatus,
  type StatusChange,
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
      'SELECT id, status, changed_at AS changedAt FROM status_history WHERE application_id = ? ORDER BY changed_at, id',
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

  const earlier = history.findIndex((h) => h.status === to);
  if (earlier === -1) {
    recordStatus(applicationId, to, at);
    return;
  }

  const remove = getDb().prepare('DELETE FROM status_history WHERE id = ?');
  for (const later of history.slice(earlier + 1)) remove.run(later.id);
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

export function setApplicationStatus(id: string, status: unknown): void {
  if (!isStatus(status)) throw new Error('Pick a valid status.');
  const now = new Date().toISOString();

  transaction(() => {
    const current = getDb().prepare('SELECT status FROM applications WHERE id = ?').get(id) as
      | { status: ApplicationStatus }
      | undefined;
    if (!current) throw new Error('That application no longer exists.');
    if (current.status === status) return;

    getDb().prepare('UPDATE applications SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
    moveTimeline(id, current.status, status, now);
  });
}

export function setStatusDate(historyId: unknown, date: unknown): void {
  if (typeof historyId !== 'number' || !Number.isInteger(historyId)) throw new Error('Invalid timeline entry.');
  if (!isValidDate(date)) throw new Error('Pick a valid date.');

  const result = getDb()
    .prepare("UPDATE status_history SET changed_at = ? WHERE id = ? AND status != 'applied'")
    .run(new Date(date).toISOString(), historyId);
  if (result.changes === 0) throw new Error('That timeline entry can’t be changed here.');
}

export function deleteApplication(id: string): void {
  getDb().prepare('DELETE FROM applications WHERE id = ?').run(id);
}