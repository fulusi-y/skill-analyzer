import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  FolderOpen,
  Globe,
  KeyRound,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { INTEGRATION_TYPE_LABELS } from '@/src/constants/labels';
import { SPRING_UI, VIEW_TRANSITION } from '@/src/constants/motion';
import { AuditEvidenceTab } from '@/src/features/audit/AuditEvidenceTab';
import { ValidationReportTab } from '@/src/features/audit/ValidationReportTab';
import {
  deriveCapabilities,
  hasRealConfigOrSecret,
  type CapabilityKey,
} from '@/src/lib/capabilities';
import type { ProjectPayload, RiskSubView, SeverityFilter, SourceTarget } from '@/src/types';

interface RiskEvalsViewProps {
  project: ProjectPayload;
  subView: RiskSubView;
  onSubViewChange: (view: RiskSubView) => void;
  selectedEvidenceId: string | null;
  initialSeverity: SeverityFilter;
  onSelectEvidence: (evidenceId: string | null) => void;
  onOpenSource: (target: SourceTarget) => void;
  onOpenCases: () => void;
}

const CAPABILITY_ICONS: Record<CapabilityKey, typeof Terminal> = {
  shell: Terminal,
  network: Globe,
  filesystem: FolderOpen,
  secrets: KeyRound,
  global_config: Settings2,
};

