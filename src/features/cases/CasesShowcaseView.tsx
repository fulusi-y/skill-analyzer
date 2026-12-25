import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  Copy,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { SafeMarkdown } from '@/src/components/common/SafeMarkdown';
import { EmptyStatePanel } from '@/src/components/ui/EmptyStatePanel';
import {
  CASE_TYPE_LABELS,
  EVAL_MODE_LABELS,
  RUNTIME_STATUS_LABELS,
  TESTABILITY_LABELS,
  TRIGGER_ASSESSMENT_LABELS,
  VALUE_GAIN_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import type { ProjectPayload } from '@/src/types';

interface CasesShowcaseViewProps {
  project: ProjectPayload;
  workspaceDisplay: string;
  onInspectEvidence: (evidenceId: string) => void;
  onRefreshWorkspace: () => void;
}

export function CasesShowcaseView({
  project,
  workspaceDisplay,
  onInspectEvidence,
  onRefreshWorkspace,
}: CasesShowcaseViewProps) {
  const [copiedPrompt, setCopiedPrompt] = useState<'bench' | 'new' | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedFullIds, setExpandedFullIds] = useState<Record<string, boolean>>({});

  const skillName = project.state.skill_name;
  const projectId = project.state.project_id;
  const ev = project.artifacts.evaluation;
  const benchmarks = ev?.task_benchmarks;
  const evalMode = benchmarks?.evaluation_mode || 'simulated';
  const benchmarkCases = benchmarks?.cases || [];
  const triggerTests = ev?.trigger_tests || [];
  const triggerMatched = triggerTests.filter((t) => t.actual_assessment === 'matched').length;
  const runtimeEval = ev?.runtime_validation;
  const runtimeCases = runtimeEval?.cases || [];
  const runs = project.runs || [];
  const ecosystem = ev?.ecosystem;
  const testability = ev?.testability;

  const isPartialExecuted = evalMode === 'partial_executed';
  const isFullExecuted = evalMode === 'executed';
  const hasRealRuntime =
    isFullExecuted ||
    isPartialExecuted ||
    runtimeEval?.verification_status === 'runtime_verified' ||
    runtimeCases.length > 0;

  const runMap = useMemo(() => {
    const map = new Map<string, { path: string; preview: string }>();
    for (const r of runs) {
      map.set(r.path, r);
      const base = r.path.split('/').pop();
      if (base) map.set(base, r);
    }
    return map;
  }, [runs]);

  const localBenchCommand = `请使用本地 skill-analyzer 对项目 "${projectId}"（Skill：${skillName}）执行同题真实对照测试：若下游涉及第三方平台或授权（如生图、部署、外部 API），请预留该调用步骤，只把前置的提示词/方案生成流程真实跑通。将「不用 Skill」与「挂载 Skill」的完整生成产出写入 task_benchmarks.cases[].baseline.full_output 与 target.full_output，先用 cli.py record-run "${projectId}" --name case1-target --file <输出文件> 保存实测记录并自动登记 kind=runtime 证据，再将 evaluation_mode 标记为 partial_executed（或全链路跑通标为 executed），注明 testability（tier / tested_scope / external_blockers / manual_checklist）与 run_record，最后通过 cli.py commit 提交到 ${workspaceDisplay}/projects/${projectId}/artifacts/06_evaluation.json。`;

  const localNewSkillCommand = `请使用本地 skill-analyzer 分析 <Skill 本地路径或 GitHub 地址>，优先跑通不依赖第三方授权的提示词与核心流程对照并预留外部调用步骤，结果同步到 ${workspaceDisplay}/ 目录。`;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyPrompt = async (kind: 'bench' | 'new', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(kind);
      setTimeout(() => setCopiedPrompt(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const toggleFullOutput = (caseId: string) => {
    setExpandedFullIds((prev) => ({ ...prev, [caseId]: !prev[caseId] }));
  };

  if (!ev && runs.length === 0) {
    return (
      <div className="space-y-8 pb-10">
        <EmptyStatePanel
          title="尚未同步效果对照档案"
          description={`本页面展示本地 Agent 同步到 ${workspaceDisplay} 的分析结果。若该 Skill 下游需要第三方平台，只需先跑通前置提示词/方案流程并同步回来，外部调用步骤可预留。`}
          className="py-14"
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => handleCopyPrompt('bench', localBenchCommand)}
                className="ds-btn-primary inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control px-4 text-xs font-medium"
              >
                {copiedPrompt === 'bench' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>已复制本地实测指令</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>复制本地实测指令</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onRefreshWorkspace}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-line-strong bg-surface px-4 text-xs font-medium text-ink-secondary transition-colors hover:border-ink hover:text-ink"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>刷新档案</span>
              </button>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-14 pb-10">
      {/* 1. Honest Overview Header & Testability Status Ledger */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: EASE_OUT_EXPO }}
        className="space-y-7 border-b border-line pb-10"
      >
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-3xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium">
              <span className={hasRealRuntime ? 'text-ok' : 'text-warn'}>
                {EVAL_MODE_LABELS[evalMode] || evalMode}
              </span>
              {testability?.tier && (
                <>
                  <span aria-hidden="true" className="text-ink-faint">
                    ·
                  </span>
                  <span className="text-ink-secondary">
                    {TESTABILITY_LABELS[testability.tier] || testability.tier}
                  </span>
                </>
              )}
              {runtimeEval?.verification_status && (
                <>
                  <span aria-hidden="true" className="text-ink-faint">
                    ·
                  </span>
                  <span className="text-ink-muted">
                    运行验证：
                    {RUNTIME_STATUS_LABELS[runtimeEval.verification_status] ||
                      runtimeEval.verification_status}
                  </span>
                </>
              )}
              {ev?.value_gain && (
                <>
                  <span aria-hidden="true" className="text-ink-faint">
                    ·
                  </span>
                  <span
                    className={
                      ev.value_gain === 'regression'
                        ? 'text-err'
                        : ev.value_gain === 'significant_gain' || ev.value_gain === 'modest_gain'
                          ? 'text-ok'
                          : 'text-ink-secondary'
                    }
                  >
                    增效：{VALUE_GAIN_LABELS[ev.value_gain] || ev.value_gain}
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display text-[clamp(1.25rem,2.1vw,1.65rem)] leading-[1.35] font-semibold tracking-[-0.02em] text-ink">
              同题对照：不用它 vs 挂载它，究竟解决了什么问题
            </h2>
            {ev?.overall_verdict && (
              <p className="text-[13px] leading-[1.8] text-ink-secondary">{ev.overall_verdict}</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleCopyPrompt('bench', localBenchCommand)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-line-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:border-ink"
          >
            {copiedPrompt === 'bench' ? (
              <>
                <Check className="h-3.5 w-3.5 text-ok" />
                <span>已复制指令</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-ink-muted" />
                <span>复制本地实测指令</span>
              </>
            )}
          </button>
        </div>

        {/* Crisp Open Hairline Summary Ledger */}
        <dl className="grid grid-cols-2 gap-x-8 gap-y-5 border-t border-line-subtle pt-6 sm:grid-cols-4">
          <div>
            <dt className="text-[11px] text-ink-faint">对照用例</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">
              {benchmarkCases.length} 组
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-faint">对照深度</dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              {isFullExecuted
                ? '端到端真实执行'
                : isPartialExecuted
                  ? '提示词层已实测'
                  : '静态推演估算'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-faint">触发边界命中</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">
              {triggerTests.length ? `${triggerMatched}/${triggerTests.length}` : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-faint">同步运行日志</dt>
            <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-ink">
              {runtimeCases.length + runs.length} 份
            </dd>
          </div>
        </dl>

        {/* Honest 3-Tier Testability Scope & Reserved Third-Party Steps */}
        {testability && (
          <div className="grid gap-6 border-t border-line-subtle pt-6 text-xs lg:grid-cols-12">
            <div className="space-y-1.5 lg:col-span-5">
              <div className="text-[11px] font-medium text-ink-faint">本次实际验证范围</div>
              <p className="leading-relaxed text-ink-secondary">{testability.tested_scope}</p>
            </div>
            {(testability.external_blockers?.length ?? 0) > 0 && (
              <div className="space-y-1.5 border-t border-line-subtle pt-4 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
                <div className="text-[11px] font-medium text-warn">预留的第三方平台步骤</div>
                <ul className="space-y-1 leading-relaxed text-ink-secondary">
                  {testability.external_blockers!.map((b, i) => (
                    <li key={i}>· {b}</li>
                  ))}
                </ul>
              </div>
            )}
            {(testability.manual_checklist?.length ?? 0) > 0 && (
              <div className="space-y-1.5 border-t border-line-subtle pt-4 lg:col-span-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
                <div className="text-[11px] font-medium text-ink-faint">接通授权后的验货清单</div>
                <ul className="space-y-1 leading-relaxed text-ink-muted">
                  {testability.manual_checklist!.map((m, i) => (
                    <li key={i}>· {m}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </motion.section>

      {/* 2. Side-by-Side Case Comparison Spreads */}
      {benchmarkCases.length > 0 && (
        <section className="space-y-10">
          <div>
            <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
              典型 Case 对照
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              {isFullExecuted
                ? '以下数据由本地 Agent 端到端真实执行并同步回工作区。'
                : isPartialExecuted
                  ? '以下提示词/方案产出由本地 Agent 真实生成并同步，涉及外部平台的调用已预留标注。'
                  : '以下为基于源码规则的推演对照，非真实模型运行输出；如需跑通提示词层真实产出，可复制上方指令交给本地 Agent。'}
            </p>
          </div>

          <div className="divide-y divide-line">
            {benchmarkCases.map((c, idx) => {
              const hasFullOutput = Boolean(c.baseline.full_output || c.target.full_output);
              const fullExpanded = Boolean(expandedFullIds[c.case_id] ?? hasFullOutput);
              const linkedRun = c.run_record ? runMap.get(c.run_record) : undefined;

              return (
                <motion.article
                  key={c.case_id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.04, ease: EASE_OUT_EXPO }}
                  className="space-y-6 py-9 first:pt-2"
                >
                  {/* Case Header & Prompt Pull Quote */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 max-w-3xl space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-ink-faint">
                        <span className="font-semibold text-brand">
                          CASE {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">/</span>
                        <span className="font-sans text-ink-muted">
                          {CASE_TYPE_LABELS[c.case_type] || c.case_type}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{c.case_id}</span>
                      </div>
                      <blockquote className="font-serif-accent text-[18px] leading-[1.6] text-ink">
                        “{c.prompt}”
                      </blockquote>
                    </div>

                    <button
                      type="button"
                      onClick={() => copyText(`prompt-${c.case_id}`, c.prompt)}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-[11px] text-ink-secondary transition-colors hover:border-ink hover:text-ink"
                    >
                      {copiedKey === `prompt-${c.case_id}` ? (
                        <>
                          <Check className="h-3 w-3 text-ok" />
                          <span>已复制提问</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>复制提问去试</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Open 2-Column Comparison Split */}
                  <div className="grid gap-8 border-t border-line-subtle pt-6 lg:grid-cols-2 lg:gap-0">
                    {/* Baseline Column */}
                    <div className="min-w-0 space-y-4 lg:pr-9">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[10px] text-ink-faint">A</span>
                          <h4 className="text-[13px] font-semibold text-ink-secondary">
                            不用 Skill（裸跑基线）
                          </h4>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-ink-faint">
                          {c.baseline.turns} 轮 · ≈{c.baseline.est_tokens} tok · 工具{' '}
                          {c.baseline.tool_calls} 次
                        </span>
                      </div>

                      <div className="space-y-3 text-[13px] leading-[1.75]">
                        <div>
                          <div className="text-[11px] text-ink-faint">执行过程</div>
                          <p className="mt-1 text-ink-secondary">{c.baseline.trajectory_summary}</p>
                        </div>
                        <div>
                          <div className="text-[11px] text-ink-faint">产出摘要</div>
                          <p className="mt-1 text-ink-secondary">{c.baseline.output_snippet}</p>
                        </div>
                      </div>
                    </div>

                    {/* With-Skill Column */}
                    <div className="min-w-0 space-y-4 border-t border-line-subtle pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-9">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-[10px] text-brand">B</span>
                          <h4 className="text-[13px] font-semibold text-ink">
                            挂载当前 Skill（{skillName}）
                          </h4>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-ink-faint">
                          {c.target.turns} 轮 · ≈{c.target.est_tokens} tok · 工具{' '}
                          {c.target.tool_calls} 次
                        </span>
                      </div>

                      <div className="space-y-3 text-[13px] leading-[1.75]">
                        <div>
                          <div className="text-[11px] text-ink-faint">执行过程</div>
                          <p className="mt-1 text-ink">{c.target.trajectory_summary}</p>
                        </div>
                        <div>
                          <div className="text-[11px] text-ink-faint">产出摘要</div>
                          <p className="mt-1 text-ink">{c.target.output_snippet}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Full Generated Prompt / Output Comparison (when synced) */}
                  {hasFullOutput && (
                    <div className="border-t border-line-subtle pt-4">
                      <button
                        type="button"
                        onClick={() => toggleFullOutput(c.case_id)}
                        className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
                      >
                        <span>查看完整生成提示词 / 产出对照</span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform duration-200 ${
                            fullExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {fullExpanded && (
                        <div className="mt-4 grid gap-8 lg:grid-cols-2 lg:gap-0">
                          <div className="min-w-0 lg:pr-9">
                            <div className="mb-2.5 flex items-center justify-between text-[11px] text-ink-muted">
                              <span>裸跑完整产出</span>
                              {c.baseline.full_output && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(`full-a-${c.case_id}`, c.baseline.full_output!)
                                  }
                                  className="inline-flex items-center gap-1 hover:text-ink"
                                >
                                  {copiedKey === `full-a-${c.case_id}` ? (
                                    <>
                                      <Check className="h-3 w-3 text-ok" />
                                      <span>已复制</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>复制</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                            <div className="max-h-[28rem] overflow-y-auto border-t border-line-subtle pt-4 pr-1">
                              {c.baseline.full_output ? (
                                <SafeMarkdown markdown={c.baseline.full_output} />
                              ) : (
                                <p className="text-xs text-ink-faint">（未附带完整裸跑产出）</p>
                              )}
                            </div>
                          </div>

                          <div className="min-w-0 border-t border-line-subtle pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-9">
                            <div className="mb-2.5 flex items-center justify-between text-[11px] text-ink">
                              <span className="font-medium">挂载 Skill 完整提示词 / 产出</span>
                              {c.target.full_output && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(`full-b-${c.case_id}`, c.target.full_output!)
                                  }
                                  className="inline-flex items-center gap-1 text-brand hover:opacity-80"
                                >
                                  {copiedKey === `full-b-${c.case_id}` ? (
                                    <>
                                      <Check className="h-3 w-3 text-ok" />
                                      <span>已复制</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>复制去用</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                            <div className="max-h-[28rem] overflow-y-auto border-t border-line-subtle pt-4 pr-1">
                              {c.target.full_output ? (
                                <SafeMarkdown markdown={c.target.full_output} />
                              ) : (
                                <p className="text-xs text-ink-faint">（未附带完整产出）</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Reserved External Platform Step Note */}
                  {c.external_step_note && (
                    <div className="border-t border-line-subtle pt-3 text-xs leading-relaxed text-warn">
                      <span className="mr-2 font-medium">第三方调用预留</span>
                      <span className="text-ink-secondary">{c.external_step_note}</span>
                    </div>
                  )}

                  {/* Optional Linked Run Record Preview */}
                  {linkedRun && (
                    <details className="border-t border-line-subtle pt-3 text-xs">
                      <summary className="cursor-pointer font-mono text-[11px] text-ink-muted hover:text-ink">
                        关联实测档案：{linkedRun.path}
                      </summary>
                      <div className="mt-3 max-h-72 overflow-y-auto rounded-control border border-line bg-code-bg p-4">
                        {linkedRun.path.endsWith('.md') ? (
                          <SafeMarkdown markdown={linkedRun.preview} />
                        ) : (
                          <pre className="font-mono text-[11px] leading-relaxed text-ink-secondary">
                            {linkedRun.preview}
                          </pre>
                        )}
                      </div>
                    </details>
                  )}

                  {/* Takeaway & In-Place Evidence Drawer Links */}
                  <div className="flex flex-wrap items-baseline justify-between gap-4 border-t border-line-subtle pt-4 text-xs">
                    <p className="max-w-3xl leading-relaxed text-ink-secondary">
                      <span className="mr-2 font-medium text-ink">关键变化</span>
                      {c.delta_analysis}
                    </p>
                    {c.evidence_ids?.length > 0 && (
                      <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="text-ink-faint">依据</span>
                        {c.evidence_ids.map((eid) => (
                          <button
                            key={eid}
                            type="button"
                            onClick={() => onInspectEvidence(eid)}
                            className="text-brand hover:underline"
                          >
                            {eid}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Trigger Boundary Table */}
      {triggerTests.length > 0 && (
        <section className="space-y-5 border-t border-line pt-10">
          <div>
            <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
              什么情况会触发它，什么情况不会
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              帮你看清它是否会误抢不相关的任务，或漏掉该接手的请求。点击右侧依据可在当前页直接查看详情。
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] text-ink-muted">
                  <th className="py-2.5 pr-4 font-medium">用例</th>
                  <th className="py-2.5 pr-6 font-medium">用户提问示例</th>
                  <th className="whitespace-nowrap py-2.5 pr-5 font-medium">预期</th>
                  <th className="whitespace-nowrap py-2.5 pr-5 font-medium">评估结论</th>
                  <th className="whitespace-nowrap py-2.5 text-right font-medium">依据</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {triggerTests.map((tc) => (
                  <tr key={tc.case_id} className="align-top">
                    <td className="whitespace-nowrap py-3.5 pr-4 font-mono text-[11px] text-ink-faint">
                      {tc.case_id}
                    </td>
                    <td className="py-3.5 pr-6">
                      <div className="font-medium text-ink">{tc.prompt}</div>
                      {tc.rationale && (
                        <div className="mt-1 leading-relaxed text-ink-muted">{tc.rationale}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-3.5 pr-5 text-ink-secondary">
                      {tc.expected_trigger ? '应触发' : '不触发'}
                    </td>
                    <td className="whitespace-nowrap py-3.5 pr-5 font-medium">
                      <span
                        className={
                          tc.actual_assessment === 'matched'
                            ? 'text-ok'
                            : tc.actual_assessment === 'unverified'
                              ? 'text-ink-muted'
                              : 'text-err'
                        }
                      >
                        {TRIGGER_ASSESSMENT_LABELS[tc.actual_assessment] || tc.actual_assessment}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3.5 text-right font-mono text-[11px]">
                      {tc.evidence_ids.map((eid) => (
                        <button
                          key={eid}
                          type="button"
                          onClick={() => onInspectEvidence(eid)}
                          className="ml-2 text-brand hover:underline"
                        >
                          {eid}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 4. Local Runtime Logs (Ecosystem shown only when real comparisons exist) */}
      {(() => {
        const hasEcosystem = Boolean(
          ecosystem && (ecosystem.compared_projects.length > 0 || ecosystem.conflicts.length > 0),
        );
        if (runtimeCases.length === 0 && runs.length === 0 && !hasEcosystem) return null;
        return (
          <section className="grid gap-10 border-t border-line pt-10 lg:grid-cols-12">
            <div className={hasEcosystem ? 'space-y-4 lg:col-span-7' : 'space-y-4 lg:col-span-12'}>
              <h3 className="font-display text-base font-semibold tracking-tight text-ink">
                本地实测记录与原始日志
              </h3>
              {runtimeEval?.environment && (
                <p className="text-xs text-ink-muted">运行环境：{runtimeEval.environment}</p>
              )}
              {runtimeCases.length > 0 ? (
                <div className="divide-y divide-line-subtle text-xs">
                  {runtimeCases.map((rc) => (
                    <div key={rc.case_id} className="py-3.5 first:pt-1">
                      <div className="font-semibold text-ink">
                        {rc.case_id} · {rc.prompt}
                      </div>
                      {rc.command && (
                        <div className="mt-1 font-mono text-[11px] text-ink-muted">
                          $ {rc.command}
                        </div>
                      )}
                      <p className="mt-1.5 leading-relaxed text-ink-secondary">{rc.result}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">尚未同步真实命令行或 Agent 运行用例。</p>
              )}

              {runs.length > 0 && (
                <div className="space-y-2 border-t border-line-subtle pt-4">
                  {runs.map((r) => (
                    <details key={r.path}>
                      <summary className="cursor-pointer font-mono text-[11px] text-ink-secondary hover:text-ink">
                        记录：{r.path}
                      </summary>
                      <div className="mt-2 max-h-72 overflow-auto rounded-control border border-line bg-code-bg p-4">
                        {r.path.endsWith('.md') ? (
                          <SafeMarkdown markdown={r.preview} />
                        ) : (
                          <pre className="font-mono text-[11px] text-ink-secondary">{r.preview}</pre>
                        )}
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </div>

            {hasEcosystem && ecosystem && (
              <div className="space-y-3 border-t border-line pt-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
                <h3 className="font-display text-base font-semibold tracking-tight text-ink">
                  与工作区其他 Skill 的关系
                </h3>
                <div className="space-y-3 text-xs">
                  <p className="text-ink-muted">
                    已对照：{ecosystem.compared_projects.join('、') || '暂无'}
                  </p>
                  {ecosystem.conflicts.length > 0 ? (
                    <div className="divide-y divide-line-subtle">
                      {ecosystem.conflicts.map((conf, idx) => (
                        <div key={idx} className="py-2.5 first:pt-0">
                          <div className="font-semibold text-ink">
                            [{conf.severity}] {conf.conflict_type} · {conf.target_project}
                          </div>
                          <p className="mt-1 leading-relaxed text-ink-secondary">
                            {conf.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-ok">未发现明显的触发词或职责冲突。</p>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })()}

      {/* 5. Discreet Local-Agent Closed-Loop Strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-7 text-xs">
        <div className="flex min-w-0 items-start gap-3">
          <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
          <div className="space-y-1">
            <div className="font-medium text-ink">本地 Agent ↔ 展示页闭环</div>
            <p className="text-ink-muted">
              涉及第三方平台授权的步骤可直接预留；先在本地 Agent 跑通提示词/核心产出并同步至{' '}
              <span className="font-mono">{workspaceDisplay}</span>，回来刷新即可查看和复制。
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopyPrompt('new', localNewSkillCommand)}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-xs text-ink-secondary transition-colors hover:border-ink hover:text-ink"
          >
            {copiedPrompt === 'new' ? (
              <>
                <Check className="h-3.5 w-3.5 text-ok" />
                <span>已复制分析指令</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>复制新增分析指令</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onRefreshWorkspace}
            className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-surface px-3 text-xs text-ink-secondary transition-colors hover:border-ink hover:text-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>刷新档案</span>
          </button>
        </div>
      </section>
    </div>
  );
}
