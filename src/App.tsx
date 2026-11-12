import { useCallback, useEffect, useState } from 'react';
import type { DashboardData, DashboardItem, PublicSettings } from './shared/types';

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

type View = { mode: 'list' } | { mode: 'add' } | { mode: 'edit'; item: DashboardItem };

function Dashboard({ onDisconnect }: { onDisconnect: () => void }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<View>({ mode: 'list' });

  const refresh = useCallback(async () => {
    setLoading(true);
    setData(await window.api.getItems());
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    return window.api.onPopoverShown(refresh);
  }, [refresh]);

  async function toggleDone(item: DashboardItem) {
    const done = !item.done;
    setData((prev) =>
      prev ? { ...prev, items: prev.items.map((i) => (i.id === item.id ? { ...i, done } : i)) } : prev,
    );
    try {
      await window.api.setDone(item.id, done);
    } catch {
      refresh();
    }
  }

  function openItem(item: DashboardItem) {
    if (item.url) window.api.openCanvasLink(item.url);
    else setView({ mode: 'edit', item });
  }

  function closeForm() {
    setView({ mode: 'list' });
    refresh();
  }

  if (view.mode !== 'list') {
    return (
      <ItemForm
        key={view.mode === 'edit' ? view.item.id : 'new'}
        item={view.mode === 'edit' ? view.item : undefined}
        courses={courseNames(data?.items ?? [])}
        onClose={closeForm}
      />
    );
  }

  return (
    <main className="dashboard">
      <header>
        <h1>Due this week</h1>
        <div className="actions">
          <button onClick={() => window.api.openTracker()} title="Application tracker">
            💼
          </button>
          <button onClick={() => setView({ mode: 'add' })} title="Add an item">
            +
          </button>
          <button onClick={refresh} disabled={loading} title="Refresh">
            {loading ? '…' : '↻'}
          </button>
        </div>
      </header>

      {!data && <p className="muted">Loading…</p>}
      {data?.canvasError && <p className="error banner">{data.canvasError}</p>}
      {data && <ItemSections items={data.items} onToggle={toggleDone} onOpen={openItem} />}

      <footer>
        {data ? <span className="muted">Updated {formatTime(data.fetchedAt)}</span> : <span />}
        <button className="link" onClick={onDisconnect}>
          Disconnect Canvas
        </button>
      </footer>
    </main>
  );
}

function courseNames(items: DashboardItem[]): string[] {
  return [...new Set(items.map((i) => i.course).filter(Boolean))].sort();
}

interface Sections {
  overdue: DashboardItem[];
  today: DashboardItem[];
  tomorrow: DashboardItem[];
  later: DashboardItem[];
  comingUp: DashboardItem[];
}

function groupItems(items: DashboardItem[], now: Date): Sections {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const daysFromToday = (n: number) => {
    const d = new Date(startOfToday);
    d.setDate(d.getDate() + n);
    return d;
  };
  const startOfTomorrow = daysFromToday(1);
  const startOfDayAfter = daysFromToday(2);
  const endOfWeek = daysFromToday(7);

  const sections: Sections = { overdue: [], today: [], tomorrow: [], later: [], comingUp: []};
  for (const item of items) {
    const due = new Date(item.dueAt);
    if (due < startOfToday) {
      if (!item.done) sections.overdue.push(item);
    } else if (due < startOfTomorrow) {
      sections.today.push(item);
    } else if (due < startOfDayAfter) {
      sections.tomorrow.push(item);
    } else if (due < endOfWeek) {
      sections.later.push(item);
    } else {
      sections.comingUp.push(item);
    }
  }

  for (const list of Object.values(sections)) {
    list.sort((a: DashboardItem, b: DashboardItem) => Number(a.done) - Number(b.done));
  }
  return sections;
}

interface RowActions {
  onToggle: (item: DashboardItem) => void;
  onOpen: (item: DashboardItem) => void;
}

