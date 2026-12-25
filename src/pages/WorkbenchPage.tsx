import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { WorkbenchShell } from '@/src/components/layouts/WorkbenchShell';
import { EmptyStatePanel } from '@/src/components/ui/EmptyStatePanel';
import { ARCHETYPE_LABELS, DOMAIN_LABELS, PROFILE_LABELS } from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI, VIEW_TRANSITION } from '@/src/constants/motion';
import { WORKBENCH_TABS } from '@/src/constants/navigation';
import { RiskEvalsView } from '@/src/features/audit/RiskEvalsView';
import { CasesShowcaseView } from '@/src/features/cases/CasesShowcaseView';
import { EvidenceDrawer } from '@/src/features/cases/EvidenceDrawer';
import { DecisionView } from '@/src/features/decision/DecisionView';
import { GuideView } from '@/src/features/guide/GuideView';
import { SourceDrawer } from '@/src/features/source/SourceDrawer';
import { SourceExplorerTab } from '@/src/features/source/SourceExplorerTab';
import { CommandPalette } from '@/src/features/workspace/CommandPalette';
import { useThemeStore } from '@/src/stores/useThemeStore';
import { useWorkbenchStore } from '@/src/stores/useWorkbenchStore';
import { formatShortTime } from '@/src/utils/format';

