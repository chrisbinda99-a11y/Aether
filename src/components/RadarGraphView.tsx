import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { buildWebGraphForOrigin } from '../core/auditEngine';
import { getT } from '../core/i18n';
import type { AppState, AuditFinding, EvidenceClassification, WebGraphNode } from '../core/schemas';
import {
  clientToSvgPoint,
  mountWebGraphCanvas,
  unmountWebGraphCanvas,
} from '../core/webGraphLifecycle';

interface RadarGraphViewProps {
  state: AppState;
  onDryRunFinding: (finding: AuditFinding) => void;
  onToggleWhitelistOrigin: (origin: string) => void;
  onRestoreFinding: (findingId: string) => void;
}

const NODE_COLORS: Record<EvidenceClassification, { fill: string; stroke: string; text: string }> = {
  essential: { fill: '#059669', stroke: '#34d399', text: 'text-emerald-700 dark:text-emerald-400' },
  mixed: { fill: '#0284c7', stroke: '#38bdf8', text: 'text-sky-700 dark:text-sky-400' },
  conditional: { fill: '#d97706', stroke: '#fbbf24', text: 'text-amber-700 dark:text-amber-400' },
  redundant_or_broken: { fill: '#dc2626', stroke: '#f87171', text: 'text-rose-700 dark:text-rose-400' },
};