export function RiskEvalsView({
  project,
  subView,
  onSubViewChange,
  selectedEvidenceId,
  initialSeverity,
  onSelectEvidence,
  onOpenSource,
  onOpenCases,
}: RiskEvalsViewProps) {
  const issuesCount = project.artifacts.review?.issues?.length ?? 0;

  const capabilities = useMemo(
    () =>
      deriveCapabilities(
        project.artifacts.static,
        project.artifacts.mechanism,
        project.artifacts.system_model,
      ),
    [project.artifacts.static, project.artifacts.mechanism, project.artifacts.system_model],
  );
  const integrations = project.artifacts.system_model?.integrations || [];

  const subTabs: Array<{
    id: RiskSubView;
    label: string;
    count?: number;
    icon: typeof AlertTriangle;
  }> = [
    { id: 'issues', label: '健康与问题', count: issuesCount || undefined, icon: AlertTriangle },
    { id: 'permissions', label: '权限与依赖', icon: ShieldCheck },
    { id: 'report', label: '完整报告', icon: FileText },
  ];

  return (
    <div className="space-y-8 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle pb-3">
        <div role="tablist" aria-label="审查子视图" className="flex flex-wrap gap-6">
          {subTabs.map(({ id, label, count, icon: Icon }) => {
            const active = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSubViewChange(id)}
                className={`relative inline-flex items-center gap-1.5 whitespace-nowrap pb-1 text-xs transition-colors ${
                  active ? 'font-semibold text-ink' : 'font-medium text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {count !== undefined && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      active ? 'text-brand' : 'text-ink-faint'
                    }`}
                  >
                    ({count})
                  </span>
                )}
                {active && (
                  <motion.span
                    layoutId="riskSubviewLine"
                    transition={SPRING_UI}
                    className="absolute right-0 -bottom-[13px] left-0 h-[1.5px] bg-brand"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        {subView === 'issues' ? (
          <motion.div key="risk-issues" {...VIEW_TRANSITION}>
            <AuditEvidenceTab
              review={project.artifacts.review}
              evidence={project.artifacts.evidence}
              evaluation={project.artifacts.evaluation}
              profileId={project.artifacts.mechanism?.profile_id}
              selectedEvidenceId={selectedEvidenceId}
              initialSeverity={initialSeverity}
              onSelectEvidence={onSelectEvidence}
              onOpenSource={onOpenSource}
              onOpenEvals={onOpenCases}
            />
          </motion.div>
        ) : subView === 'permissions' ? (
          <motion.div key="risk-permissions" {...VIEW_TRANSITION} className="space-y-12">
            <section>
              <div className="border-b border-line pb-5">
                <h2 className="font-display text-xl font-semibold tracking-tight text-ink">
                  它会动用哪些权限
                </h2>
                <p className="mt-1.5 text-xs text-ink-muted">
                  按常见风险场景列出：是否运行本地命令、是否联网、是否修改文件或读取密钥。
                </p>
              </div>
              <div className="divide-y divide-line">
                {capabilities.map((cap) => {
                  const Icon = CAPABILITY_ICONS[cap.key];
                  const StatusIcon = cap.level === 'caution' ? ShieldAlert : ShieldCheck;
                  const toneClass =
                    cap.level === 'caution'
                      ? 'text-warn'
                      : cap.level === 'detected'
                        ? 'text-brand'
                        : 'text-ok';
                  return (
                    <div
                      key={cap.key}
                      className="grid gap-4 py-5 text-xs sm:grid-cols-12 sm:items-start"
                    >
                      <div className="flex items-start gap-3 sm:col-span-3">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                        <div>
                          <div className="text-[13px] font-semibold text-ink">{cap.label}</div>
                          <div
                            className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${toneClass}`}
                          >
                            <StatusIcon className="h-3 w-3" />
                            <span>{cap.statusText}</span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 leading-relaxed sm:col-span-7">
                        <div className="text-ink-secondary">{cap.summary}</div>
                        {cap.details.length > 1 && (
                          <ul className="space-y-1 text-[11px] text-ink-muted">
                            {cap.details.slice(1).map((d, idx) => (
                              <li key={idx}>· {d}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="sm:col-span-2 sm:text-right">
                        {cap.sampleLocation ? (
                          <button
                            type="button"
                            onClick={() => onOpenSource(cap.sampleLocation!)}
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-brand hover:underline"
                          >
                            <span className="truncate">
                              {cap.sampleLocation.path}
                              {cap.sampleLocation.line ? `:${cap.sampleLocation.line}` : ''}
                            </span>
                            <ArrowUpRight className="h-3 w-3 shrink-0" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-ink-faint">—</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {integrations.length > 0 && (
              <section>
                <div className="border-b border-line pb-4">
                  <h2 className="font-display text-lg font-semibold tracking-tight text-ink">
                    外部依赖与可能的影响
                  </h2>
                </div>
                <div className="divide-y divide-line">
                  {integrations.map((it) => (
                    <div key={it.id} className="grid gap-4 py-5 text-xs lg:grid-cols-12">
                      <div className="lg:col-span-3">
                        <div className="text-[13px] font-semibold text-ink">{it.name}</div>
                        <div className="mt-0.5 text-[11px] text-ink-muted">
                          {INTEGRATION_TYPE_LABELS[it.type] || it.type}
                        </div>
                      </div>
                      <div className="space-y-1 text-ink-secondary lg:col-span-5">
                        {it.side_effects?.length ? (
                          it.side_effects.map((s, idx) => <div key={idx}>· {s}</div>)
                        ) : (
                          <div className="text-ink-faint">无显式副作用说明</div>
                        )}
                      </div>
                      <div className="space-y-1 lg:col-span-4">
                        {hasRealConfigOrSecret(it.config_or_secrets) ? (
                          <div className="text-ink">
                            <span className="text-ink-muted">配置：</span>
                            {it.config_or_secrets}
                          </div>
                        ) : (
                          <div className="text-ink-faint">无需额外密钥或环境变量</div>
                        )}
                        {it.error_handling && (
                          <div className="text-[11px] text-ink-muted">
                            降级：{it.error_handling}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </motion.div>
        ) : (
          <motion.div key={`risk-${subView}`} {...VIEW_TRANSITION}>
            <ValidationReportTab
              projectId={project.state.project_id}
              skillName={project.state.skill_name}
              evaluation={project.artifacts.evaluation}
              verify={project.artifacts.verify}
              patch={project.patch}
              runs={project.runs}
              report={project.report}
              controlledSubView={subView === 'report' ? 'report' : 'validation'}
              hideSubViewTabs
              onSelectEvidence={(eid) => {
                onSelectEvidence(eid);
                onSubViewChange('issues');
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
