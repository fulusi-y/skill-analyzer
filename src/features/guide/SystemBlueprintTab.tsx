import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, FileCode2, X } from 'lucide-react';
import { FlowCanvas, type CanvasEdgeData, type CanvasNodeData } from '@/src/components/common/FlowCanvas';
import {
  CLARITY_LABELS,
  DISCLOSURE_LABELS,
  INTEGRATION_TYPE_LABELS,
  PERSISTENCE_LABELS,
  RUNTIME_STATUS_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI } from '@/src/constants/motion';
import { useEscapeKey } from '@/src/hooks/useEscapeKey';
import type { MechanismArtifact, SourceTarget, StageState, SystemModelArtifact } from '@/src/types';
import { parseSourceLocator } from '@/src/utils/sourceLocator';

type DiagramMode = 'workflow' | 'architecture' | 'data';
type SheetKind = 'trigger_state' | 'tools_anchors' | 'integrations' | 'crud_matrix' | null;

const NODE_TYPE_META: Record<
  string,
  { label: string; tone: CanvasNodeData['tone']; shape: CanvasNodeData['shape'] }
> = {
  start: { label: '起点', tone: 'brand', shape: 'terminal' },
  step: { label: '步骤', tone: 'neutral', shape: 'default' },
  decision: { label: '分支判断', tone: 'warn', shape: 'decision' },
  tool_call: { label: '工具调用', tone: 'brand', shape: 'default' },
  human_gate: { label: '人工门禁', tone: 'err', shape: 'default' },
  end: { label: '终点', tone: 'ok', shape: 'terminal' },
};

interface SystemBlueprintTabProps {
  mechanism: MechanismArtifact | null;
  systemModel: SystemModelArtifact | null;
  systemModelStage?: StageState;
  onOpenSource: (target: SourceTarget) => void;
  onSelectEvidence: (evidenceId: string) => void;
}

