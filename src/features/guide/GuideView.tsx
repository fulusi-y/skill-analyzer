import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileCode2,
  Layers,
  ListTree,
  Network,
  Route,
  Sparkles,
} from 'lucide-react';
import { SafeMarkdown } from '@/src/components/common/SafeMarkdown';
import {
  DISCLOSURE_LABELS,
  LAYER_ROLE_LABELS,
  LOAD_TIMING_LABELS,
  TECHNIQUE_CATEGORY_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI, VIEW_TRANSITION } from '@/src/constants/motion';
import { SystemBlueprintTab } from '@/src/features/guide/SystemBlueprintTab';
import { fetchProjectSource } from '@/src/lib/api';
import { deriveCapabilities } from '@/src/lib/capabilities';
import { derivePlainUserGuide, humanizeText } from '@/src/lib/userGuide';
import type { GuideSubView, ProjectPayload, SourceTarget } from '@/src/types';
import { extractToc, stripFrontmatter } from '@/src/utils/markdown';
import { parseSourceLocator } from '@/src/utils/sourceLocator';

interface GuideViewProps {
  project: ProjectPayload;
  subView: GuideSubView;
  onSubViewChange: (view: GuideSubView) => void;
  onOpenSource: (target: SourceTarget) => void;
  onSelectEvidence: (evidenceId: string | null) => void;
  onNavigateFiles: () => void;
}

const NODE_TYPE_LABELS: Record<string, string> = {
  start: '开始',
  step: '处理步骤',
  decision: '判断分支',
  tool_call: '自动执行',
  human_gate: '人工确认',
  end: '输出完成',
};

