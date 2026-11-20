import { powerMonitor } from 'electron';
import type { ClassifiedEmail, FoundEmail, SyncResult } from '../shared/types';
import { getDb, transaction } from './db';
import { gmailFetch, listAccounts, NeedsReconnectError } from './google';
import { listApplications } from './applications';
import { classifyEmail } from './classify';
import { getVerdicts, runAi } from './ai';

const FIRST_SYNC_DAYS = 60;
const OVERLAP_MS = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 60;
const MAX_MESSAGES_PER_SYNC = 300;
const PARALLEL_REQUESTS = 5;
const SYNC_EVERY_MS = 30 * 60 * 1000;

const HIRING_SENDERS = [
  'greenhouse.io',
  'greenhouse-mail.io',
  'lever.co',
  'myworkday.com',
  'myworkdayjobs.com',
  'ashbyhq.com',
  'smartrecruiters.com',
  'icims.com',
  'jobvite.com',
  'successfactors.com',
  'taleo.net',
  'eightfold.ai',
  'avature.net',
  'hackerrank.com',
  'codesignal.com',
  'codility.com',
  'hirevue.com',
];

const PHRASES = [
  'thank you for applying',
  'thanks for applying',
  'thank you for your application',
  'thanks for your application',
  'thank you for your interest',
  'thanks for your interest',
  'application received',
  'received your application',
  'application has been received',
  'application has been submitted',
  'your application to',
  'your application for',
  'application was sent',
  'application sent to',
  'online assessment',
  'technical assessment',
  'coding assessment',
  'schedule an interview',
  'schedule your interview',
  'interview invitation',
  'invitation to interview',
  'invite you to interview',
  'phone screen',
  'pleased to offer',
  'offer letter',
  'offer of employment',
  'not moving forward',
  'not to move forward',
  'not be moving forward',
  'move forward with other candidates',
  'pursue other candidates',
  'decided to move forward with',
];


const OTHER_TABS = ['promotions', 'social'];

export function buildQuery(after: Date, blocked: string[] = []): string {
  const seconds = Math.floor(after.getTime() / 1000);
  const notOtherTabs = OTHER_TABS.map((tab) => `-category:${tab}`);
  const notBlocked = blocked.map((pattern) => `-from:${pattern.replace(/^@/, '')}`);
  const anyOf = [...HIRING_SENDERS.map((d) => `from:${d}`), ...PHRASES.map((p) => `"${p}"`)];
  return [`after:${seconds}`, ...notOtherTabs, ...notBlocked, `{${anyOf.join(' ')}}`].join(' ');
}

export function isBlocked(address: string, patterns: string[]): boolean {
  return patterns.some((pattern) => {
    if (!pattern.startsWith('@')) return address === pattern;
    const domain = pattern.slice(1);
    return address.endsWith(`@${domain}`) || address.endsWith(`.${domain}`);
  });
}

export function listBlockedSenders(): string[] {
  const rows = getDb().prepare('SELECT pattern FROM blocked_senders ORDER BY pattern').all() as { pattern: string }[];
  return rows.map((r) => r.pattern);
}

export function blockSender(pattern: unknown): void {
  if (typeof pattern !== 'string') throw new Error('Invalid sender.');
  const clean = pattern.trim().toLowerCase();
  if (!/^[^\s@]*@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('That doesn’t look like an email address or domain.');

  transaction(() => {
    getDb()
      .prepare('INSERT OR IGNORE INTO blocked_senders (pattern, created_at) VALUES (?, ?)')
      .run(clean, new Date().toISOString());
    const saved = getDb().prepare('SELECT account_email, id, from_address FROM emails').all() as {
      account_email: string;
      id: string;
      from_address: string;
    }[];
    const remove = getDb().prepare('DELETE FROM emails WHERE account_email = ? AND id = ?');
    for (const e of saved) {
      if (isBlocked(e.from_address, [clean])) remove.run(e.account_email, e.id);
    }
  });
}

export function unblockSender(pattern: unknown): void {
  if (typeof pattern !== 'string') throw new Error('Invalid sender.');
  transaction(() => {
    getDb().prepare('DELETE FROM blocked_senders WHERE pattern = ?').run(pattern);
    getDb().prepare('UPDATE google_accounts SET last_synced_at = NULL').run();
  });
}

export interface GmailMessage {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate: string;
  payload?: { headers?: { name: string; value: string }[] };
}

export function parseFrom(header: string): { name: string; address: string } {
  const match = header.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (match) {
    const address = match[2].trim().toLowerCase();
    return { name: match[1].trim() || address, address };
  }
  const address = header.trim().toLowerCase();
  return { name: address, address };
}

export function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function toFoundEmail(account: string, message: GmailMessage): FoundEmail {
  const header = (name: string) =>
    message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
  const from = parseFrom(header('From'));
  return {
    account,
    id: message.id,
    threadId: message.threadId,
    fromName: from.name,
    fromAddress: from.address,
    subject: header('Subject') || '(no subject)',
    snippet: decodeEntities(message.snippet ?? ''),
    receivedAt: new Date(Number(message.internalDate)).toISOString(),
  };
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function searchMessageIds(account: string, query: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ q: query, maxResults: '100' });
    if (pageToken) params.set('pageToken', pageToken);
    const page = await gmailFetch<{ messages?: { id: string }[]; nextPageToken?: string }>(
      account,
      `/users/me/messages?${params}`,
    );
    ids.push(...(page.messages ?? []).map((m) => m.id));
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < MAX_MESSAGES_PER_SYNC);
  return ids.slice(0, MAX_MESSAGES_PER_SYNC);
}

