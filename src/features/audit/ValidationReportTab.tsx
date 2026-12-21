import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, FileText } from 'lucide-react';
import { SafeMarkdown } from '@/src/components/common/SafeMarkdown';
import {
  CASE_TYPE_LABELS,
  RUNTIME_STATUS_LABELS,
  TRIGGER_ASSESSMENT_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI, VIEW_TRANSITION } from '@/src/constants/motion';
import { generateProjectReport } from '@/src/lib/api';
import type { EvaluationArtifact, RunFileRecord, VerifyArtifact } from '@/src/types';

interface ValidationReportTabProps {
  projectId: string;
  skillName: string;
  evaluation: EvaluationArtifact | null;
  verify: VerifyArtifact | null;
  patch: string | null;
  runs: RunFileRecord[];
  report: string | null;
  onReportGenerated: () => void;
  onSelectEvidence: (evidenceId: string) => void;
  controlledSubView?: 'validation' | 'report';
  hideSubViewTabs?: boolean;
}

type EvalPanel = 'triggers' | 'benchmark' | 'runtime';

export function ValidationReportTab({
  projectId,
  skillName,
  evaluation,
  verify,
  patch,
  runs,
  report,
  onReportGenerated,
  onSelectEvidence,
  controlledSubView,
  hideSubViewTabs = false,
}: ValidationReportTabProps) {
  const [internalSubView, setInternalSubView] = useState<'validation' | 'report'>(
    controlledSubView || (evaluation ? 'validation' : 'report'),
  );
  const [evalPanel, setEvalPanel] = useState<EvalPanel>('triggers');

  useEffect(() => {
    if (controlledSubView) {
      setInternalSubView(controlledSubView);
    }
  }, [controlledSubView]);

  const subView = controlledSubView || internalSubView;
  const setSubView = setInternalSubView;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (draft: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await generateProjectReport(projectId, draft);
      onReportGenerated();
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成报告失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!report) return;
    const blob = new Blob([report], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${skillName || projectId}_FINAL_REPORT.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const benchmarks = evaluation?.task_benchmarks;
  const runtimeEval = evaluation?.runtime_validation;
  const ecosystem = evaluation?.ecosystem;
  const triggerTests = evaluation?.trigger_tests || [];
  const triggerMatched = triggerTests.filter((t) => t.actual_assessment === 'matched').length;
  const benchmarkCases = benchmarks?.cases || [];
  const avgBaselineTurns = benchmarkCases.length
    ? (benchmarkCases.reduce((s, c) => s + c.baseline.turns, 0) / benchmarkCases.length).toFixed(1)
    : null;
  const avgTargetTurns = benchmarkCases.length
    ? (benchmarkCases.reduce((s, c) => s + c.target.turns, 0) / benchmarkCases.length).toFixed(1)
    : null;

  return (
    <div className="space-y-5 pb-6">
      {(!hideSubViewTabs || subView === 'report') && (
        <div
          className={`flex flex-wrap items-center gap-3 ${
            hideSubViewTabs ? 'justify-end' : 'justify-between'
          }`}
        >
          {!hideSubViewTabs && (
            <div className="inline-flex gap-0.5 rounded-control bg-surface-subtle p-1">
              {(
                [
                  ['validation', '实测与对照'],
                  ['report', '完整报告'],
                ] as const
              ).map(([id, label]) => {
                const active = subView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSubView(id)}
                    className={`relative whitespace-nowrap rounded-inner px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="valSubviewPill"
                        transition={SPRING_UI}
                        className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {subView === 'report' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleGenerate(true)}
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>生成草稿</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleGenerate(false)}
                className="ds-btn-primary inline-flex h-8 items-center whitespace-nowrap rounded-control px-3.5 text-xs font-medium disabled:opacity-50"
              >
                生成正式报告
              </button>
              {report && (
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>导出 .md</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <AnimatePresence mode="wait">
        {subView === 'report' ? (
          <motion.div key="report" {...VIEW_TRANSITION} className="space-y-4">
            {error && (
              <div className="rounded-panel border border-err/30 bg-err-soft px-5 py-3 text-xs text-err">
                {error}
              </div>
            )}
            {report ? (
              <article className="ds-panel px-6 py-8 sm:px-10 sm:py-10">
                <SafeMarkdown markdown={report} />
              </article>
            ) : (
              <div className="ds-panel border-dashed p-10 text-center text-sm text-ink-muted">
                工作区尚未生成 <code className="font-mono">FINAL_REPORT.md</code>
                。可点击上方“生成草稿”或“生成正式报告”。
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div key="validation" {...VIEW_TRANSITION} className="space-y-5">
            {evaluation ? (
              <section className="ds-panel grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-ink-muted">真实运行验证</div>
                  <div className="mt-1 text-lg font-bold tracking-tight text-ink">
                    {runtimeEval
                      ? RUNTIME_STATUS_LABELS[runtimeEval.verification_status] ||
                        runtimeEval.verification_status
                      : '未评估'}
                  </div>
                  <div className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                    {runtimeEval?.cases?.length ?? 0} 项实测 · {runs.length} 份日志
                  </div>
                </div>
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-ink-muted">触发路由精度</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-ink">
                    {triggerTests.length ? `${triggerMatched}/${triggerTests.length}` : '—'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    {triggerTests.length && triggerMatched === triggerTests.length
                      ? '正负边界全部命中'
                      : '查看下方路由明细'}
                  </div>
                </div>
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-ink-muted">平均轮次对照</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-ink">
                    {avgBaselineTurns && avgTargetTurns
                      ? `${avgBaselineTurns} → ${avgTargetTurns}`
                      : '—'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    {benchmarks?.evaluation_mode === 'executed' ? '真实执行对照' : '模拟推理估算'}
                  </div>
                </div>
              </section>
            ) : (
              <div className="ds-panel border-dashed p-10 text-center text-sm text-ink-muted">
                尚未提交 <code className="font-mono">06_evaluation.json</code>。
              </div>
            )}

            {evaluation && (
              <section className="ds-panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
                  <div className="inline-flex gap-0.5 rounded-control bg-surface-subtle p-0.5">
                    {(
                      [
                        ['triggers', `触发用例 (${triggerTests.length})`],
                        ['benchmark', `基线对照 (${benchmarkCases.length})`],
                        ['runtime', `实测与变更 (${runtimeEval?.cases?.length ?? 0})`],
                      ] as const
                    ).map(([id, label]) => {
                      const active = evalPanel === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setEvalPanel(id)}
                          className={`relative whitespace-nowrap rounded-inner px-3 py-1 text-xs font-medium transition-colors ${
                            active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="evalPanelPill"
                              transition={SPRING_UI}
                              className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {evalPanel === 'benchmark' && benchmarks && (
                    <span className="text-[11px] text-ink-muted">
                      {benchmarks.evaluation_mode === 'executed'
                        ? '真实执行数据'
                        : '模拟推理对照（非真实运行）'}
                    </span>
                  )}
                </div>

                <AnimatePresence mode="wait">
                  {evalPanel === 'triggers' && (
                    <motion.div key="eval-triggers" {...VIEW_TRANSITION}>
                      {triggerTests.length ? (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-line text-[11px] text-ink-muted">
                                <th className="px-5 py-2.5 font-medium">用例</th>
                                <th className="px-3 py-2.5 font-medium">测试 Prompt</th>
                                <th className="px-3 py-2.5 font-medium">期望</th>
                                <th className="px-3 py-2.5 font-medium">结论</th>
                                <th className="px-5 py-2.5 text-right font-medium">证据</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line-subtle">
                              {triggerTests.map((tc) => (
                                <tr
                                  key={tc.case_id}
                                  className="transition-colors hover:bg-surface-hover/55"
                                >
                                  <td className="whitespace-nowrap px-5 py-3 font-mono text-[11px] text-ink-muted">
                                    {tc.case_id}
                                  </td>
                                  <td className="px-3 py-3 text-ink">
                                    <div>{tc.prompt}</div>
                                    {tc.rationale && (
                                      <div className="mt-0.5 text-[11px] text-ink-muted">
                                        {tc.rationale}
                                      </div>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-3 text-ink-secondary">
                                    {tc.expected_trigger ? '应触发' : '不触发'}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-3 font-medium">
                                    <span
                                      className={
                                        tc.actual_assessment === 'matched'
                                          ? 'text-ok'
                                          : tc.actual_assessment === 'unverified'
                                            ? 'text-ink-muted'
                                            : 'text-err'
                                      }
                                    >
                                      {TRIGGER_ASSESSMENT_LABELS[tc.actual_assessment] ||
                                        tc.actual_assessment}
                                    </span>
                                  </td>
                                  <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-[11px]">
                                    {tc.evidence_ids.map((eid) => (
                                      <button
                                        key={eid}
                                        type="button"
                                        onClick={() => onSelectEvidence(eid)}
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
                      ) : (
                        <div className="px-5 py-10 text-center text-xs text-ink-muted">
                          暂无触发路由用例。
                        </div>
                      )}
                    </motion.div>
                  )}

                  {evalPanel === 'benchmark' && (
                    <motion.div key="eval-benchmark" {...VIEW_TRANSITION}>
                      {benchmarkCases.length ? (
                        <div className="divide-y divide-line-subtle">
                          {benchmarkCases.map((c, idx) => {
                            const maxTok = Math.max(1, c.baseline.est_tokens, c.target.est_tokens);
                            return (
                              <div key={c.case_id} className="px-6 py-5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="font-semibold text-ink">
                                    <span className="mr-2 font-normal text-ink-muted">
                                      {CASE_TYPE_LABELS[c.case_type] || c.case_type}
                                    </span>
                                    {c.prompt}
                                  </div>
                                  <div className="flex gap-2 font-mono text-[11px]">
                                    {c.evidence_ids.map((eid) => (
                                      <button
                                        key={eid}
                                        type="button"
                                        onClick={() => onSelectEvidence(eid)}
                                        className="text-brand hover:underline"
                                      >
                                        {eid}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <div className="mt-3.5 grid gap-4 sm:grid-cols-2">
                                  <div>
                                    <div className="flex justify-between text-ink-secondary">
                                      <span>裸模型基线</span>
                                      <span className="font-mono tabular-nums">
                                        {c.baseline.turns} 轮 · ~{c.baseline.est_tokens}t
                                      </span>
                                    </div>
                                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                                      <motion.div
                                        initial={{ scaleX: 0 }}
                                        animate={{ scaleX: 1 }}
                                        transition={{
                                          duration: 0.45,
                                          delay: idx * 0.05,
                                          ease: EASE_OUT_EXPO,
                                        }}
                                        style={{
                                          width: `${Math.round((c.baseline.est_tokens / maxTok) * 100)}%`,
                                          transformOrigin: 'left',
                                        }}
                                        className="h-full rounded-full bg-ink-faint"
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <div className="flex justify-between text-ink-secondary">
                                      <span>启用本 Skill</span>
                                      <span className="font-mono tabular-nums">
                                        {c.target.turns} 轮 · ~{c.target.est_tokens}t
                                      </span>
                                    </div>
                                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                                      <motion.div
                                        initial={{ scaleX: 0 }}
                                        animate={{ scaleX: 1 }}
                                        transition={{
                                          duration: 0.45,
                                          delay: 0.06 + idx * 0.05,
                                          ease: EASE_OUT_EXPO,
                                        }}
                                        style={{
                                          width: `${Math.round((c.target.est_tokens / maxTok) * 100)}%`,
                                          transformOrigin: 'left',
                                        }}
                                        className="h-full rounded-full bg-brand"
                                      />
                                    </div>
                                  </div>
                                </div>
                                <p className="mt-3 leading-relaxed text-ink-secondary">
                                  {c.delta_analysis}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="px-5 py-10 text-center text-xs text-ink-muted">
                          暂无基线对照用例。
                        </div>
                      )}
                    </motion.div>
                  )}

                  {evalPanel === 'runtime' && (
                    <motion.div
                      key="eval-runtime"
                      {...VIEW_TRANSITION}
                      className="divide-y divide-line-subtle text-xs"
                    >
                      <div className="px-6 py-5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-semibold text-ink">CLI 实测记录</h3>
                          {runtimeEval && (
                            <span className="text-[11px] font-medium text-ok">
                              {RUNTIME_STATUS_LABELS[runtimeEval.verification_status] ||
                                runtimeEval.verification_status}
                            </span>
                          )}
                        </div>
                        {runtimeEval?.environment && (
                          <div className="mt-1 text-[11px] text-ink-muted">
                            运行环境：{runtimeEval.environment}
                          </div>
                        )}
                        {runtimeEval?.cases?.length ? (
                          <div className="mt-3 divide-y divide-line-subtle">
                            {runtimeEval.cases.map((c) => (
                              <div key={c.case_id} className="py-3 first:pt-1 last:pb-0">
                                <div className="font-semibold text-ink">
                                  {c.case_id} · {c.prompt}
                                </div>
                                <div className="mt-1 font-mono text-[11px] text-ink-muted">
                                  $ {c.command}
                                </div>
                                <div className="mt-1 leading-relaxed text-ink-secondary">
                                  {c.result}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-2 text-ink-muted">当前无真实运行轨迹用例。</p>
                        )}

                        {runs.length > 0 && (
                          <div className="mt-4 space-y-2 border-t border-line-subtle pt-3">
                            {runs.map((r) => (
                              <details key={r.path}>
                                <summary className="cursor-pointer font-mono text-[11px] text-ink-secondary hover:text-ink">
                                  原始日志：{r.path}
                                </summary>
                                <pre className="mt-2 max-h-56 overflow-auto rounded-control border border-line bg-code-bg p-3 font-mono text-[11px] text-ink-secondary">
                                  {r.preview}
                                </pre>
                              </details>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid gap-6 px-6 py-5 lg:grid-cols-2">
                        <div>
                          <h3 className="font-semibold text-ink">生态冲突检查</h3>
                          {ecosystem ? (
                            <div className="mt-2 space-y-2">
                              <div className="text-[11px] text-ink-muted">
                                对比项目：{ecosystem.compared_projects.join('、') || '无'}
                              </div>
                              {ecosystem.conflicts.length ? (
                                ecosystem.conflicts.map((conf, idx) => (
                                  <div key={idx} className="border-t border-line-subtle pt-2">
                                    <div className="font-semibold text-ink">
                                      [{conf.severity}] {conf.conflict_type} · {conf.target_project}
                                    </div>
                                    <p className="mt-0.5 text-ink-secondary">{conf.description}</p>
                                  </div>
                                ))
                              ) : (
                                <p className="text-ok">未发现显著触发词或职责冲突。</p>
                              )}
                            </div>
                          ) : (
                            <p className="mt-2 text-ink-muted">暂无生态冲突数据。</p>
                          )}
                        </div>

                        <div className="lg:border-l lg:border-line-subtle lg:pl-6">
                          <h3 className="font-semibold text-ink">补丁与回归对比</h3>
                          {verify ? (
                            <div className="mt-2 space-y-2.5">
                              <div className="font-mono text-[11px] tabular-nums text-ink-secondary">
                                入口{' '}
                                {(verify.entry_tokens_delta ?? 0) >= 0
                                  ? `+${verify.entry_tokens_delta ?? 0}`
                                  : verify.entry_tokens_delta}
                                t · 总计{' '}
                                {verify.token_delta >= 0
                                  ? `+${verify.token_delta}`
                                  : verify.token_delta}
                                t · 死链 {verify.dead_links_delta} · 预警{' '}
                                {verify.security_alerts_delta}
                              </div>
                              {patch && (
                                <pre className="max-h-48 overflow-auto rounded-control border border-line bg-code-bg p-3 font-mono text-[11px] text-ink-secondary">
                                  {patch}
                                </pre>
                              )}
                            </div>
                          ) : (
                            <p className="mt-2 text-ink-muted">
                              当前为只读审计阶段，尚未应用源码改动。
                            </p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
