import type { Assignment, DashboardData, DashboardItem, FetchResult } from '../shared/types';
import { fetchAssignments } from './canvas';
import { getCompletedIds, getManualItems } from './store';

let lastCanvas: FetchResult<Assignment> | null = null;

export async function getDashboardData({ refetch }: { refetch:boolean }): Promise<DashboardData> {
    if (refetch || !lastCanvas) {
        lastCanvas = await fetchAssignments(7, 7);
    }
    const canvas = lastCanvas;
    const completed = getCompletedIds();

    const canvasItems: DashboardItem[] = canvas.ok
        ? canvas.items.map((a) => ({ ...a, source: 'canvas', done: completed.has(a.id) }))
        : [];
    const manualItems: DashboardItem[] = getManualItems().map((m) => ({
        ...m,
        url: null,
        source: 'manual',
        done: completed.has(m.id),
    }));

    return {
        items: [...canvasItems, ...manualItems].sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
        canvasError: canvas.ok ? null : canvas.error,
        fetchedAt: canvas.ok ? canvas.fetchedAt : new Date().toISOString(),
    };
}