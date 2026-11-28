import {
  STAGE_RANK,
  type AiVerdict,
  type Application,
  type ApplicationStatus,
  type ClassifiedEmail,
  type EmailKind,
  type FoundEmail,
  type Suggestion,
} from '../shared/types';

interface Rule {
  kind: Exclude<EmailKind, 'other'>;
  name: string;
  pattern?: RegExp;
  sender?: RegExp;
}

export const RULES: Rule[] = [
  { kind: 'rejection', name: 'not moving forward', pattern: /\bnot (?:be )?moving forward\b/ },
  { kind: 'rejection', name: 'not to move forward', pattern: /\bnot to (?:move|proceed) forward\b/ },
  { kind: 'rejection', name: 'other candidates', pattern: /\b(?:with|pursue) other (?:candidates|applicants)\b/ },
  { kind: 'rejection', name: 'regret to inform', pattern: /\bregret to inform\b/ },
  { kind: 'rejection', name: 'unfortunately', pattern: /\bunfortunately,? (?:we|after|at this time|the)\b/ },
  { kind: 'rejection', name: 'no longer considered', pattern: /\bno longer (?:under consideration|being considered)\b/ },
  { kind: 'rejection', name: 'position filled', pattern: /\b(?:position|role) has been filled\b/ },
  { kind: 'offer', name: 'offer you the position', pattern: /\bto offer you (?:the|a|an) (?:position|role|internship|job)\b/ },
  { kind: 'offer', name: 'extend an offer', pattern: /\bextend (?:you )?(?:an|this|the) offer\b/ },
  { kind: 'offer', name: 'offer letter', pattern: /\boffer (?:letter|of employment)\b/ },
  { kind: 'interview', name: 'video interview site', sender: /@(?:[\w-]+\.)*hirevue\.com$/ },
  { kind: 'interview', name: 'schedule interview', pattern: /\bschedule (?:an?|your) (?:interview|phone screen|call|chat)\b/ },
  { kind: 'interview', name: 'invite to interview', pattern: /\binvit(?:e|ation)(?: you)? (?:to|for) (?:an? )?(?:interview|phone screen|superday|onsite)\b/ },
  { kind: 'interview', name: 'interview invitation', pattern: /\binterview (?:invitation|request|availability)\b/ },
  { kind: 'interview', name: 'phone screen', pattern: /\bphone screen\b/ },
  { kind: 'interview', name: 'superday / onsite', pattern: /\b(?:superday|onsite interview|final round)\b/ },
  { kind: 'oa', name: 'assessment site', sender: /@(?:[\w-]+\.)*(?:hackerrank|codesignal|codility)\.com$/ },
  { kind: 'oa', name: 'assessment', pattern: /\b(?:online|technical|coding) (?:assessment|challenge|test)\b/ },
  { kind: 'confirmation', name: 'thank you for applying', pattern: /\bthanks? (?:you )?for (?:applying|your application|your interest)\b/ },
  { kind: 'confirmation', name: 'application sent', pattern: /\bapplication (?:was )?sent to\b/ },
  { kind: 'confirmation', name: 'application received', pattern: /\b(?:application (?:has been |was )?(?:received|submitted)|received your application)\b/ },
];

function textOf(email: FoundEmail): string {
  return `${email.subject} \n ${email.snippet}`
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ');
}

export function classifyKind(email: FoundEmail): { kind: EmailKind; rule: string | null } {
  const text = textOf(email);
  for (const rule of RULES) {
    if (rule.pattern?.test(text) || rule.sender?.test(email.fromAddress)) {
      return { kind: rule.kind, rule: `${rule.kind}: ${rule.name}` };
    }
  }
  return { kind: 'other', rule: null };
}

const GO_BETWEEN_DOMAINS =
  /(?:^|\.)(?:joinhandshake|linkedin|indeed|greenhouse|greenhouse-mail|lever|myworkday|myworkdayjobs|ashbyhq|smartrecruiters|icims|jobvite|successfactors|taleo|eightfold|avature|hackerrank|codesignal|codility|hirevue|gmail|outlook|yahoo|ucsb)\.\w+$/;

