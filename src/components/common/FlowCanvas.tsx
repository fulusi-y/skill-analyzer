import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Tag,
  X,
} from 'lucide-react';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { truncateText } from '@/src/utils/format';

export type LayoutDirection = 'LR' | 'TB';
export type LabelMode = 'smart' | 'all' | 'hover';

export interface CanvasNodeData {
  id: string;
  title: string;
  subtitle?: string;
  kicker?: string;
  meta?: string;
  tone?: 'neutral' | 'brand' | 'warn' | 'ok' | 'err';
  shape?: 'default' | 'decision' | 'terminal';
  width?: number;
  height?: number;
  fields?: Array<{ name: string; type: string; required?: boolean }>;
  badge?: string;
}

export interface CanvasEdgeData {
  id: string;
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  tone?: 'neutral' | 'brand' | 'warn';
}

interface PositionedNode {
  data: CanvasNodeData;
  x: number;
  y: number;
  w: number;
  h: number;
  rank: number;
  order: number;
}

interface RoutedEdge {
  data: CanvasEdgeData;
  path: string;
  startPort: { x: number; y: number };
  endPort: { x: number; y: number };
  labelX: number;
  labelY: number;
  isBackEdge: boolean;
  isSkipEdge: boolean;
  isBranch: boolean;
}

/**
 * Cycle-safe longest-path DAG layering + barycenter ordering + multi-lane bypass routing.
 */
