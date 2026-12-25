import { useMemo, useState } from 'react';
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
  EVAL_MODE_LABELS,
  EVENT_TYPE_LABELS,
  REQUIRED_BY_LEVEL,
  STAGE_LABELS,
  TESTABILITY_SHORT_LABELS,
  VALUE_GAIN_LABELS,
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
    textClass: 'text-ok',
    Icon: ShieldCheck,
  },
  caution: {
    label: '用前留意',
    textClass: 'text-warn',
    Icon: ShieldAlert,
  },
  hold: {
    label: '建议先排查',
    textClass: 'text-err',
    Icon: ShieldAlert,
  },
  pending: {
    label: '待深入体检',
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

  const capabilities = useMemo(() => deriveCapabilities(st, mc, sm), [st, mc, sm]);
  const guide = useMemo(
    () => derivePlainUserGuide(st, mc, sm, rv, ev, capabilities),
    [st, mc, sm, rv, ev, capabilities],
  );
  const safety = SAFETY_META[guide.safetyLevel];
  const SafetyIcon = safety.Icon;

  const evalMode = ev?.task_benchmarks?.evaluation_mode;
  const hasRealEval = evalMode === 'executed' || evalMode === 'partial_executed';
  const valueGain = ev?.value_gain;
  const testabilityTier = ev?.testability?.tier;
  const primaryDelta = ev?.task_benchmarks?.cases?.[0]?.delta_analysis;

  const setupNeeds = useMemo(() => {
    const reqs: string[] = [];
    for (const cap of capabilities) {
      if (cap.level === 'none') continue;
      if (cap.key === 'secrets') reqs.push('账号/密钥');
      else if (cap.key === 'shell') reqs.push('本地命令');
      else if (cap.key === 'network') reqs.push('联网调用');
      else if (cap.key === 'global_config') reqs.push('改全局配置');
    }
    return reqs;
  }, [capabilities]);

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

  return (
    <div className="space-y-14 pb-8">
      {/* 1. Asymmetric Editorial Masthead Spread — Open Canvas, Zero Outer Card Soup */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
        className="grid gap-10 border-b border-line pb-12 lg:grid-cols-12 lg:gap-12"
      >
        <div className="flex flex-col justify-between gap-8 lg:col-span-7 xl:col-span-8">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-ink-muted">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${safety.textClass}`}>
                <SafetyIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{safety.label}</span>
              </span>
              {guide.subDescription && (
                <>
                  <span aria-hidden="true" className="text-ink-faint">
                    ·
                  </span>
                  <span className="max-w-xl">{guide.subDescription}</span>
                </>
              )}
            </div>

            <h2 className="mt-5 font-display text-[clamp(1.6rem,2.85vw,2.4rem)] leading-[1.24] font-semibold tracking-[-0.025em] text-ink">
              {guide.oneLiner}
            </h2>

            {guide.bestFor.length > 0 && (
              <p className="mt-5 max-w-2xl text-[14px] leading-[1.85] text-ink-secondary">
                常见适用场景：{guide.bestFor.slice(0, 2).join('；')}。
              </p>
            )}
            {primaryDelta && (
              <p className="mt-3 max-w-2xl border-l-2 border-brand/40 pl-3.5 text-[13px] leading-[1.7] text-ink-secondary">
                <span className="font-medium text-ink">用 vs 不用：</span>
                {primaryDelta}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('cases')}
              className="ds-btn-primary inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-control px-5 text-xs font-medium"
            >
              <span>看效果对照</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenSkillReader}
              className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-line-strong bg-surface px-4 text-xs font-medium text-ink-secondary transition-colors hover:border-ink hover:text-ink"
            >
              <span>阅读说明原文</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => onOpenGuide('breakdown')}
              className="inline-flex h-10 items-center gap-1 whitespace-nowrap px-2 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
            >
              <span>看核心流程</span>
              <ArrowRight className="h-3 w-3 opacity-70" />
            </button>
          </div>
        </div>

        {/* Right Margin Ledger — Clean Hairline Summary (Input / Output / Safety) */}
        <dl className="flex flex-col justify-center divide-y divide-line border-t border-line pt-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10 xl:col-span-4">
          <div className="pb-5">
            <dt className="text-[11px] font-medium tracking-[0.06em] text-ink-faint">
              你只需要提供
            </dt>
            <dd className="mt-1.5 text-[15px] leading-snug font-semibold text-ink">
              {guide.inputs[0]}
            </dd>
            {guide.inputs[1] && (
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">或：{guide.inputs[1]}</p>
            )}
          </div>

          <div className="py-5">
            <dt className="text-[11px] font-medium tracking-[0.06em] text-ink-faint">
              它会帮你产出
            </dt>
            <dd className="mt-1.5 text-[15px] leading-snug font-semibold text-ink">
              {guide.outputs[0]}
            </dd>
            {guide.outputs[1] && (
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                以及：{guide.outputs[1]}
              </p>
            )}
          </div>

          <div className="pt-5">
            <dt className="text-[11px] font-medium tracking-[0.06em] text-ink-faint">
              效果验证与使用门槛
            </dt>
            <dd
              className={`mt-1.5 text-[15px] leading-snug font-semibold ${
                valueGain === 'regression'
                  ? 'text-err'
                  : hasRealEval
                    ? 'text-ok'
                    : 'text-ink-secondary'
              }`}
            >
              {valueGain && valueGain !== 'unverified'
                ? VALUE_GAIN_LABELS[valueGain] || valueGain
                : evalMode
                  ? EVAL_MODE_LABELS[evalMode] || evalMode
                  : '尚未完成效果对照'}
            </dd>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {testabilityTier ? `${TESTABILITY_SHORT_LABELS[testabilityTier] || testabilityTier} · ` : ''}
              {setupNeeds.length > 0 ? `需留意：${setupNeeds.join(' / ')}` : '无需额外账号或命令行'}
              {' · '}
              <span className={safety.textClass}>{guide.safetyHeadline}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <button
                type="button"
                onClick={() => onNavigateTab('cases')}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand transition-opacity hover:opacity-80"
              >
                <span>查看实测对照</span>
                <ArrowRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAudit('issues')}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                <span>安全详情</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>
        </dl>
      </motion.section>

      {/* 2. Architectural Typographic Flow Rail — Open Horizon, Zero Boxed Cards */}
      {guide.simpleFlow.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.05, ease: EASE_OUT_EXPO }}
          className="space-y-7"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                它分哪几步帮你完成
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                跳过实现细节，按顺序了解从输入到交付的完整过程。
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenGuide('breakdown')}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-brand transition-opacity hover:opacity-80"
            >
              <span>展开每步详情</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <ol
            className={`grid gap-x-8 gap-y-8 ${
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
              <li key={`${idx}-${step.title}`} className="group">
                <button
                  type="button"
                  onClick={() => onOpenGuide('breakdown')}
                  className="flex h-full w-full flex-col text-left"
                >
                  {/* Numbered node + continuous architectural hairline */}
                  <div className="flex items-center gap-3 pb-4">
                    <span className="font-mono text-2xl font-light tracking-tight tabular-nums text-ink-faint transition-colors duration-200 group-hover:text-brand">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`h-px flex-1 transition-colors duration-200 ${
                        idx < arr.length - 1
                          ? 'bg-line-strong group-hover:bg-brand/45'
                          : 'bg-line'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <h4 className="text-[14px] leading-snug font-semibold text-ink transition-colors group-hover:text-brand">
                    {step.title}
                  </h4>
                  <p className="mt-2 text-xs leading-[1.75] text-ink-secondary">
                    {step.description}
                  </p>
                </button>
              </li>
            ))}
          </ol>
        </motion.section>
      )}

      {/* 3. Asymmetric Pull-Quote Prompts + Open Readiness Checklist */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, delay: 0.08, ease: EASE_OUT_EXPO }}
        className="grid gap-12 border-t border-b border-line py-11 lg:grid-cols-12"
      >
        <div className="lg:col-span-7">
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="font-display text-base font-semibold tracking-tight text-ink">
              怎么直接跟它说
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('cases')}
              className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-brand hover:opacity-80"
            >
              <span>查看全部对照用例</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {guide.examplePrompts.length > 0 ? (
            <div className="mt-5 divide-y divide-line-subtle">
              {guide.examplePrompts.slice(0, 2).map((prompt, idx) => (
                <blockquote
                  key={idx}
                  className="group flex items-start justify-between gap-5 py-5 first:pt-2 last:pb-1"
                >
                  <p className="font-serif-accent text-[17px] leading-[1.65] text-ink">
                    “{prompt}”
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt(prompt)}
                    aria-label="复制示例"
                    className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-faint transition-colors hover:bg-surface-subtle hover:text-ink"
                  >
                    {copiedPrompt === prompt ? (
                      <Check className="h-3.5 w-3.5 text-ok" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </blockquote>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-xs text-ink-muted">暂未整理示例提示语。</p>
          )}

          {guide.avoidPromptNote && (
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              这些情况不用找它：{guide.avoidPromptNote}
            </p>
          )}
        </div>

        <div className="flex flex-col justify-between gap-6 border-t border-line pt-8 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-12">
          <div>
            <h3 className="font-display text-base font-semibold tracking-tight text-ink">
              用前小提醒
            </h3>
            <dl className="mt-5 divide-y divide-line-subtle text-xs">
              <div className="flex items-baseline justify-between gap-6 py-3 first:pt-0">
                <dt className="shrink-0 text-ink-muted">额外装软件吗</dt>
                <dd className="min-w-0 text-right font-medium text-ink">{guide.installNeed}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-6 py-3">
                <dt className="shrink-0 text-ink-muted">会不会改文件</dt>
                <dd className="min-w-0 text-right text-ink-secondary">{guide.fileImpact}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-6 py-3 last:pb-0">
                <dt className="shrink-0 text-ink-muted">会不会联网</dt>
                <dd className="min-w-0 text-right text-ink-secondary">{guide.networkImpact}</dd>
              </div>
            </dl>
          </div>

          <button
            type="button"
            onClick={() => onOpenAudit('permissions')}
            className="inline-flex w-fit items-center gap-1 text-xs font-medium text-brand hover:opacity-80"
          >
            <span>查看详细权限与安全说明</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </motion.section>

      {/* 4. Curatorial Deeper Reading Index */}
      <div className="space-y-8">
        <nav
          aria-label="深入了解与技术入口"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {(
            [
              {
                num: '01',
                title: '设计亮点与技巧',
                desc: '拆解最值得复用的编写手法',
                onClick: () => onOpenGuide('crafts'),
              },
              {
                num: '02',
                title: '技术架构图',
                desc: '交互式画布查看流程与关系',
                onClick: () => onOpenGuide('diagrams'),
              },
              {
                num: '03',
                title: '风险体检与实测',
                desc: '核查安全边界与实测表现',
                onClick: () => onOpenAudit('issues'),
              },
              {
                num: '04',
                title: '源码与体积分布',
                desc: '目录结构、预扫与 Token 占比',
                onClick: () => onNavigateTab('files'),
              },
            ] as const
          ).map((item) => (
            <button
              key={item.num}
              type="button"
              onClick={item.onClick}
              className="group border-b border-line pb-4 text-left transition-colors hover:border-ink"
            >
              <div className="flex items-center justify-between text-[11px] font-mono text-ink-faint">
                <span className="tabular-nums">{item.num}</span>
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" />
              </div>
              <div className="mt-2 text-[13px] font-semibold text-ink">{item.title}</div>
              <div className="mt-0.5 text-xs text-ink-muted">{item.desc}</div>
            </button>
          ))}
        </nav>

        {/* 5. Discreet Collapsible Provenance Ledger */}
        <section className="pt-2">
          <button
            type="button"
            onClick={() => setProvenanceOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 border-b border-line-subtle py-2.5 text-left text-xs text-ink-muted transition-colors hover:text-ink"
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
                <div className="space-y-6 py-6 text-xs">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                    {['static', ...required, 'verify'].map((stageKey) => {
                      const info = state.stages?.[stageKey] || { status: 'pending' };
                      const done = info.status === 'completed';
                      const skipped = info.status === 'skipped';
                      return (
                        <div key={stageKey} className="border-t border-line pt-2.5">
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
                  <div className="grid gap-8 border-t border-line-subtle pt-5 lg:grid-cols-2">
                    <dl className="space-y-2.5">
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
    </div>
  );
}