export function normalizeCompany(text: string): string {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|plc|gmbh)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function searchableText(email: FoundEmail): string {
  const parts = [email.subject, email.snippet, email.fromName];
  const [local, domain = ''] = email.fromAddress.split('@');
  if (/(?:^|\.)myworkday\.com$/.test(domain)) parts.push(local);
  if (!GO_BETWEEN_DOMAINS.test(domain)) {
    const labels = domain.split('.');
    parts.push(labels[labels.length - 2] ?? '');
  }
  return ` ${normalizeCompany(parts.join(' '))} `;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function matchApplication(email: FoundEmail, apps: Application[]): Application | null {
  return findApplication(searchableText(email), email.receivedAt, apps);
}

export function matchCompanyName(name: string, receivedAt: string, apps: Application[]): Application | null {
  return findApplication(` ${normalizeCompany(name)} `, receivedAt, apps);
}

function findApplication(text: string, receivedAt: string, apps: Application[]): Application | null {
  const received = new Date(receivedAt).getTime();
  const candidates = apps.filter((app) => {
    const name = normalizeCompany(app.company);
    if (!name) return false;
    if (received < new Date(app.appliedAt).getTime() - DAY_MS) return false;
    return text.includes(` ${name} `);
  });

  const active = (app: Application) => STAGE_RANK[app.status] < STAGE_RANK.rejected;
  candidates.sort(
    (a, b) =>
      normalizeCompany(b.company).length - normalizeCompany(a.company).length ||
      Number(active(b)) - Number(active(a)) ||
      b.appliedAt.localeCompare(a.appliedAt),
  );
  return candidates[0] ?? null;
}

const SENDER_NAME_NOISE =
  /\b(?:university |campus |early careers? |technical )?(?:recruiting|recruitment|careers?|talent(?: acquisition)?|hiring(?: team)?|jobs|team|hr|people)\b|\bvia \w+.*$|[-|–—].*$/gi;

const WORD = String.raw`[A-Z0-9&](?:[\w&'-]|\.(?=\w))*`;
const COMPANY_NAME = String.raw`(${WORD}(?: (?:${WORD}|of|and))*)`;

const COMPANY_PATTERNS = [
  new RegExp(String.raw`[Aa]pplication (?:was )?sent to ${COMPANY_NAME}`),
  new RegExp(String.raw`(?:[Pp]osition|[Rr]ole|[Ii]nternship|[Oo]pportunity|[Pp]rogram) (?:at|with) ${COMPANY_NAME}`),
  new RegExp(String.raw`(?:[Aa]pplying|[Aa]pplication|[Ii]nterest) (?:to|at|with|in) ${COMPANY_NAME}`),
];

const ROLE_PATTERN =
  /((?:[A-Z0-9(][\w/&+'()-]* ){0,6}(?:Intern|Internship|Co-op|Engineer|Developer|Analyst|Scientist|Researcher|Technician)s?)\b/;

export function guessRoleFromEmail(email: FoundEmail): string {
  for (const text of [email.subject, email.snippet]) {
    const role = text.match(ROLE_PATTERN)?.[1]?.trim();
    if (role) return role.slice(0, 120);
  }
  return '';
}

export function guessCompanyFromEmail(email: FoundEmail): string | null {
  const text = `${email.subject}\n${email.snippet}`.replace(/[\u2018\u2019]/g, "'");
  for (const pattern of COMPANY_PATTERNS) {
    const name = text.match(pattern)?.[1]?.trim();
    if (name && name.length >= 2 && !/^(?:The|Our|This|A|An)$/.test(name)) return name;
  }

  const [local, domain = ''] = email.fromAddress.split('@');
  if (/(?:^|\.)myworkday\.com$/.test(domain) && local) {
    return local.charAt(0).toUpperCase() + local.slice(1);
  }
  if (/(?:^|\.)(?:greenhouse|greenhouse-mail|lever|ashbyhq|smartrecruiters|jobvite|icims)\.\w+$/.test(domain)) {
    const name = email.fromName.replace(SENDER_NAME_NOISE, '').trim();
    if (name && !name.includes('@') && !/^(?:no-?reply|notifications?|greenhouse|lever|ashby)$/i.test(name)) {
      return name;
    }
  }
  return null;
}

const KIND_TO_STATUS: Partial<Record<EmailKind, ApplicationStatus>> = {
  oa: 'oa',
  interview: 'interview',
  offer: 'offer',
  rejection: 'rejected',
};

export function suggest(email: FoundEmail, kind: EmailKind, app: Application | null, guess: string | null): Suggestion | null {
  if (!app) {
     return kind === 'confirmation' && guess
      ? { type: 'create', company: guess, role: guessRoleFromEmail(email), appliedAt: email.receivedAt }
      : null;
  }

  const status = KIND_TO_STATUS[kind];
  if (!status) return null;

  const finished = STAGE_RANK[app.status] >= STAGE_RANK.rejected;
  if (finished) return null;
  if (STAGE_RANK[status] <= STAGE_RANK[app.status]) return null;
  return { type: 'status', applicationId: app.id, status };
}

export function classifyEmail(email: FoundEmail, apps: Application[], ai?: AiVerdict): ClassifiedEmail {
  let { kind, rule } = classifyKind(email);
  if (kind === 'other' && ai) {
    if (ai.kind === 'unrelated') {
      rule = `ai (${ai.model}): not about an application`;
    } else {
      kind = ai.kind;
      rule = `ai (${ai.model})`;
    }
  }

  let app: Application | null = null;
  let guess: string | null = null;
  if (kind !== 'other') {
    app = matchApplication(email, apps) ?? (ai?.company ? matchCompanyName(ai.company, email.receivedAt, apps) : null);
    guess = app ? null : (guessCompanyFromEmail(email) ?? ai?.company ?? null);
  }

  return {
    ...email,
    kind,
    rule,
    applicationId: app?.id ?? null,
    company: app?.company ?? guess,
    suggestion: kind === 'other' ? null : suggest(email, kind, app, guess),
  };
}

export function needsAi(classified: ClassifiedEmail): boolean {
  return classified.kind === 'other' || classified.company === null;
}