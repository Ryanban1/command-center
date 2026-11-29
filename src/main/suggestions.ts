import type { ClassifiedEmail } from '../shared/types';
import { createApplication, setApplicationStatus } from './applications';
import { getDb } from './db';
import { guessRoleFromEmail } from './classify';
import { listClassifiedEmails } from './gmailSync';

const key = (account: string, id: string) => `${account}/${id}`;

function decidedKeys(): Set<string> {
  const rows = getDb().prepare('SELECT account_email, id FROM email_decisions').all() as {
    account_email: string;
    id: string;
  }[];
  return new Set(rows.map((r) => key(r.account_email, r.id)));
}

/**
 * Every found email, with its suggestion as you can act on it right now:
 * - emails you already accepted or dismissed have no suggestion;
 * - a confirmation email that only matches an application created from a *different*
 *   email is offered as a new application (e.g. three separate Google applications).
 */
export function listEmailsWithSuggestions(): ClassifiedEmail[] {
  const decided = decidedKeys();
  const createdFrom = createdFromKeys();
  return listClassifiedEmails().map((e) => {
    const k = key(e.account, e.id);
    if (decided.has(k)) return { ...e, suggestion: null };
    if (!e.suggestion && e.kind === 'confirmation' && e.applicationId && e.company) {
      const source = createdFrom.get(e.applicationId);
      if (source && source !== k) {
        return {
          ...e,
          suggestion: { type: 'create', company: e.company, role: guessRoleFromEmail(e), appliedAt: e.receivedAt },
        };
      }
    }
    return e;
  });
}

export function listSuggestions(): ClassifiedEmail[] {
  return listEmailsWithSuggestions()
    .filter((e) => e.suggestion)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
}

/** application id → the email it was created from */
function createdFromKeys(): Map<string, string> {
  const rows = getDb()
    .prepare(`SELECT account_email, id, application_id FROM email_decisions WHERE application_id IS NOT NULL`)
    .all() as { account_email: string; id: string; application_id: string }[];
  return new Map(rows.map((r) => [r.application_id, key(r.account_email, r.id)]));
}

function recordDecision(
  account: string,
  id: string,
  decision: 'accepted' | 'dismissed',
  createdApplicationId: string | null = null,
): void {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO email_decisions (account_email, id, decision, decided_at, application_id)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(account, id, decision, new Date().toISOString(), createdApplicationId);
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

  recordDecision(email.account, email.id, 'accepted', suggestion.type === 'create' ? applicationId : null);
  return applicationId;
}

export function dismissSuggestion(account: unknown, id: unknown): void {
  const email = findOpenSuggestion(account, id);
  recordDecision(email.account, email.id, 'dismissed');
}