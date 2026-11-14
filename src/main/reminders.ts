import { Notification , powerMonitor } from 'electron';
import type { DashboardData, DashboardItem } from '../shared/types.js';
import { getDashboardData } from './dashboard.js';
import { getNotifiedKeys, markNotified } from './store.js';

const CHECK_EVERY_MS = 15 * 60 * 1000;
const NOTIFY_WITHIN_MS = 24 * 60 * 60 * 1000;
const QUIET_START_HOUR = 22;
const QUIET_END_HOUR = 8;

export function reminderKey(item: DashboardItem): string {
  return `${item.id}@${item.dueAt}`;
}

export function itemsToNotify(items: DashboardItem[], notified: Set<string>, now: Date): DashboardItem[] {
    return items.filter((item) => {
        const msUntilDue = new Date(item.dueAt).getTime() - now.getTime();
        return !item.done && msUntilDue > 0 && msUntilDue <= NOTIFY_WITHIN_MS && !notified.has(reminderKey(item));
    });
}

export function isQuietHours(now: Date): boolean {
    const hour = now.getHours();
    return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

export function countNeedsAttention(items: DashboardItem[], now: Date): number {
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);
    return items.filter((i) => !i.done && new Date(i.dueAt) <= endOfToday).length;
}

export function notificationText(items: DashboardItem[], now: Date): { title: string; body: string } {
  if (items.length === 1) {
    const item = items[0];
    const due = new Date(item.dueAt);
    const day = due.toDateString() === now.toDateString() ? 'today' : 'tomorrow';
    const body = item.course ? `${item.title} · ${item.course}` : item.title;
    if (item.allDay) return { title: day === 'today' ? 'Today' : 'Tomorrow', body };
    const time = due.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return { title: `Due ${day} at ${time}`, body };
  }
  const names = items.slice(0, 3).map((i) => i.title);
  const more = items.length > 3 ? `, and ${items.length - 3} more` : '';
  return { title: `${items.length} things in the next 24 hours`, body: names.join(', ') + more };
}

interface ReminderOptions {
    onData: (data: DashboardData) => void;
    onNotificationClick: () => void;
}

const activeNotifications = new Set<Notification>();

let running = false;

export async function checkNow(options: ReminderOptions, force = false): Promise<void> {
    if (running) return;
    running = true;
    try {
        const data = await getDashboardData({ refetch: true });
        options.onData(data);

        const now = new Date();
        
        if (!force && isQuietHours(now)) return;
        if (!Notification.isSupported()) return;
        
        const due = itemsToNotify(data.items, getNotifiedKeys(), now);
        if (due.length === 0) return;

        const { title, body } = notificationText(due, now);
        const notification = new Notification({ title, body });
        activeNotifications.add(notification);
        notification.on('click', () => {
            activeNotifications.delete(notification);
            options.onNotificationClick();
        });
        notification.on('close', () => activeNotifications.delete(notification));
        notification.show();

        markNotified(due.map((item) => ({ key: reminderKey(item), dueAt: item.dueAt })));
    } catch (err) {
        console.error('Background check failed:', err);
    } finally {
        running = false;
    }
}

export function startBackgroundChecks(options: ReminderOptions): void {
    setTimeout(() => checkNow(options), 5_000);
    setInterval(() => checkNow(options), CHECK_EVERY_MS);
    powerMonitor.on('resume', () => checkNow(options));
}