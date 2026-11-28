import {
  STATUS_LABELS,
  type Application,
  type ApplicationStatus,
  type FlowLink,
  type FlowNode,
  type Stats,
} from '../shared/types';
import { listApplications } from './applications';
import { getDb } from './db';

const STAGES: ApplicationStatus[] = ['applied', 'oa', 'interview', 'offer'];

const WAITING_LABEL: Partial<Record<ApplicationStatus, string>> = {
  applied: 'No reply yet',
  oa: 'Waiting after OA',
  interview: 'Waiting after interview',
};

const DAY_MS = 24 * 60 * 60 * 1000;

export interface HistoryRow {
  applicationId: string;
  status: ApplicationStatus;
  changedAt: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const rate = (part: number, whole: number) => (whole === 0 ? null : part / whole);

export function computeStats(apps: Application[], history: HistoryRow[], now: Date): Stats {
  const timelines = new Map<string, HistoryRow[]>(apps.map((a) => [a.id, []]));
  for (const row of history) timelines.get(row.applicationId)?.push(row);
  for (const rows of timelines.values()) rows.sort((a, b) => a.changedAt.localeCompare(b.changedAt));

  const nodes = new Map<string, FlowNode>();
  const links = new Map<string, FlowLink>();

  function countNode(node: Omit<FlowNode, 'value'>) {
    const existing = nodes.get(node.id);
    if (existing) existing.value++;
    else nodes.set(node.id, { ...node, value: 1 });
  }
  function countLink(source: string, target: string) {
    const key = `${source}→${target}`;
    const existing = links.get(key);
    if (existing) existing.value++;
    else links.set(key, { source, target, value: 1 });
  }

  let responded = 0;
  let interviewed = 0;
  const daysToResponse: number[] = [];
  const daysToInterview: number[] = [];

  for (const app of apps) {
    const timeline = timelines.get(app.id) ?? [];

    const reached = STAGES.filter((stage) => stage === 'applied' || timeline.some((h) => h.status === stage));
    for (const stage of reached) {
      countNode({ id: stage, label: STATUS_LABELS[stage], column: STAGES.indexOf(stage), kind: 'stage', status: stage });
    }
    for (let i = 1; i < reached.length; i++) countLink(reached[i - 1], reached[i]);

    const last = reached[reached.length - 1];
    const column = STAGES.indexOf(last) + 1;
    let ending: Omit<FlowNode, 'value'> | null = null;
    if (app.status === 'rejected') {
      ending = { id: `${last}:rejected`, label: 'Rejected', column, kind: 'rejected' };
    } else if (app.status === 'withdrawn') {
      ending = { id: `${last}:withdrawn`, label: 'Withdrawn', column, kind: 'withdrawn' };
    } else if (last !== 'offer') {
      ending = { id: `${last}:waiting`, label: WAITING_LABEL[last] ?? 'Waiting', column, kind: 'waiting' };
    }
    if (ending) {
      countNode(ending);
      countLink(last, ending.id);
    }

    const applied = new Date(app.appliedAt).getTime();
    const firstReply = timeline.find((h) => h.status !== 'applied' && h.status !== 'withdrawn');
    if (firstReply) {
      responded++;
      daysToResponse.push(Math.max(0, (new Date(firstReply.changedAt).getTime() - applied) / DAY_MS));
    }
    const firstInterview = timeline.find((h) => h.status === 'interview');
    if (firstInterview || app.status === 'offer') interviewed++;
    if (firstInterview) {
      daysToInterview.push(Math.max(0, (new Date(firstInterview.changedAt).getTime() - applied) / DAY_MS));
    }
  }

  const daysAgo = (iso: string) => (now.getTime() - new Date(iso).getTime()) / DAY_MS;
  const roundDays = (days: number | null) => (days === null ? null : Math.round(days));

  return {
    total: apps.length,
    active: apps.filter((a) => a.status !== 'rejected' && a.status !== 'withdrawn').length,
    responseRate: rate(responded, apps.length),
    interviewRate: rate(interviewed, apps.length),
    offers: apps.filter((a) => a.status === 'offer').length,
    medianDaysToResponse: roundDays(median(daysToResponse)),
    medianDaysToInterview: roundDays(median(daysToInterview)),
    appliedLast7Days: apps.filter((a) => daysAgo(a.appliedAt) <= 7).length,
    appliedLast30Days: apps.filter((a) => daysAgo(a.appliedAt) <= 30).length,
    noReplyOver30Days: apps.filter((a) => a.status === 'applied' && daysAgo(a.appliedAt) > 30).length,
    nodes: [...nodes.values()],
    links: [...links.values()],
  };
}

export function getStats(): Stats {
  const history = getDb()
    .prepare('SELECT application_id AS applicationId, status, changed_at AS changedAt FROM status_history')
    .all() as unknown as HistoryRow[];
  return computeStats(listApplications(), history, new Date());
}