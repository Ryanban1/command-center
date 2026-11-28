import { useCallback, useEffect, useState } from 'react';
import { APPLICATION_STATUSES, EMAIL_KINDS, EMAIL_KIND_LABELS, STATUS_LABELS, type AiStatus, type Suggestion, type Application, type ApplicationDetail, type ApplicationInput, type ApplicationStatus, type RepeatableStatus, type StatusChange, type TimelineEntryInput, type GoogleAccount, type ClassifiedEmail } from './shared/types';
import { findDuplicate, formatDate, friendlyError, toDateInput, toTimeInput } from './ui-helpers';
import StatsView from './Stats';

type Filter = 'active' | 'all' | ApplicationStatus;

type Panel = 
  | { mode: 'closed' } 
  | { mode: 'add' } 
  | { mode: 'gmail' }
  | { mode: 'edit'; id: string }
  | { mode: 'suggestions' };

const ACTIVE_STATUSES: ApplicationStatus[] = ['applied', 'oa', 'interview', 'offer'];

export default function Tracker() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('active');
  const [panel, setPanel] = useState<Panel>({ mode: 'closed' });
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<ClassifiedEmail[]>([]);
  const [view, setView] = useState<'list' | 'stats'>('list');

  const load = useCallback(async () => {
    const [list, open] = await Promise.all([window.api.listApplications(), window.api.listSuggestions()]);
    setApps(list);
    setSuggestions(open);
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  useEffect(() => {
    return window.api.onTrackerSelect((id) => setPanel({ mode: 'edit', id }));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanel({ mode: 'closed' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function changeStatus(app: Application, status: ApplicationStatus) {
    setError('');
    setApps((prev) => prev?.map((a) => (a.id === app.id ? { ...a, status } : a)) ?? null);
    try {
      await window.api.setApplicationStatus(app.id, status);
    } catch (err) {
      setError(friendlyError(err));
    }
    load();
  }

  const closePanel = () => setPanel({ mode: 'closed' });

  if (!apps) return null;

  const visible = filterApplications(apps, filter, query);

  return (
    <main className="tracker">
      <header>
        <h1>Applications</h1>
        <div className="view-switch" role="tablist">
          <button
            role="tab"
            aria-selected={view === 'list'}
            onClick={() => setView('list')}
          >
            List
          </button>
          <button
            role="tab"
            aria-selected={view === 'stats'}
            onClick={() => setView('stats')}
          >
            Stats
          </button>
        </div>
        {view === 'list' && (
          <input
            className="search"
            type="search"
            placeholder="Search company, role, notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <button className="add-button" onClick={() => setPanel({ mode: 'add' })}>
          + Add application
        </button>
                {suggestions.length > 0 && (
          <button
            className="suggestions-button"
            onClick={() => setPanel({ mode: 'suggestions' })}
            title="Updates found in your email"
          >
            📬 {suggestions.length}
          </button>
        )}
        <button
          className="gmail-button"
          onClick={() => setPanel({ mode: 'gmail' })}
          title="Connect Gmail accounts"
        >
          ✉️ Gmail
        </button>
      </header>

      <FilterBar apps={apps} filter={filter} onChange={setFilter} />

      {error && <p className="error">{error}</p>}

      <div className="tracker-body">
        {view === 'stats' ? (
          <div className="table-wrap stats-wrap">
            <StatsView apps={apps} />
          </div>
        ) : (
        <div className="table-wrap">
          {visible.length === 0 ? (
            <p className="empty-state">
              {apps.length === 0 ? 'No applications yet. Click “+ Add application” to start.' : 'Nothing matches this search or filter.'}
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Applied</th>
                  <th>Deadline</th>
                  <th aria-label="Link" />
                </tr>
              </thead>
              <tbody>
                {visible.map((app) => (
                  <ApplicationRow
                    key={app.id}
                    app={app}
                    selected={panel.mode === 'edit' && panel.id === app.id}
                    onOpen={() => setPanel({ mode: 'edit', id: app.id })}
                    onStatusChange={changeStatus}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>
        )}

        {panel.mode !== 'closed' && (
          <aside className="panel">
            <button className="panel-close" onClick={closePanel} title="Close (Esc)" aria-label="Close panel">
              ×
            </button>
            {panel.mode === 'suggestions' ? (
              <SuggestionsPanel
                suggestions={suggestions}
                apps={apps}
                onChanged={load}
                onOpenApp={(id) => setPanel({ mode: 'edit', id })}
              />
            ) : panel.mode === 'gmail' ? (
              <GmailPanel />
            ) : panel.mode === 'add' ? (
              <ApplicationForm
                key="new"
                apps={apps}
                onSaved={(saved) => {
                  load();
                  setPanel({ mode: 'edit', id: saved.id });
                }}
                onCancel={closePanel}
              />
            ) : (
              <DetailPanel
                key={panel.id}
                id={panel.id}
                apps={apps}
                onChanged={load}
                onDeleted={() => {
                  closePanel();
                  load();
                }}
                onClose={closePanel}
              />
            )}
          </aside>
        )}
      </div>
    </main>
  );
}

function filterApplications(apps: Application[], filter: Filter, query: string): Application[] {
  const q = query.trim().toLowerCase();
  return apps.filter((app) => {
    const matchesFilter =
      filter === 'all' || (filter === 'active' ? ACTIVE_STATUSES.includes(app.status) : app.status === filter);
    const matchesQuery =
      !q || [app.company, app.role, app.location, app.notes].some((field) => field.toLowerCase().includes(q));
    return matchesFilter && matchesQuery;
  });
}

function FilterBar(props: { apps: Application[]; filter: Filter; onChange: (f: Filter) => void }) {
  const count = (f: Filter) => filterApplications(props.apps, f, '').length;
  const options: Filter[] = ['active', 'all', ...APPLICATION_STATUSES];

  return (
    <nav className="filters">
      {options.map((f) => (
        <button
          key={f}
          className={f === props.filter ? 'filter selected' : 'filter'}
          onClick={() => props.onChange(f)}
        >
          {f === 'active' ? 'Active' : f === 'all' ? 'All' : STATUS_LABELS[f]}
          <span className="count">{count(f)}</span>
        </button>
      ))}
    </nav>
  );
}

function ApplicationRow(props: {
  app: Application;
  selected: boolean;
  onOpen: () => void;
  onStatusChange: (app: Application, status: ApplicationStatus) => void;
}) {
  const { app } = props;
  return (
    <tr className={props.selected ? 'selected' : ''} onClick={props.onOpen}>
      <td className="company">{app.company}</td>
      <td>
        {app.role}
        {app.location && <span className="muted"> · {app.location}</span>}
      </td>
      <td>
        <select
          className={`status status-${app.status}`}
          value={app.status}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => props.onStatusChange(app, e.target.value as ApplicationStatus)}
        >
          {APPLICATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </td>
      <td className="muted">{formatDate(app.appliedAt)}</td>
      <td className={isSoon(app.deadlineAt) ? 'soon' : 'muted'}>
        {app.deadlineAt ? formatDate(app.deadlineAt) : '—'}
      </td>
      <td>
        {app.link && (
          <button
            className="link-button"
            title="Open job posting"
            onClick={(e) => {
              e.stopPropagation();
              window.api.openJobLink(app.link);
            }}
          >
            ↗
          </button>
        )}
      </td>
    </tr>
  );
}

function DetailPanel(props: {
  id: string;
  apps: Application[];
  onChanged: () => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [timelineError, setTimelineError] = useState('');
  const summary = props.apps.find((a) => a.id === props.id);

  const reload = useCallback(async () => {
    setDetail(await window.api.getApplication(props.id));
  }, [props.id]);

  useEffect(() => {
    reload();
  }, [reload, summary?.updatedAt]);

  async function timelineAction(action: () => Promise<void>): Promise<boolean> {
    setTimelineError('');
    try {
      await action();
      reload();
      return true;
    } catch (err) {
      setTimelineError(friendlyError(err));
      return false;
    }
  }

  const timeline: TimelineActions = {
    onDateChange: (id, date) =>
      timelineAction(() => window.api.setStatusDate(id, new Date(`${date}T12:00`).toISOString())),
    onLabelChange: (id, label) => timelineAction(() => window.api.setStatusLabel(id, label)),
    onDelete: (id) => timelineAction(() => window.api.deleteTimelineEntry(id)),
    onAdd: async (input) => {
      const ok = await timelineAction(() => window.api.addTimelineEntry(props.id, input));
      if (ok) props.onChanged();
      return ok;
    },
  };

  async function remove() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    await window.api.deleteApplication(props.id);
    props.onDeleted();
  }

  if (!summary) return null;
  if (!detail) return <p className="muted">Loading…</p>;

  return (
    <>
      <ApplicationForm
        key={detail.updatedAt}
        existing={detail}
        apps={props.apps}
        onSaved={props.onChanged}
        onCancel={props.onClose}
      />
      <Timeline history={detail.history} {...timeline} />
      {timelineError && <p className="error">{timelineError}</p>}
      <button className="danger delete-button" onClick={remove}>
        {confirmingDelete ? 'Really delete this application?' : 'Delete application'}
      </button>
    </>
  );
}

interface TimelineActions {
  onDateChange: (historyId: number, date: string) => Promise<boolean>;
  onLabelChange: (historyId: number, label: string) => Promise<boolean>;
  onDelete: (historyId: number) => Promise<boolean>;
  onAdd: (input: TimelineEntryInput) => Promise<boolean>;
}

function Timeline(props: { history: StatusChange[] } & TimelineActions) {
  return (
    <section className="timeline">
      <h2>Timeline</h2>
      <ol>
        {props.history.map((change) => (
          <TimelineRow key={change.id} change={change} {...props} />
        ))}
      </ol>
      <AddRound onAdd={props.onAdd} />
    </section>
  );
}

function TimelineRow(props: { change: StatusChange } & TimelineActions) {
  const { change } = props;
  const statusName = STATUS_LABELS[change.status];
  const [label, setLabel] = useState(change.label);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function saveLabel() {
    if (label.trim() !== change.label) props.onLabelChange(change.id, label.trim());
  }

  return (
    <li>
      <span className={`dot status-${change.status}`} />
      <div className="entry">
        <input
          className="entry-name"
          value={label}
          placeholder={statusName}
          maxLength={100}
          title="Click to rename"
          onChange={(e) => setLabel(e.target.value)}
          onBlur={saveLabel}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {/* Once renamed, still show which stage it is */}
        {change.label && <span className="entry-status">{statusName}</span>}
      </div>
      {change.status === 'applied' ? (
        <span className="entry-date muted" title="Change this with “Applied on” above">
          {formatDate(change.changedAt)}
        </span>
      ) : (
        <input
          type="date"
          className="entry-date timeline-date"
          value={toDateInput(new Date(change.changedAt))}
          onChange={(e) => e.target.value && props.onDateChange(change.id, e.target.value)}
          title="When this happened"
        />
      )}
      {change.status !== 'applied' ? (
        <button
          className={confirmingDelete ? 'entry-delete confirming' : 'entry-delete'}
          title="Remove this entry"
          onClick={() => (confirmingDelete ? props.onDelete(change.id) : setConfirmingDelete(true))}
          onBlur={() => setConfirmingDelete(false)}
        >
          {confirmingDelete ? 'Delete?' : '×'}
        </button>
      ) : (
        <span className="entry-delete-spacer" />
      )}
    </li>
  );
}

function AddRound(props: { onAdd: (input: TimelineEntryInput) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<RepeatableStatus>('interview');
  const [date, setDate] = useState(toDateInput(new Date()));
  const [label, setLabel] = useState('');

  if (!open) {
    return (
      <button className="add-round" onClick={() => setOpen(true)}>
        + Add round
      </button>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await props.onAdd({ status, changedAt: new Date(`${date}T12:00`).toISOString(), label });
    if (ok) {
      setOpen(false);
      setLabel('');
    }
  }

  return (
    <form className="add-round-form" onSubmit={submit}>
      <div className="row">
        <select value={status} onChange={(e) => setStatus(e.target.value as RepeatableStatus)}>
          <option value="oa">{STATUS_LABELS.oa}</option>
          <option value="interview">{STATUS_LABELS.interview}</option>
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Name (optional), e.g. Final interview"
        maxLength={100}
        autoFocus
      />
      <div className="buttons">
        <span className="spacer" />
        <button type="button" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={!date}>
          Add
        </button>
      </div>
    </form>
  );
}

function ApplicationForm(props: {
  existing?: Application;
  apps: Application[];
  onSaved: (app: Application) => void;
  onCancel: () => void;
}) {
  const e = props.existing;
  const deadline = e?.deadlineAt ? new Date(e.deadlineAt) : null;

  const [company, setCompany] = useState(e?.company ?? '');
  const [role, setRole] = useState(e?.role ?? '');
  const [status, setStatus] = useState<ApplicationStatus>(e?.status ?? 'applied');
  const [link, setLink] = useState(e?.link ?? '');
  const [location, setLocation] = useState(e?.location ?? '');
  const [notes, setNotes] = useState(e?.notes ?? '');
  const [appliedDate, setAppliedDate] = useState(toDateInput(e ? new Date(e.appliedAt) : new Date()));
  const [deadlineDate, setDeadlineDate] = useState(deadline ? toDateInput(deadline) : '');
  const [deadlineTime, setDeadlineTime] = useState(deadline ? toTimeInput(deadline) : '23:59');
  const [error, setError] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  const duplicate = findDuplicate(props.apps, company, role, e?.id);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError('');

    if (duplicate && !allowDuplicate) {
      setAllowDuplicate(true);
      return;
    }

    const input: ApplicationInput = {
      company,
      role,
      status,
      link,
      location,
      notes,
      appliedAt: new Date(`${appliedDate}T12:00`).toISOString(),
      deadlineAt: deadlineDate ? new Date(`${deadlineDate}T${deadlineTime || '23:59'}`).toISOString() : null,
    };

    try {
      if (e) {
        await window.api.updateApplication(e.id, input);
        props.onSaved({ ...e, ...input });
      } else {
        props.onSaved(await window.api.createApplication(input));
      }
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <div className="form">
      <h1>{e ? `${e.company}` : 'Add an application'}</h1>
      <form onSubmit={save}>
        <div className="row">
          <label>
            Company
            <input
              value={company}
              onChange={(ev) => {
                setCompany(ev.target.value);
                setAllowDuplicate(false); 
              }}
              placeholder="NVIDIA"
              autoFocus={!e}
            />
          </label>
          <label>
            Role
            <input
              value={role}
              onChange={(ev) => {
                setRole(ev.target.value);
                setAllowDuplicate(false);
              }}
              placeholder="Hardware Engineering Intern"
            />
          </label>
        </div>

        <div className="row">
          <label>
            Status
            <select value={status} onChange={(ev) => setStatus(ev.target.value as ApplicationStatus)}>
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Applied on
            <input type="date" value={appliedDate} onChange={(ev) => setAppliedDate(ev.target.value)} />
          </label>
        </div>

        <label>
          <span>
            Job posting link <span className="muted">(optional)</span>
          </span>
          <input value={link} onChange={(ev) => setLink(ev.target.value)} placeholder="https://…" />
        </label>

        <label>
          <span>
            Location <span className="muted">(optional)</span>
          </span>
          <input value={location} onChange={(ev) => setLocation(ev.target.value)} placeholder="Santa Clara, CA" />
        </label>

        <div className="row">
          <label>
            <span>
              Deadline <span className="muted">(optional)</span>
            </span>
            <input type="date" value={deadlineDate} onChange={(ev) => setDeadlineDate(ev.target.value)} />
          </label>
          <label>
            Time
            <input
              type="time"
              value={deadlineTime}
              disabled={!deadlineDate}
              onChange={(ev) => setDeadlineTime(ev.target.value)}
            />
          </label>
        </div>

        <label>
          <span>
            Notes <span className="muted">(optional)</span>
          </span>
          <textarea
            rows={4}
            value={notes}
            onChange={(ev) => setNotes(ev.target.value)}
            placeholder="Referral, recruiter name, OA platform…"
          />
        </label>

        {duplicate && allowDuplicate && (
          <p className="warning">
            You already have <b>{duplicate.company}</b> – {duplicate.role} ({STATUS_LABELS[duplicate.status]}, applied{' '}
            {formatDate(duplicate.appliedAt)}). Save anyway?
          </p>
        )}
        {error && <p className="error">{error}</p>}

        <div className="buttons">
          <span className="spacer" />
          <button type="button" onClick={props.onCancel}>
            {e ? 'Close' : 'Cancel'}
          </button>
          <button type="submit" className="primary" disabled={!company.trim() || !role.trim() || !appliedDate}>
            {duplicate && allowDuplicate ? 'Save anyway' : e ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </div>
  );
}

function isSoon(iso: string | null): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000;
}

function formatChecked(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? `Today ${time}` : `${formatDate(iso)}, ${time}`;
}

function SuggestionsPanel(props: {
  suggestions: ClassifiedEmail[];
  apps: Application[];
  onChanged: () => void;
  onOpenApp: (id: string) => void;
}) {
  return (
    <div className="suggestions-panel">
      <h2>From your email</h2>
      {props.suggestions.length === 0 ? (
        <p className="empty-state">All caught up. New suggestions show up here after each email check.</p>
      ) : (
        <ul className="suggestions">
          {props.suggestions.map((email) => (
            <SuggestionCard
              key={`${email.account}/${email.id}`}
              email={email}
              apps={props.apps}
              onDone={props.onChanged}
              onOpenApp={props.onOpenApp}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SuggestionCard(props: {
  email: ClassifiedEmail;
  apps: Application[];
  onDone: () => void;
  onOpenApp: (id: string) => void;
}) {
  const { email } = props;
  const suggestion = email.suggestion!;
  const isCreate = suggestion.type === 'create';
  const [company, setCompany] = useState(isCreate ? suggestion.company : '');
  const [role, setRole] = useState(isCreate ? suggestion.role : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const app = suggestion.type === 'status' ? props.apps.find((a) => a.id === suggestion.applicationId) : undefined;
  const canAccept = !busy && (!isCreate || (company.trim() !== '' && role.trim() !== ''));

  async function decide(accept: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (accept) {
        await window.api.acceptSuggestion(email.account, email.id, isCreate ? { company, role } : undefined);
      } else {
        await window.api.dismissSuggestion(email.account, email.id);
      }
      props.onDone();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <li className="suggestion">
      <div className="suggestion-meta">
        <span className={`kind kind-${email.kind}`} title={email.rule ?? undefined}>
          {EMAIL_KIND_LABELS[email.kind]}
          {email.rule?.startsWith('ai') && ' · AI'}
        </span>
        <span>{formatDate(email.receivedAt)}</span>
        <button className="inline-link" onClick={() => window.api.openEmail(email.account, email.threadId)}>
          View email
        </button>
      </div>
      <div className="suggestion-subject" title={email.snippet}>
        {email.subject}
      </div>
      <div className="suggestion-from">{email.fromName}</div>

      {suggestion.type === 'status' ? (
        <p className="suggestion-change">
          Move{' '}
          <button className="inline-link" onClick={() => props.onOpenApp(suggestion.applicationId)}>
            {app ? `${app.company} · ${app.role}` : 'this application'}
          </button>{' '}
          {app && <>from {STATUS_LABELS[app.status]} </>}to <strong>{STATUS_LABELS[suggestion.status]}</strong>
        </p>
      ) : (
        <div className="suggestion-create">
          <p className="suggestion-change">Add a new application, applied {formatDate(suggestion.appliedAt)}:</p>
          <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Company" />
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role (e.g. Hardware Intern)" />
        </div>
      )}

      <div className="suggestion-actions">
        <button className="primary" onClick={() => decide(true)} disabled={!canAccept}>
          {isCreate ? 'Add' : 'Accept'}
        </button>
        <button onClick={() => decide(false)} disabled={busy}>
          Dismiss
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </li>
  );
}

function GmailPanel() {
  const [accounts, setAccounts] = useState<GoogleAccount[] | null>(null);
  const [emails, setEmails] = useState<ClassifiedEmail[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiReading, setAiReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    window.api.listGoogleAccounts().then(setAccounts, (err) => setError(friendlyError(err)));
    window.api.listFoundEmails().then(setEmails, (err) => setError(friendlyError(err)));
    window.api.listBlockedSenders().then(setBlocked, (err) => setError(friendlyError(err)));
    window.api.getAiStatus().then(setAiStatus, () => setAiStatus({ state: 'not-running' }));
  }, []);

  async function readWithAi() {
    setAiReading(true);
    try {
      const read = await window.api.runAi();
      if (read > 0) setSummary(`The AI read ${read} email${read === 1 ? '' : 's'} the rules couldn’t.`);
      load();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setAiReading(false);
    }
  }

  useEffect(load, [load]);

  async function checkNow(rescan = false) {
    setChecking(true);
    setError(null);
    setSummary(null);
    try {
      const results = rescan ? await window.api.rescanGmail() : await window.api.syncGmail();
      const added = results.reduce((total, r) => total + r.added, 0);
      const problems = results.filter((r) => r.error).map((r) => `${r.email}: ${r.error}`);
      setSummary(added === 0 ? 'No new emails.' : `Found ${added} new email${added === 1 ? '' : 's'}.`);
      if (problems.length > 0) setError(problems.join('\n'));
      load();
      readWithAi();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setChecking(false);
    }
  }

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      await window.api.connectGoogleAccount();
      load();
      checkNow();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect(email: string) {
    if (confirming !== email) {
      setConfirming(email);
      return;
    }
    setConfirming(null);
    try {
      await window.api.disconnectGoogleAccount(email);
      load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }
  
  async function hide(pattern: string) {
    try {
      await window.api.blockSender(pattern);
      load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function unhide(pattern: string) {
    try {
      await window.api.unblockSender(pattern);
      load();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  if (!accounts) return null;

  return (
    <div className="gmail-panel">
      <h2>Gmail accounts</h2>
      <p className="hint">
        Read-only access, so Command Center can spot application emails. It can’t send, delete or change anything.
      </p>

      {accounts.length === 0 && <p className="empty-state">No accounts connected yet.</p>}

      <ul className="accounts">
        {accounts.map((a) => (
          <li key={a.email} className={a.needsReconnect ? 'account expired' : 'account'}>
            <div className="account-info">
              <strong>{a.email}</strong>
              <span>
                {a.needsReconnect
                  ? 'Sign-in expired, reconnect to keep checking'
                  : `Last checked: ${formatChecked(a.lastSyncedAt)}`}
              </span>
            </div>
            {a.needsReconnect && (
              <button onClick={connect} disabled={busy}>
                Reconnect
              </button>
            )}
            <button className="danger" onClick={() => disconnect(a.email)} onBlur={() => setConfirming(null)}>
              {confirming === a.email ? 'Really?' : 'Disconnect'}
            </button>
          </li>
        ))}
      </ul>

      <div className="gmail-actions">
        <button className="primary" onClick={connect} disabled={busy}>
          {busy ? 'Waiting for you in the browser…' : '+ Connect a Gmail account'}
        </button>
        {accounts.length > 0 && (
          <button onClick={() => checkNow()} disabled={checking}>
            {checking ? 'Checking…' : 'Check now'}
          </button>
        )}
        {accounts.length > 0 && (
          <button onClick={() => checkNow(true)} disabled={checking} title="Search the last 90 days again">
            Re-scan
          </button>
        )}
      </div>
      {summary && <p className="hint">{summary}</p>}
      {aiStatus && (
        <AiStatusLine status={aiStatus} reading={aiReading} onRecheck={load} onRun={readWithAi} />
      )}
      {error && <p className="error">{error}</p>}

      {emails.length > 0 && (
        <>
          <h3>Found emails ({emails.length})</h3>
          <p className="hint">{kindCounts(emails)}</p>
          <ul className="found-emails">
            {emails.map((e) => (
              <li key={`${e.account}/${e.id}`} title={e.snippet}>
                <div className="found-actions">
                  <button onClick={() => hide(e.fromAddress)}>Hide sender</button>
                  <button onClick={() => hide(`@${domainOf(e.fromAddress)}`)}>
                    Hide all @{domainOf(e.fromAddress)}
                  </button>
                </div>
                <div className="found-top">
                  <span className="found-from">{e.fromName}</span>
                  <span className="found-date">{formatDate(e.receivedAt)}</span>
                </div>
                <div className="found-subject">{e.subject}</div>
                <div className="found-verdict">
                  <span className={`kind kind-${e.kind}`} title={e.rule ?? 'No rule matched'}>
                    {EMAIL_KIND_LABELS[e.kind]}
                    {e.rule?.startsWith('ai') && ' · AI'}
                  </span>
                  {e.company && (
                    <span className={e.applicationId ? 'found-company' : 'found-company guess'}>
                      {e.applicationId ? e.company : `${e.company}?`}
                    </span>
                  )}
                  {e.suggestion && <span className="found-suggestion">→ {describeSuggestion(e.suggestion)}</span>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {blocked.length > 0 && (
        <details className="hidden-senders">
          <summary>Hidden senders ({blocked.length})</summary>
          <ul>
            {blocked.map((pattern) => (
              <li key={pattern}>
                <span>{pattern}</span>
                <button onClick={() => unhide(pattern)}>Unhide</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function AiStatusLine(props: { status: AiStatus; reading: boolean; onRecheck: () => void; onRun: () => void }) {
  const { status, reading } = props;
  if (status.state === 'ready') {
    return (
      <p className="ai-status">
        🤖 Local AI ({status.model}) reads emails the rules can’t.{' '}
        {reading ? <em>Reading…</em> : <button onClick={props.onRun}>Read now</button>}
      </p>
    );
  }
  return (
    <p className="ai-status off">
      {status.state === 'not-running' ? (
        <>Local AI is off. Install Ollama from ollama.com and open it, so it can read emails the rules can’t.</>
      ) : (
        <>
          Almost ready: run <code>ollama pull {status.model}</code> in Terminal to download the model.
        </>
      )}{' '}
      <button onClick={props.onRecheck}>Check again</button>
    </p>
  );
}

function kindCounts(emails: ClassifiedEmail[]): string {
  return EMAIL_KINDS.map((kind) => [kind, emails.filter((e) => e.kind === kind).length] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${EMAIL_KIND_LABELS[kind]}`)
    .join(' · ');
}

function describeSuggestion(suggestion: Suggestion): string {
  return suggestion.type === 'create'
    ? 'add this application'
    : `move to ${STATUS_LABELS[suggestion.status]}`;
}

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf('@') + 1);
}