function ItemSections(props: { items: DashboardItem[] } & RowActions) {
  const s = groupItems(props.items, new Date());
  const actions = { onToggle: props.onToggle, onOpen: props.onOpen };

  return (
    <div className="list">
      {s.overdue.length > 0 && (
        <Section title="Overdue" className="overdue" items={s.overdue} showDate {...actions} />
      )}
      <Section title="Today" items={s.today} empty="Nothing due today" {...actions} />
      <Section title="Tomorrow" items={s.tomorrow} empty="Nothing due tomorrow" {...actions} />
      <Section title="Later this week" items={s.later} empty="Nothing else this week" showDate {...actions} />
      {s.comingUp.length > 0 && <Section title="Coming up" items={s.comingUp} showDate {...actions} />}
    </div>
  );
}

function Section(
  props: {
    title: string;
    items: DashboardItem[];
    empty?: string;
    showDate?: boolean;
    className?: string;
  } & RowActions,
) {
  return (
    <section className={props.className}>
      <h2>{props.title}</h2>
      {props.items.length === 0 && <p className="empty">{props.empty}</p>}
      {props.items.map((item) => (
        <ItemRow
          key={item.id}
          item={item}
          showDate={props.showDate}
          onToggle={props.onToggle}
          onOpen={props.onOpen}
        />
      ))}
    </section>
  );
}

function ItemRow(props: { item: DashboardItem; showDate?: boolean } & RowActions) {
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
      <button className="text" onClick={() => props.onOpen(item)}>
        <span className="title">
          {item.title}
          {item.source === 'manual' && <span className="tag">mine</span>}
        </span>
        <span className="meta">
          {item.course && `${item.course} · `}
          {props.showDate && `${formatDay(item.dueAt)} · `}
          {formatTime(item.dueAt)}
        </span>
      </button>
    </div>
  );
}

function ItemForm(props: { item?: DashboardItem; courses: string[]; onClose: () => void }) {
  const editing = props.item;
  const initialDue = editing ? new Date(editing.dueAt) : endOfToday();

  const [title, setTitle] = useState(editing?.title ?? '');
  const [course, setCourse] = useState(editing?.course ?? '');
  const [date, setDate] = useState(toDateInput(initialDue));
  const [time, setTime] = useState(toTimeInput(initialDue));
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const due = new Date(`${date}T${time || '23:59'}`);
    if (Number.isNaN(due.getTime())) {
      setError('Pick a valid due date.');
      return;
    }
    const input = { title, course, dueAt: due.toISOString() };
    try {
      if (editing) await window.api.updateManualItem(editing.id, input);
      else await window.api.addManualItem(input);
      props.onClose();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function remove() {
    if (!editing) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    await window.api.deleteManualItem(editing.id);
    props.onClose();
  }

  return (
    <main className="form">
      <h1>{editing ? 'Edit item' : 'Add an item'}</h1>
      <form onSubmit={save}>
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Midterm 2" autoFocus />
        </label>
        <label>
          <span>
            Course <span className="muted">(optional)</span>
          </span>
          <input value={course} onChange={(e) => setCourse(e.target.value)} placeholder="CMPSC 16" />
        </label>
        {props.courses.length > 0 && (
          <div className="chips">
            {props.courses.map((c) => (
              <button
                type="button"
                key={c}
                className={c === course ? 'chip selected' : 'chip'}
                onClick={() => setCourse(c)}
              >
                {c}
              </button>
            ))}
          </div>
        )}
        <div className="row">
          <label>
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            Time
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>

        {error && <p className="error">{error}</p>}

        <div className="buttons">
          {editing && (
            <button type="button" className="danger" onClick={remove}>
              {confirmingDelete ? 'Really delete?' : 'Delete'}
            </button>
          )}
          <span className="spacer" />
          <button type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!title.trim() || !date}>
            {editing ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </main>
  );
}

function friendlyError(err: unknown): string {
  return (err as Error).message.split('Error: ').pop() ?? 'Something went wrong.';
}

function endOfToday(): Date {
  const d = new Date();
  d.setHours(23, 59, 0, 0);
  return d;
}

const pad = (n: number) => String(n).padStart(2, '0');

function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toTimeInput(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}