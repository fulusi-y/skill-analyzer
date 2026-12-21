import { useMemo, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
} from 'lucide-react';
import {
  EVENT_TYPE_LABELS,
  REQUIRED_BY_LEVEL,
  STAGE_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { deriveCapabilities } from '@/src/lib/capabilities';
import { derivePlainUserGuide } from '@/src/lib/userGuide';
import type {
  GuideSubView,
  ProjectPayload,
  RiskSubView,
  SeverityFilter,
  TabId,
} from '@/src/types';
import { formatShortTime } from '@/src/utils/format';

interface DecisionViewProps {
  project: ProjectPayload;
  onNavigateTab: (tab: TabId) => void;
  onOpenGuide: (subView: GuideSubView) => void;
  onOpenSkillReader: () => void;
  onOpenAudit: (subView: RiskSubView, sev?: SeverityFilter) => void;
}

const SAFETY_META = {
  safe: {
    label: '可放心用',
    dotClass: 'bg-ok',
    textClass: 'text-ok',
    Icon: ShieldCheck,
  },
  caution: {
    label: '用前留意',
    dotClass: 'bg-warn',
    textClass: 'text-warn',
    Icon: ShieldAlert,
  },
  hold: {
    label: '建议先排查',
    dotClass: 'bg-err',
    textClass: 'text-err',
    Icon: ShieldAlert,
  },
  pending: {
    label: '待深入体检',
    dotClass: 'bg-ink-faint',
    textClass: 'text-ink-secondary',
    Icon: Clock,
  },
} as const;

export function DecisionView({
  project,
  onNavigateTab,
  onOpenGuide,
  onOpenSkillReader,
  onOpenAudit,
}: DecisionViewProps) {
  const { state, artifacts, events } = project;
  const st = artifacts.static;
  const mc = artifacts.mechanism;
  const sm = artifacts.system_model;
  const rv = artifacts.review;
  const ev = artifacts.evaluation;

  const [copiedPrompt, setCopiedPrompt] = useState<string | null>(null);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [heroSpot, setHeroSpot] = useState({ x: 50, y: 18, active: false });

  const capabilities = useMemo(() => deriveCapabilities(st, mc, sm), [st, mc, sm]);
  const guide = useMemo(
    () => derivePlainUserGuide(st, mc, sm, rv, ev, capabilities),
    [st, mc, sm, rv, ev, capabilities],
  );
  const safety = SAFETY_META[guide.safetyLevel];
  const SafetyIcon = safety.Icon;

  const required = REQUIRED_BY_LEVEL[state.analysis_level] || REQUIRED_BY_LEVEL.standard;
  const completedCount = required.filter((k) => state.stages?.[k]?.status === 'completed').length;
  const skippedCount = required.filter((k) => state.stages?.[k]?.status === 'skipped').length;

  const handleCopyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(text);
      setTimeout(() => setCopiedPrompt(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleHeroMove = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHeroSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  return (
    <div className="space-y-9 pb-8">
      {/* 1. Hero — 功能主角：一句话看懂它能帮我做什么 + 输入/产出/安不安全 */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
        onMouseMove={handleHeroMove}
        onMouseLeave={() => setHeroSpot((prev) => ({ ...prev, active: false }))}
        className="relative overflow-hidden rounded-[22px] border border-line bg-surface px-7 py-8 sm:px-10 sm:py-10"
        style={{ boxShadow: 'var(--ds-shadow-panel)' }}
      >
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            opacity: heroSpot.active ? 0.9 : 0.36,
            background: `radial-gradient(580px circle at ${heroSpot.x}% ${heroSpot.y}%, var(--ds-bloom-1), transparent 65%)`,
          }}
          aria-hidden="true"
        />

        <div className="relative flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
          <div className="min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-ink-muted">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${safety.textClass}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${safety.dotClass}`} />
                {safety.label}
              </span>
              {guide.subDescription && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{guide.subDescription}</span>
                </>
              )}
            </div>

            <h2 className="mt-3.5 font-display text-[clamp(1.5rem,2.7vw,2.15rem)] leading-[1.24] font-bold tracking-[-0.025em] text-ink">
              {guide.oneLiner}
            </h2>

            {guide.bestFor.length > 0 && (
              <p className="mt-3.5 max-w-2xl text-sm leading-[1.75] text-ink-secondary">
                常见场景：{guide.bestFor.slice(0, 2).join('；')}。
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenSkillReader}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface-solid px-4 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink"
            >
              <span>阅读说明原文</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => onOpenGuide('breakdown')}
              className="ds-btn-primary inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control px-4 text-xs font-medium"
            >
              <span>看核心流程</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Input → Output → Safety Strip */}
        <div className="relative mt-9 grid gap-7 border-t border-line pt-7 md:grid-cols-3 md:gap-0">
          <div className="md:pr-7">
            <div className="text-[11px] font-medium text-ink-muted">你只需要提供</div>
            <div className="mt-1.5 font-display text-base leading-snug font-semibold text-ink">
              {guide.inputs[0]}
            </div>
            {guide.inputs[1] && (
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                或：{guide.inputs[1]}
              </p>
            )}
          </div>

          <div className="md:border-l md:border-line md:px-7">
            <div className="text-[11px] font-medium text-ink-muted">它会帮你产出</div>
            <div className="mt-1.5 font-display text-base leading-snug font-semibold text-ink">
              {guide.outputs[0]}
            </div>
            {guide.outputs[1] && (
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                以及：{guide.outputs[1]}
              </p>
            )}
          </div>

          <div className="md:border-l md:border-line md:pl-7">
            <div className="text-[11px] font-medium text-ink-muted">安不安全</div>
            <div
              className={`mt-1.5 inline-flex items-center gap-1.5 font-display text-base leading-snug font-semibold ${safety.textClass}`}
            >
              <SafetyIcon className="h-4 w-4 shrink-0" />
              <span>{guide.safetyHeadline}</span>
            </div>
            <button
              type="button"
              onClick={() => onOpenAudit('issues')}
              className="mt-2.5 flex items-center gap-1 text-xs font-medium text-brand hover:underline"
            >
              <span>查看安全与质量详情</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </motion.section>

      {/* 2. 核心流程 — 直接前置到首页，纯白话 3~5 步，不露内部 ID 或代码行号 */}
      {guide.simpleFlow.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.04, ease: EASE_OUT_EXPO }}
          className="space-y-4 px-1"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold tracking-tight text-ink">
                它分哪几步帮你完成
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                不用管背后怎么写代码，按顺序了解它会做什么事。
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenGuide('breakdown')}
              className="whitespace-nowrap text-xs font-medium text-brand hover:underline"
            >
              查看每步详情 →
            </button>
          </div>

          <div
            className={`grid gap-3 md:gap-0 ${
              guide.simpleFlow.length <= 2
                ? 'grid-cols-1 sm:grid-cols-2'
                : guide.simpleFlow.length === 3
                  ? 'grid-cols-1 md:grid-cols-3'
                  : guide.simpleFlow.length === 4
                    ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
            }`}
          >
            {guide.simpleFlow.slice(0, 5).map((step, idx, arr) => (
              <div
                key={`${idx}-${step.title}`}
                className="relative flex items-stretch md:pr-4 last:md:pr-0"
              >
                <button
                  type="button"
                  onClick={() => onOpenGuide('breakdown')}
                  className="group flex w-full flex-col justify-between rounded-panel border border-line bg-surface p-4 text-left transition-all hover:border-line-strong hover:bg-surface-solid"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-brand">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {idx < arr.length - 1 && (
                        <ArrowRight
                          className="hidden h-3.5 w-3.5 text-ink-faint transition-transform group-hover:translate-x-0.5 md:block"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="mt-2.5 text-sm font-semibold text-ink">{step.title}</div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                      {step.description}
                    </p>
                  </div>
                </button>
              </div>
            ))}
          </div>
        </motion.section>
      )}

      {/* 3. 怎么直接跟它说 + 用前小提醒 */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.08, ease: EASE_OUT_EXPO }}
        className="grid gap-10 border-t border-b border-line px-1 py-8 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-7">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">怎么直接跟它说</h3>
            <button
              type="button"
              onClick={() => onOpenAudit('evals')}
              className="whitespace-nowrap text-xs font-medium text-brand hover:underline"
            >
              更多测试示例 →
            </button>
          </div>

          {guide.examplePrompts.length > 0 ? (
            <div className="mt-3.5 space-y-2">
              {guide.examplePrompts.slice(0, 2).map((prompt, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-3 rounded-control border border-line bg-surface px-4 py-3 text-xs"
                >
                  <span className="min-w-0 flex-1 leading-relaxed text-ink">“{prompt}”</span>
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt(prompt)}
                    aria-label="复制示例"
                    className="shrink-0 rounded p-1 text-ink-faint transition-colors hover:bg-surface-hover hover:text-ink"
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
          ) : (
            <p className="mt-3 text-xs text-ink-muted">暂未整理示例提示语。</p>
          )}

          {guide.avoidPromptNote && (
            <p className="mt-3 truncate text-xs text-ink-muted" title={guide.avoidPromptNote}>
              这些情况不用找它：{guide.avoidPromptNote}
            </p>
          )}
        </div>

        <div className="space-y-4 lg:col-span-5 lg:border-l lg:border-line lg:pl-10">
          <div>
            <h3 className="text-sm font-semibold text-ink">用前小提醒</h3>
            <dl className="mt-3.5 space-y-3 text-xs">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="shrink-0 text-ink-muted">额外装软件吗</dt>
                <dd className="min-w-0 text-right font-medium text-ink">{guide.installNeed}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="shrink-0 text-ink-muted">会不会改文件</dt>
                <dd className="min-w-0 text-right text-ink-secondary">{guide.fileImpact}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="shrink-0 text-ink-muted">会不会联网</dt>
                <dd className="min-w-0 text-right text-ink-secondary">{guide.networkImpact}</dd>
              </div>
            </dl>
          </div>

          <button
            type="button"
            onClick={() => onOpenAudit('permissions')}
            className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
          >
            <span>查看详细权限与安全说明</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </motion.section>

      {/* 4. 进阶入口 — 给开发者与想深入学习的人 */}
      <nav
        aria-label="深入了解与技术入口"
        className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs text-ink-muted"
      >
        <span className="text-ink-faint">想深入了解或做技术把关？</span>
        <button
          type="button"
          onClick={() => onOpenGuide('crafts')}
          className="font-medium text-ink-secondary transition-colors hover:text-brand"
        >
          设计亮点与技巧 →
        </button>
        <button
          type="button"
          onClick={() => onOpenGuide('diagrams')}
          className="font-medium text-ink-secondary transition-colors hover:text-brand"
        >
          技术架构图 →
        </button>
        <button
          type="button"
          onClick={() => onOpenAudit('issues')}
          className="font-medium text-ink-secondary transition-colors hover:text-brand"
        >
          风险体检与实测 →
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('files')}
          className="font-medium text-ink-secondary transition-colors hover:text-brand"
        >
          源码与体积分布 →
        </button>
      </nav>

      {/* 5. 分析溯源 — 默认折叠，保留完整工程可追溯性 */}
      <section className="overflow-hidden rounded-panel border border-line bg-surface/50">
        <button
          type="button"
          onClick={() => setProvenanceOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-xs text-ink-muted transition-colors hover:bg-surface-hover/60"
        >
          <span className="tabular-nums">
            分析记录与数据来源 · {completedCount + skippedCount}/{required.length} 阶段已完成 ·{' '}
            {project.snapshot_intact === true
              ? '快照校验完整'
              : project.snapshot_intact === false
                ? '快照校验异常'
                : '快照未校验'}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
              provenanceOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        <AnimatePresence initial={false}>
          {provenanceOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              className="overflow-hidden"
            >
              <div className="space-y-5 border-t border-line p-5 text-xs">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {['static', ...required, 'verify'].map((stageKey) => {
                    const info = state.stages?.[stageKey] || { status: 'pending' };
                    const done = info.status === 'completed';
                    const skipped = info.status === 'skipped';
                    return (
                      <div key={stageKey} className="rounded-inner bg-surface-subtle px-3 py-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[11px] font-medium text-ink">
                            {STAGE_LABELS[stageKey] || stageKey}
                          </span>
                          {done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" />
                          ) : skipped ? (
                            <SkipForward className="h-3.5 w-3.5 shrink-0 text-warn" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                          )}
                        </div>
                        <div className="mt-1 text-[10px] text-ink-muted">
                          {done ? '已完成' : skipped ? '已跳过' : '未开始'}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="grid gap-5 border-t border-line-subtle pt-4 lg:grid-cols-2">
                  <dl className="space-y-2">
                    <div className="flex justify-between gap-4">
                      <dt className="text-ink-muted">导入源</dt>
                      <dd className="truncate font-mono text-ink-secondary">
                        {state.source_meta.source_origin}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-ink-muted">快照指纹</dt>
                      <dd className="truncate font-mono text-ink-secondary">
                        {state.source_meta.snapshot_hash}
                      </dd>
                    </div>
                  </dl>
                  <div className="max-h-40 divide-y divide-line-subtle overflow-y-auto">
                    {[...events]
                      .reverse()
                      .slice(0, 6)
                      .map((e, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-2 py-1.5 first:pt-0"
                        >
                          <span className="text-ink-secondary">
                            {EVENT_TYPE_LABELS[e.event_type] || e.event_type}
                          </span>
                          <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                            {formatShortTime(e.timestamp)}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
