import { STATUS_LABELS } from '../shared/types';
import type { Assignment, DashboardData, DashboardItem, FetchResult } from '../shared/types';
import { getTrackerEvents, type TrackerEvent } from './applications';
import { fetchAssignments } from './canvas';
import { getCompletedIds, getManualItems } from './store';

let lastCanvas: FetchResult<Assignment> | null = null;

const DEADLINE_NAMES = {
  applied: 'Deadline',
  oa: 'OA due',
  interview: 'Interview deadline',
  offer: 'Offer decision due',
  rejected: 'Deadline',
  withdrawn: 'Deadline',
} as const;

export function trackerItems(events: TrackerEvent[], completed: Set<string>): DashboardItem[] {
  return events.map((e) => ({
    id: e.id,
    title: `${e.company}: ${e.kind === 'deadline' ? DEADLINE_NAMES[e.status] : e.label || STATUS_LABELS[e.status]}`,
    course: e.role,
    dueAt: e.at,
    url: null,
    source: 'application',
    applicationId: e.applicationId,
    allDay: e.kind === 'round',
    done: completed.has(e.id),
  }));
}

/**
 * @param refetch true = download the Canvas feed again; false = reuse the last download
 *                (fine after a local change like checking something off).
 */
export async function getDashboardData({ refetch }: { refetch: boolean }): Promise<DashboardData> {
  if (refetch || !lastCanvas) {
    lastCanvas = await fetchAssignments(7, 7);
  }
  const canvas = lastCanvas;
  const completed = getCompletedIds();

  const canvasItems: DashboardItem[] = canvas.ok
    ? canvas.items.map((a) => ({ ...a, source: 'canvas', allDay: false, done: completed.has(a.id) }))
    : [];
  const manualItems: DashboardItem[] = getManualItems().map((m) => ({
    ...m,
    url: null,
    source: 'manual',
    allDay: false,
    done: completed.has(m.id),
  }));

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysFromToday = (n: number) => new Date(today.getTime() + n * 24 * 60 * 60 * 1000).toISOString();
  const events = getTrackerEvents(daysFromToday(-7), daysFromToday(30)).filter(
    (e) => e.kind === 'deadline' || e.at >= today.toISOString(),
  );

  return {
    items: [...canvasItems, ...manualItems, ...trackerItems(events, completed)].sort((a, b) =>
      a.dueAt.localeCompare(b.dueAt),
    ),
    canvasError: canvas.ok ? null : canvas.error,
    fetchedAt: canvas.ok ? canvas.fetchedAt : new Date().toISOString(),
  };
}