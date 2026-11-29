import { useCallback, useEffect, useRef, useState } from 'react';
import { APPLICATION_STATUSES, EMAIL_KINDS, EMAIL_KIND_LABELS, STATUS_LABELS, type AiStatus, type Application, type ApplicationDetail, type ApplicationInput, type ApplicationStatus, type RepeatableStatus, type StatusChange, type TimelineEntryInput, type GoogleAccount, type ClassifiedEmail } from './shared/types';
import { findDuplicate, formatDate, friendlyError, toDateInput, toTimeInput } from './ui-helpers';
import StatsView from './Stats';
import Icon from './Icon';
import Logo from './Logo';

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

  // In the email panel, the close button gets out of the way while you scroll down
  // and comes back as soon as you scroll up.
  const [closeHidden, setCloseHidden] = useState(false);
  const lastScroll = useRef(0);
  useEffect(() => {
    setCloseHidden(false);
    lastScroll.current = 0;
  }, [panel.mode]);

  function onPanelScroll(e: React.UIEvent<HTMLElement>) {
    if (panel.mode !== 'gmail') return;
    const y = e.currentTarget.scrollTop;
    const delta = y - lastScroll.current;
    if (Math.abs(delta) < 4) return;
    setCloseHidden(delta > 0 && y > 48);
    lastScroll.current = y;
  }

  if (!apps) return null;

  const visible = filterApplications(apps, filter, query);

  const isStats = view === 'stats';

  return (
    <main className="tracker">
      <Sidebar
        appCount={apps.length}
        view={view}
        panel={panel.mode}
        reviewCount={suggestions.length}
        onApplications={() => setView('list')}
        onStats={() => setView('stats')}
        onReview={() => setPanel({ mode: 'suggestions' })}
        onGmail={() => setPanel({ mode: 'gmail' })}
      />

      <section className="main">
      <div className="topbar" />
      <header className="page-header">
        <div className="page-icon">
          <Icon name={isStats ? 'chart' : 'briefcase'} size={26} />
        </div>
        <div className="page-title-row">
          <div>
            <h1>{isStats ? 'Stats' : 'Applications'}</h1>
            <p className="page-desc">
              {isStats
                ? 'How your applications are moving, and how long replies take.'
                : 'Everything you’ve applied to, from first click to offer.'}
            </p>
          </div>
          <div className="db-actions">
            {!isStats && (
              <label className="search">
                <Icon name="search" size={14} />
                <input
                  type="search"
                  placeholder="Search"
                  aria-label="Search company, role, notes"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
            )}
            <button className="add-button primary" onClick={() => setPanel({ mode: 'add' })}>
              <Icon name="plus" size={14} />
              <span>New</span>
            </button>
          </div>
        </div>
      </header>

      {!isStats && (
        <div className="db-bar">
          <ViewTabs apps={apps} filter={filter} onChange={setFilter} />
        </div>
      )}

      {error && <p className="error tracker-error">{error}</p>}

      <div className="tracker-body">
        {view === 'stats' ? (
          <div className="table-wrap stats-wrap">
            <StatsView apps={apps} />
          </div>
        ) : (
        <div className="table-wrap">
          {visible.length === 0 ? (
            <p className="empty-state">
              {apps.length === 0 ? 'No applications yet. Use “New” to add your first one.' : 'Nothing matches this search or filter.'}
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th><span className="th"><span className="prop-icon">Aa</span>Company</span></th>
                  <th><span className="th"><Icon name="list" size={13} />Role</span></th>
                  <th><span className="th"><Icon name="chart" size={13} />Status</span></th>
                  <th className="col-location"><span className="th"><Icon name="pin" size={13} />Location</span></th>
                  <th className="col-applied"><span className="th"><Icon name="calendar" size={13} />Applied</span></th>
                  <th className="col-deadline"><span className="th"><Icon name="calendar" size={13} />Deadline</span></th>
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
          <aside className="panel" onScroll={onPanelScroll}>
            <button
              className={closeHidden ? 'panel-close hidden' : 'panel-close'}
              tabIndex={closeHidden ? -1 : 0}
              onClick={closePanel} title="Close (Esc)" aria-label="Close panel">
              <Icon name="close" size={14} />
            </button>
            {panel.mode === 'suggestions' ? (
              <SuggestionsPanel
                suggestions={suggestions}
                apps={apps}
                onChanged={load}
                onOpenApp={(id) => setPanel({ mode: 'edit', id })}
              />
            ) : panel.mode === 'gmail' ? (
              <GmailPanel
                apps={apps}
                onChanged={load}
                onOpenApp={(id) => setPanel({ mode: 'edit', id })}
              />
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
      </section>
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

function Sidebar(props: {
  appCount: number;
  view: 'list' | 'stats';
  panel: Panel['mode'];
  reviewCount: number;
  onApplications: () => void;
  onStats: () => void;
  onReview: () => void;
  onGmail: () => void;
}) {
  const item = (selected: boolean) => (selected ? 'nav-item selected' : 'nav-item');

  return (
    <aside className="sidebar" aria-label="Navigation">
      <div className="sidebar-top" />
      <div className="brand">
        <Logo size={22} />
        <span>Command Center</span>
      </div>

      <nav className="nav-group">
        <button
          className={item(props.view === 'list')}
          onClick={props.onApplications}
          aria-current={props.view === 'list' ? 'page' : undefined}
        >
          <Icon name="briefcase" size={16} />
          <span className="nav-text">Applications</span>
          <span className="nav-count">{props.appCount}</span>
        </button>
        <button
          className={item(props.view === 'stats')}
          onClick={props.onStats}
          aria-current={props.view === 'stats' ? 'page' : undefined}
        >
          <Icon name="chart" size={16} />
          <span className="nav-text">Stats</span>
        </button>
      </nav>

      <p className="nav-label">Email</p>
      <nav className="nav-group">
        <button className={item(props.panel === 'suggestions')} onClick={props.onReview}>
          <Icon name="inbox" size={16} />
          <span className="nav-text">To review</span>
          <span className={props.reviewCount > 0 ? 'nav-count attention' : 'nav-count'}>{props.reviewCount}</span>
        </button>
        <button className={item(props.panel === 'gmail')} onClick={props.onGmail}>
          <Icon name="mail" size={16} />
          <span className="nav-text">Gmail &amp; AI scan</span>
        </button>
      </nav>
    </aside>
  );
}

const TAB_LABELS: Partial<Record<ApplicationStatus, string>> = { oa: 'OA', interview: 'Interview' };

/** Database-style view tabs: Active, All, then one per stage. */
function ViewTabs(props: { apps: Application[]; filter: Filter; onChange: (f: Filter) => void }) {
  const count = (f: Filter) => filterApplications(props.apps, f, '').length;
  const options: Filter[] = ['active', 'all', ...APPLICATION_STATUSES];

  return (
    <div className="view-tabs" role="tablist" aria-label="Filter applications">
      {options.map((f) => (
        <button
          key={f}
          role="tab"
          aria-selected={props.filter === f}
          className={props.filter === f ? 'view-tab selected' : 'view-tab'}
          title={f !== 'active' && f !== 'all' ? STATUS_LABELS[f] : undefined}
          onClick={() => props.onChange(f)}
        >
          {f !== 'active' && f !== 'all' && <span className={`tab-dot status-${f}`} />}
          {f === 'active' ? 'Active' : f === 'all' ? 'All' : (TAB_LABELS[f] ?? STATUS_LABELS[f])}
          <span className="view-count">{count(f)}</span>
        </button>
      ))}
    </div>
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
      <td className="role" title={app.role}>
        {app.role}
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
      <td className="muted col-location">{app.location || ''}</td>
      <td className="muted col-applied">{formatDate(app.appliedAt)}</td>
      <td className={isSoon(app.deadlineAt) ? 'soon col-deadline' : 'muted col-deadline'}>
        {app.deadlineAt ? formatDate(app.deadlineAt) : '—'}
      </td>
      <td>
        {app.link && (
          <button
            className="link-button"
            title="Open job posting"
            aria-label={`Open ${app.company} job posting`}
            onClick={(e) => {
              e.stopPropagation();
              window.api.openJobLink(app.link);
            }}
          >
            <Icon name="external" size={14} />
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
      <span className="eyebrow">{e ? e.role : 'New application'}</span>
      <h1>{e ? e.company : 'Add an application'}</h1>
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
      <SuggestionAction email={email} apps={props.apps} onDone={props.onDone} onOpenApp={props.onOpenApp} />
    </li>
  );
}

/**
 * What an email suggests, with the buttons to act on it.
 * Used in both the "to review" list and each email card in the Gmail panel.
 */
function SuggestionAction(props: {
  email: ClassifiedEmail;
  apps: Application[];
  onDone: () => void;
  onOpenApp: (id: string) => void;
  startCollapsed?: boolean;
}) {
  const { email } = props;
  const suggestion = email.suggestion!;
  const isCreate = suggestion.type === 'create';
  const [company, setCompany] = useState(isCreate ? suggestion.company : '');
  const [role, setRole] = useState(isCreate ? suggestion.role : '');
  const [editing, setEditing] = useState(!props.startCollapsed);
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

  if (isCreate && !editing) {
    return (
      <div className="suggest-row">
        <span className="suggest-text">Not tracked yet</span>
        <button className="primary small" onClick={() => setEditing(true)}>
          <Icon name="plus" size={13} /> Add application
        </button>
        <button className="quiet small" onClick={() => decide(false)} disabled={busy}>
          Dismiss
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  return (
    <div className="suggest-box">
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
          <p className="suggestion-change">New application, applied {formatDate(suggestion.appliedAt)}</p>
          <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Company" />
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Role (e.g. Software Engineering Intern)"
            autoFocus={props.startCollapsed}
            onKeyDown={(e) => e.key === 'Enter' && canAccept && decide(true)}
          />
        </div>
      )}
      <div className="suggestion-actions">
        <button className="primary small" onClick={() => decide(true)} disabled={!canAccept}>
          {isCreate ? 'Add' : 'Accept'}
        </button>
        {isCreate && props.startCollapsed ? (
          <button className="quiet small" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </button>
        ) : (
          <button className="quiet small" onClick={() => decide(false)} disabled={busy}>
            Dismiss
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function EmailCard(props: {
  email: ClassifiedEmail;
  apps: Application[];
  onChanged: () => void;
  onOpenApp: (id: string) => void;
  onHide: (pattern: string) => void;
}) {
  const { email: e } = props;
  const domain = domainOf(e.fromAddress);
  const linked = e.applicationId ? props.apps.find((a) => a.id === e.applicationId) : undefined;

  return (
    <li className={e.suggestion ? 'email-card has-action' : 'email-card'}>
      <div className="email-head">
        <span className={`kind-dot kind-${e.kind}`} />
        <span className="email-from" title={e.fromAddress}>
          {e.fromName}
        </span>
        <span className="email-date">{formatDate(e.receivedAt)}</span>
        <EmailMenu
          items={[
            { label: 'Open in Gmail', onSelect: () => window.api.openEmail(e.account, e.threadId) },
            { label: `Hide emails from ${e.fromAddress}`, onSelect: () => props.onHide(e.fromAddress) },
            { label: `Hide everything from @${domain}`, onSelect: () => props.onHide(`@${domain}`) },
          ]}
        />
      </div>
      <div className="email-subject" title={e.snippet}>
        {e.subject}
      </div>
      <div className="email-tags">
        <span className={`kind kind-${e.kind}`} title={e.rule ?? 'No rule matched'}>
          {EMAIL_KIND_LABELS[e.kind]}
          {e.rule?.startsWith('ai') && ' · AI'}
        </span>
        {linked && !e.suggestion ? (
          <button className="email-app-link" onClick={() => props.onOpenApp(linked.id)}>
            {linked.company} · {linked.role}
          </button>
        ) : (
          e.company && <span className="email-company">{e.company}</span>
        )}
      </div>
      {e.suggestion && (
        <SuggestionAction
          email={e}
          apps={props.apps}
          onDone={props.onChanged}
          onOpenApp={props.onOpenApp}
          startCollapsed
        />
      )}
    </li>
  );
}

/** A small "⋯" menu. Closes on outside click or Escape. */
function EmailMenu(props: { items: { label: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (!ref.current?.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button
        className={open ? 'menu-button open' : 'menu-button'}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="More"
      >
        <Icon name="more" size={16} />
      </button>
      {open && (
        <div className="menu-list" role="menu">
          {props.items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GmailPanel(props: { apps: Application[]; onChanged: () => void; onOpenApp: (id: string) => void }) {
  const [accounts, setAccounts] = useState<GoogleAccount[] | null>(null);
  const [emails, setEmails] = useState<ClassifiedEmail[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiReading, setAiReading] = useState(false);
  const [aiResult, setAiResult] = useState<{ read: number; at: string } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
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
    setAiResult(null);
    setAiError(null);
    try {
      const read = await window.api.runAi();
      setAiResult({ read, at: new Date().toISOString() });
      notifyAiDone(read);
      load();
      props.onChanged();
    } catch (err) {
      setAiError(friendlyError(err));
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
      props.onChanged();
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
      props.onChanged();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function unhide(pattern: string) {
    try {
      await window.api.unblockSender(pattern);
      load();
      props.onChanged();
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
          <li key={a.email} className="account">
            <span
              className={a.needsReconnect ? 'conn-dot off' : 'conn-dot on'}
              title={a.needsReconnect ? 'Not connected' : 'Connected'}
              aria-label={a.needsReconnect ? 'Not connected' : 'Connected'}
            />
            <div className="account-info">
              <strong>{a.email}</strong>
              <span>
                {a.needsReconnect
                  ? 'Sign-in expired'
                  : `Last checked ${formatChecked(a.lastSyncedAt)}`}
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
          {busy ? 'Waiting for you in the browser…' : '+ Add account'}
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

      {(error || aiError) && (
        <div className="notice-error" role="alert">
          {error && <p>{error}</p>}
          {aiError && <p>AI scan failed: {aiError}</p>}
        </div>
      )}

      {aiStatus && (
        <AiCard
          status={aiStatus}
          reading={aiReading}
          result={aiResult}
          canRun={accounts.length > 0}
          onRecheck={load}
          onRun={readWithAi}
          onDismiss={() => setAiResult(null)}
        />
      )}

      {emails.length > 0 && (
        <section className="found">
          <div className="found-head">
            <h3>Found emails</h3>
            <span className="found-count">{emails.length}</span>
          </div>
          <p className="hint">{kindCounts(emails)}</p>
          <ul className="email-list">
            {emails.map((e) => (
              <EmailCard
                key={`${e.account}/${e.id}`}
                email={e}
                apps={props.apps}
                onChanged={() => {
                  load();
                  props.onChanged();
                }}
                onOpenApp={props.onOpenApp}
                onHide={hide}
              />
            ))}
          </ul>
        </section>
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

function AiCard(props: {
  status: AiStatus;
  reading: boolean;
  result: { read: number; at: string } | null;
  canRun: boolean;
  onRecheck: () => void;
  onRun: () => void;
  onDismiss: () => void;
}) {
  const { status, reading, result } = props;
  const ready = status.state === 'ready';
  const state = !ready ? 'off' : reading ? 'reading' : result ? 'done' : 'idle';

  return (
    <section className={`ai-card is-${state}`} aria-labelledby="ai-card-title">
      <div className="ai-card-head">
        <span className="ai-badge">
          <Icon name="sparkle" size={16} />
        </span>
        <div className="ai-card-text">
          <h3 id="ai-card-title">AI email scan</h3>
          <p>
            {ready ? (
              <>
                Reads the emails your rules couldn’t sort and suggests updates. Runs privately on this Mac
                with <code>{status.model}</code>.
              </>
            ) : status.state === 'not-running' ? (
              <>Off right now. Install Ollama from ollama.com and open it to turn this on.</>
            ) : (
              <>
                Almost ready: run <code>ollama pull {status.model}</code> in Terminal to download the model.
              </>
            )}
          </p>
        </div>
      </div>

      {reading && (
        <div className="ai-progress" role="status" aria-live="polite">
          <span className="ai-progress-bar" />
          <span>Scanning your emails… you can keep working, we’ll tell you when it’s done.</span>
        </div>
      )}

      {!reading && result && (
        <div className="ai-done" role="status" aria-live="polite">
          <Icon name="check" size={16} />
          <span>
            <strong>Scan finished</strong>{' '}
            {result.read === 0
              ? '— nothing new needed the AI.'
              : `— read ${result.read} email${result.read === 1 ? '' : 's'}. Check “to review” for suggestions.`}
          </span>
          <button className="ai-done-close" onClick={props.onDismiss} aria-label="Dismiss">
            <Icon name="close" size={12} />
          </button>
        </div>
      )}

      {ready ? (
        <button className="ai-run" onClick={props.onRun} disabled={reading || !props.canRun}>
          {reading ? (
            <>
              <span className="ai-spinner" /> Scanning…
            </>
          ) : (
            <>
              <Icon name="sparkle" size={15} /> {result ? 'Scan again' : 'Scan emails with AI'}
            </>
          )}
        </button>
      ) : (
        <button className="ai-recheck" onClick={props.onRecheck}>
          Check again
        </button>
      )}
    </section>
  );
}

/** A system notification, only if you've switched away from the window. */
function notifyAiDone(read: number) {
  if (document.hasFocus() || typeof Notification === 'undefined') return;
  new Notification('AI email scan finished', {
    body: read === 0 ? 'Nothing new needed the AI.' : `Read ${read} email${read === 1 ? '' : 's'}. Open the tracker to review.`,
    silent: true,
  });
}

function kindCounts(emails: ClassifiedEmail[]): string {
  return EMAIL_KINDS.map((kind) => [kind, emails.filter((e) => e.kind === kind).length] as const)
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${EMAIL_KIND_LABELS[kind]}`)
    .join(' · ');
}

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf('@') + 1);
}