export function GuideView({
  project,
  subView,
  onSubViewChange,
  onOpenSource,
  onSelectEvidence,
  onNavigateFiles,
}: GuideViewProps) {
  const st = project.artifacts.static;
  const mc = project.artifacts.mechanism;
  const sm = project.artifacts.system_model;
  const rv = project.artifacts.review;
  const ev = project.artifacts.evaluation;

  const capabilities = useMemo(() => deriveCapabilities(st, mc, sm), [st, mc, sm]);
  const userGuide = useMemo(
    () => derivePlainUserGuide(st, mc, sm, rv, ev, capabilities),
    [st, mc, sm, rv, ev, capabilities],
  );

  const workflowNodes = mc?.workflow?.nodes || [];
  const workflowEdges = mc?.workflow?.edges || [];
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [showTechWorkflow, setShowTechWorkflow] = useState(false);
  const [expandedTechIdx, setExpandedTechIdx] = useState<number | null>(0);
  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);

  const [skillRaw, setSkillRaw] = useState<string | null>(null);
  const [skillLoading, setSkillLoading] = useState(false);
  const [skillError, setSkillError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [readerMode, setReaderMode] = useState<'rendered' | 'raw'>('rendered');
  const [copiedPath, setCopiedPath] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const loadedSkillKeyRef = useRef<string | null>(null);

  const entryPath = useMemo(() => {
    const root = st?.skill_root;
    if (root && root !== '.') {
      return `${root.replace(/\/$/, '')}/SKILL.md`;
    }
    const found = st?.files?.find(
      (f) => f.role === 'skill_entry' || /(^|\/)SKILL\.md$/i.test(f.path),
    );
    return found?.path || 'SKILL.md';
  }, [st]);

  useEffect(() => {
    setActiveStepIdx(0);
    setShowTechWorkflow(false);
    setExpandedTechIdx(0);
    loadedSkillKeyRef.current = null;
    setSkillRaw(null);
    setSkillError(null);
    setSkillLoading(false);
    setReaderMode('rendered');
    setActiveHeadingId(null);
  }, [project.state.project_id]);

  useEffect(() => {
    if (subView !== 'skillmd') return;
    const requestKey = `${project.state.project_id}:${entryPath}`;
    if (loadedSkillKeyRef.current === requestKey) return;

    let cancelled = false;
    setSkillLoading(true);
    setSkillError(null);

    fetchProjectSource(project.state.project_id, entryPath)
      .then((res) => {
        if (!cancelled) {
          loadedSkillKeyRef.current = requestKey;
          setSkillRaw(res.content);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSkillError(err instanceof Error ? err.message : `无法读取 ${entryPath}`);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSkillLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [subView, project.state.project_id, entryPath, retryNonce]);

  const parsedSkill = useMemo(() => {
    if (!skillRaw) return { meta: {} as Record<string, string>, body: '' };
    return stripFrontmatter(skillRaw);
  }, [skillRaw]);

  const toc = useMemo(() => extractToc(parsedSkill.body), [parsedSkill.body]);
  const rawLines = useMemo(() => (skillRaw ? skillRaw.split(/\r?\n/) : []), [skillRaw]);

  const loadingLayers = useMemo(() => {
    if (mc?.context_design?.loading_layers?.length) {
      return mc.context_design.loading_layers;
    }
    const derived: Array<{
      layer: 'entrypoint' | 'reference' | 'script' | 'schema' | 'asset';
      path_or_pattern: string;
      role_summary: string;
      load_timing: 'always' | 'on_demand' | 'tool_exec' | 'dev_only';
      trigger_condition: string;
    }> = [
      {
        layer: 'entrypoint',
        path_or_pattern: entryPath,
        role_summary: '主指令入口、触发边界说明与流程总纲',
        load_timing: 'always',
        trigger_condition: '每次命中该 Skill 时常驻上下文',
      },
    ];
    const hasRefs = st?.files?.some((f) => f.role === 'reference');
    const hasScripts =
      (st?.scripts_found?.length || 0) > 0 || st?.files?.some((f) => f.role === 'script');
    const hasSchemas = st?.files?.some((f) => f.role === 'schema');
    if (hasRefs) {
      derived.push({
        layer: 'reference',
        path_or_pattern: 'references/*',
        role_summary: '领域细节规范、检查清单与长文本手册',
        load_timing: 'on_demand',
        trigger_condition: '执行到对应分支或需要细分标准时按需读取',
      });
    }
    if (hasScripts) {
      derived.push({
        layer: 'script',
        path_or_pattern: 'scripts/*',
        role_summary: '确定性校验、扫描或自动化工具脚本',
        load_timing: 'tool_exec',
        trigger_condition: '通过命令行调用执行，仅将结果摘要写回上下文',
      });
    }
    if (hasSchemas) {
      derived.push({
        layer: 'schema',
        path_or_pattern: 'schemas/*',
        role_summary: '结构化输出契约与字段定义',
        load_timing: 'on_demand',
        trigger_condition: '提交或校验结构化产物时读取',
      });
    }
    return derived;
  }, [mc, st, entryPath]);

  const activeNode = workflowNodes[activeStepIdx] || workflowNodes[0] || null;
  const outgoingEdges = useMemo(
    () => (activeNode ? workflowEdges.filter((e) => e.from === activeNode.id) : []),
    [activeNode, workflowEdges],
  );
  const incomingEdges = useMemo(
    () => (activeNode ? workflowEdges.filter((e) => e.to === activeNode.id) : []),
    [activeNode, workflowEdges],
  );
  const nodeLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    workflowNodes.forEach((n) => map.set(n.id, humanizeText(n.label)));
    return map;
  }, [workflowNodes]);

  const handleCopyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(text);
      setTimeout(() => setCopiedPrompt(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(entryPath);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleJumpHeading = (id: string) => {
    setActiveHeadingId(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const subTabs: Array<{ id: GuideSubView; label: string; icon: typeof Route }> = [
    { id: 'breakdown', label: '核心流程', icon: Route },
    { id: 'crafts', label: '设计亮点', icon: Sparkles },
    { id: 'skillmd', label: '说明原文', icon: BookOpen },
    { id: 'diagrams', label: '技术架构', icon: Network },
  ];

  const techniques = mc?.key_techniques || [];
  const metaEntries = Object.entries(parsedSkill.meta).filter(([, v]) => v);

  return (
    <div className={subView === 'diagrams' ? 'space-y-5 pb-6' : 'space-y-8 pb-8'}>
      {/* Quiet underline sub-navigation — replaces repetitive gray pill boxes */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle pb-3">
        <div role="tablist" aria-label="流程与用法子视图" className="flex flex-wrap gap-6">
          {subTabs.map(({ id, label, icon: Icon }) => {
            const active = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubViewChange(id)}
                className={`relative inline-flex items-center gap-1.5 whitespace-nowrap pb-1 text-xs transition-colors ${
                  active
                    ? 'font-semibold text-ink'
                    : 'font-medium text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {active && (
                  <motion.span
                    layoutId="guideSubviewLine"
                    transition={SPRING_UI}
                    className="absolute right-0 -bottom-[13px] left-0 h-[1.5px] bg-brand"
                  />
                )}
              </button>
            );
          })}
        </div>

        {(subView === 'crafts' || subView === 'diagrams' || subView === 'skillmd') && (
          <button
            type="button"
            onClick={() => onOpenSource({ path: entryPath })}
            className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[11px] text-ink-muted transition-colors hover:text-brand"
          >
            <span>{entryPath}</span>
            <ArrowUpRight className="h-3 w-3" />
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        {/* 1. 核心流程 — Asymmetric Chapter Walkthrough + Sticky Side Companion */}
        {subView === 'breakdown' && (
          <motion.div key="guide-flow" {...VIEW_TRANSITION} className="space-y-12">
            {!mc && userGuide.simpleFlow.length === 0 ? (
              <div className="rounded-panel border border-dashed border-line-strong p-12 text-center text-sm text-ink-muted">
                当前项目尚未整理流程说明，可先切换至
                <button
                  type="button"
                  onClick={() => onSubViewChange('skillmd')}
                  className="mx-1 font-medium text-brand hover:underline"
                >
                  说明原文
                </button>
                直接阅读。
              </div>
            ) : (
              <>
                <div className="grid items-start gap-12 lg:grid-cols-12">
                  {/* Left Chapter Reading Flow */}
                  <section className="lg:col-span-7">
                    <div>
                      <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">
                        从开始到拿到结果，只需 {userGuide.simpleFlow.length} 步
                      </h2>
                      <p className="mt-2 max-w-xl text-xs leading-relaxed text-ink-muted">
                        用日常语言讲清楚每一步在做什么；如需核对源码与分支条件，可在底部展开开发者视图。
                      </p>
                    </div>

                    <ol className="mt-8 divide-y divide-line">
                      {userGuide.simpleFlow.map((step, idx) => (
                        <li
                          key={`${idx}-${step.title}`}
                          className="flex gap-6 py-6 first:pt-2 last:pb-2"
                        >
                          <span className="w-9 shrink-0 font-mono text-2xl font-light tabular-nums text-brand/80">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <h3 className="text-[15px] font-semibold text-ink">{step.title}</h3>
                            <p className="mt-2 text-[13px] leading-[1.8] text-ink-secondary">
                              {step.description}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>

                  {/* Right Sticky Editorial Margin — Best For / Not For / Prompts */}
                  <aside className="space-y-9 border-t border-line pt-8 lg:sticky lg:top-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
                    <div className="space-y-6">
                      <div>
                        <h3 className="text-xs font-semibold tracking-wide text-ok">
                          这些事适合找它
                        </h3>
                        <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-secondary">
                          {userGuide.bestFor.length > 0 ? (
                            userGuide.bestFor.map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2.5">
                                <span className="font-mono text-ok" aria-hidden="true">
                                  +
                                </span>
                                <span>{item}</span>
                              </li>
                            ))
                          ) : (
                            <li className="text-ink-faint">暂未整理适用场景。</li>
                          )}
                        </ul>
                      </div>

                      <div className="border-t border-line-subtle pt-6">
                        <h3 className="text-xs font-semibold tracking-wide text-ink-muted">
                          这些事别找它
                        </h3>
                        <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-muted">
                          {userGuide.notFor.length > 0 ? (
                            userGuide.notFor.map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2.5">
                                <span className="font-mono text-ink-faint" aria-hidden="true">
                                  −
                                </span>
                                <span>{item}</span>
                              </li>
                            ))
                          ) : (
                            <li className="text-ink-faint">说明中未明确列出限制范围。</li>
                          )}
                        </ul>
                      </div>
                    </div>

                    {userGuide.examplePrompts.length > 0 && (
                      <div className="border-t border-line pt-6">
                        <h3 className="text-xs font-semibold text-ink">直接复制发给它</h3>
                        <div className="mt-3 divide-y divide-line-subtle">
                          {userGuide.examplePrompts.map((prompt, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-0 text-xs"
                            >
                              <p className="min-w-0 flex-1 font-serif-accent text-[14px] leading-relaxed text-ink">
                                “{prompt}”
                              </p>
                              <button
                                type="button"
                                onClick={() => handleCopyPrompt(prompt)}
                                aria-label="复制示例"
                                className="shrink-0 rounded p-1 text-ink-faint transition-colors hover:bg-surface-subtle hover:text-ink"
                              >
                                {copiedPrompt === prompt ? (
                                  <Check className="h-3.5 w-3.5 text-ok" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </aside>
                </div>

                {/* Expandable Developer Detail Ledger */}
                {workflowNodes.length > 0 && (
                  <section className="border-t border-line pt-2">
                    <button
                      type="button"
                      onClick={() => setShowTechWorkflow((prev) => !prev)}
                      className="flex w-full items-center justify-between gap-3 py-3 text-left text-xs text-ink-secondary transition-colors hover:text-ink"
                    >
                      <span>
                        <strong className="font-semibold text-ink">
                          开发者详情：完整内部执行步骤（{workflowNodes.length} 个节点）
                        </strong>
                        <span className="ml-2 text-ink-muted">含分支条件、前置来源与源码位置</span>
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-ink-faint transition-transform duration-200 ${
                          showTechWorkflow ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {showTechWorkflow && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                          className="overflow-hidden"
                        >
                          <div className="ds-sheet mt-2 overflow-hidden">
                            <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2">
                              {workflowNodes.map((node, idx) => {
                                const active = idx === activeStepIdx;
                                return (
                                  <button
                                    key={node.id}
                                    type="button"
                                    onClick={() => setActiveStepIdx(idx)}
                                    className={`relative flex shrink-0 items-center gap-2 rounded-inner px-3 py-1.5 text-left text-xs transition-colors ${
                                      active
                                        ? 'bg-surface-subtle font-semibold text-ink'
                                        : 'text-ink-muted hover:text-ink'
                                    }`}
                                  >
                                    <span className="font-mono text-[10px] tabular-nums text-brand">
                                      {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <span className="max-w-[160px] truncate">
                                      {humanizeText(node.label)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {activeNode && (
                              <div className="grid gap-8 p-6 lg:grid-cols-12">
                                <div className="lg:col-span-7">
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-ink-muted">
                                    <span className="font-mono tabular-nums text-brand">
                                      {String(activeStepIdx + 1).padStart(2, '0')} /{' '}
                                      {String(workflowNodes.length).padStart(2, '0')}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {NODE_TYPE_LABELS[activeNode.node_type] ||
                                        activeNode.node_type}
                                    </span>
                                  </div>
                                  <h3 className="mt-2 font-display text-base font-semibold tracking-tight text-ink">
                                    {activeNode.label}
                                  </h3>
                                  <div className="mt-5 flex flex-wrap items-center gap-3 text-xs">
                                    {(() => {
                                      const loc = parseSourceLocator(activeNode.source_ref);
                                      return loc ? (
                                        <button
                                          type="button"
                                          onClick={() => onOpenSource(loc)}
                                          className="inline-flex items-center gap-1.5 font-mono text-[11px] text-brand hover:underline"
                                        >
                                          <FileCode2 className="h-3.5 w-3.5" />
                                          <span>{activeNode.source_ref}</span>
                                        </button>
                                      ) : (
                                        <span className="text-ink-faint">未标注具体源码行号</span>
                                      );
                                    })()}
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={activeStepIdx === 0}
                                        onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                                        className="rounded-inner border border-line px-2.5 py-1 text-[11px] text-ink-secondary transition-colors hover:border-line-strong hover:text-ink disabled:opacity-40"
                                      >
                                        上一步
                                      </button>
                                      <button
                                        type="button"
                                        disabled={activeStepIdx >= workflowNodes.length - 1}
                                        onClick={() =>
                                          setActiveStepIdx((i) =>
                                            Math.min(workflowNodes.length - 1, i + 1),
                                          )
                                        }
                                        className="rounded-inner border border-line px-2.5 py-1 text-[11px] text-ink-secondary transition-colors hover:border-line-strong hover:text-ink disabled:opacity-40"
                                      >
                                        下一步
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-4 border-t border-line-subtle pt-4 text-xs lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                                  <div>
                                    <div className="text-[11px] font-medium text-ink-muted">
                                      前置来源
                                    </div>
                                    {incomingEdges.length ? (
                                      <ul className="mt-1.5 space-y-1 text-ink-secondary">
                                        {incomingEdges.map((edge, i) => (
                                          <li key={i} className="truncate">
                                            ← {nodeLabelMap.get(edge.from) || edge.from}
                                            {edge.condition ? (
                                              <span className="ml-1.5 text-[11px] text-ink-faint">
                                                （{edge.condition}）
                                              </span>
                                            ) : null}
                                          </li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="mt-1 text-ink-faint">流程起点</p>
                                    )}
                                  </div>
                                  <div>
                                    <div className="text-[11px] font-medium text-ink-muted">
                                      后续流向
                                    </div>
                                    {outgoingEdges.length ? (
                                      <ul className="mt-1.5 space-y-1 text-ink-secondary">
                                        {outgoingEdges.map((edge, i) => (
                                          <li key={i} className="truncate">
                                            → {nodeLabelMap.get(edge.to) || edge.to}
                                            {edge.condition ? (
                                              <span className="ml-1.5 text-[11px] text-brand">
                                                [{edge.condition}]
                                              </span>
                                            ) : null}
                                          </li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p className="mt-1 text-ink-faint">流程终点</p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </section>
                )}
              </>
            )}
          </motion.div>
        )}

        {/* 2. 设计亮点 — Monograph Spread + Hairline Accordion + Loading Ladder */}
        {subView === 'crafts' && (
          <motion.div key="guide-crafts" {...VIEW_TRANSITION} className="space-y-12">
            {!mc ? (
              <div className="rounded-panel border border-dashed border-line-strong p-12 text-center text-sm text-ink-muted">
                当前项目尚未提炼设计思路与技巧。
              </div>
            ) : (
              <>
                <section className="grid gap-8 border-b border-line pb-10 lg:grid-cols-12 lg:gap-12">
                  <div className="lg:col-span-6">
                    <div className="text-[11px] font-medium tracking-[0.08em] text-ink-faint">
                      背后要解决的问题
                    </div>
                    <h2 className="mt-3 font-display text-2xl leading-[1.35] font-semibold tracking-tight text-ink">
                      {mc.goal.core_problem}
                    </h2>
                  </div>
                  <div className="border-t border-line pt-6 lg:col-span-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-12">
                    <div className="text-[11px] font-medium tracking-[0.08em] text-brand">
                      它的解题思路
                    </div>
                    <p className="mt-3 text-[14px] leading-[1.85] text-ink-secondary">
                      {mc.goal.solution_approach || mc.context_design.core_approach}
                    </p>
                    <button
                      type="button"
                      onClick={() => onSubViewChange('diagrams')}
                      className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-brand hover:opacity-80"
                    >
                      <span>查看技术架构拓扑</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </section>

                <section className="grid items-start gap-12 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-line">
                      <div>
                        <h2 className="font-display text-lg font-semibold tracking-tight text-ink">
                          最值得借鉴的技巧与心法
                        </h2>
                        <p className="mt-1 text-xs text-ink-muted">
                          适合自己编写 Skill 时参考复用的结构与约束手法。
                        </p>
                      </div>
                      <span className="font-mono text-xs tabular-nums text-ink-faint">
                        {String(techniques.length).padStart(2, '0')}
                      </span>
                    </div>

                    {techniques.length > 0 ? (
                      <div className="divide-y divide-line">
                        {techniques.map((tech, idx) => {
                          const expanded = expandedTechIdx === idx;
                          const loc = parseSourceLocator(tech.source_ref);
                          return (
                            <article key={idx}>
                              <button
                                type="button"
                                onClick={() => setExpandedTechIdx(expanded ? null : idx)}
                                className="flex w-full items-start justify-between gap-4 py-5 text-left transition-colors hover:text-brand"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2.5 text-[11px]">
                                    <span className="font-mono text-ink-faint tabular-nums">
                                      {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <span className="font-medium text-brand">
                                      {TECHNIQUE_CATEGORY_LABELS[tech.category] || tech.category}
                                    </span>
                                  </div>
                                  <h3 className="mt-1.5 text-[15px] font-semibold text-ink">
                                    {tech.title}
                                  </h3>
                                </div>
                                <ChevronDown
                                  className={`mt-2 h-4 w-4 shrink-0 text-ink-faint transition-transform duration-200 ${
                                    expanded ? 'rotate-180 text-ink' : ''
                                  }`}
                                />
                              </button>

                              <AnimatePresence initial={false}>
                                {expanded && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                                    className="overflow-hidden"
                                  >
                                    <div className="space-y-3.5 pb-6 pl-7 text-[13px] leading-[1.8]">
                                      <div>
                                        <span className="font-semibold text-ink">为什么有效：</span>
                                        <span className="text-ink-secondary">
                                          {tech.why_it_works}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="font-semibold text-ink">落地做法：</span>
                                        <span className="text-ink-secondary">
                                          {tech.implementation}
                                        </span>
                                      </div>
                                      {loc && (
                                        <div className="pt-1">
                                          <button
                                            type="button"
                                            onClick={() => onOpenSource(loc)}
                                            className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-brand hover:underline"
                                          >
                                            <span>查看源码：{tech.source_ref}</span>
                                            <ArrowUpRight className="h-3 w-3" />
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="py-8 text-xs text-ink-muted">
                        当前产物尚未提炼独立技巧条目，可切换至“说明原文”查看完整编排。
                      </p>
                    )}
                  </div>

                  {/* Open Vertical Context Loading Ladder */}
                  <div className="lg:col-span-5 lg:border-l lg:border-line lg:pl-10">
                    <div className="flex items-end justify-between gap-2 border-b border-line pb-4">
                      <div>
                        <h2 className="font-display text-lg font-semibold tracking-tight text-ink">
                          资料怎么按需加载
                        </h2>
                        <p className="mt-1 text-xs text-ink-muted">
                          分层评级：
                          <span className="ml-1 font-medium text-ink-secondary">
                            {DISCLOSURE_LABELS[mc.context_design.progressive_disclosure] ||
                              mc.context_design.progressive_disclosure}
                          </span>
                        </p>
                      </div>
                      <Layers className="h-4 w-4 text-ink-faint" />
                    </div>

                    <ol className="divide-y divide-line-subtle">
                      {loadingLayers.map((layer, idx) => {
                        const isAlways = layer.load_timing === 'always';
                        return (
                          <li key={`${layer.layer}-${idx}`} className="py-5 text-xs">
                            <div className="flex items-baseline justify-between gap-2">
                              <div className="flex items-baseline gap-2.5">
                                <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-faint">
                                  L{idx + 1}
                                </span>
                                <span className="text-[13px] font-semibold text-ink">
                                  {LAYER_ROLE_LABELS[layer.layer] || layer.layer}
                                </span>
                              </div>
                              <span
                                className={`text-[11px] font-medium ${
                                  isAlways ? 'text-brand' : 'text-ok'
                                }`}
                              >
                                {LOAD_TIMING_LABELS[layer.load_timing] || layer.load_timing}
                              </span>
                            </div>
                            <div className="mt-1.5 pl-6 font-mono text-[11px] text-ink-secondary">
                              {layer.path_or_pattern}
                            </div>
                            <p className="mt-2 pl-6 leading-relaxed text-ink-muted">
                              {layer.role_summary}
                            </p>
                            <div className="mt-1.5 pl-6 text-[11px] text-ink-secondary">
                              读取时机：{layer.trigger_condition}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                </section>
              </>
            )}
          </motion.div>
        )}

        {/* 3. 说明原文 — Magazine-Grade Reading Room with Sticky Minimal TOC */}
        {subView === 'skillmd' && (
          <motion.div key="guide-skillmd" {...VIEW_TRANSITION} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-4 text-xs">
                  {(
                    [
                      ['rendered', '排版阅读', BookOpen],
                      ['raw', '原始文本', Code2],
                    ] as const
                  ).map(([mode, label, Icon]) => {
                    const active = readerMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setReaderMode(mode)}
                        className={`inline-flex items-center gap-1.5 border-b pb-1 font-medium transition-colors ${
                          active
                            ? 'border-ink text-ink'
                            : 'border-transparent text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
                {rawLines.length > 0 && (
                  <span className="hidden font-mono text-[11px] tabular-nums text-ink-faint sm:inline">
                    {rawLines.length} 行
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-line px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
                >
                  {copiedPath ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-ok" />
                      <span>已复制路径</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>复制路径</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onNavigateFiles}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-line px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>浏览全部文件</span>
                </button>
              </div>
            </div>

            {skillLoading ? (
              <div className="space-y-4">
                <div className="h-24 animate-pulse rounded-panel bg-surface-subtle/70" />
                <div className="h-96 animate-pulse rounded-panel bg-surface-subtle/50" />
              </div>
            ) : skillError ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-err/30 bg-err-soft p-5 text-xs text-err">
                <span>
                  读取 <code className="font-mono">{entryPath}</code> 失败：{skillError}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    loadedSkillKeyRef.current = null;
                    setRetryNonce((n) => n + 1);
                  }}
                  className="shrink-0 rounded-control border border-err/30 bg-surface-solid px-3 py-1 font-medium text-err transition-colors hover:bg-err-soft"
                >
                  重试
                </button>
              </div>
            ) : skillRaw ? (
              <div className="grid items-start gap-10 lg:grid-cols-12">
                {readerMode === 'rendered' && toc.length > 0 && (
                  <aside className="hidden lg:sticky lg:top-6 lg:col-span-3 lg:block">
                    <div className="mb-3 flex items-center gap-1.5 text-[11px] font-medium tracking-[0.06em] text-ink-faint">
                      <ListTree className="h-3.5 w-3.5" />
                      <span>目录</span>
                    </div>
                    <nav className="max-h-[72vh] space-y-1 overflow-y-auto border-l border-line pl-3 text-xs">
                      {toc.map((h) => {
                        const active = activeHeadingId === h.id;
                        return (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => handleJumpHeading(h.id)}
                            className={`block w-full truncate py-1 text-left transition-colors ${
                              h.level === 1
                                ? 'font-semibold'
                                : h.level === 2
                                  ? 'pl-2'
                                  : 'pl-4 text-[11px]'
                            } ${
                              active ? 'font-medium text-brand' : 'text-ink-muted hover:text-ink'
                            }`}
                            title={h.text}
                          >
                            {h.text}
                          </button>
                        );
                      })}
                    </nav>
                  </aside>
                )}

                <div
                  className={
                    readerMode === 'rendered' && toc.length > 0
                      ? 'space-y-6 lg:col-span-9'
                      : 'space-y-6 lg:col-span-12'
                  }
                >
                  {readerMode === 'rendered' && metaEntries.length > 0 && (
                    <section className="border-b border-line pb-6">
                      <dl className="grid gap-x-8 gap-y-4 text-xs sm:grid-cols-2">
                        {metaEntries.map(([k, v]) => (
                          <div key={k} className={v.length > 80 ? 'sm:col-span-2' : undefined}>
                            <dt className="font-mono text-[11px] text-ink-faint">{k}</dt>
                            <dd className="mt-1 leading-relaxed text-ink-secondary">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}

                  {readerMode === 'rendered' ? (
                    <article className="ds-sheet px-7 py-8 sm:px-11 sm:py-10">
                      <div className="editorial-measure mx-auto">
                        <SafeMarkdown markdown={parsedSkill.body} />
                      </div>
                    </article>
                  ) : (
                    <div className="ds-sheet overflow-hidden">
                      <div className="overflow-x-auto bg-code-bg p-5 font-mono text-xs leading-[1.7]">
                        {rawLines.map((line, idx) => (
                          <div key={idx} className="flex">
                            <span className="w-10 shrink-0 select-none pr-4 text-right tabular-nums text-ink-faint">
                              {idx + 1}
                            </span>
                            <span className="whitespace-pre text-ink-secondary">{line || ' '}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </motion.div>
        )}

        {/* 4. 技术架构 */}
        {subView === 'diagrams' && (
          <motion.div key="guide-diagrams" {...VIEW_TRANSITION}>
            <SystemBlueprintTab
              mechanism={mc}
              systemModel={sm}
              systemModelStage={project.state.stages?.system_model}
              onOpenSource={onOpenSource}
              onSelectEvidence={onSelectEvidence}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
