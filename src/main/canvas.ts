import { net } from 'electron';
import ICAL from 'ical.js';
import type { Assignment, FetchResult } from '../shared/types';
import { getCanvasFeedUrl, getCanvasUrl } from './settings';

export interface FeedEvent {
  uid: string;
  summary: string;
  url: string | null;
  start: Date;
  isDateOnly: boolean;
}

export function parseFeed(icsText: string): FeedEvent[] {
  const calendar = new ICAL.Component(ICAL.parse(icsText));

  return calendar.getAllSubcomponents('vevent').map((vevent) => {
    const event = new ICAL.Event(vevent);
    const url = vevent.getFirstPropertyValue('url');
    return {
      uid: event.uid,
      summary: event.summary ?? '',
      url: typeof url === 'string' ? url : null,
      start: event.startDate.toJSDate(),
      isDateOnly: event.startDate.isDate,
    };
  });
}

export function splitSummary(summary: string): { title: string; course: string } {
  const match = summary.match(/^(.*)\s*\[([^\]]+)\]\s*$/);
  if (!match) return { title: summary.trim(), course: '' };
  return { title: match[1].trim(), course: match[2].trim() };
}

export function assignmentLink(event: FeedEvent, baseUrl: string): string {
  if (!event.url) return baseUrl;
  try {
    const url = new URL(event.url);
    const courseId = url.searchParams.get('include_contexts')?.match(/^course_(\d+)$/)?.[1];
    const assignmentId = url.hash.match(/^#assignment_(\d+)$/)?.[1] ?? event.uid.match(/^event-assignment-(\d+)$/)?.[1];
    if (courseId && assignmentId) {
      return `${url.origin}/courses/${courseId}/assignments/${assignmentId}`;
    }
  } catch {
    // Not a valid URL: fall through to the original link
  }
  return event.url;
}

export function toAssignments(
  events: FeedEvent[],
  baseUrl: string,
  from: Date,
  to: Date,
): Assignment[] {
  return events
    .filter((e) => e.uid.startsWith('event-assignment-'))
    .map((e) => {
      const due = new Date(e.start);
      if (e.isDateOnly) due.setHours(23, 59, 0, 0);
      return { event: e, due };
    })
    .filter(({ due }) => due >= from && due < to)
    .map(({ event, due }) => {
      const { title, course } = splitSummary(event.summary);
      return {
        id: event.uid,
        title,
        course,
        dueAt: due.toISOString(),
        url: assignmentLink(event, baseUrl),
      };
    })
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export async function fetchAssignments(pastDays = 7, futureDays = 7): Promise<FetchResult<Assignment>> {
  const feedUrl = getCanvasFeedUrl();
  if (!feedUrl) {
    return { ok: false, error: 'Canvas is not connected yet.' };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = new Date(today);
  from.setDate(from.getDate() - pastDays);
  const to = new Date(today);
  to.setDate(to.getDate() + futureDays);

  let text: string;
  try {
    const res = await net.fetch(feedUrl);
    if (!res.ok) {
      return { ok: false, error: `Canvas returned an error (HTTP ${res.status}). Check the feed link.` };
    }
    text = await res.text();
  } catch (err) {
    return { ok: false, error: `Couldn't reach Canvas: ${(err as Error).message}` };
  }

  try {
    return {
      ok: true,
      items: toAssignments(parseFeed(text), getCanvasUrl(), from, to),
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return { ok: false, error: "Couldn't read the calendar feed. Is the link correct?" };
  }
}