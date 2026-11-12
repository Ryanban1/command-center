import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ManualItemInput } from '../shared/types';

export interface ManualItem extends ManualItemInput {
  id: string;
}

interface UserData {
  completedIds: string[];
  manualItems: ManualItem[];
  notified: { key: string; dueAt: string }[];
}

const dataPath = () => path.join(app.getPath('userData'), 'user-data.json');

function load(): UserData {
  try {
    const data = JSON.parse(fs.readFileSync(dataPath(), 'utf8'));
    return {
      completedIds: Array.isArray(data.completedIds) ? data.completedIds : [],
      manualItems: Array.isArray(data.manualItems) ? data.manualItems : [],
      notified: Array.isArray(data.notified) ? data.notified : [],
    };
  } catch {
    return { completedIds: [], manualItems: [], notified: [] };
  }
}

function save(data: UserData): void {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const tmp = `${dataPath()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, dataPath());
}

export function getCompletedIds(): Set<string> {
  return new Set(load().completedIds);
}

export function setDone(id: string, done: boolean): void {
  const completed = getCompletedIds();
  if (done) completed.add(id);
  else completed.delete(id);
  save({ ...load(), completedIds: [...completed] });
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
  return load().manualItems;
}

export function addManualItem(input: unknown): ManualItem {
  const item: ManualItem = { id: `manual-${randomUUID()}`, ...validate(input) };
  const data = load();
  save({ ...data, manualItems: [...data.manualItems, item] });
  return item;
}

export function updateManualItem(id: string, input: unknown): void {
  const clean = validate(input);
  const data = load();
  if (!data.manualItems.some((m) => m.id === id)) throw new Error('That item no longer exists.');
  save({ ...data, manualItems: data.manualItems.map((m) => (m.id === id ? { id, ...clean } : m)) });
}

export function deleteManualItem(id: string): void {
  const data = load();
  save({
    ...data,
    manualItems: data.manualItems.filter((m) => m.id !== id),
    completedIds: data.completedIds.filter((c) => c !== id),
  });
}

export function getNotifiedKeys(): Set<string> {
    return new Set(load().notified.map((n) => n.key));
}

export function markNotified(entries: { key: string; dueAt: string }[]): void {
    const data = load();
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const kept = data.notified.filter((n) => new Date(n.dueAt).getTime() > weekAgo);
    save({ ...data, notified: [...kept, ...entries] });
}

export function clearNotified(): void {
  save({ ...load(), notified: [] });
}