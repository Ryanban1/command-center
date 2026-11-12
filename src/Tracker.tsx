import { useCallback, useEffect, useState } from 'react';
import { APPLICATION_STATUSES, STATUS_LABELS, type Application, type ApplicationStatus } from './shared/types';

type Filter = 'active' | 'all' | ApplicationStatus;

const ACTIVE_STATUSES: ApplicationStatus[] = ['applied', 'oa', 'interview', 'offer'];

export default function Tracker() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('active');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setApps(await window.api.listApplications());
  }, []);

  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  async function changeStatus(app: Application, status: ApplicationStatus) {
    setError('');
    setApps((prev) => prev?.map((a) => (a.id === app.id ? { ...a, status } : a)) ?? null);
    try {
      await window.api.setApplicationStatus(app.id, status);
    } catch (err) {
      setError((err as Error).message.split('Error: ').pop() ?? 'Something went wrong.');
      load();
    }
  }

  if (!apps) return null;

  const visible = filterApplications(apps, filter, query);

  return (
    <main className="tracker">
      <header>
        <h1>Applications</h1>
        <input
          className="search"
          type="search"
          placeholder="Search company, role, notes…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </header>

      <FilterBar apps={apps} filter={filter} onChange={setFilter} />

      {error && <p className="error">{error}</p>}

      <div className="table-wrap">
        {visible.length === 0 ? (
          <p className="empty-state">
            {apps.length === 0 ? 'No applications yet.' : 'Nothing matches this search or filter.'}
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
                <ApplicationRow key={app.id} app={app} onStatusChange={changeStatus} />
              ))}
            </tbody>
          </table>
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
  onStatusChange: (app: Application, status: ApplicationStatus) => void;
}) {
  const { app } = props;
  return (
    <tr>
      <td className="company">{app.company}</td>
      <td>
        {app.role}
        {app.location && <span className="muted"> · {app.location}</span>}
      </td>
      <td>
        <select
          className={`status status-${app.status}`}
          value={app.status}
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
          <button className="link-button" title="Open job posting" onClick={() => window.api.openJobLink(app.link)}>
            ↗
          </button>
        )}
      </td>
    </tr>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isSoon(iso: string | null): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000;
}