export async function syncAccount(account: string, lastSyncedAt: string | null): Promise<number> {
  const startedAt = new Date();
  const since = lastSyncedAt
    ? new Date(new Date(lastSyncedAt).getTime() - OVERLAP_MS)
    : new Date(startedAt.getTime() - FIRST_SYNC_DAYS * 24 * 60 * 60 * 1000);
  
  const blocked = listBlockedSenders();
  const ids = await searchMessageIds(account, buildQuery(since, blocked));

  const known = new Set(
    (getDb().prepare('SELECT id FROM emails WHERE account_email = ?').all(account) as { id: string }[]).map(
      (r) => r.id,
    ),
  );
  const newIds = ids.filter((id) => !known.has(id));

  const params = new URLSearchParams({ format: 'metadata' });
  params.append('metadataHeaders', 'From');
  params.append('metadataHeaders', 'Subject');
  const messages = await mapLimit(newIds, PARALLEL_REQUESTS, (id) =>
    gmailFetch<GmailMessage>(account, `/users/me/messages/${id}?${params}`),
  );

  const insert = getDb().prepare(
    `INSERT OR IGNORE INTO emails
       (account_email, id, thread_id, from_name, from_address, subject, snippet, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const keepAfter = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let added = 0;
  transaction(() => {
    for (const m of messages) {
      const e = toFoundEmail(account, m);
      if (isBlocked(e.fromAddress, blocked)) continue;
      insert.run(e.account, e.id, e.threadId, e.fromName, e.fromAddress, e.subject, e.snippet, e.receivedAt);
      added++;
    }
    getDb().prepare('UPDATE google_accounts SET last_synced_at = ? WHERE email = ?').run(startedAt.toISOString(), account);
    getDb().prepare('DELETE FROM emails WHERE received_at < ?').run(keepAfter);
  });
  return added;
}

let syncing: Promise<SyncResult[]> | null = null;

export function syncAllAccounts(): Promise<SyncResult[]> {
  if (syncing) return syncing;
  syncing = (async () => {
    const results: SyncResult[] = [];
    for (const account of listAccounts()) {
      if (account.needsReconnect) {
        results.push({ email: account.email, added: 0, error: 'Sign-in expired, reconnect to keep checking.' });
        continue;
      }
      try {
        results.push({ email: account.email, added: await syncAccount(account.email, account.lastSyncedAt) });
      } catch (err) {
        const message =
          err instanceof NeedsReconnectError ? 'Sign-in expired, reconnect to keep checking.' : (err as Error).message;
        results.push({ email: account.email, added: 0, error: message });
      }
    }
    return results;
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

export async function rescanAllAccounts(): Promise<SyncResult[]> {
  await syncing;
  getDb().prepare('UPDATE google_accounts SET last_synced_at = NULL').run();
  return syncAllAccounts();
}

export function listFoundEmails(limit = 50): FoundEmail[] {
  return getDb()
    .prepare(
      `SELECT account_email AS account, id, thread_id AS threadId, from_name AS fromName,
              from_address AS fromAddress, subject, snippet, received_at AS receivedAt
       FROM emails ORDER BY received_at DESC LIMIT ?`,
    )
    .all(limit) as unknown as FoundEmail[];
}

export function listClassifiedEmails(): ClassifiedEmail[] {
  const apps = listApplications();
  const verdicts = getVerdicts();
  return listFoundEmails().map((email) => classifyEmail(email, apps, verdicts.get(`${email.account}/${email.id}`)));
}

export function runAiOnFoundEmails(): Promise<number> {
  return runAi(listFoundEmails(), listApplications());
}
export function startEmailSync(): void {
  const run = () => {
    syncAllAccounts()
      .then(() => runAiOnFoundEmails())
      .catch((err) => console.error('Email check failed:', err));
  };
  setTimeout(run, 10_000);
  setInterval(run, SYNC_EVERY_MS);
  powerMonitor.on('resume', run);
}

