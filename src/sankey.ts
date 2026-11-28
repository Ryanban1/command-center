import type { FlowLink, FlowNode } from './shared/types';

export interface PlacedNode extends FlowNode {
  x: number;
  y: number;
  height: number;
}

export interface PlacedLink extends FlowLink {
  path: string;
  targetNode: PlacedNode;
}

export interface Layout {
  nodes: PlacedNode[];
  links: PlacedLink[];
  width: number;
  height: number;
}

export const NODE_WIDTH = 14;
const NODE_GAP = 14;
const LABEL_SPACE = 150; 

const KIND_ORDER: Record<FlowNode['kind'], number> = { stage: 0, waiting: 1, rejected: 2, withdrawn: 3 };

export function layoutSankey(nodes: FlowNode[], links: FlowLink[], width = 760, height = 300): Layout {
  const columns = Math.max(0, ...nodes.map((n) => n.column));

  const byColumn = new Map<number, FlowNode[]>();
  for (const node of nodes) byColumn.set(node.column, [...(byColumn.get(node.column) ?? []), node]);
  let pixelsPerApp = Infinity;
  for (const column of byColumn.values()) {
    const total = column.reduce((sum, n) => sum + n.value, 0);
    pixelsPerApp = Math.min(pixelsPerApp, (height - NODE_GAP * (column.length - 1)) / total);
  }

  const columnX = (column: number) =>
    columns === 0 ? 0 : (column / columns) * (width - LABEL_SPACE - NODE_WIDTH);
  const placed = new Map<string, PlacedNode>();
  for (const column of byColumn.values()) {
    column.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    let y = 0;
    for (const node of column) {
      const box = { ...node, x: columnX(node.column), y, height: node.value * pixelsPerApp };
      placed.set(node.id, box);
      y += box.height + NODE_GAP;
    }
  }

  const outgoing = new Map<string, number>();
  const incoming = new Map<string, number>();
  const sorted = [...links].sort(
    (a, b) => placed.get(a.target)!.y - placed.get(b.target)!.y || placed.get(a.source)!.y - placed.get(b.source)!.y,
  );

  const placedLinks = sorted.map((link) => {
    const source = placed.get(link.source)!;
    const target = placed.get(link.target)!;
    const thickness = link.value * pixelsPerApp;

    const y0 = source.y + (outgoing.get(source.id) ?? 0);
    const y1 = target.y + (incoming.get(target.id) ?? 0);
    outgoing.set(source.id, (outgoing.get(source.id) ?? 0) + thickness);
    incoming.set(target.id, (incoming.get(target.id) ?? 0) + thickness);

    const x0 = source.x + NODE_WIDTH;
    const x1 = target.x;
    const mid = (x0 + x1) / 2;
    const path = [
      `M ${x0} ${y0}`,
      `C ${mid} ${y0}, ${mid} ${y1}, ${x1} ${y1}`,
      `L ${x1} ${y1 + thickness}`,
      `C ${mid} ${y1 + thickness}, ${mid} ${y0 + thickness}, ${x0} ${y0 + thickness}`,
      'Z',
    ].join(' ');

    return { ...link, path, targetNode: target };
  });

  return { nodes: [...placed.values()], links: placedLinks, width, height };
}