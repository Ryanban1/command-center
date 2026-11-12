import { Application } from "./shared/types";

export function friendlyError(err: unknown): string {
    return (err as Error).message.split('Error: ').pop() ?? 'Something went wrong.';
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateInput(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toTimeInput(d: Date): string {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "Nov 14" */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/* ---------- Duplicate applications ---------- */

/** Lowercase and squash extra spaces, so "NVIDIA " and "nvidia" count as the same name. */
function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Another application with the same company and role, if there is one. Pure, so it's easy to test. */
export function findDuplicate(
  apps: Application[],
  company: string,
  role: string,
  excludeId?: string,
): Application | undefined {
  if (!company.trim() || !role.trim()) return undefined;
  return apps.find(
    (a) => a.id !== excludeId && normalize(a.company) === normalize(company) && normalize(a.role) === normalize(role),
  );
}

const JOB_BOARDS: { host: RegExp; from: 'path' | 'subdomain' }[] = [
  { host: /(^|\.)greenhouse\.io$/, from: 'path' },
  { host: /(^|\.)lever\.co$/, from: 'path' },
  { host: /(^|\.)ashbyhq\.com$/, from: 'path' },
  { host: /(^|\.)smartrecruiters\.com$/, from: 'path' },
  { host: /(^|\.)myworkdayjobs\.com$/, from: 'subdomain' },
  { host: /(^|\.)icims\.com$/, from: 'subdomain' },
];

const AGGREGATORS = /(^|\.)(linkedin|indeed|handshake|joinhandshake|glassdoor|wellfound|simplify)\./;

export function guessCompany(link: string): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return '';
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (AGGREGATORS.test(host)) return '';

  const board = JOB_BOARDS.find((b) => b.host.test(host));
  let name: string;
  if (board?.from === 'path') {
    name = url.pathname.split('/').find(Boolean) ?? '';
  } else if (board?.from === 'subdomain') {
    name = host.split('.')[0];
  } else {
    const parts = host.split('.');
    name = parts.length >= 2 ? parts[parts.length - 2] : '';
  }

  return name
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}