export function SystemBlueprintTab({
  mechanism,
  systemModel,
  systemModelStage,
  onOpenSource,
  onSelectEvidence,
}: SystemBlueprintTabProps) {
  const [mode, setMode] = useState<DiagramMode>(mechanism ? 'workflow' : 'architecture');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeSheet, setActiveSheet] = useState<SheetKind>(null);

  useEffect(() => {
    setSelectedNodeId(null);
  }, [mode]);

  useEscapeKey(Boolean(activeSheet), () => setActiveSheet(null));

  const skippedNotice =
    !systemModel && systemModelStage?.status === 'skipped'
      ? `已按架构形态跳过系统建模：${systemModelStage.reason || '纯指令型 Skill 无独立模块与实体'}`
      : null;

  const workflowGraph = useMemo(() => {
    const rawNodes = mechanism?.workflow?.nodes || [];
    const rawEdges = mechanism?.workflow?.edges || [];
    const nodes: CanvasNodeData[] = rawNodes.map((n) => {
      const meta = NODE_TYPE_META[n.node_type] || {
        label: n.node_type,
        tone: 'neutral' as const,
        shape: 'default' as const,
      };
      return {
        id: n.id,
        title: n.label,
        kicker: meta.label,
        meta: n.source_ref ? n.source_ref.split('/').pop() : undefined,
        subtitle: n.id,
        tone: meta.tone,
        shape: meta.shape,
      };
    });
    const edges: CanvasEdgeData[] = rawEdges.map((e, idx) => ({
      id: `wf-${e.from}-${e.to}-${idx}`,
      from: e.from,
      to: e.to,
      label: e.condition || undefined,
    }));
    return { nodes, edges, rawNodes, rawEdges };
  }, [mechanism]);

  const archGraph = useMemo(() => {
    const rawModules = systemModel?.modules || [];
    const rawDeps = systemModel?.dependencies || [];
    const nodes: CanvasNodeData[] = rawModules.map((m) => ({
      id: m.id,
      title: m.name,
      kicker: '逻辑模块',
      subtitle: m.responsibility,
      tone: 'neutral',
      width: 248,
      height: 92,
    }));
    const edges: CanvasEdgeData[] = rawDeps.map((d, idx) => ({
      id: `dep-${d.from}-${d.to}-${idx}`,
      from: d.from,
      to: d.to,
      label: d.kind,
    }));
    return { nodes, edges, rawModules, rawDeps };
  }, [systemModel]);

  const erGraph = useMemo(() => {
    const rawEntities = systemModel?.entities || [];
    const rawRelations = systemModel?.relations || [];
    const idLookup = new Map<string, string>();
    rawEntities.forEach((e) => {
      idLookup.set(e.id, e.id);
      idLookup.set(e.name, e.id);
    });
    const nodes: CanvasNodeData[] = rawEntities.map((e) => ({
      id: e.id,
      title: e.name,
      kicker: '数据实体',
      subtitle: e.purpose,
      fields: e.fields || [],
      tone: 'neutral',
    }));
    const edges: CanvasEdgeData[] = rawRelations
      .map((r, idx) => {
        const from = idLookup.get(r.from);
        const to = idLookup.get(r.to);
        if (!from || !to) return null;
        return {
          id: `rel-${from}-${to}-${idx}`,
          from,
          to,
          label: r.type,
          dashed: true,
        };
      })
      .filter(Boolean) as CanvasEdgeData[];
    return { nodes, edges, rawEntities, rawRelations };
  }, [systemModel]);

  const crudMatrix = useMemo(() => {
    if (!systemModel?.operations?.length) return null;
    const nodes = Array.from(new Set(systemModel.operations.map((o) => o.workflow_node)));
    const entities = Array.from(new Set(systemModel.operations.map((o) => o.entity)));
    const lookup = new Map<string, string[]>();
    systemModel.operations.forEach((op) => {
      const key = `${op.workflow_node}::${op.entity}`;
      const code = op.operation[0].toUpperCase();
      const prev = lookup.get(key) || [];
      if (!prev.includes(code)) prev.push(code);
      lookup.set(key, prev);
    });
    return { nodes, entities, lookup };
  }, [systemModel]);

  if (!mechanism && !systemModel) {
    return (
      <div className="ds-panel border-dashed p-10 text-center text-sm text-ink-muted">
        尚未生成机制还原或系统建模产物，暂无法绘制交互图谱。
      </div>
    );
  }

  const activeGraphMeta =
    mode === 'workflow'
      ? { nodes: workflowGraph.nodes.length, edges: workflowGraph.edges.length, edgeWord: '转移' }
      : mode === 'architecture'
        ? { nodes: archGraph.nodes.length, edges: archGraph.edges.length, edgeWord: '依赖' }
        : { nodes: erGraph.nodes.length, edges: erGraph.edges.length, edgeWord: '关系' };

  const modeTabs: Array<{ id: DiagramMode; label: string; available: boolean }> = [
    { id: 'workflow', label: '执行流', available: Boolean(mechanism) },
    { id: 'architecture', label: '模块架构', available: Boolean(systemModel) },
    { id: 'data', label: '实体关系', available: Boolean(systemModel) },
  ];

  const sheetTitle: Record<Exclude<SheetKind, null>, string> = {
    trigger_state: '触发边界与状态策略',
    tools_anchors: '工具兜底与源码锚点',
    integrations: '外部集成与调用契约',
    crud_matrix: '读写操作矩阵与变更追溯',
  };

  const wfNodeLabel = (id: string) =>
    workflowGraph.rawNodes.find((n) => n.id === id)?.label || id;
  const modLabel = (id: string) => archGraph.rawModules.find((m) => m.id === id)?.name || id;
  const entLabel = (id: string) =>
    erGraph.rawEntities.find((e) => e.id === id || e.name === id)?.name || id;

  return (
    <div className="space-y-3.5 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="图谱模式"
          className="inline-flex items-center gap-0.5 rounded-control bg-surface-subtle p-1"
        >
          {modeTabs.map(({ id, label, available }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(id)}
                className={`relative whitespace-nowrap rounded-inner px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'text-ink'
                    : available
                      ? 'text-ink-muted hover:text-ink'
                      : 'text-ink-faint'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="canvasModeIndicator"
                    transition={SPRING_UI}
                    className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-muted">
          <span className="font-mono text-[11px] tabular-nums">
            {activeGraphMeta.nodes} 节点 · {activeGraphMeta.edges} {activeGraphMeta.edgeWord}
          </span>

          {mode === 'workflow' && mechanism && (
            <>
              <span aria-hidden="true" className="hidden text-ink-faint sm:inline">
                /
              </span>
              <button
                type="button"
                onClick={() => setActiveSheet('trigger_state')}
                className="whitespace-nowrap font-medium text-ink-secondary transition-colors hover:text-brand"
              >
                触发与状态
              </button>
              <button
                type="button"
                onClick={() => setActiveSheet('tools_anchors')}
                className="whitespace-nowrap font-medium text-ink-secondary transition-colors hover:text-brand"
              >
                工具与锚点
                <span className="ml-1 font-mono text-[10px] tabular-nums text-ink-faint">
                  {mechanism.tools.length + mechanism.key_locations.length}
                </span>
              </button>
            </>
          )}

          {mode === 'architecture' && systemModel && (
            <>
              <span aria-hidden="true" className="hidden text-ink-faint sm:inline">
                /
              </span>
              <button
                type="button"
                onClick={() => setActiveSheet('integrations')}
                className="whitespace-nowrap font-medium text-ink-secondary transition-colors hover:text-brand"
              >
                外部集成契约
                <span className="ml-1 font-mono text-[10px] tabular-nums text-ink-faint">
                  {systemModel.integrations.length}
                </span>
              </button>
            </>
          )}

          {mode === 'data' && systemModel && crudMatrix && (
            <>
              <span aria-hidden="true" className="hidden text-ink-faint sm:inline">
                /
              </span>
              <button
                type="button"
                onClick={() => setActiveSheet('crud_matrix')}
                className="whitespace-nowrap font-medium text-ink-secondary transition-colors hover:text-brand"
              >
                读写操作矩阵
                <span className="ml-1 font-mono text-[10px] tabular-nums text-ink-faint">
                  {systemModel.operations.length}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {mode === 'workflow' &&
        (mechanism ? (
          <FlowCanvas
            canvasId="workflow"
            nodes={workflowGraph.nodes}
            edges={workflowGraph.edges}
            defaultDirection="LR"
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            emptyText="暂无可绘制的工作流节点。"
            renderInspector={(node, { focusNode }) => {
              const raw = workflowGraph.rawNodes.find((n) => n.id === node.id);
              if (!raw) return null;
              const loc = parseSourceLocator(raw.source_ref);
              const incoming = workflowGraph.rawEdges.filter((e) => e.to === raw.id);
              const outgoing = workflowGraph.rawEdges.filter((e) => e.from === raw.id);
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span className="font-mono">{raw.id}</span>
                    {loc && (
                      <button
                        type="button"
                        onClick={() => onOpenSource(loc)}
                        className="inline-flex items-center gap-1 font-mono text-brand hover:underline"
                      >
                        <FileCode2 className="h-3 w-3" />
                        <span>{raw.source_ref}</span>
                      </button>
                    )}
                  </div>

                  <div className="border-t border-line-subtle pt-3">
                    <div className="mb-2 text-[11px] font-medium text-ink-muted">
                      上游来源（{incoming.length}）
                    </div>
                    {incoming.length ? (
                      <div className="space-y-2">
                        {incoming.map((e, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => focusNode(e.from)}
                            className="block w-full rounded-lg bg-surface-subtle/75 px-3 py-2 text-left transition-colors hover:bg-surface-hover"
                          >
                            <div className="font-medium text-ink">← {wfNodeLabel(e.from)}</div>
                            {e.condition && (
                              <div className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                                条件：{e.condition}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-ink-faint">流程起始节点</p>
                    )}
                  </div>

                  <div className="border-t border-line-subtle pt-3">
                    <div className="mb-2 text-[11px] font-medium text-ink-muted">
                      下游流向（{outgoing.length}）
                    </div>
                    {outgoing.length ? (
                      <div className="space-y-2">
                        {outgoing.map((e, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => focusNode(e.to)}
                            className="block w-full rounded-lg bg-surface-subtle/75 px-3 py-2 text-left transition-colors hover:bg-surface-hover"
                          >
                            <div className="font-medium text-ink">→ {wfNodeLabel(e.to)}</div>
                            {e.condition && (
                              <div className="mt-1 text-[11px] leading-relaxed text-brand">
                                条件：{e.condition}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-ink-faint">流程结束节点</p>
                    )}
                  </div>

                  {loc && (
                    <div className="border-t border-line-subtle pt-3">
                      <button
                        type="button"
                        onClick={() => onOpenSource(loc)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-brand/40 hover:text-brand"
                      >
                        <span>打开对应源码位置</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            }}
          />
        ) : (
          <div className="ds-panel border-dashed p-12 text-center text-xs text-ink-muted">
            尚未提交 03_mechanism.json。
          </div>
        ))}

      {mode === 'architecture' &&
        (systemModel ? (
          <FlowCanvas
            canvasId="architecture"
            nodes={archGraph.nodes}
            edges={archGraph.edges}
            defaultDirection="TB"
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            emptyText="暂无可展示的模块节点。"
            renderInspector={(node, { focusNode }) => {
              const raw = archGraph.rawModules.find((m) => m.id === node.id);
              if (!raw) return null;
              const incoming = archGraph.rawDeps.filter((d) => d.to === raw.id);
              const outgoing = archGraph.rawDeps.filter((d) => d.from === raw.id);
              return (
                <div className="space-y-4">
                  <div>
                    <div className="font-mono text-[11px] text-ink-faint">{raw.id}</div>
                    <p className="mt-2 leading-relaxed text-ink-secondary">{raw.responsibility}</p>
                  </div>

                  {raw.evidence_ids && raw.evidence_ids.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3 text-[11px]">
                      <span className="text-ink-muted">证据：</span>
                      {raw.evidence_ids.map((eid) => (
                        <button
                          key={eid}
                          type="button"
                          onClick={() => onSelectEvidence(eid)}
                          className="font-mono text-brand hover:underline"
                        >
                          {eid}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="border-t border-line-subtle pt-3">
                    <div className="mb-2 text-[11px] font-medium text-ink-muted">
                      依赖的模块（{outgoing.length}）
                    </div>
                    {outgoing.length ? (
                      <div className="space-y-1.5">
                        {outgoing.map((d, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => focusNode(d.to)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg bg-surface-subtle/75 px-3 py-2 text-left hover:bg-surface-hover"
                          >
                            <span className="truncate font-medium text-ink">{modLabel(d.to)}</span>
                            <span className="shrink-0 font-mono text-[10px] text-brand">
                              {d.kind}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-ink-faint">无直接对外依赖</p>
                    )}
                  </div>

                  <div className="border-t border-line-subtle pt-3">
                    <div className="mb-2 text-[11px] font-medium text-ink-muted">
                      被谁依赖（{incoming.length}）
                    </div>
                    {incoming.length ? (
                      <div className="space-y-1.5">
                        {incoming.map((d, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => focusNode(d.from)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg bg-surface-subtle/75 px-3 py-2 text-left hover:bg-surface-hover"
                          >
                            <span className="truncate font-medium text-ink">
                              {modLabel(d.from)}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                              {d.kind}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-ink-faint">顶层入口模块</p>
                    )}
                  </div>
                </div>
              );
            }}
          />
        ) : (
          <div className="ds-panel border-dashed p-12 text-center text-xs text-ink-muted">
            {skippedNotice || '尚未提交 04_system_model.json。'}
          </div>
        ))}

      {mode === 'data' &&
        (systemModel ? (
          <FlowCanvas
            canvasId="er"
            nodes={erGraph.nodes}
            edges={erGraph.edges}
            defaultDirection="LR"
            isErMode
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            emptyText="无持久化或结构化数据实体。"
            renderInspector={(node, { focusNode }) => {
              const raw = erGraph.rawEntities.find((e) => e.id === node.id);
              if (!raw) return null;
              const rels = erGraph.rawRelations.filter(
                (r) =>
                  r.from === raw.id ||
                  r.from === raw.name ||
                  r.to === raw.id ||
                  r.to === raw.name,
              );
              const ops = (systemModel.operations || []).filter(
                (o) => o.entity === raw.id || o.entity === raw.name,
              );
              return (
                <div className="space-y-4">
                  <p className="leading-relaxed text-ink-secondary">{raw.purpose}</p>

                  <div className="border-t border-line-subtle pt-3">
                    <div className="mb-2 text-[11px] font-medium text-ink-muted">
                      全部字段（{raw.fields?.length || 0}）
                    </div>
                    <div className="divide-y divide-line-subtle font-mono text-[11px]">
                      {(raw.fields || []).map((f) => (
                        <div key={f.name} className="flex items-center justify-between gap-2 py-1.5">
                          <span className="text-ink">
                            {f.name}
                            {f.required ? <span className="ml-1 text-warn">*</span> : null}
                          </span>
                          <span className="text-ink-faint">{f.type}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {rels.length > 0 && (
                    <div className="border-t border-line-subtle pt-3">
                      <div className="mb-2 text-[11px] font-medium text-ink-muted">关联关系</div>
                      <div className="space-y-1.5">
                        {rels.map((r, i) => {
                          const isFrom = r.from === raw.id || r.from === raw.name;
                          const otherKey = isFrom ? r.to : r.from;
                          const otherNode = erGraph.rawEntities.find(
                            (e) => e.id === otherKey || e.name === otherKey,
                          );
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => otherNode && focusNode(otherNode.id)}
                              className="flex w-full items-center justify-between gap-2 rounded-lg bg-surface-subtle/75 px-3 py-2 text-left hover:bg-surface-hover"
                            >
                              <span className="truncate font-medium text-ink">
                                {isFrom ? '→ ' : '← '}
                                {entLabel(otherKey)}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                                {r.type}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {ops.length > 0 && (
                    <div className="border-t border-line-subtle pt-3">
                      <div className="mb-2 text-[11px] font-medium text-ink-muted">
                        读写操作（{ops.length}）
                      </div>
                      <div className="space-y-1.5 text-[11px]">
                        {ops.map((op, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between gap-2 rounded-lg bg-surface-subtle/60 px-2.5 py-1.5 font-mono"
                          >
                            <span className="truncate text-ink-secondary">{op.workflow_node}</span>
                            <span className="shrink-0 font-semibold text-brand">
                              {op.operation.toUpperCase()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            }}
          />
        ) : (
          <div className="ds-panel border-dashed p-12 text-center text-xs text-ink-muted">
            {skippedNotice || '尚未提交 04_system_model.json。'}
          </div>
        ))}

      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {mode === 'workflow' && (
            <>
              <span>实线：常规流转</span>
              <span aria-hidden="true">·</span>
              <span>虚线：跨层跳过 / 回退</span>
              <span aria-hidden="true">·</span>
              <span>◇ 分支节点</span>
            </>
          )}
          {mode === 'architecture' && <span>点击模块卡片可查看完整职责、依赖与引用证据</span>}
          {mode === 'data' && <span>点击实体卡片可展开全部字段与关联 CRUD 操作</span>}
        </div>

        {mode === 'workflow' && mechanism && (
          <button
            type="button"
            onClick={() => setActiveSheet('trigger_state')}
            className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-brand"
          >
            <span>查看触发边界与持久化说明</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        )}
        {mode === 'architecture' && systemModel && systemModel.integrations.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveSheet('integrations')}
            className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-brand"
          >
            <span>查看 {systemModel.integrations.length} 项外部集成契约</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        )}
        {mode === 'data' && crudMatrix && (
          <button
            type="button"
            onClick={() => setActiveSheet('crud_matrix')}
            className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-brand"
          >
            <span>打开读写操作矩阵</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {activeSheet && (
          <>
            <motion.div
              key="sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px]"
              onClick={() => setActiveSheet(null)}
            />
            <motion.aside
              key="sheet-panel"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="ds-float fixed top-3 right-3 bottom-3 z-50 flex w-[min(620px,calc(100%-24px))] flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-line px-6 py-4">
                <h2 className="font-display text-base font-bold text-ink">
                  {sheetTitle[activeSheet]}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveSheet(null)}
                  aria-label="关闭详情抽屉"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-xs">
                {activeSheet === 'trigger_state' && mechanism && (
                  <>
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-ink">触发边界与路由判定</h3>
                        <span className="font-medium text-ok">
                          {CLARITY_LABELS[mechanism.trigger_audit.description_clarity] ||
                            mechanism.trigger_audit.description_clarity}
                        </span>
                      </div>
                      <div className="grid gap-4 border-t border-line-subtle pt-3 sm:grid-cols-2">
                        <div>
                          <div className="font-semibold text-ink">正向触发条件</div>
                          <ul className="mt-1.5 space-y-1 leading-relaxed text-ink-secondary">
                            {mechanism.trigger_audit.positive_triggers.map((t, i) => (
                              <li key={i}>+ {t}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <div className="font-semibold text-ink">负向排除边界</div>
                          <ul className="mt-1.5 space-y-1 leading-relaxed text-ink-muted">
                            {mechanism.trigger_audit.negative_boundaries.length ? (
                              mechanism.trigger_audit.negative_boundaries.map((b, i) => (
                                <li key={i}>− {b}</li>
                              ))
                            ) : (
                              <li className="text-warn">未显式声明负向排除条件</li>
                            )}
                          </ul>
                        </div>
                      </div>
                      <div className="rounded-lg bg-surface-subtle/75 p-3.5 leading-relaxed text-ink-secondary">
                        <span className="font-semibold text-ink">误触发风险：</span>
                        {mechanism.trigger_audit.false_trigger_risks}
                      </div>
                    </section>

                    <section className="space-y-3 border-t border-line pt-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-ink">上下文与状态持久化</h3>
                        <span className="text-ink-secondary">
                          {DISCLOSURE_LABELS[mechanism.context_design.progressive_disclosure] ||
                            mechanism.context_design.progressive_disclosure}
                        </span>
                      </div>
                      <dl className="space-y-3">
                        <div className="flex items-baseline justify-between gap-4">
                          <dt className="text-ink-muted">持久化方式</dt>
                          <dd className="font-semibold text-ink">
                            {PERSISTENCE_LABELS[mechanism.state_model.persistence_mechanism] ||
                              mechanism.state_model.persistence_mechanism}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-ink-muted">核心上下文策略</dt>
                          <dd className="mt-1 leading-relaxed text-ink-secondary">
                            {mechanism.context_design.core_approach}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-ink-muted">状态损坏与遗忘风险</dt>
                          <dd className="mt-1 leading-relaxed text-ink-secondary">
                            {mechanism.state_model.risk_notes}
                          </dd>
                        </div>
                        {mechanism.context_design.unverified_assumptions?.length ? (
                          <div>
                            <dt className="text-ink-muted">未验证前置假设</dt>
                            <dd className="mt-1 space-y-1 text-warn">
                              {mechanism.context_design.unverified_assumptions.map((a, i) => (
                                <div key={i}>! {a}</div>
                              ))}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </section>
                  </>
                )}

                {activeSheet === 'tools_anchors' && mechanism && (
                  <>
                    <section className="space-y-3">
                      <h3 className="text-sm font-semibold text-ink">
                        工具声明与异常兜底（{mechanism.tools.length}）
                      </h3>
                      {mechanism.tools.length ? (
                        <div className="divide-y divide-line-subtle border-y border-line">
                          {mechanism.tools.map((tool, i) => (
                            <div key={i} className="space-y-1 py-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-ink">{tool.name}</span>
                                <span
                                  className={`font-medium ${
                                    tool.has_error_fallback ? 'text-ok' : 'text-err'
                                  }`}
                                >
                                  {tool.has_error_fallback ? '有兜底' : '无兜底'}
                                </span>
                              </div>
                              <p className="text-ink-secondary">{tool.purpose}</p>
                              {tool.fallback_detail && (
                                <p className="text-ink-muted">降级：{tool.fallback_detail}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-ink-muted">该 Skill 未声明工具调用。</p>
                      )}
                    </section>

                    <section className="space-y-3">
                      <h3 className="text-sm font-semibold text-ink">
                        关键源码锚点（{mechanism.key_locations.length}）
                      </h3>
                      <div className="divide-y divide-line-subtle border-y border-line">
                        {mechanism.key_locations.map((loc, i) => (
                          <div key={i} className="space-y-1 py-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-ink">{loc.role}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveSheet(null);
                                  onOpenSource({ path: loc.file_path, line: loc.line_start });
                                }}
                                className="font-mono text-brand hover:underline"
                              >
                                {loc.file_path}:{loc.line_start}
                              </button>
                            </div>
                            <p className="text-ink-secondary">{loc.description}</p>
                          </div>
                        ))}
                      </div>
                    </section>
                  </>
                )}

                {activeSheet === 'integrations' && systemModel && (
                  <div className="divide-y divide-line-subtle border-y border-line">
                    {systemModel.integrations.length ? (
                      systemModel.integrations.map((item) => (
                        <div key={item.id} className="space-y-2 py-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-semibold text-ink">{item.name}</div>
                              <div className="text-[11px] text-ink-muted">
                                {INTEGRATION_TYPE_LABELS[item.type] || item.type} ·{' '}
                                <span className="font-mono">{item.entrypoint}</span>
                              </div>
                            </div>
                            <div className="flex shrink-0 gap-2 font-mono text-[11px]">
                              {item.evidence_ids.map((eid) => (
                                <button
                                  key={eid}
                                  type="button"
                                  onClick={() => {
                                    setActiveSheet(null);
                                    onSelectEvidence(eid);
                                  }}
                                  className="text-brand hover:underline"
                                >
                                  {eid}
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="text-ink-secondary">{item.purpose}</p>
                          <div className="space-y-1 text-ink-muted">
                            <div>
                              副作用：
                              {item.side_effects?.length ? item.side_effects.join('、') : '无'}
                            </div>
                            {item.config_or_secrets && (
                              <div>配置/密钥：{item.config_or_secrets}</div>
                            )}
                            <div>异常处理：{item.error_handling || '未说明'}</div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="py-6 text-ink-muted">未检测到外部服务或脚本集成。</p>
                    )}
                  </div>
                )}

                {activeSheet === 'crud_matrix' && systemModel && crudMatrix && (
                  <div className="space-y-5">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-line text-ink-muted">
                            <th className="py-2 pr-3 font-medium">节点 \ 实体</th>
                            {crudMatrix.entities.map((ent) => (
                              <th key={ent} className="px-3 py-2 text-center font-mono font-medium">
                                {ent}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle">
                          {crudMatrix.nodes.map((node) => (
                            <tr key={node}>
                              <td className="whitespace-nowrap py-2.5 pr-3 font-mono font-medium text-ink">
                                {node}
                              </td>
                              {crudMatrix.entities.map((ent) => {
                                const ops = crudMatrix.lookup.get(`${node}::${ent}`);
                                return (
                                  <td key={ent} className="px-3 py-2.5 text-center font-mono">
                                    {ops ? (
                                      <span className="font-semibold text-brand">
                                        {ops.join('/')}
                                      </span>
                                    ) : (
                                      <span className="text-ink-faint">·</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="divide-y divide-line-subtle border-t border-line">
                      {systemModel.operations.map((op, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 font-mono">
                            <span className="font-medium text-ink">{op.workflow_node}</span>
                            <span className="text-ink-faint">→</span>
                            <span className="font-semibold text-brand">
                              {op.operation.toUpperCase()}
                            </span>
                            <span className="text-ink-secondary">{op.entity}</span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px]">
                            {op.verification_status && (
                              <span className="text-ink-muted">
                                {RUNTIME_STATUS_LABELS[op.verification_status] ||
                                  op.verification_status}
                              </span>
                            )}
                            {(op.evidence_ids || []).map((eid) => (
                              <button
                                key={eid}
                                type="button"
                                onClick={() => {
                                  setActiveSheet(null);
                                  onSelectEvidence(eid);
                                }}
                                className="font-mono text-brand hover:underline"
                              >
                                {eid}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
