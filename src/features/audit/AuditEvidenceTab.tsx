import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FlaskConical,
  HelpCircle,
  Search,
  X,
} from 'lucide-react';
import { EmptyStatePanel } from '@/src/components/ui/EmptyStatePanel';
import { SlideOverDrawer } from '@/src/components/ui/SlideOverDrawer';
import {
  CONCLUSION_DESC,
  CONCLUSION_LABELS,
  DEFAULT_DIMENSION_WEIGHTS,
  DIMENSION_LABELS,
  DIMENSION_QUESTIONS,
  DIMENSION_SHORT_LABELS,
  EVIDENCE_KIND_LABELS,
  ISSUE_CATEGORY_LABELS,
  PROFILE_DIMENSION_WEIGHTS,
  PROFILE_LABELS,
  RUNTIME_STATUS_LABELS,
  SEVERITY_META,
  STATUS_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI } from '@/src/constants/motion';
import type {
  EvaluationArtifact,
  EvidenceArtifact,
  ReviewArtifact,
  SeverityFilter,
  SourceTarget,
} from '@/src/types';
import { formatShortTime } from '@/src/utils/format';
import { parseSourceLocator } from '@/src/utils/sourceLocator';

interface AuditEvidenceTabProps {
  review: ReviewArtifact | null;
  evidence: EvidenceArtifact | null;
  evaluation?: EvaluationArtifact | null;
  profileId?: string;
  selectedEvidenceId: string | null;
  initialSeverity?: SeverityFilter;
  onSelectEvidence: (evidenceId: string | null) => void;
  onOpenSource: (target: SourceTarget) => void;
  onOpenEvals?: () => void;
}

const KINDS = ['all', 'source', 'static', 'runtime', 'external', 'user_input'] as const;
const SEVERITY_ORDER: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
const SEVERITY_CODES = ['P0', 'P1', 'P2', 'P3'] as const;

function weightTier(weight: number): { label: string; rank: number; className: string } {
  if (weight >= 0.25) return { label: '核心关注', rank: 0, className: 'text-brand font-semibold' };
  if (weight >= 0.16) return { label: '常规', rank: 1, className: 'text-ink-secondary font-medium' };
  return { label: '次要', rank: 2, className: 'text-ink-faint' };
}

function statusTone(status: string): string {
  if (status === 'pass') return 'text-ok';
  if (status === 'fail') return 'text-err';
  if (status === 'partial') return 'text-warn';
  return 'text-ink-muted';
}

function statusBarColor(status: string): string {
  if (status === 'pass') return 'bg-ok';
  if (status === 'fail') return 'bg-err';
  if (status === 'partial') return 'bg-warn';
  return 'bg-line-strong';
}

function isSolidConclusion(conclusionType?: string): boolean {
  return !conclusionType || conclusionType === 'confirmed_issue' || conclusionType === 'high_risk';
}

