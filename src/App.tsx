import { useCallback, useEffect, useState } from 'react';
import type { DashboardItem, FetchResult, PublicSettings } from './shared/types';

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
  const [result, setResult] = useState<FetchResult<DashboardItem> | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setResult(await window.api.getItems());
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    return window.api.onPopoverShown(refresh);
  }, [refresh]);

  async function toggleDone(item: DashboardItem) {
    const done = !item.done;
    setResult((prev) =>
      prev?.ok
        ? { ...prev, items: prev.items.map((i) => (i.id === item.id ? { ...i, done } : i)) }
        : prev,
    );
    try {
      await window.api.setDone(item.id, done);
    } catch {
      refresh();
    }
  }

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
      {result?.ok && <ItemSections items={result.items} onToggle={toggleDone} />}

      <footer>
        {result?.ok ? <span className="muted">Updated {formatTime(result.fetchedAt)}</span> : <span />}
        <button className="link" onClick={onDisconnect}>
          Disconnect Canvas
        </button>
      </footer>
    </main>
  );
}

interface Sections {
  overdue: DashboardItem[];
  today: DashboardItem[];
  tomorrow: DashboardItem[];
  later: DashboardItem[];
}

function groupItems(items: DashboardItem[], now: Date): Sections {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
  const startOfDayAfter = new Date(startOfToday);
  startOfDayAfter.setDate(startOfDayAfter.getDate() + 2);

  const sections: Sections = { overdue: [], today: [], tomorrow: [], later: [] };
  for (const item of items) {
    const due = new Date(item.dueAt);
    if (due < startOfToday) {
      if (!item.done) sections.overdue.push(item);
    } else if (due < startOfTomorrow) {
      sections.today.push(item);
    } else if (due < startOfDayAfter) {
      sections.tomorrow.push(item);
    } else {
      sections.later.push(item);
    }
  }

  for (const list of Object.values(sections)) {
    list.sort((a: DashboardItem, b: DashboardItem) => Number(a.done) - Number(b.done));
  }
  return sections;
}

function ItemSections(props: { items: DashboardItem[]; onToggle: (item: DashboardItem) => void }) {
  const s = groupItems(props.items, new Date());

  return (
    <div className="list">
      {s.overdue.length > 0 && (
        <Section title="Overdue" className="overdue" items={s.overdue} showDate onToggle={props.onToggle} />
      )}
      <Section title="Today" items={s.today} empty="Nothing due today" onToggle={props.onToggle} />
      <Section title="Tomorrow" items={s.tomorrow} empty="Nothing due tomorrow" onToggle={props.onToggle} />
      <Section
        title="Later this week"
        items={s.later}
        empty="Nothing else this week"
        showDate
        onToggle={props.onToggle}
      />
    </div>
  );
}

function Section(props: {
  title: string;
  items: DashboardItem[];
  onToggle: (item: DashboardItem) => void;
  empty?: string;
  showDate?: boolean;
  className?: string;
}) {
  return (
    <section className={props.className}>
      <h2>{props.title}</h2>
      {props.items.length === 0 && <p className="empty">{props.empty}</p>}
      {props.items.map((item) => (
        <ItemRow key={item.id} item={item} showDate={props.showDate} onToggle={props.onToggle} />
      ))}
    </section>
  );
}

function ItemRow(props: { item: DashboardItem; showDate?: boolean; onToggle: (item: DashboardItem) => void }) {
  const { item } = props;
  return (
    <div className={`item ${item.done ? 'done' : ''}`}>
      <button
        className="check"
        onClick={() => props.onToggle(item)}
        aria-label={item.done ? 'Mark as not done' : 'Mark as done'}
      >
        {item.done ? '✓' : ''}
      </button>
      <button className="text" onClick={() => window.api.openCanvasLink(item.url)}>
        <span className="title">{item.title}</span>
        <span className="meta">
          {item.course && `${item.course} · `}
          {props.showDate && `${formatDay(item.dueAt)} · `}
          {formatTime(item.dueAt)}
        </span>
      </button>
    </div>
  );
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}