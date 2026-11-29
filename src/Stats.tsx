import { useEffect, useState } from 'react';
import { layoutSankey, NODE_WIDTH, type PlacedNode } from './sankey';
import type { Application, Stats } from './shared/types';
import { friendlyError } from './ui-helpers';

const NODE_COLORS: Record<string, string> = {
  applied: 'var(--s-applied)',
  oa: 'var(--s-oa)',
  interview: 'var(--s-interview)',
  offer: 'var(--s-offer)',
  rejected: 'var(--s-rejected)',
  withdrawn: 'var(--s-withdrawn)',
  waiting: 'var(--s-waiting)',
};

const colorOf = (node: PlacedNode) =>
  NODE_COLORS[node.kind === 'stage' ? node.status! : node.kind];

export default function StatsView({ apps }: { apps: Application[] }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.api.getStats().then(setStats, (err) => setError(friendlyError(err)));
  }, [apps]);

  if (error) return <p className="error">{error}</p>;
  if (!stats) return null;
  return <StatsContent stats={stats} />;
}

function StatsContent({ stats }: { stats: Stats }) {
  if (stats.total === 0) {
    return (
      <p className="empty-state">
        Add some applications to see how they flow from stage to stage.
      </p>
    );
  }

  const percent = (fraction: number | null) =>
    fraction === null ? '–' : `${Math.round(fraction * 100)}%`;
  const days = (n: number | null) =>
    n === null ? '–' : `${n} day${n === 1 ? '' : 's'}`;

  return (
    <div className="stats">
      <section>
        <h2>How your applications flow</h2>
        <FlowDiagram stats={stats} />
      </section>

      <section className="stat-cards">
        <StatCard
          label="Response rate"
          value={percent(stats.responseRate)}
          hint="heard anything back"
        />
        <StatCard
          label="Interview rate"
          value={percent(stats.interviewRate)}
          hint="reached an interview"
        />
        <StatCard
          label="Offers"
          value={String(stats.offers)}
          hint={`${stats.active} of ${stats.total} still active`}
        />
        <StatCard
          label="Typical reply time"
          value={days(stats.medianDaysToResponse)}
          hint="applied → first reply"
        />
        <StatCard
          label="Typical time to interview"
          value={days(stats.medianDaysToInterview)}
          hint="applied → first interview"
        />
        <StatCard
          label="Recently applied"
          value={String(stats.appliedLast7Days)}
          hint={`this week · ${stats.appliedLast30Days} in the last 30 days`}
        />
        <StatCard
          label="No reply after 30 days"
          value={String(stats.noReplyOver30Days)}
          hint="worth a follow-up, or marking withdrawn"
        />
      </section>
      <p className="hint">
        “Typical” is the median: half your applications were faster, half
        slower. Dates come from each application’s timeline, so they’re as
        accurate as the dates there.
      </p>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-hint">{hint}</div>
    </div>
  );
}

function FlowDiagram({ stats }: { stats: Stats }) {
  const layout = layoutSankey(stats.nodes, stats.links);
  const labelOf = (id: string) =>
    stats.nodes.find((n) => n.id === id)?.label ?? id;
  const PADDING = 8;

  return (
    <svg
      className="flow"
      viewBox={`${-PADDING} ${-PADDING} ${layout.width + 2 * PADDING} ${layout.height + 2 * PADDING}`}
      role="img"
      aria-label="Diagram of how applications moved between stages"
    >
      {/* Bands first, so the boxes and labels are drawn on top of them */}
      {layout.links.map((link) => (
        <path
          key={`${link.source}→${link.target}`}
          d={link.path}
          style={{ fill: colorOf(link.targetNode) }}
          className="flow-link"
        >
          <title>{`${link.value} ${link.value === 1 ? 'application' : 'applications'}: ${labelOf(link.source)} → ${link.targetNode.label}`}</title>
        </path>
      ))}
      {layout.nodes.map((node) => (
        <g key={node.id}>
          <rect
            x={node.x}
            y={node.y}
            width={NODE_WIDTH}
            height={Math.max(node.height, 1)}
            rx={1}
            style={{ fill: colorOf(node) }}
          />
          <text
            x={node.x + NODE_WIDTH + 6}
            y={node.y + node.height / 2}
            className="flow-label"
          >
            {node.label} <tspan className="flow-count">{node.value}</tspan>
          </text>
        </g>
      ))}
    </svg>
  );
}