export function WorkbenchPage() {
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const { dark, toggleDark, setVisualTheme } = useThemeStore();
  const {
    workspace,
    wsError,
    selectedProjectId,
    project,
    projectLoading,
    projectError,
    activeTab,
    setActiveTab,
    guideSubView,
    setGuideSubView,
    riskSubView,
    setRiskSubView,
    auditSeverityFilter,
    cmdOpen,
    setCmdOpen,
    sourceTarget,
    setSourceTarget,
    selectedEvidenceId,
    setSelectedEvidenceId,
    selectEvidenceAndNavigate,
    openAudit,
    openCases,
    openGuide,
    openSkillReader,
    switchProject,
    loadWorkspace,
  } = useWorkbenchStore();
  const [copiedEmptyCmd, setCopiedEmptyCmd] = useState(false);
  const [inspectedEvidenceId, setInspectedEvidenceId] = useState<string | null>(null);

  useEffect(() => {
    setInspectedEvidenceId(null);
  }, [selectedProjectId]);

  const handleCopyEmptyCmd = async () => {
    const wsDisplay = workspace?.workspace_display || './.skill-analyzer-workspace';
    try {
      await navigator.clipboard.writeText(
        `请使用本地 skill-analyzer 分析 <Skill 本地路径或 GitHub 地址>，并把分析产物同步到当前仓库的 ${wsDisplay}/ 目录。`,
      );
      setCopiedEmptyCmd(true);
      setTimeout(() => setCopiedEmptyCmd(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, selectedProjectId]);

  const tabs = useMemo(() => {
    const issuesCount = project?.artifacts.review?.issues?.length ?? 0;
    return WORKBENCH_TABS.map((tab, index) => ({
      id: tab.id,
      index: String(index + 1).padStart(2, '0'),
      label: tab.label,
      count: tab.id === 'audit' && issuesCount > 0 ? issuesCount : undefined,
    }));
  }, [project]);

  const archetype = project?.artifacts.mechanism?.skill_archetype;
  const activeProjectIndex = useMemo(() => {
    if (!workspace?.projects || !selectedProjectId) return null;
    const sorted = Object.values(workspace.projects).sort((a, b) =>
      (b.updated_at || '').localeCompare(a.updated_at || ''),
    );
    const idx = sorted.findIndex((p) => p.project_id === selectedProjectId);
    return idx >= 0 ? String(idx + 1).padStart(2, '0') : null;
  }, [workspace, selectedProjectId]);

  return (
    <>
      <WorkbenchShell contentScrollRef={contentScrollRef}>
        {wsError ? (
          <div className="rounded-panel border border-err/30 bg-err-soft p-6 text-sm text-err">
            {wsError}
          </div>
        ) : !selectedProjectId ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
            className="py-12"
          >
            <EmptyStatePanel
              title="Skill 展示与审查档案"
              description="本页面只负责展示本地 Agent 同步到 ./.skill-analyzer-workspace 的分析结果。在本地 Agent 中完成分析后，点击刷新即可查看。"
              className="py-20"
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleCopyEmptyCmd}
                    className="ds-btn-primary inline-flex items-center gap-1.5 whitespace-nowrap rounded-control px-5 py-2.5 text-xs font-medium"
                  >
                    {copiedEmptyCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedEmptyCmd ? '已复制分析指令' : '复制本地分析指令'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => loadWorkspace()}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-control border border-line-strong bg-surface px-4 py-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-ink hover:text-ink"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>刷新档案</span>
                  </button>
                </div>
              }
            />
          </motion.div>
        ) : projectLoading ? (
          <div className="space-y-8">
            <div className="space-y-3">
              <div className="h-3 w-48 animate-pulse rounded bg-surface-subtle" />
              <div className="h-10 w-80 animate-pulse rounded bg-surface-subtle" />
            </div>
            <div className="h-px w-full bg-line" />
            <div className="h-44 animate-pulse rounded-panel bg-surface-subtle/70" />
            <div className="h-64 animate-pulse rounded-panel bg-surface-subtle/50" />
          </div>
        ) : projectError ? (
          <div className="rounded-panel border border-err/30 bg-err-soft p-6 text-sm text-err">
            {projectError}
          </div>
        ) : project ? (
          <div className="space-y-10">
            {/* Editorial Project Masthead & Numbered Index Navigation */}
            <header>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-medium tracking-[0.06em] text-ink-muted">
                {activeProjectIndex && (
                  <>
                    <span className="font-mono font-semibold text-brand">
                      NO. {activeProjectIndex}
                    </span>
                    <span aria-hidden="true" className="text-ink-faint">
                      /
                    </span>
                  </>
                )}
                <span>
                  {DOMAIN_LABELS[project.artifacts.mechanism?.domain || 'unclassified'] || '未归类'}
                </span>
                {(project.artifacts.mechanism?.profile_id || archetype) && (
                  <>
                    <span aria-hidden="true" className="text-ink-faint">
                      ·
                    </span>
                    <span>
                      {project.artifacts.mechanism?.profile_id
                        ? PROFILE_LABELS[project.artifacts.mechanism.profile_id] ||
                          project.artifacts.mechanism.profile_id
                        : ARCHETYPE_LABELS[archetype!] || archetype}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-ink-faint">
                  ·
                </span>
                <span className="tabular-nums">
                  {formatShortTime(project.state.source_meta.imported_at)} 更新
                </span>
              </div>

              <h1 className="mt-2.5 font-display text-[clamp(1.75rem,3.4vw,2.6rem)] leading-[1.14] font-bold tracking-[-0.03em] text-ink">
                {project.state.skill_name}
              </h1>

              <nav
                role="tablist"
                aria-label="项目视图导航"
                className="mt-7 flex gap-7 overflow-x-auto border-b border-line"
              >
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.id)}
                      className={`group relative flex shrink-0 items-baseline gap-2 whitespace-nowrap pb-3 text-[13px] transition-colors ${
                        isActive
                          ? 'font-semibold text-ink'
                          : 'font-medium text-ink-muted hover:text-ink'
                      }`}
                    >
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isActive ? 'text-brand' : 'text-ink-faint group-hover:text-ink-muted'
                        }`}
                      >
                        {tab.index}
                      </span>
                      <span>{tab.label}</span>
                      {tab.count !== undefined && (
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            isActive ? 'text-brand' : 'text-ink-faint'
                          }`}
                        >
                          ({tab.count})
                        </span>
                      )}
                      {isActive && (
                        <motion.span
                          layoutId="activeMainTabIndicator"
                          transition={SPRING_UI}
                          className="absolute right-0 bottom-[-1px] left-0 h-[1.5px] bg-ink"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </header>

            <AnimatePresence mode="wait">
              <motion.div key={`${project.state.project_id}-${activeTab}`} {...VIEW_TRANSITION}>
                {activeTab === 'decision' && (
                  <DecisionView
                    project={project}
                    onNavigateTab={setActiveTab}
                    onOpenGuide={openGuide}
                    onOpenSkillReader={openSkillReader}
                    onOpenAudit={openAudit}
                  />
                )}
                {activeTab === 'cases' && (
                  <CasesShowcaseView
                    project={project}
                    workspaceDisplay={workspace?.workspace_display || './.skill-analyzer-workspace'}
                    onInspectEvidence={setInspectedEvidenceId}
                    onRefreshWorkspace={() => loadWorkspace(project.state.project_id)}
                  />
                )}
                {activeTab === 'guide' && (
                  <GuideView
                    project={project}
                    subView={guideSubView}
                    onSubViewChange={setGuideSubView}
                    onOpenSource={setSourceTarget}
                    onSelectEvidence={selectEvidenceAndNavigate}
                    onNavigateFiles={() => setActiveTab('files')}
                  />
                )}
                {activeTab === 'audit' && (
                  <RiskEvalsView
                    project={project}
                    subView={riskSubView}
                    onSubViewChange={setRiskSubView}
                    selectedEvidenceId={selectedEvidenceId}
                    initialSeverity={auditSeverityFilter}
                    onSelectEvidence={setSelectedEvidenceId}
                    onOpenSource={setSourceTarget}
                    onOpenCases={openCases}
                  />
                )}
                {activeTab === 'files' && (
                  <SourceExplorerTab
                    projectId={project.state.project_id}
                    staticData={project.artifacts.static}
                    inventory={project.artifacts.inventory}
                    onOpenSource={setSourceTarget}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        ) : null}
      </WorkbenchShell>

      <EvidenceDrawer
        evidenceId={inspectedEvidenceId}
        evidence={project?.artifacts.evidence || null}
        onClose={() => setInspectedEvidenceId(null)}
        onOpenSource={setSourceTarget}
        onOpenInAudit={(eid) => selectEvidenceAndNavigate(eid)}
      />

      <SourceDrawer
        projectId={selectedProjectId}
        target={sourceTarget}
        onClose={() => setSourceTarget(null)}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        workspace={workspace}
        project={project}
        dark={dark}
        onSelectProject={switchProject}
        onNavigateTab={setActiveTab}
        onOpenSkillReader={openSkillReader}
        onOpenSource={setSourceTarget}
        onSelectEvidence={(id) => selectEvidenceAndNavigate(id)}
        onToggleDark={toggleDark}
        onSetTheme={setVisualTheme}
        onRefreshWorkspace={() => loadWorkspace(selectedProjectId || undefined)}
      />
    </>
  );
}
