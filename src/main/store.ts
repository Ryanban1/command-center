import { randomUUID } from 'node:crypto';
import type { ManualItemInput } from '../shared/types';
import { getDb, transaction } from './db';

export interface ManualItem extends ManualItemInput {
  id: string;
}

export function getCompletedIds(): Set<string> {
  const rows = getDb().prepare('SELECT id FROM completed').all() as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

export function setDone(id: string, done: boolean): void {
  if (done) {
    getDb()
      .prepare('INSERT OR IGNORE INTO completed (id, completed_at) VALUES (?, ?)')
      .run(id, new Date().toISOString());
  } else {
    getDb().prepare('DELETE FROM completed WHERE id = ?').run(id);
  }
}

function validate(input: unknown): ManualItemInput {
  const { title, course, dueAt } = (input ?? {}) as Partial<ManualItemInput>;

  if (typeof title !== 'string' || !title.trim()) throw new Error('Give it a title.');
  if (title.trim().length > 200) throw new Error('That title is too long.');
  if (course !== undefined && typeof course !== 'string') throw new Error('Invalid course.');
  if (typeof dueAt !== 'string' || Number.isNaN(new Date(dueAt).getTime())) {
    throw new Error('Pick a valid due date.');
  }

  return { title: title.trim(), course: (course ?? '').trim(), dueAt: new Date(dueAt).toISOString() };
}

export function getManualItems(): ManualItem[] {
  return getDb()
    .prepare('SELECT id, title, course, due_at AS dueAt FROM manual_items ORDER BY due_at')
    .all() as unknown as ManualItem[];
}

export function addManualItem(input: unknown): ManualItem {
  const item: ManualItem = { id: `manual-${randomUUID()}`, ...validate(input) };
  getDb()
    .prepare('INSERT INTO manual_items (id, title, course, due_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(item.id, item.title, item.course, item.dueAt, new Date().toISOString());
  return item;
}

export function updateManualItem(id: string, input: unknown): void {
  const clean = validate(input);
  const result = getDb()
    .prepare('UPDATE manual_items SET title = ?, course = ?, due_at = ? WHERE id = ?')
    .run(clean.title, clean.course, clean.dueAt, id);
  if (result.changes === 0) throw new Error('That item no longer exists.');
}

export function deleteManualItem(id: string): void {
  transaction(() => {
    getDb().prepare('DELETE FROM manual_items WHERE id = ?').run(id);
    getDb().prepare('DELETE FROM completed WHERE id = ?').run(id);
  });
}

export function getNotifiedKeys(): Set<string> {
  const rows = getDb().prepare('SELECT key FROM notified').all() as { key: string }[];
  return new Set(rows.map((r) => r.key));
}

export function markNotified(entries: { key: string; dueAt: string }[]): void {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  transaction(() => {
    getDb().prepare('DELETE FROM notified WHERE due_at < ?').run(weekAgo);
    const insert = getDb().prepare('INSERT OR IGNORE INTO notified (key, due_at) VALUES (?, ?)');
    for (const e of entries) insert.run(e.key, e.dueAt);
  });
}

export function clearNotified(): void {
  getDb().exec('DELETE FROM notified');
}