export function AuditEvidenceTab({
  review,
  evidence,
  evaluation,
  profileId,
  selectedEvidenceId,
  initialSeverity = 'ALL',
  onSelectEvidence,
  onOpenSource,
  onOpenEvals,
}: AuditEvidenceTabProps) {
  const [sevFilter, setSevFilter] = useState<SeverityFilter>(initialSeverity);
  const [issueSearch, setIssueSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<(typeof KINDS)[number]>('all');
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [selectedDim, setSelectedDim] = useState<string | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [evidenceDrawerOpen, setEvidenceDrawerOpen] = useState(false);
  const [scopeDrawerOpen, setScopeDrawerOpen] = useState(false);
  const [criteriaDrawerOpen, setCriteriaDrawerOpen] = useState(false);

  const weightsMap = useMemo(
    () => (profileId && PROFILE_DIMENSION_WEIGHTS[profileId]) || DEFAULT_DIMENSION_WEIGHTS,
    [profileId],
  );

  // Sort dimensions by THIS Skill's Profile weight descending, so users focus on what actually matters
  const orderedDimensions = useMemo(() => {
    const dims = review?.dimension_scores || [];
    return [...dims].sort((a, b) => {
      const wa = weightsMap[a.dimension] ?? 0.2;
      const wb = weightsMap[b.dimension] ?? 0.2;
      if (wb !== wa) return wb - wa;
      const rank = (s: string) => (s === 'fail' ? 0 : s === 'partial' ? 1 : s === 'pass' ? 2 : 3);
      return rank(a.status) - rank(b.status);
    });
  }, [review?.dimension_scores, weightsMap]);

  useEffect(() => {
    setSevFilter(initialSeverity);
  }, [initialSeverity]);

  useEffect(() => {
    if (selectedEvidenceId) {
      setKindFilter('all');
      setEvidenceSearch('');
      setScopeDrawerOpen(false);
      setCriteriaDrawerOpen(false);
      setEvidenceDrawerOpen(true);
    }
  }, [selectedEvidenceId]);

  // Default active dimension to the highest-priority dimension that needs attention, else highest-weight
  useEffect(() => {
    if (!orderedDimensions.length) {
      setSelectedDim(null);
      return;
    }
    setSelectedDim((prev) => {
      if (prev && orderedDimensions.some((d) => d.dimension === prev)) return prev;
      const needsAttention = orderedDimensions.find((d) => d.status === 'fail' || d.status === 'partial');
      return (needsAttention || orderedDimensions[0]).dimension;
    });
  }, [orderedDimensions]);

  const evidenceMap = useMemo(() => {
    const map = new Map<string, EvidenceArtifact['evidence'][number]>();
    (evidence?.evidence || []).forEach((ev) => map.set(ev.evidence_id, ev));
    return map;
  }, [evidence]);

  const severityCounts = useMemo(() => {
    const counts = { ALL: 0, P0: 0, P1: 0, P2: 0, P3: 0 };
    if (!review) return counts;
    counts.ALL = review.issues.length;
    for (const i of review.issues) {
      if (i.severity in counts) counts[i.severity] += 1;
    }
    return counts;
  }, [review]);

  // Active filter chips: show non-zero tiers (plus current filter if user jumped via link)
  const visibleFilterCodes = useMemo(() => {
    return SEVERITY_CODES.filter((code) => severityCounts[code] > 0 || sevFilter === code);
  }, [severityCounts, sevFilter]);

  const filteredIssues = useMemo(() => {
    if (!review) return [];
    const q = issueSearch.trim().toLowerCase();
    return [...review.issues]
      .sort((a, b) => {
        const sd = (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9);
        if (sd !== 0) return sd;
        return Number(isSolidConclusion(b.conclusion_type)) - Number(isSolidConclusion(a.conclusion_type));
      })
      .filter((i) => {
        if (sevFilter !== 'ALL' && i.severity !== sevFilter) return false;
        if (!q) return true;
        return (
          i.title.toLowerCase().includes(q) ||
          i.file_path.toLowerCase().includes(q) ||
          i.evidence.toLowerCase().includes(q) ||
          i.recommendation.toLowerCase().includes(q)
        );
      });
  }, [review, sevFilter, issueSearch]);

  useEffect(() => {
    if (!filteredIssues.length) {
      setSelectedIssueId(null);
      return;
    }
    setSelectedIssueId((prev) =>
      prev && filteredIssues.some((i) => i.id === prev) ? prev : filteredIssues[0].id,
    );
  }, [filteredIssues]);

  const filteredEvidence = useMemo(() => {
    const items = evidence?.evidence || [];
    const q = evidenceSearch.trim().toLowerCase();
    const matched = items.filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        ev.evidence_id.toLowerCase().includes(q) ||
        ev.locator.toLowerCase().includes(q) ||
        (ev.excerpt_or_observation || '').toLowerCase().includes(q)
      );
    });

    return [...matched].sort((a, b) => {
      const aPinned = a.evidence_id === selectedEvidenceId ? 1 : 0;
      const bPinned = b.evidence_id === selectedEvidenceId ? 1 : 0;
      return bPinned - aPinned;
    });
  }, [evidence, kindFilter, evidenceSearch, selectedEvidenceId]);

  if (!review && !evidence) {
    return (
      <EmptyStatePanel
        title="尚无健康检查数据"
        description="工作区尚未提交证据索引（02_evidence.json）与审查结果（05_review.json）。"
      />
    );
  }

  const passCount = orderedDimensions.filter((d) => d.status === 'pass').length;
  const partialCount = orderedDimensions.filter((d) => d.status === 'partial').length;
  const failCount = orderedDimensions.filter((d) => d.status === 'fail').length;
  const excludedCount = orderedDimensions.filter(
    (d) => d.status === 'unverified' || d.status === 'not_applicable',
  ).length;
  const coreDimNames = orderedDimensions
    .filter((d) => (weightsMap[d.dimension] ?? 0) >= 0.25)
    .map((d) => DIMENSION_SHORT_LABELS[d.dimension] || d.dimension);

  const activeDimDetail =
    orderedDimensions.find((d) => d.dimension === selectedDim) || orderedDimensions[0] || null;
  const activeDimWeight = activeDimDetail ? weightsMap[activeDimDetail.dimension] ?? 0.2 : 0.2;
  const activeDimTier = weightTier(activeDimWeight);

  const totalEvidenceCount = evidence?.evidence?.length ?? 0;
  const profileChecks = review?.profile_checks || [];
  const selectedIssue =
    filteredIssues.find((i) => i.id === selectedIssueId) || filteredIssues[0] || null;
  const selectedLinkedEvidence = selectedIssue
    ? selectedIssue.evidence_ids
        .map((eid) => evidenceMap.get(eid))
        .filter((x): x is EvidenceArtifact['evidence'][number] => Boolean(x))
    : [];

  const runtimeStatus = evaluation?.runtime_validation?.verification_status || 'not_assessed';
  const runtimeCases = evaluation?.runtime_validation?.cases?.length ?? 0;
  const triggerTests = evaluation?.trigger_tests || [];
  const triggerMatched = triggerTests.filter((t) => t.actual_assessment === 'matched').length;

  const openSingleDrawer = (drawer: 'evidence' | 'scope' | 'criteria', eid?: string | null) => {
    setEvidenceDrawerOpen(drawer === 'evidence');
    setScopeDrawerOpen(drawer === 'scope');
    setCriteriaDrawerOpen(drawer === 'criteria');
    if (drawer === 'evidence' && eid !== undefined) {
      onSelectEvidence(eid);
    }
  };

  const handleIssueKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!filteredIssues.length) return;
    const currentIdx = filteredIssues.findIndex((i) => i.id === selectedIssue?.id);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % filteredIssues.length;
      setSelectedIssueId(filteredIssues[nextIdx].id);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIdx =
        currentIdx < 0 ? 0 : (currentIdx - 1 + filteredIssues.length) % filteredIssues.length;
      setSelectedIssueId(filteredIssues[prevIdx].id);
    }
  };

  return (
    <div className="space-y-5 pb-6">
      {/* 1. 按 Profile 重心组织的五维健康评估带（摒弃误导性 X/25 裸总分与等权雷达图） */}
      {review && (
        <section className="ds-panel overflow-hidden">
          <div className="grid lg:grid-cols-12">
            {/* 左侧：工程体检态势 + 与“实测效果”的清晰区隔 */}
            <div className="flex flex-col justify-between gap-5 px-5 py-5 sm:px-6 lg:col-span-4">
              <div>
                <div className="text-[11px] font-medium text-ink-muted">
                  工程健康体检 · 已审 {review.coverage?.files_reviewed?.length ?? 0} 个核心文件
                </div>

                <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-display text-2xl font-bold tracking-tight text-ink tabular-nums">
                    {passCount} 稳妥
                    {partialCount > 0 && (
                      <span className="ml-2 text-warn">{partialCount} 留意</span>
                    )}
                    {failCount > 0 && <span className="ml-2 text-err">{failCount} 风险</span>}
                  </span>
                </div>

                {excludedCount > 0 && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    另有 {excludedCount} 项未验证或不适用，不计入扣分。
                  </p>
                )}

                <p className="mt-2.5 text-xs leading-relaxed text-ink-secondary">
                  {profileId ? (
                    <>
                      按 <span className="font-medium text-ink">{PROFILE_LABELS[profileId] || profileId}</span> 重心排序
                      {coreDimNames.length > 0 ? `，优先看：${coreDimNames.join('、')}` : ''}。
                    </>
                  ) : (
                    '按当前 Skill 的 5 个关键使用视角独立核查，不折算虚假总分。'
                  )}
                </p>
              </div>

              {/* 明确区分：工程体检 ≠ 实际效果，提供一键跳实测入口 */}
              <div className="space-y-2.5 border-t border-line-subtle pt-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-ink-muted">实际运行效果（独立于静态体检）</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-medium text-ink">
                      <FlaskConical
                        className={`h-3.5 w-3.5 shrink-0 ${
                          runtimeStatus === 'runtime_verified' ? 'text-ok' : 'text-ink-muted'
                        }`}
                      />
                      <span>{RUNTIME_STATUS_LABELS[runtimeStatus] || runtimeStatus}</span>
                      {(runtimeCases > 0 || triggerTests.length > 0) && (
                        <span className="text-[11px] font-normal tabular-nums text-ink-muted">
                          · {runtimeCases} 实测
                          {triggerTests.length > 0 ? ` / ${triggerMatched}/${triggerTests.length} 触发命中` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  {onOpenEvals && (
                    <button
                      type="button"
                      onClick={onOpenEvals}
                      className="shrink-0 whitespace-nowrap text-[11px] font-medium text-brand hover:underline"
                    >
                      看实测 →
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => openSingleDrawer('scope')}
                    className="inline-flex items-center gap-1 font-medium text-ink-secondary transition-colors hover:text-brand"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>
                      覆盖范围与专项{profileChecks.length > 0 ? ` (${profileChecks.length})` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSingleDrawer('criteria')}
                    className="inline-flex items-center gap-1 font-medium text-ink-secondary transition-colors hover:text-brand"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    <span>判定标准</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 中右：按 Profile 权重排序的 5 项白话清单 + 固定依据阅读区（零跳动） */}
            <div className="grid border-t border-line sm:grid-cols-12 lg:col-span-8 lg:border-t-0 lg:border-l">
              <div className="divide-y divide-line-subtle sm:col-span-6">
                {orderedDimensions.map((d, idx) => {
                  const isActive = activeDimDetail?.dimension === d.dimension;
                  const weight = weightsMap[d.dimension] ?? 0.2;
                  const tier = weightTier(weight);
                  const isExcluded = d.status === 'unverified' || d.status === 'not_applicable';

                  // Semantic bar fill reflects calibrated status, NOT raw uncalibrated 0-5 integer
                  const fillPct =
                    d.status === 'pass'
                      ? 100
                      : d.status === 'partial'
                        ? 60
                        : d.status === 'fail'
                          ? 25
                          : 0;

                  return (
                    <button
                      key={d.dimension}
                      type="button"
                      onClick={() => setSelectedDim(d.dimension)}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs transition-colors ${
                        isActive ? 'bg-brand-soft/75 text-ink' : 'hover:bg-surface-hover/55'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`truncate ${
                              isActive ? 'font-semibold text-ink' : 'font-medium text-ink-secondary'
                            }`}
                          >
                            {DIMENSION_SHORT_LABELS[d.dimension] || d.dimension}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] tabular-nums">
                          <span className={tier.className}>
                            {tier.label} · {Math.round(weight * 100)}%
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="hidden h-1 w-12 overflow-hidden rounded-full bg-surface-subtle sm:block">
                          {!isExcluded && (
                            <motion.div
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: 0.3, delay: idx * 0.03, ease: EASE_OUT_EXPO }}
                              style={{ width: `${fillPct}%`, transformOrigin: 'left' }}
                              className={`h-full rounded-full ${statusBarColor(d.status)}`}
                            />
                          )}
                        </div>
                        <span className={`w-12 text-right text-[11px] font-medium ${statusTone(d.status)}`}>
                          {STATUS_LABELS[d.status] || d.status}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col justify-between border-t border-line bg-surface-subtle/30 px-5 py-4 sm:col-span-6 sm:border-t-0 sm:border-l">
                {activeDimDetail && (
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeDimDetail.dimension}
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                      className="space-y-2.5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-xs font-semibold text-ink">
                          {DIMENSION_LABELS[activeDimDetail.dimension] || activeDimDetail.dimension}
                        </h2>
                        <span className={`text-xs font-semibold ${statusTone(activeDimDetail.status)}`}>
                          {STATUS_LABELS[activeDimDetail.status] || activeDimDetail.status}
                        </span>
                      </div>

                      <p className="text-[11px] text-ink-muted">
                        检查问题：{DIMENSION_QUESTIONS[activeDimDetail.dimension] || '核查该维度实际表现'}
                      </p>

                      <p className="text-xs leading-relaxed text-ink-secondary">
                        {activeDimDetail.rationale}
                      </p>

                      <div className="pt-1 text-[11px] tabular-nums text-ink-faint">
                        参考权重 {Math.round(activeDimWeight * 100)}%（{activeDimTier.label}）
                        {activeDimDetail.status !== 'unverified' &&
                        activeDimDetail.status !== 'not_applicable'
                          ? ` · 原始记录 ${activeDimDetail.score}/5`
                          : ' · 不计入扣分'}
                      </div>
                    </motion.div>
                  </AnimatePresence>
                )}

                <div className="mt-3 text-[11px] text-ink-faint">
                  点击左侧任意项切换查看判定依据；不再展示无校准的 X/25 总分
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. 面向决策的问题分诊台：人话级别 + 分离“确定程度” + 零计数降噪 */}
      <section className="ds-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-0.5 rounded-control bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => setSevFilter('ALL')}
                className={`relative whitespace-nowrap rounded-inner px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                  sevFilter === 'ALL' ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {sevFilter === 'ALL' && (
                  <motion.span
                    layoutId="auditSevPill"
                    transition={SPRING_UI}
                    className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
                  />
                )}
                <span className="relative z-10">全部 {severityCounts.ALL}</span>
              </button>

              {visibleFilterCodes.map((code) => {
                const active = sevFilter === code;
                const meta = SEVERITY_META[code];
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setSevFilter(code)}
                    title={meta.impact}
                    className={`relative whitespace-nowrap rounded-inner px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                      active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="auditSevPill"
                        transition={SPRING_UI}
                        className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
                      />
                    )}
                    <span className="relative z-10">
                      {meta.shortLabel} {severityCounts[code]}
                    </span>
                  </button>
                );
              })}
            </div>

            {severityCounts.P0 === 0 && severityCounts.P1 === 0 && severityCounts.ALL > 0 && (
              <span className="text-[11px] text-ok">无阻断与留意项</span>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-ink-faint" />
              <input
                type="search"
                value={issueSearch}
                onChange={(e) => setIssueSearch(e.target.value)}
                placeholder="筛选问题、路径或建议..."
                className="w-44 rounded-control border border-line bg-surface-subtle py-1.5 pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface-solid focus:outline-none sm:w-52"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => openSingleDrawer('criteria')}
              className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-control px-2.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>级别说明</span>
            </button>
            <button
              type="button"
              onClick={() => openSingleDrawer('evidence')}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink"
            >
              <BookMarked className="h-3.5 w-3.5 text-brand" />
              <span className="tabular-nums">证据台账 ({totalEvidenceCount})</span>
            </button>
          </div>
        </div>

        {review ? (
          filteredIssues.length ? (
            <div className="grid lg:grid-cols-12">
              {/* 左侧队列：用人话影响级别扫读 */}
              <div
                role="listbox"
                aria-label="问题与优化清单"
                tabIndex={0}
                onKeyDown={handleIssueKeyDown}
                className="divide-y divide-line-subtle border-b border-line focus:outline-none lg:col-span-5 lg:max-h-[640px] lg:overflow-y-auto lg:border-r lg:border-b-0"
              >
                {filteredIssues.map((issue) => {
                  const isSelected = selectedIssue?.id === issue.id;
                  const meta = SEVERITY_META[issue.severity];
                  const solid = isSolidConclusion(issue.conclusion_type);
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => setSelectedIssueId(issue.id)}
                      className={`group flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors ${
                        isSelected ? 'bg-brand-soft/75' : 'hover:bg-surface-hover/55'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className={`font-semibold ${meta.toneClass}`}>{meta.label}</span>
                            <span className="text-ink-faint" aria-hidden="true">
                              ·
                            </span>
                            <span className={solid ? 'text-ink-secondary' : 'text-ink-faint'}>
                              {CONCLUSION_LABELS[issue.conclusion_type] || issue.conclusion_type}
                            </span>
                            <span className="text-ink-faint" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-ink-muted">
                              {ISSUE_CATEGORY_LABELS[issue.category] || issue.category}
                            </span>
                          </div>
                        </div>

                        <h3
                          className={`mt-1 line-clamp-2 text-[13px] leading-snug ${
                            isSelected ? 'font-semibold text-ink' : 'font-medium text-ink-secondary'
                          }`}
                        >
                          {issue.title}
                        </h3>

                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                          <span className="truncate font-mono text-ink-secondary">
                            {issue.file_path}
                            {issue.line_start ? `:${issue.line_start}` : ''}
                          </span>
                          {issue.evidence_ids.length > 0 && (
                            <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-faint">
                              {issue.evidence_ids.length} 证据
                            </span>
                          )}
                        </div>
                      </div>

                      <ArrowRight
                        className={`mt-1 h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                          isSelected
                            ? 'translate-x-0 text-brand'
                            : '-translate-x-1 text-ink-faint opacity-0 group-hover:translate-x-0 group-hover:opacity-100'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* 右侧详情台：清晰解释“对采用有什么影响 + 依据有多扎实 + 怎么修” */}
              <div className="bg-surface-subtle/20 p-5 sm:p-6 lg:col-span-7 lg:max-h-[640px] lg:overflow-y-auto">
                {selectedIssue && (() => {
                  const meta = SEVERITY_META[selectedIssue.severity];
                  const solid = isSolidConclusion(selectedIssue.conclusion_type);
                  return (
                    <AnimatePresence mode="wait">
                      <motion.article
                        key={selectedIssue.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                        className="space-y-6"
                      >
                        <header className="border-b border-line pb-4">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                            <span className={`font-semibold ${meta.toneClass}`}>{meta.label}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              确定度：{CONCLUSION_LABELS[selectedIssue.conclusion_type] || selectedIssue.conclusion_type}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {ISSUE_CATEGORY_LABELS[selectedIssue.category] || selectedIssue.category}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-ink-faint">{meta.code}</span>
                          </div>

                          <h3 className="mt-1.5 font-display text-base font-semibold leading-snug text-ink sm:text-lg">
                            {selectedIssue.title}
                          </h3>

                          <p className="mt-1.5 text-xs text-ink-muted">
                            对采用的影响：{meta.impact}
                            {!solid && selectedIssue.severity === 'P0'
                              ? '（当前仅为待核实假设，未直接阻断）'
                              : ''}
                          </p>

                          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenSource({
                                  path: selectedIssue.file_path,
                                  line: selectedIssue.line_start,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface-solid px-3 py-1.5 font-mono text-[11px] font-medium text-brand transition-colors hover:border-brand/40 hover:bg-brand-soft"
                            >
                              <span>
                                定位源码 {selectedIssue.file_path}
                                {selectedIssue.line_start ? `:${selectedIssue.line_start}` : ''}
                                {selectedIssue.line_end &&
                                selectedIssue.line_end !== selectedIssue.line_start
                                  ? `-${selectedIssue.line_end}`
                                  : ''}
                              </span>
                              <ArrowUpRight className="h-3 w-3 shrink-0" />
                            </button>

                            <span className="font-mono text-[11px] text-ink-faint">
                              {selectedIssue.id}
                            </span>
                          </div>
                        </header>

                        <div className="grid gap-5 sm:grid-cols-2 sm:gap-6">
                          <div>
                            <div className="text-[11px] font-semibold text-ink-muted">事实依据</div>
                            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                              {selectedIssue.evidence}
                            </p>
                          </div>
                          <div className="border-t border-line-subtle pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
                            <div className="text-[11px] font-semibold text-ink-muted">处理建议</div>
                            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                              {selectedIssue.recommendation}
                            </p>
                          </div>
                        </div>

                        <div className="border-t border-line pt-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">
                              关联证据溯源 ({selectedIssue.evidence_ids.length})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                openSingleDrawer('evidence', selectedIssue.evidence_ids[0] || null)
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                            >
                              <span>在台账中查看全部</span>
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>

                          {selectedLinkedEvidence.length > 0 ? (
                            <div className="mt-3.5 space-y-3.5">
                              {selectedLinkedEvidence.map((ev) => {
                                const parsed = parseSourceLocator(ev.locator);
                                return (
                                  <div key={ev.evidence_id} className="flex gap-3 text-xs">
                                    <div className="flex flex-col items-center pt-1.5">
                                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                                      <span className="mt-1.5 w-px flex-1 bg-line" />
                                    </div>
                                    <div className="min-w-0 flex-1 pb-2">
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                        <div className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => openSingleDrawer('evidence', ev.evidence_id)}
                                            className="font-mono font-semibold text-brand hover:underline"
                                          >
                                            {ev.evidence_id}
                                          </button>
                                          <span className="text-ink-muted">
                                            {EVIDENCE_KIND_LABELS[ev.kind] || ev.kind} · 置信度
                                            {ev.confidence === 'high'
                                              ? '高'
                                              : ev.confidence === 'medium'
                                                ? '中'
                                                : '低'}
                                          </span>
                                        </div>

                                        {parsed ? (
                                          <button
                                            type="button"
                                            onClick={() => onOpenSource(parsed)}
                                            className="inline-flex items-center gap-1 font-mono text-brand hover:underline"
                                          >
                                            <span>{ev.locator}</span>
                                            <ArrowUpRight className="h-3 w-3" />
                                          </button>
                                        ) : (
                                          <span className="font-mono text-ink-muted">
                                            {ev.locator}
                                          </span>
                                        )}
                                      </div>

                                      {ev.excerpt_or_observation && (
                                        <p className="mt-1 leading-relaxed text-ink-secondary">
                                          {ev.excerpt_or_observation}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : selectedIssue.evidence_ids.length > 0 ? (
                            <div className="mt-3 flex flex-wrap gap-3">
                              {selectedIssue.evidence_ids.map((eid) => (
                                <button
                                  key={eid}
                                  type="button"
                                  onClick={() => openSingleDrawer('evidence', eid)}
                                  className="font-mono text-xs text-brand hover:underline"
                                >
                                  {eid}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="mt-2 text-xs text-ink-muted">未绑定独立证据条目。</p>
                          )}
                        </div>
                      </motion.article>
                    </AnimatePresence>
                  );
                })()}
              </div>
            </div>
          ) : (
            <div className="px-5 py-14 text-center text-xs text-ink-muted">
              当前过滤条件下无问题记录。
            </div>
          )
        ) : (
          <div className="px-5 py-14 text-center text-xs text-ink-muted">
            尚未提交 05_review.json。
          </div>
        )}
      </section>

      {/* 3. 级别与确定度判定标准抽屉（彻底讲清 P0–P3 与确定程度的区别） */}
      <SlideOverDrawer
        open={criteriaDrawerOpen}
        onClose={() => setCriteriaDrawerOpen(false)}
        ariaLabel="影响级别与确定程度判定标准"
        widthClassName="w-full max-w-lg"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">判定标准说明</h3>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              严格拆开“影响有多大”与“证据有多扎实”，避免误判风险
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCriteriaDrawerOpen(false)}
            aria-label="关闭判定标准抽屉"
            className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary hover:bg-surface-hover"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 divide-y divide-line overflow-y-auto text-xs">
          <section className="space-y-3 px-6 py-5">
            <h4 className="font-semibold text-ink">一、影响级别（回答“对使用有什么影响？”）</h4>
            <div className="divide-y divide-line-subtle">
              {SEVERITY_CODES.map((code) => {
                const m = SEVERITY_META[code];
                return (
                  <div key={code} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={`font-semibold ${m.toneClass}`}>
                        {m.label}
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-faint">
                          原 {m.code}
                        </span>
                      </span>
                    </div>
                    <p className="mt-1 text-ink-secondary">{m.criteria}</p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">影响：{m.impact}</p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-3 px-6 py-5">
            <h4 className="font-semibold text-ink">二、确定程度（回答“证据有多扎实？”）</h4>
            <div className="divide-y divide-line-subtle">
              {Object.entries(CONCLUSION_LABELS).map(([key, label]) => (
                <div key={key} className="py-2.5 first:pt-1 last:pb-0">
                  <div className="font-medium text-ink">{label}</div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{CONCLUSION_DESC[key]}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2 px-6 py-5">
            <h4 className="font-semibold text-ink">三、为什么停用 “21 / 25 总分” 与等权雷达图？</h4>
            <p className="leading-relaxed text-ink-secondary">
              不同类型的 Skill 审查重心完全不同（如知识规范型重触发与上下文，外部工具型重安全边界）。等权相加既会误导比较，也会把“未验证 / 不适用”错误惩罚成 0 分。当前改为按 Profile 权重排序，并用独立状态直观展示。
            </p>
          </section>
        </div>
      </SlideOverDrawer>

      {/* 4. 覆盖范围与形态专项检查抽屉 */}
      <SlideOverDrawer
        open={scopeDrawerOpen}
        onClose={() => setScopeDrawerOpen(false)}
        ariaLabel="审查覆盖范围与形态专项检查"
        widthClassName="w-full max-w-lg"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">覆盖范围与形态专项检查</h3>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              审计视角、未覆盖边界与形态契约校验明细
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScopeDrawerOpen(false)}
            aria-label="关闭覆盖范围抽屉"
            className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary hover:bg-surface-hover"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 divide-y divide-line overflow-y-auto text-xs">
          {review && (
            <section className="space-y-4 px-6 py-5">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <Compass className="h-3.5 w-3.5 text-brand" />
                <span>审查覆盖与局限</span>
              </div>

              <div>
                <div className="text-[11px] font-medium text-ink-muted">评估视角</div>
                <p className="mt-1 leading-relaxed text-ink-secondary">
                  {review.perspectives_used.map((p) => DIMENSION_LABELS[p] || p).join(' · ')}
                </p>
              </div>

              <div>
                <div className="text-[11px] font-medium text-ink-muted">覆盖局限说明</div>
                <p className="mt-1 leading-relaxed text-ink-secondary">
                  {review.coverage?.limitations || '无'}
                </p>
              </div>

              <div>
                <div className="text-[11px] font-medium text-ink-muted">
                  已审核心文件 ({review.coverage?.files_reviewed?.length ?? 0})
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px]">
                  {(review.coverage?.files_reviewed || []).map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => onOpenSource({ path: fp })}
                      className="text-brand hover:underline"
                    >
                      {fp}
                    </button>
                  ))}
                </div>
              </div>

              {review.coverage?.not_reviewed && review.coverage.not_reviewed.length > 0 && (
                <div>
                  <div className="text-[11px] font-medium text-ink-muted">未逐行精审范围</div>
                  <p className="mt-1 leading-relaxed text-ink-secondary">
                    {review.coverage.not_reviewed.join('；')}
                  </p>
                </div>
              )}
            </section>
          )}

          {profileChecks.length > 0 && (
            <section className="px-6 py-5">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <ClipboardCheck className="h-3.5 w-3.5 text-brand" />
                <span className="tabular-nums">形态专项检查 ({profileChecks.length})</span>
              </div>

              <div className="mt-3 divide-y divide-line-subtle">
                {profileChecks.map((pc) => (
                  <div key={pc.check_id} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-ink">{pc.check_id}</span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium ${statusTone(
                          pc.status,
                        )}`}
                      >
                        {pc.status === 'pass' && <CheckCircle2 className="h-3 w-3" />}
                        <span>{STATUS_LABELS[pc.status] || pc.status}</span>
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-ink-secondary">{pc.rationale}</p>
                    {pc.evidence_ids.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-2 font-mono text-[11px]">
                        {pc.evidence_ids.map((eid) => (
                          <button
                            key={eid}
                            type="button"
                            onClick={() => openSingleDrawer('evidence', eid)}
                            className="text-brand hover:underline"
                          >
                            {eid}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </SlideOverDrawer>

      {/* 5. 全量证据溯源台账抽屉 */}
      <SlideOverDrawer
        open={evidenceDrawerOpen}
        onClose={() => setEvidenceDrawerOpen(false)}
        ariaLabel="证据溯源台账"
        widthClassName="w-full max-w-xl"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              证据溯源台账 ({totalEvidenceCount})
            </h3>
            {selectedEvidenceId && (
              <button
                type="button"
                onClick={() => onSelectEvidence(null)}
                className="mt-0.5 text-[11px] font-medium text-brand hover:underline"
              >
                已锁定 {selectedEvidenceId} · 点击取消锁定
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setEvidenceDrawerOpen(false)}
            aria-label="关闭证据台账"
            className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary hover:bg-surface-hover"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-2.5 border-b border-line px-6 py-3.5">
          <div className="flex flex-wrap gap-0.5 rounded-control bg-surface-subtle p-1">
            {KINDS.map((k) => {
              const active = kindFilter === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`whitespace-nowrap rounded-inner px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-surface-solid text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {k === 'all' ? '全部' : EVIDENCE_KIND_LABELS[k] || k}
                </button>
              );
            })}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-ink-faint" />
            <input
              type="search"
              value={evidenceSearch}
              onChange={(e) => setEvidenceSearch(e.target.value)}
              placeholder="过滤证据 ID、路径或摘录..."
              className="w-full rounded-control border border-line bg-surface-subtle py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface-solid focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-line-subtle overflow-y-auto">
          {filteredEvidence.length ? (
            filteredEvidence.map((ev) => {
              const parsed = parseSourceLocator(ev.locator);
              const isPinned = selectedEvidenceId === ev.evidence_id;
              return (
                <div
                  key={ev.evidence_id}
                  className={`px-6 py-3.5 text-xs ${isPinned ? 'bg-brand-soft' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-ink">
                      {ev.evidence_id}
                      {isPinned && (
                        <span className="ml-1.5 font-sans text-[10px] font-medium text-brand">
                          已锁定
                        </span>
                      )}
                    </span>
                    {parsed ? (
                      <button
                        type="button"
                        onClick={() => onOpenSource(parsed)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-brand hover:underline"
                      >
                        <span>{ev.locator}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="font-mono text-[11px] text-ink-muted">{ev.locator}</span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-ink-muted">
                    {EVIDENCE_KIND_LABELS[ev.kind] || ev.kind} · 置信度{' '}
                    {ev.confidence === 'high' ? '高' : ev.confidence === 'medium' ? '中' : '低'} ·{' '}
                    {formatShortTime(ev.collected_at)}
                  </div>
                  {ev.excerpt_or_observation && (
                    <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-ink-secondary">
                      {ev.excerpt_or_observation}
                    </p>
                  )}
                </div>
              );
            })
          ) : (
            <div className="px-6 py-10 text-center text-xs text-ink-muted">暂无匹配证据记录。</div>
          )}
        </div>
      </SlideOverDrawer>
    </div>
  );
}
