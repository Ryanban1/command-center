import type { ClassifiedEmail } from '../shared/types';
import { createApplication, setApplicationStatus } from './applications';
import { getDb } from './db';
import { listClassifiedEmails } from './gmailSync';

const key = (account: string, id: string) => `${account}/${id}`;

function decidedKeys(): Set<string> {
  const rows = getDb().prepare('SELECT account_email, id FROM email_decisions').all() as {
    account_email: string;
    id: string;
  }[];
  return new Set(rows.map((r) => key(r.account_email, r.id)));
}

export function listSuggestions(): ClassifiedEmail[] {
  const decided = decidedKeys();
  return listClassifiedEmails()
    .filter((e) => e.suggestion && !decided.has(key(e.account, e.id)))
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
}

function recordDecision(account: string, id: string, decision: 'accepted' | 'dismissed'): void {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO email_decisions (account_email, id, decision, decided_at) VALUES (?, ?, ?, ?)`,
    )
    .run(account, id, decision, new Date().toISOString());
}

function findOpenSuggestion(account: unknown, id: unknown): ClassifiedEmail {
  if (typeof account !== 'string' || typeof id !== 'string') throw new Error('Invalid suggestion.');
  const email = listSuggestions().find((e) => e.account === account && e.id === id);
  if (!email?.suggestion) throw new Error('That suggestion no longer applies. It may already be done.');
  return email;
}

export function acceptSuggestion(account: unknown, id: unknown, edits: unknown): string {
  const email = findOpenSuggestion(account, id);
  const suggestion = email.suggestion!;

  let applicationId: string;
  if (suggestion.type === 'status') {
    setApplicationStatus(suggestion.applicationId, suggestion.status, email.receivedAt);
    applicationId = suggestion.applicationId;
  } else {
    const { company, role } = (edits ?? {}) as { company?: unknown; role?: unknown };
    const created = createApplication({
      company: typeof company === 'string' ? company : suggestion.company,
      role: typeof role === 'string' ? role : suggestion.role,
      status: 'applied',
      link: '',
      location: '',
      notes: `Added from an email: "${email.subject}"`,
      appliedAt: suggestion.appliedAt,
      deadlineAt: null,
    });
    applicationId = created.id;
  }

  recordDecision(email.account, email.id, 'accepted');
  return applicationId;
}

export function dismissSuggestion(account: unknown, id: unknown): void {
  const email = findOpenSuggestion(account, id);
  recordDecision(email.account, email.id, 'dismissed');
}