export const RadarGraphView: React.FC<RadarGraphViewProps> = ({
  state,
  onDryRunFinding,
  onToggleWhitelistOrigin,
  onRestoreFinding,
}) => {
  const isDe = state.locale === 'de';
  const t = getT(state.locale);
  const origins = useMemo(
    () => Array.from(new Set(state.tabs.map((tab) => tab.origin))),
    [state.tabs]
  );

  const selectedTab = state.tabs.find((tab) => tab.tabId === state.selectedTabId);
  const [selectedOrigin, setSelectedOrigin] = useState<string>(
    selectedTab?.origin ?? origins[0] ?? 'news-wire.example'
  );
  const [filterClass, setFilterClass] = useState<EvidenceClassification | 'all'>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<'rings' | 'cluster'>('rings');
  const [packetsRunning, setPacketsRunning] = useState<boolean>(true);
  const [packetPhase, setPacketPhase] = useState<number>(0);
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, { dx: number; dy: number }>>({});
  const dragStateRef = useRef<{
    nodeId: string;
    startSvgX: number;
    startSvgY: number;
    origDx: number;
    origDy: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const svgRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);

  useEffect(() => {
    const refreshRect = () => {
      if (svgRef.current) {
        const r = svgRef.current.getBoundingClientRect();
        svgRectRef.current = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    };
    refreshRect();

    const handle = mountWebGraphCanvas({
      onPointerMove: (e: PointerEvent) => {
        const drag = dragStateRef.current;
        if (!drag || !svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        svgRectRef.current = rect;
        const pt = clientToSvgPoint({
          clientX: e.clientX,
          clientY: e.clientY,
          rect,
          viewBoxWidth: 760,
          viewBoxHeight: 460,
        });
        const deltaX = pt.x - drag.startSvgX;
        const deltaY = pt.y - drag.startSvgY;
        setNodeOffsets((prev) => ({
          ...prev,
          [drag.nodeId]: {
            dx: Math.max(-300, Math.min(300, drag.origDx + deltaX)),
            dy: Math.max(-180, Math.min(180, drag.origDy + deltaY)),
          },
        }));
      },
      onPointerUp: () => {
        dragStateRef.current = null;
      },
      onResize: refreshRect,
    });

    return () => {
      dragStateRef.current = null;
      unmountWebGraphCanvas(handle);
    };
  }, []);

  useEffect(() => {
    if (!packetsRunning) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPacketPhase((p) => (p + dt * 0.45) % 1);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [packetsRunning]);

  const graph = useMemo(
    () => buildWebGraphForOrigin(selectedOrigin, state.findings, state.tabs),
    [selectedOrigin, state.findings, state.tabs]
  );

  const visibleNodes = useMemo(() => {
    if (filterClass === 'all') return graph.nodes;
    return graph.nodes.filter((n) => n.kind === 'origin' || n.classification === filterClass);
  }, [graph.nodes, filterClass]);

  const positionedNodes = useMemo(() => {
    const cx = 380;
    const cy = 230;
    const satellites = visibleNodes.filter((n) => n.kind !== 'origin');
    const classOrder: EvidenceClassification[] = [
      'redundant_or_broken',
      'mixed',
      'conditional',
      'essential',
    ];

    return visibleNodes.map((node) => {
      const offset = nodeOffsets[node.id] ?? { dx: 0, dy: 0 };
      if (node.kind === 'origin') {
        return {
          ...node,
          x: Math.round((layoutMode === 'cluster' ? 140 : cx) + offset.dx),
          y: Math.round(cy + offset.dy),
          r: 28,
        };
      }

      const size = Math.min(24, Math.max(12, 11 + Math.round(node.loafMs / 45)));
      if (layoutMode === 'cluster') {
        const laneIdx = Math.max(0, classOrder.indexOf(node.classification));
        const laneItems = satellites.filter((s) => s.classification === node.classification);
        const posInLane = Math.max(0, laneItems.findIndex((s) => s.id === node.id));
        const baseX = 340 + posInLane * 135;
        const baseY = 82 + laneIdx * 100;
        return {
          ...node,
          x: Math.round(baseX + offset.dx),
          y: Math.round(baseY + offset.dy),
          r: size,
        };
      }

      const idx = satellites.findIndex((s) => s.id === node.id);
      const angle = (idx / Math.max(1, satellites.length)) * Math.PI * 2 - Math.PI / 2;
      const radiusX = 235;
      const radiusY = 155;
      return {
        ...node,
        x: Math.round(cx + Math.cos(angle) * radiusX + offset.dx),
        y: Math.round(cy + Math.sin(angle) * radiusY + offset.dy),
        r: size,
      };
    });
  }, [visibleNodes, layoutMode, nodeOffsets]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, (typeof positionedNodes)[number]>();
    for (const n of positionedNodes) map.set(n.id, n);
    return map;
  }, [positionedNodes]);

  const selectedNode: WebGraphNode | null =
    positionedNodes.find((n) => n.id === selectedNodeId) ??
    positionedNodes.find((n) => n.kind !== 'origin') ??
    positionedNodes[0] ??
    null;

  const linkedFinding = selectedNode?.findingId
    ? state.findings.find((f) => f.id === selectedNode.findingId) ?? null
    : null;

  const handlePointerDownNode = (e: React.PointerEvent<SVGGElement>, nodeId: string) => {
    e.stopPropagation();
    setSelectedNodeId(nodeId);
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    svgRectRef.current = rect;
    const pt = clientToSvgPoint({
      clientX: e.clientX,
      clientY: e.clientY,
      rect,
      viewBoxWidth: 760,
      viewBoxHeight: 460,
    });
    const current = nodeOffsets[nodeId] ?? { dx: 0, dy: 0 };
    dragStateRef.current = {
      nodeId,
      startSvgX: pt.x,
      startSvgY: pt.y,
      origDx: current.dx,
      origDy: current.dy,
    };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {isDe ? 'Interaktiver WebGraph-Abhängigkeits- & Bloat-Radar' : 'Interactive WebGraph Dependency & Bloat Radar'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isDe
              ? 'AdGraph/WebGraph-Methodik: DOM- und Skript-Abhängigkeiten farbcodiert, ziehbar & als Cluster oder Radar-Ringe umschaltbar.'
              : 'AdGraph/WebGraph methodology: draggable DOM and script dependencies switchable between Radar Rings and Cluster layout.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={isDe ? 'Origin für Radar auswählen' : 'Select origin for radar'}
            value={selectedOrigin}
            onChange={(e) => {
              setSelectedOrigin(e.target.value);
              setSelectedNodeId(null);
              setNodeOffsets({});
            }}
            className="text-xs font-mono bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-md px-3 py-1.5 text-slate-800 dark:text-slate-200"
          >
            {origins.map((orig) => (
              <option key={orig} value={orig}>
                {orig}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => {
                setLayoutMode('rings');
                setNodeOffsets({});
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                layoutMode === 'rings'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {isDe ? 'Radar-Ringe' : 'Radar Rings'}
            </button>
            <button
              type="button"
              onClick={() => {
                setLayoutMode('cluster');
                setNodeOffsets({});
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                layoutMode === 'cluster'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Cluster
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPacketsRunning((r) => !r)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {packetsRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{packetsRunning ? (isDe ? 'Pausieren' : 'Pause') : isDe ? 'Fortsetzen' : 'Resume'}</span>
          </button>

          {Object.keys(nodeOffsets).length > 0 && (
            <button
              type="button"
              onClick={() => setNodeOffsets({})}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{isDe ? 'Zurücksetzen' : 'Reset'}</span>
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
            {(['all', 'redundant_or_broken', 'mixed', 'conditional', 'essential'] as const).map(
              (cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setFilterClass(cls)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    filterClass === cls
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {cls === 'all' ? (isDe ? 'Alle' : 'All') : t.classifications[cls]}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        {/* SVG Radar Viewport */}
        <div className="xl:col-span-2 bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
            <span className="font-mono">
              {isDe ? 'Origin' : 'Origin'}: {selectedOrigin} · {positionedNodes.length}{' '}
              {isDe ? 'Knoten' : 'Nodes'} · {isDe ? 'Knoten ziehbar' : 'Drag nodes'}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-emerald-700 dark:text-emerald-400">● {t.classifications.essential}</span>
              <span className="text-sky-700 dark:text-sky-400">◆ {t.classifications.mixed}</span>
              <span className="text-amber-700 dark:text-amber-400">▲ {t.classifications.conditional}</span>
              <span className="text-rose-700 dark:text-rose-400">■ {t.classifications.redundant_or_broken}</span>
            </div>
          </div>

          <div className="flex-1 min-h-[380px] bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            <svg
              ref={svgRef}
              viewBox="0 0 760 460"
              className="w-full h-full cursor-crosshair select-none touch-none"
              role="img"
              aria-label={isDe ? `Abhängigkeitsgraph für ${selectedOrigin}` : `Dependency graph for ${selectedOrigin}`}
            >
              {layoutMode === 'rings' ? (
                <>
                  <circle
                    cx={380}
                    cy={230}
                    r={100}
                    fill="none"
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray="3 4"
                  />
                  <circle
                    cx={380}
                    cy={230}
                    r={195}
                    fill="none"
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray="3 4"
                  />
                </>
              ) : (
                <>
                  {[82, 182, 282, 382].map((yPos) => (
                    <line
                      key={yPos}
                      x1={240}
                      y1={yPos}
                      x2={720}
                      y2={yPos}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray="3 4"
                    />
                  ))}
                </>
              )}

              {/* Edges & Optional Telemetry Packet Pulses */}
              {graph.edges.map((edge, edgeIdx) => {
                const s = nodeMap.get(edge.source);
                const target = nodeMap.get(edge.target);
                if (!s || !target) return null;
                const isSelected = selectedNode?.id === target.id;
                const tFrac = (packetPhase + edgeIdx * 0.17) % 1;
                const px = s.x + (target.x - s.x) * tFrac;
                const py = s.y + (target.y - s.y) * tFrac;
                return (
                  <g key={`${edge.source}-${edge.target}`}>
                    <line
                      x1={s.x}
                      y1={s.y}
                      x2={target.x}
                      y2={target.y}
                      className={
                        isSelected
                          ? 'stroke-cyan-500'
                          : 'stroke-slate-300 dark:stroke-slate-700'
                      }
                      strokeWidth={isSelected ? 2 : 1.2}
                    />
                    {packetsRunning && (
                      <circle
                        cx={px}
                        cy={py}
                        r={2.5}
                        fill={NODE_COLORS[target.classification].stroke}
                        opacity={0.85}
                      />
                    )}
                    <text
                      x={(s.x + target.x) / 2}
                      y={(s.y + target.y) / 2 - 4}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                    >
                      {edge.relation}
                    </text>
                  </g>
                );
              })}

              {/* Nodes */}
              {positionedNodes.map((node) => {
                const palette = NODE_COLORS[node.classification];
                const isSelected = selectedNode?.id === node.id;
                const isFixed =
                  node.findingId &&
                  state.findings.find((f) => f.id === node.findingId)?.status === 'fixed';

                return (
                  <g
                    key={node.id}
                    onPointerDown={(e) => handlePointerDownNode(e, node.id)}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-grab active:cursor-grabbing"
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label} (${node.classification})`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedNodeId(node.id);
                      }
                    }}
                  >
                    {isSelected && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.r + 6}
                        fill="none"
                        stroke="#06b6d4"
                        strokeWidth={2}
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.r}
                      fill={isFixed ? '#475569' : palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={1.5}
                      opacity={isFixed ? 0.45 : 0.92}
                    />
                    <text
                      x={node.x}
                      y={node.y + node.r + 14}
                      textAnchor="middle"
                      className="fill-slate-700 dark:fill-slate-300 text-[10px] font-mono font-medium"
                    >
                      {node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label}
                    </text>
                    {node.loafMs > 0 && (
                      <text
                        x={node.x}
                        y={node.y + 3}
                        textAnchor="middle"
                        className="fill-white text-[9px] font-mono font-semibold"
                      >
                        {node.loafMs}ms
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected Node Forensic Inspector */}
        <aside className="bg-white dark:bg-[#0D121C] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          {selectedNode ? (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {selectedNode.kind} · {t.classifications[selectedNode.classification]}
                </div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1 break-all">
                  {selectedNode.label}
                </h2>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isDe ? 'LoAF-Blockierung' : 'LoAF Blocking'}
                  </dt>
                  <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {selectedNode.loafMs} ms
                  </dd>
                </div>
                <div className="p-2.5 bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-md">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isDe ? 'Datentransfer' : 'Transfer'}
                  </dt>
                  <dd className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {selectedNode.transferKb} KB
                  </dd>
                </div>
              </dl>

              {linkedFinding ? (
                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {isDe ? 'Evidenz-Messung' : 'Evidence Measurement'}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {linkedFinding.evidence}
                    </p>
                  </div>
                  <div className="text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {isDe ? 'Klartext-Diagnose' : 'Plain Explanation'}
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                      {linkedFinding.explanationPlain}
                    </p>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Status: {linkedFinding.status} · {isDe ? 'Konfidenz' : 'Confidence'}: {linkedFinding.confidence}%
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isDe
                    ? 'Wurzel-Origin oder struktureller DOM-Knoten ohne Bloat-Befund.'
                    : 'Root origin or structural DOM node with no bloat findings.'}
                </p>
              )}
            </div>
          ) : null}

          <div className="mt-5 space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            {linkedFinding && linkedFinding.recommendedAction && linkedFinding.status === 'open' && (
              <button
                type="button"
                onClick={() => onDryRunFinding(linkedFinding)}
                className="w-full py-2.5 px-4 text-xs font-semibold rounded-md bg-cyan-700 hover:bg-cyan-800 text-white transition-colors"
              >
                {t.actions.dryRunFix}
              </button>
            )}

            {linkedFinding && linkedFinding.status === 'fixed' && (
              <button
                type="button"
                onClick={() => onRestoreFinding(linkedFinding.id)}
                className="w-full py-2 px-4 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-colors"
              >
                {isDe ? 'Knoten wiederherstellen' : 'Restore Node'}
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleWhitelistOrigin(selectedOrigin)}
              className="w-full py-2 px-4 text-xs font-medium rounded-md border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
            >
              {state.ledgerState.whitelists.includes(selectedOrigin)
                ? isDe
                  ? `Safe-Domain-Schutz aktiv (${selectedOrigin})`
                  : `Safe-Domain Protected (${selectedOrigin})`
                : isDe
                  ? `Origin unter Safe-Domain-Schutz stellen`
                  : `Protect Origin with Safe-Domain`}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