function computeDagLayout(
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
  direction: LayoutDirection,
  isErMode: boolean,
): {
  positioned: PositionedNode[];
  routed: RoutedEdge[];
  boundsW: number;
  boundsH: number;
} {
  if (!nodes.length) {
    return { positioned: [], routed: [], boundsW: 600, boundsH: 400 };
  }

  const nodeMap = new Map<string, CanvasNodeData>();
  nodes.forEach((n) => nodeMap.set(n.id, n));

  const validEdges = edges.filter(
    (e) => nodeMap.has(e.from) && nodeMap.has(e.to) && e.from !== e.to,
  );

  // Build adjacency lists
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  nodes.forEach((n) => {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  });
  validEdges.forEach((e) => {
    outgoing.get(e.from)?.push(e.to);
    incoming.get(e.to)?.push(e.from);
  });

  // Detect back-edges via DFS so longest-path ranking never infinite-loops on cycles
  const visitState = new Map<string, 0 | 1 | 2>(); // 0 unvisited, 1 visiting, 2 done
  const backEdgeSet = new Set<string>();
  const roots = nodes.filter((n) => (incoming.get(n.id)?.length || 0) === 0);
  const dfsOrder = [...roots, ...nodes];

  const dfs = (id: string) => {
    visitState.set(id, 1);
    for (const next of outgoing.get(id) || []) {
      const st = visitState.get(next) || 0;
      if (st === 1) {
        backEdgeSet.add(`${id}=>${next}`);
      } else if (st === 0) {
        dfs(next);
      }
    }
    visitState.set(id, 2);
  };
  for (const n of dfsOrder) {
    if ((visitState.get(n.id) || 0) === 0) dfs(n.id);
  }

  // Topological rank assignment (longest path from roots on DAG edges)
  const ranks = new Map<string, number>();
  nodes.forEach((n) => ranks.set(n.id, 0));

  for (let iter = 0; iter < nodes.length + 2; iter++) {
    let changed = false;
    for (const e of validEdges) {
      if (backEdgeSet.has(`${e.from}=>${e.to}`)) continue;
      const rFrom = ranks.get(e.from) || 0;
      const rTo = ranks.get(e.to) || 0;
      if (rFrom + 1 > rTo) {
        ranks.set(e.to, rFrom + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Group nodes by rank
  const maxRank = Math.max(0, ...Array.from(ranks.values()));
  const layers: CanvasNodeData[][] = Array.from({ length: maxRank + 1 }, () => []);
  nodes.forEach((n) => {
    const r = ranks.get(n.id) || 0;
    layers[r].push(n);
  });

  // Barycenter crossing reduction (4 forward/backward sweeps)
  const orderMap = new Map<string, number>();
  const syncOrders = () => {
    layers.forEach((layer) => {
      layer.forEach((n, idx) => orderMap.set(n.id, idx));
    });
  };
  syncOrders();

  for (let sweep = 0; sweep < 4; sweep++) {
    // Forward
    for (let r = 1; r <= maxRank; r++) {
      const layer = layers[r];
      layer.sort((a, b) => {
        const predsA = (incoming.get(a.id) || []).filter((p) => (ranks.get(p) || 0) < r);
        const predsB = (incoming.get(b.id) || []).filter((p) => (ranks.get(p) || 0) < r);
        const avgA = predsA.length
          ? predsA.reduce((s, p) => s + (orderMap.get(p) || 0), 0) / predsA.length
          : orderMap.get(a.id) || 0;
        const avgB = predsB.length
          ? predsB.reduce((s, p) => s + (orderMap.get(p) || 0), 0) / predsB.length
          : orderMap.get(b.id) || 0;
        return avgA - avgB;
      });
      syncOrders();
    }
    // Backward
    for (let r = maxRank - 1; r >= 0; r--) {
      const layer = layers[r];
      layer.sort((a, b) => {
        const succsA = (outgoing.get(a.id) || []).filter((s) => (ranks.get(s) || 0) > r);
        const succsB = (outgoing.get(b.id) || []).filter((s) => (ranks.get(s) || 0) > r);
        const avgA = succsA.length
          ? succsA.reduce((sum, s) => sum + (orderMap.get(s) || 0), 0) / succsA.length
          : orderMap.get(a.id) || 0;
        const avgB = succsB.length
          ? succsB.reduce((sum, s) => sum + (orderMap.get(s) || 0), 0) / succsB.length
          : orderMap.get(b.id) || 0;
        return avgA - avgB;
      });
      syncOrders();
    }
  }

  // Sizing & spacing
  const defaultW = isErMode ? 248 : 236;
  const defaultH = isErMode ? 120 : 88;
  const getSize = (n: CanvasNodeData) => {
    if (n.width && n.height) return { w: n.width, h: n.height };
    if (isErMode) {
      const fieldCount = Math.min(6, n.fields?.length || 0);
      const extraRow = (n.fields?.length || 0) > 6 ? 20 : 0;
      return { w: n.width || defaultW, h: 48 + Math.max(1, fieldCount) * 20 + extraRow + 10 };
    }
    return { w: n.width || defaultW, h: n.height || defaultH };
  };

  const rankGap = direction === 'LR' ? 104 : 84;
  const nodeGap = 56;
  const basePad = 88; // Generous outer padding for bypass arcs

  // Compute rank primary-axis dimensions
  const rankSizes = layers.map((layer) =>
    layer.reduce((mx, n) => {
      const sz = getSize(n);
      return Math.max(mx, direction === 'LR' ? sz.w : sz.h);
    }, direction === 'LR' ? defaultW : defaultH),
  );

  // Compute total secondary-axis span per rank to center every layer nicely
  const layerSpans = layers.map((layer) => {
    if (!layer.length) return 0;
    const sum = layer.reduce((acc, n) => {
      const sz = getSize(n);
      return acc + (direction === 'LR' ? sz.h : sz.w);
    }, 0);
    return sum + Math.max(0, layer.length - 1) * nodeGap;
  });
  const maxSpan = Math.max(240, ...layerSpans);

  // Place nodes
  const posMap = new Map<string, PositionedNode>();
  const positioned: PositionedNode[] = [];
  let cursorPrimary = basePad;

  layers.forEach((layer, r) => {
    const rSize = rankSizes[r];
    const span = layerSpans[r];
    let cursorSecondary = basePad + (maxSpan - span) / 2;

    layer.forEach((n, idx) => {
      const sz = getSize(n);
      const x = direction === 'LR' ? cursorPrimary + (rSize - sz.w) / 2 : cursorSecondary;
      const y = direction === 'LR' ? cursorSecondary : cursorPrimary + (rSize - sz.h) / 2;
      const pn: PositionedNode = {
        data: n,
        x,
        y,
        w: sz.w,
        h: sz.h,
        rank: r,
        order: idx,
      };
      posMap.set(n.id, pn);
      positioned.push(pn);
      cursorSecondary += (direction === 'LR' ? sz.h : sz.w) + nodeGap;
    });

    cursorPrimary += rSize + rankGap;
  });

  // Compute node content envelope for clean bypass routing channels
  const contentMinX = Math.min(...positioned.map((p) => p.x));
  const contentMaxX = Math.max(...positioned.map((p) => p.x + p.w));
  const contentMinY = Math.min(...positioned.map((p) => p.y));
  const contentMaxY = Math.max(...positioned.map((p) => p.y + p.h));

  // Track parallel skip/back lanes so multiple long edges NEVER overlap
  let topBypassLane = 0;
  let bottomBypassLane = 0;
  const laneStep = 34;

  // Count outgoing edges per node for neat port spreading
  const outByFrom = new Map<string, CanvasEdgeData[]>();
  const inByTo = new Map<string, CanvasEdgeData[]>();
  validEdges.forEach((e) => {
    const a = outByFrom.get(e.from) || [];
    a.push(e);
    outByFrom.set(e.from, a);
    const b = inByTo.get(e.to) || [];
    b.push(e);
    inByTo.set(e.to, b);
  });

  // Sort fan-out/fan-in ports by counterpart secondary coordinate to reduce crossings
  outByFrom.forEach((list) => {
    list.sort((e1, e2) => {
      const p1 = posMap.get(e1.to);
      const p2 = posMap.get(e2.to);
      if (!p1 || !p2) return 0;
      return direction === 'LR' ? p1.y - p2.y : p1.x - p2.x;
    });
  });
  inByTo.forEach((list) => {
    list.sort((e1, e2) => {
      const p1 = posMap.get(e1.from);
      const p2 = posMap.get(e2.from);
      if (!p1 || !p2) return 0;
      return direction === 'LR' ? p1.y - p2.y : p1.x - p2.x;
    });
  });

  const portOffset = (index: number, count: number, span: number) => {
    if (count <= 1) return span / 2;
    const usable = Math.min(span * 0.56, (count - 1) * 26);
    const start = (span - usable) / 2;
    return start + (usable * index) / (count - 1);
  };

  // Determine branch nodes (out-degree >= 2 or shape === 'decision')
  const branchNodeIds = new Set(
    nodes
      .filter((n) => n.shape === 'decision' || (outgoing.get(n.id)?.length || 0) >= 2)
      .map((n) => n.id),
  );

  // Track min/max drawn coordinates so final SVG viewBox encloses all outer arcs
  let minX = contentMinX;
  let maxX = contentMaxX;
  let minY = contentMinY;
  let maxY = contentMaxY;

  const routed: RoutedEdge[] = validEdges.map((edge) => {
    const from = posMap.get(edge.from)!;
    const to = posMap.get(edge.to)!;
    const isBackEdge = backEdgeSet.has(`${edge.from}=>${edge.to}`) || to.rank <= from.rank;
    const rankDelta = to.rank - from.rank;
    const isSkipEdge = !isBackEdge && rankDelta > 1;
    const isBranch = branchNodeIds.has(edge.from) && Boolean(edge.label);

    const outList = outByFrom.get(edge.from) || [edge];
    const inList = inByTo.get(edge.to) || [edge];
    const outIdx = Math.max(0, outList.indexOf(edge));
    const inIdx = Math.max(0, inList.indexOf(edge));

    if (isSkipEdge || isBackEdge) {
      const useTopOrLeft = isSkipEdge
        ? (from.order === 0 && bottomBypassLane > topBypassLane) || topBypassLane <= bottomBypassLane
        : false;
      const laneIdx = useTopOrLeft ? ++topBypassLane : ++bottomBypassLane;

      if (direction === 'LR') {
        const channelY = useTopOrLeft
          ? contentMinY - 20 - laneIdx * laneStep
          : contentMaxY + 20 + laneIdx * laneStep;
        const startPort = {
          x: from.x + from.w / 2 + (outIdx - (outList.length - 1) / 2) * 18,
          y: useTopOrLeft ? from.y : from.y + from.h,
        };
        const endPort = {
          x: to.x + to.w / 2 + (inIdx - (inList.length - 1) / 2) * 18,
          y: useTopOrLeft ? to.y : to.y + to.h,
        };
        const r = 16;
        const dirY = useTopOrLeft ? -1 : 1;
        const dirX = endPort.x >= startPort.x ? 1 : -1;
        const dx = Math.abs(endPort.x - startPort.x);
        const rad = Math.min(r, dx / 2, Math.abs(channelY - startPort.y) / 2);

        const path = [
          `M ${startPort.x} ${startPort.y}`,
          `L ${startPort.x} ${channelY - dirY * rad}`,
          `Q ${startPort.x} ${channelY} ${startPort.x + dirX * rad} ${channelY}`,
          `L ${endPort.x - dirX * rad} ${channelY}`,
          `Q ${endPort.x} ${channelY} ${endPort.x} ${channelY - dirY * rad}`,
          `L ${endPort.x} ${endPort.y}`,
        ].join(' ');

        minY = Math.min(minY, channelY - 22);
        maxY = Math.max(maxY, channelY + 22);
        return {
          data: edge,
          path,
          startPort,
          endPort,
          labelX: (startPort.x + endPort.x) / 2,
          labelY: channelY,
          isBackEdge,
          isSkipEdge,
          isBranch,
        };
      } else {
        const channelX = useTopOrLeft
          ? contentMinX - 28 - laneIdx * (laneStep + 10)
          : contentMaxX + 28 + laneIdx * (laneStep + 10);
        const startPort = {
          x: useTopOrLeft ? from.x : from.x + from.w,
          y: from.y + from.h / 2 + (outIdx - (outList.length - 1) / 2) * 16,
        };
        const endPort = {
          x: useTopOrLeft ? to.x : to.x + to.w,
          y: to.y + to.h / 2 + (inIdx - (inList.length - 1) / 2) * 16,
        };
        const dirX = useTopOrLeft ? -1 : 1;
        const dirY = endPort.y >= startPort.y ? 1 : -1;
        const rad = Math.min(
          16,
          Math.abs(channelX - startPort.x) / 2,
          Math.abs(endPort.y - startPort.y) / 2,
        );

        const path = [
          `M ${startPort.x} ${startPort.y}`,
          `L ${channelX - dirX * rad} ${startPort.y}`,
          `Q ${channelX} ${startPort.y} ${channelX} ${startPort.y + dirY * rad}`,
          `L ${channelX} ${endPort.y - dirY * rad}`,
          `Q ${channelX} ${endPort.y} ${channelX - dirX * rad} ${endPort.y}`,
          `L ${endPort.x} ${endPort.y}`,
        ].join(' ');

        minX = Math.min(minX, channelX - 44);
        maxX = Math.max(maxX, channelX + 44);
        return {
          data: edge,
          path,
          startPort,
          endPort,
          labelX: channelX,
          labelY: (startPort.y + endPort.y) / 2,
          isBackEdge,
          isSkipEdge,
          isBranch,
        };
      }
    }

    // Standard adjacent-rank smooth cubic Bézier edge
    if (direction === 'LR') {
      const startPort = {
        x: from.x + from.w,
        y: from.y + portOffset(outIdx, outList.length, from.h),
      };
      const endPort = {
        x: to.x,
        y: to.y + portOffset(inIdx, inList.length, to.h),
      };
      const dx = Math.max(40, (endPort.x - startPort.x) * 0.52);
      const path = `M ${startPort.x} ${startPort.y} C ${startPort.x + dx} ${startPort.y} ${endPort.x - dx} ${endPort.y} ${endPort.x} ${endPort.y}`;
      return {
        data: edge,
        path,
        startPort,
        endPort,
        labelX: (startPort.x + endPort.x) / 2,
        labelY: (startPort.y + endPort.y) / 2,
        isBackEdge: false,
        isSkipEdge: false,
        isBranch,
      };
    } else {
      const startPort = {
        x: from.x + portOffset(outIdx, outList.length, from.w),
        y: from.y + from.h,
      };
      const endPort = {
        x: to.x + portOffset(inIdx, inList.length, to.w),
        y: to.y,
      };
      const dy = Math.max(36, (endPort.y - startPort.y) * 0.52);
      const path = `M ${startPort.x} ${startPort.y} C ${startPort.x} ${startPort.y + dy} ${endPort.x} ${endPort.y - dy} ${endPort.x} ${endPort.y}`;
      return {
        data: edge,
        path,
        startPort,
        endPort,
        labelX: (startPort.x + endPort.x) / 2,
        labelY: (startPort.y + endPort.y) / 2,
        isBackEdge: false,
        isSkipEdge: false,
        isBranch,
      };
    }
  });

  // Shift everything so minX/minY starts comfortably at margin = 52
  const margin = 52;
  const shiftX = margin - minX;
  const shiftY = margin - minY;
  const shiftedPositioned = positioned.map((p) => ({
    ...p,
    x: p.x + shiftX,
    y: p.y + shiftY,
  }));

  const shiftPath = (d: string) =>
    d.replace(
      /([MLCQ])[\s,]+(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)(?:[\s,]+(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?))?(?:[\s,]+(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?))?/g,
      (_, cmd, x1, y1, x2, y2, x3, y3) => {
        const sx = (v: string) => (parseFloat(v) + shiftX).toFixed(1);
        const sy = (v: string) => (parseFloat(v) + shiftY).toFixed(1);
        if (cmd === 'C' && x2 !== undefined && x3 !== undefined) {
          return `C ${sx(x1)} ${sy(y1)} ${sx(x2)} ${sy(y2)} ${sx(x3)} ${sy(y3)}`;
        }
        if (cmd === 'Q' && x2 !== undefined) {
          return `Q ${sx(x1)} ${sy(y1)} ${sx(x2)} ${sy(y2)}`;
        }
        return `${cmd} ${sx(x1)} ${sy(y1)}`;
      },
    );

  const shiftedRouted = routed.map((r) => ({
    ...r,
    path: shiftPath(r.path),
    startPort: { x: r.startPort.x + shiftX, y: r.startPort.y + shiftY },
    endPort: { x: r.endPort.x + shiftX, y: r.endPort.y + shiftY },
    labelX: r.labelX + shiftX,
    labelY: r.labelY + shiftY,
  }));

  return {
    positioned: shiftedPositioned,
    routed: shiftedRouted,
    boundsW: Math.max(480, maxX - minX + margin * 2),
    boundsH: Math.max(320, maxY - minY + margin * 2),
  };
}

interface FlowCanvasProps {
  canvasId: string;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  defaultDirection?: LayoutDirection;
  isErMode?: boolean;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  renderInspector?: (
    node: CanvasNodeData,
    helpers: {
      focusNode: (id: string) => void;
      close: () => void;
    },
  ) => React.ReactNode;
  emptyText?: string;
}

const TONE_ACCENT: Record<string, string> = {
  brand: 'var(--ds-brand)',
  warn: 'var(--ds-warning)',
  ok: 'var(--ds-success)',
  err: 'var(--ds-danger)',
  neutral: 'var(--ds-border-strong)',
};

export function FlowCanvas({
  canvasId,
  nodes,
  edges,
  defaultDirection = 'LR',
  isErMode = false,
  selectedNodeId,
  onSelectNode,
  renderInspector,
  emptyText = '暂无可展示的图谱节点。',
}: FlowCanvasProps) {
  const [direction, setDirection] = useState<LayoutDirection>(defaultDirection);
  const [labelMode, setLabelMode] = useState<LabelMode>('smart');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [cam, setCam] = useState({ x: 0, y: 0, scale: 1 });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    camX: number;
    camY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, camX: 0, camY: 0, moved: false });

  useEffect(() => {
    setDirection(defaultDirection);
  }, [defaultDirection, canvasId]);

  const layout = useMemo(
    () => computeDagLayout(nodes, edges, direction, isErMode),
    [nodes, edges, direction, isErMode],
  );

  const fitToView = useCallback(
    (instant = false) => {
      const el = viewportRef.current;
      if (!el || !layout.positioned.length) return;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      if (vw <= 0 || vh <= 0) return;

      const pad = isFullscreen ? 56 : 36;
      const scaleX = (vw - pad * 2) / layout.boundsW;
      const scaleY = (vh - pad * 2) / layout.boundsH;
      const targetScale = Math.max(0.42, Math.min(1.08, Math.min(scaleX, scaleY)));
      const tx = (vw - layout.boundsW * targetScale) / 2;
      const ty = (vh - layout.boundsH * targetScale) / 2;
      setCam({ x: tx, y: ty, scale: targetScale });
      void instant;
    },
    [layout.boundsW, layout.boundsH, layout.positioned.length, isFullscreen],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => fitToView(true));
    return () => cancelAnimationFrame(frame);
  }, [fitToView, canvasId, direction, isFullscreen]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => fitToView(true));
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [fitToView]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const py = clientY !== undefined ? clientY - rect.top : rect.height / 2;

    setCam((prev) => {
      const nextScale = Math.max(0.32, Math.min(2.1, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: px - (px - prev.x) * ratio,
        y: py - (py - prev.y) * ratio,
      };
    });
  }, []);

  const focusNode = useCallback(
    (nodeId: string) => {
      onSelectNode(nodeId);
      const pn = layout.positioned.find((p) => p.data.id === nodeId);
      const el = viewportRef.current;
      if (!pn || !el) return;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      const nextScale = Math.max(cam.scale, 0.92);
      const targetCenterX = vw > 640 ? vw * 0.42 : vw * 0.5;
      setCam({
        scale: nextScale,
        x: targetCenterX - (pn.x + pn.w / 2) * nextScale,
        y: vh / 2 - (pn.y + pn.h / 2) * nextScale,
      });
    },
    [layout.positioned, onSelectNode, cam.scale],
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (e.ctrlKey || e.metaKey || isFullscreen) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        zoomAt(factor, e.clientX, e.clientY);
      }
    },
    [isFullscreen, zoomAt],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-canvas-ui="true"]')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      camX: cam.x,
      camY: cam.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
    setCam((prev) => ({ ...prev, x: d.camX + dx, y: d.camY + dy }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
    if (!d.moved && !(e.target as HTMLElement).closest('[data-canvas-node="true"]')) {
      onSelectNode(null);
    }
  };

  const focusId = hoveredNodeId || selectedNodeId;
  const connected = useMemo(() => {
    if (!focusId) return null;
    const nodeSet = new Set<string>([focusId]);
    const edgeSet = new Set<string>();
    edges.forEach((e) => {
      if (e.from === focusId || e.to === focusId) {
        edgeSet.add(e.id);
        nodeSet.add(e.from);
        nodeSet.add(e.to);
      }
    });
    return { nodeSet, edgeSet };
  }, [focusId, edges]);

  const selectedNodeData = useMemo(
    () => (selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) || null : null),
    [selectedNodeId, nodes],
  );

  const cycleLabelMode = () => {
    setLabelMode((prev) => (prev === 'smart' ? 'all' : prev === 'all' ? 'hover' : 'smart'));
  };

  const labelModeText: Record<LabelMode, string> = {
    smart: '分支标签',
    all: '全部标签',
    hover: '仅悬停',
  };

  if (!nodes.length) {
    return (
      <div className="ds-panel border-dashed p-12 text-center text-sm text-ink-muted">
        {emptyText}
      </div>
    );
  }

  const miniW = 152;
  const miniH = 92;
  const miniScale = Math.min((miniW - 16) / layout.boundsW, (miniH - 16) / layout.boundsH);
  const miniOx = (miniW - layout.boundsW * miniScale) / 2;
  const miniOy = (miniH - layout.boundsH * miniScale) / 2;
  const vw = viewportRef.current?.clientWidth || 800;
  const vh = viewportRef.current?.clientHeight || 520;
  const viewRectX = (-cam.x / cam.scale) * miniScale + miniOx;
  const viewRectY = (-cam.y / cam.scale) * miniScale + miniOy;
  const viewRectW = (vw / cam.scale) * miniScale;
  const viewRectH = (vh / cam.scale) * miniScale;

  const markerSuffix = canvasId.replace(/[^a-zA-Z0-9_-]/g, '');

  const canvasInner = (
    <div
      className={
        isFullscreen
          ? 'fixed inset-3 z-50 flex flex-col overflow-hidden rounded-panel border border-line-strong bg-surface-solid shadow-2xl sm:inset-5'
          : 'relative overflow-hidden rounded-panel border border-line bg-code-bg'
      }
    >
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={(e) => {
          if (
            !(e.target as HTMLElement).closest('[data-canvas-node="true"]') &&
            !(e.target as HTMLElement).closest('[data-canvas-ui="true"]')
          ) {
            fitToView();
          }
        }}
        className={`relative select-none overflow-hidden touch-none ${
          isFullscreen ? 'flex-1' : 'h-[560px] lg:h-[620px]'
        } cursor-grab active:cursor-grabbing`}
        style={{
          backgroundImage: 'radial-gradient(circle, var(--ds-grid-dot) 1.05px, transparent 1.05px)',
          backgroundSize: `${Math.max(14, 24 * cam.scale)}px ${Math.max(14, 24 * cam.scale)}px`,
          backgroundPosition: `${cam.x}px ${cam.y}px`,
        }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left will-change-transform"
          style={{
            width: layout.boundsW,
            height: layout.boundsH,
            transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`,
          }}
        >
          <svg
            width={layout.boundsW}
            height={layout.boundsH}
            viewBox={`0 0 ${layout.boundsW} ${layout.boundsH}`}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            <defs>
              <marker
                id={`arrow-muted-${markerSuffix}`}
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" style={{ fill: 'var(--ds-ink-faint)' }} />
              </marker>
              <marker
                id={`arrow-brand-${markerSuffix}`}
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto"
              >
                <path d="M 1 1.5 L 9 5 L 1 8.5 z" style={{ fill: 'var(--ds-brand)' }} />
              </marker>
            </defs>

            {layout.routed.map((re) => {
              const isHot =
                hoveredEdgeId === re.data.id || Boolean(connected?.edgeSet.has(re.data.id));
              const isDim = Boolean(
                connected && !connected.edgeSet.has(re.data.id) && hoveredEdgeId !== re.data.id,
              );
              const strokeColor = isHot
                ? 'var(--ds-brand)'
                : re.isSkipEdge || re.data.dashed
                  ? 'var(--ds-border-strong)'
                  : 'var(--ds-ink-faint)';

              return (
                <g
                  key={re.data.id}
                  style={{ opacity: isDim ? 0.16 : 1, transition: 'opacity 160ms ease' }}
                >
                  <path
                    d={re.path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="16"
                    className="pointer-events-auto cursor-pointer"
                    onMouseEnter={() => setHoveredEdgeId(re.data.id)}
                    onMouseLeave={() => setHoveredEdgeId(null)}
                  />
                  <path
                    d={re.path}
                    fill="none"
                    strokeWidth={isHot ? 2.2 : re.isSkipEdge ? 1.45 : 1.6}
                    strokeDasharray={
                      re.isBackEdge || re.data.dashed
                        ? '5 4'
                        : re.isSkipEdge
                          ? '6 4'
                          : undefined
                    }
                    markerEnd={
                      isHot
                        ? `url(#arrow-brand-${markerSuffix})`
                        : `url(#arrow-muted-${markerSuffix})`
                    }
                    style={{
                      stroke: strokeColor,
                      transition: 'stroke 160ms ease, stroke-width 160ms ease',
                    }}
                  />
                  <circle
                    cx={re.startPort.x}
                    cy={re.startPort.y}
                    r={isHot ? 3.5 : 2.5}
                    style={{
                      fill: isHot ? 'var(--ds-brand)' : 'var(--ds-surface-solid)',
                      stroke: isHot ? 'var(--ds-brand)' : 'var(--ds-border-strong)',
                      strokeWidth: 1.5,
                    }}
                  />
                </g>
              );
            })}

            {layout.routed.map((re) => {
              if (!re.data.label) return null;
              const isHot =
                hoveredEdgeId === re.data.id || Boolean(connected?.edgeSet.has(re.data.id));
              const shouldShow =
                isHot ||
                labelMode === 'all' ||
                (labelMode === 'smart' && (re.isBranch || re.isSkipEdge || isErMode));
              if (!shouldShow) return null;

              const shortText = truncateText(re.data.label, isHot ? 26 : 16);
              const visualW = Array.from(shortText).reduce(
                (sum, ch) => sum + (ch.charCodeAt(0) > 127 ? 11 : 6.4),
                0,
              );
              const pillW = Math.max(44, Math.ceil(visualW + 18));
              const pillH = 22;

              return (
                <g
                  key={`lbl-${re.data.id}`}
                  transform={`translate(${re.labelX}, ${re.labelY})`}
                  style={{
                    opacity: connected && !isHot && !connected.edgeSet.has(re.data.id) ? 0.14 : 1,
                    transition: 'opacity 160ms ease',
                  }}
                >
                  <rect
                    x={-pillW / 2}
                    y={-pillH / 2}
                    width={pillW}
                    height={pillH}
                    rx={6}
                    style={{
                      fill: isHot ? 'var(--ds-brand-soft)' : 'var(--ds-surface-solid)',
                      stroke: isHot ? 'var(--ds-brand)' : 'var(--ds-border-strong)',
                      strokeWidth: 1,
                    }}
                  />
                  <text
                    x={0}
                    y={3.5}
                    textAnchor="middle"
                    className="text-[10.5px] font-medium"
                    style={{
                      fill: isHot ? 'var(--ds-brand)' : 'var(--ds-ink-secondary)',
                    }}
                  >
                    {shortText}
                  </text>
                </g>
              );
            })}
          </svg>

          {layout.positioned.map((pn) => {
            const { data } = pn;
            const isSelected = selectedNodeId === data.id;
            const isHovered = hoveredNodeId === data.id;
            const isDim = Boolean(connected && !connected.nodeSet.has(data.id));
            const accent = TONE_ACCENT[data.tone || 'neutral'] || 'var(--ds-border-strong)';
            const isDecision = data.shape === 'decision';
            const isTerminal = data.shape === 'terminal';

            return (
              <div
                key={data.id}
                data-canvas-node="true"
                role="button"
                tabIndex={0}
                onMouseEnter={() => setHoveredNodeId(data.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(isSelected ? null : data.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectNode(isSelected ? null : data.id);
                  }
                }}
                style={{
                  transform: `translate3d(${pn.x}px, ${pn.y}px, 0)`,
                  width: pn.w,
                  height: pn.h,
                  opacity: isDim ? 0.28 : 1,
                  borderColor:
                    isSelected || isHovered
                      ? 'var(--ds-brand)'
                      : data.tone && data.tone !== 'neutral'
                        ? accent
                        : 'var(--ds-border-strong)',
                  transition: 'opacity 160ms ease, border-color 160ms ease, box-shadow 160ms ease',
                }}
                className={`absolute top-0 left-0 flex flex-col justify-between overflow-hidden bg-surface-solid text-left outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  isTerminal ? 'rounded-2xl' : 'rounded-xl'
                } border ${
                  isSelected ? 'shadow-lg ring-2 ring-brand/20' : isHovered ? 'shadow-md' : 'shadow-sm'
                }`}
              >
                {isErMode ? (
                  <>
                    <div className="flex items-center justify-between border-b border-line bg-surface-subtle/80 px-3.5 py-2">
                      <span className="truncate text-xs font-semibold text-ink">{data.title}</span>
                      {data.fields && (
                        <span className="ml-2 shrink-0 font-mono text-[10px] tabular-nums text-ink-faint">
                          {data.fields.length}
                        </span>
                      )}
                    </div>
                    <div className="flex-1 space-y-1 overflow-hidden px-3.5 py-2 font-mono text-[11px]">
                      {(data.fields || []).slice(0, 6).map((f) => (
                        <div key={f.name} className="flex items-center justify-between gap-2 truncate">
                          <span className="truncate text-ink-secondary">
                            {f.name}
                            {f.required ? <span className="ml-0.5 text-warn">*</span> : null}
                          </span>
                          <span className="shrink-0 text-[10px] text-ink-faint">{f.type}</span>
                        </div>
                      ))}
                      {(data.fields?.length || 0) > 6 && (
                        <div className="text-[10px] text-brand">
                          + 还有 {(data.fields?.length || 0) - 6} 个字段（点击展开）
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex h-full flex-col justify-between px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="truncate text-[10.5px] font-semibold tracking-wide"
                        style={{
                          color:
                            data.tone === 'brand'
                              ? 'var(--ds-brand)'
                              : data.tone === 'warn'
                                ? 'var(--ds-warning)'
                                : data.tone === 'ok'
                                  ? 'var(--ds-success)'
                                  : data.tone === 'err'
                                    ? 'var(--ds-danger)'
                                    : 'var(--ds-ink-muted)',
                        }}
                      >
                        {isDecision ? '◇ ' : ''}
                        {data.kicker || '节点'}
                      </span>
                      {data.meta && (
                        <span className="shrink-0 truncate font-mono text-[10px] text-ink-faint">
                          {data.meta}
                        </span>
                      )}
                    </div>

                    <div className="my-0.5 line-clamp-2 text-[12.5px] leading-[1.35] font-semibold text-ink">
                      {data.title}
                    </div>

                    {data.subtitle && (
                      <div className="truncate font-mono text-[10px] text-ink-faint">
                        {data.subtitle}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div
          data-canvas-ui="true"
          className="pointer-events-none absolute top-3.5 left-3.5 hidden items-center gap-2 rounded-lg bg-surface-solid/80 px-2.5 py-1 text-[11px] text-ink-muted backdrop-blur-md sm:flex"
        >
          <span>拖拽平移</span>
          <span aria-hidden="true">·</span>
          <span>{isFullscreen ? '滚轮缩放' : 'Ctrl + 滚轮缩放'}</span>
          <span aria-hidden="true">·</span>
          <span>点击节点看详情</span>
        </div>

        <div
          data-canvas-ui="true"
          className="absolute bottom-3.5 left-3.5 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-solid/90 p-1 shadow-sm backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => zoomAt(0.84)}
            title="缩小"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitToView()}
            title="点击适应画布"
            className="min-w-[46px] rounded-lg px-1.5 py-1 font-mono text-[11px] tabular-nums text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            {Math.round(cam.scale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomAt(1.18)}
            title="放大"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
          <button
            type="button"
            onClick={() => fitToView()}
            title="适应画布"
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">适应</span>
          </button>
          <button
            type="button"
            onClick={() => setDirection((d) => (d === 'LR' ? 'TB' : 'LR'))}
            title="切换横向 / 纵向排布"
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            {direction === 'LR' ? (
              <ArrowUpDown className="h-3 w-3" />
            ) : (
              <ArrowLeftRight className="h-3 w-3" />
            )}
            <span className="hidden sm:inline">{direction === 'LR' ? '纵向' : '横向'}</span>
          </button>
          <button
            type="button"
            onClick={cycleLabelMode}
            title="切换连线标签显示方式"
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <Tag className="h-3 w-3" />
            <span className="hidden md:inline">{labelModeText[labelMode]}</span>
          </button>
          <span className="mx-0.5 h-4 w-px bg-line" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? '退出全屏' : '全屏画布'}
            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isFullscreen ? '退出' : '全屏'}</span>
          </button>
        </div>

        <div
          data-canvas-ui="true"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const wx = (mx - miniOx) / miniScale;
            const wy = (my - miniOy) / miniScale;
            const el = viewportRef.current;
            if (!el) return;
            setCam((prev) => ({
              ...prev,
              x: el.clientWidth / 2 - wx * prev.scale,
              y: el.clientHeight / 2 - wy * prev.scale,
            }));
          }}
          title="点击缩略图快速定位"
          className="absolute right-3.5 bottom-3.5 hidden cursor-pointer overflow-hidden rounded-xl border border-line bg-surface-solid/90 shadow-sm backdrop-blur-md md:block"
          style={{ width: miniW, height: miniH }}
        >
          <svg width={miniW} height={miniH} className="block">
            {layout.positioned.map((pn) => {
              const hot = pn.data.id === selectedNodeId || pn.data.id === hoveredNodeId;
              return (
                <rect
                  key={pn.data.id}
                  x={pn.x * miniScale + miniOx}
                  y={pn.y * miniScale + miniOy}
                  width={Math.max(4, pn.w * miniScale)}
                  height={Math.max(3, pn.h * miniScale)}
                  rx={1.5}
                  style={{
                    fill: hot ? 'var(--ds-brand)' : 'var(--ds-border-strong)',
                    opacity: hot ? 0.95 : 0.65,
                  }}
                />
              );
            })}
            <rect
              x={Math.max(1, viewRectX)}
              y={Math.max(1, viewRectY)}
              width={Math.min(miniW - 2, Math.max(12, viewRectW))}
              height={Math.min(miniH - 2, Math.max(10, viewRectH))}
              rx={3}
              fill="var(--ds-brand)"
              fillOpacity={0.08}
              stroke="var(--ds-brand)"
              strokeWidth={1.2}
            />
          </svg>
        </div>

        <AnimatePresence>
          {selectedNodeData && renderInspector && (
            <motion.aside
              data-canvas-ui="true"
              key="node-inspector"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              className="absolute top-3.5 right-3.5 bottom-16 z-20 flex w-[min(336px,calc(100%-28px))] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-solid/95 shadow-lg backdrop-blur-md md:bottom-[116px]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-ink-muted">
                    {selectedNodeData.kicker || '节点详情'}
                  </div>
                  <h3 className="mt-0.5 text-sm leading-snug font-semibold text-ink">
                    {selectedNodeData.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectNode(null)}
                  aria-label="关闭节点详情"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3.5 text-xs">
                {renderInspector(selectedNodeData, {
                  focusNode,
                  close: () => onSelectNode(null),
                })}
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  return (
    <>
      {isFullscreen && (
        <div
          className="fixed inset-0 z-40 bg-black/35 backdrop-blur-xs"
          onClick={() => setIsFullscreen(false)}
          aria-hidden="true"
        />
      )}
      {canvasInner}
    </>
  );
}
