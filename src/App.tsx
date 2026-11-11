import { useCallback, useEffect, useState } from 'react';
import type { Assignment, AssignmentsResult, PublicSettings } from './shared/types';

export default function App() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  useEffect(() => {
    window.api.getSettings().then(setSettings);
  }, []);

  if (!settings) return null;

  return settings.hasCanvasFeed ? (
    <Dashboard onDisconnect={() => window.api.clearCanvasFeed().then(setSettings)} />
  ) : (
    <ConnectCanvas onSaved={setSettings} />
  );
}

function ConnectCanvas({ onSaved }: { onSaved: (s: PublicSettings) => void }) {
  const [feedUrl, setFeedUrl] = useState('');
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      onSaved(await window.api.saveCanvasFeed(feedUrl));
    } catch (err) {
      setError((err as Error).message.split('Error: ').pop() ?? 'Something went wrong.');
    }
  }

  return (
    <main className="setup">
      <h1>Connect Canvas</h1>
      <ol>
        <li>In Canvas, open <b>Calendar</b>.</li>
        <li>
          At the bottom of the right sidebar, click <b>Calendar Feed</b> and copy the link.
        </li>
      </ol>
      <form onSubmit={save}>
        <label>
          Calendar feed link
          <input
            type="password"
            value={feedUrl}
            onChange={(e) => setFeedUrl(e.target.value)}
            placeholder="https://…/feeds/calendars/….ics"
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={!feedUrl}>
          Connect
        </button>
      </form>
    </main>
  );
}

function Dashboard({ onDisconnect }: { onDisconnect: () => void }) {
  const [result, setResult] = useState<AssignmentsResult | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setResult(await window.api.getAssignments());
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    return window.api.onPopoverShown(refresh);
  }, [refresh]);

  return (
    <main className="dashboard">
      <header>
        <h1>Due this week</h1>
        <button onClick={refresh} disabled={loading} title="Refresh">
          {loading ? '…' : '↻'}
        </button>
      </header>

      {!result && <p className="muted">Loading…</p>}
      {result && !result.ok && <p className="error">{result.error}</p>}
      {result?.ok && <AssignmentList assignments={result.assignments} />}

      <footer>
        {result?.ok ? <span className="muted">Updated {formatTime(result.fetchedAt)}</span> : <span />}
        <button className="link" onClick={onDisconnect}>
          Disconnect Canvas
        </button>
      </footer>
    </main>
  );
}

function AssignmentList({ assignments }: { assignments: Assignment[] }) {
  if (assignments.length === 0) {
    return <p className="muted list">Nothing due in the next 7 days</p>;
  }
  const groups = new Map<string, Assignment[]>();
  for (const a of assignments) {
    const label = dayLabel(a.dueAt);
    groups.set(label, [...(groups.get(label) ?? []), a]);
  }

  return (
    <div className="list">
      {[...groups].map(([label, items]) => (
        <section key={label}>
          <h2>{label}</h2>
          {items.map((a) => (
            <button key={a.id} className="item" onClick={() => window.api.openCanvasLink(a.url)}>
              <span className="title">{a.title}</span>
              <span className="meta">
                {a.course && `${a.course} · `}
                {formatTime(a.dueAt)}
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

function dayLabel(iso: string): string {
  const due = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDay = new Date(due);
  dueDay.setHours(0, 0, 0, 0);

  const diffDays = Math.round((dueDay.getTime() - today.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return due.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}