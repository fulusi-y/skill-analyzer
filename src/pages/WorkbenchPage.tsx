import { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus } from 'lucide-react';
import { WorkbenchShell } from '@/src/components/layouts/WorkbenchShell';
import { EmptyStatePanel } from '@/src/components/ui/EmptyStatePanel';
import {
  ARCHETYPE_LABELS,
  DOMAIN_LABELS,
  PROFILE_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI, VIEW_TRANSITION } from '@/src/constants/motion';
import { WORKBENCH_TABS } from '@/src/constants/navigation';
import { RiskEvalsView } from '@/src/features/audit/RiskEvalsView';
import { DecisionView } from '@/src/features/decision/DecisionView';
import { GuideView } from '@/src/features/guide/GuideView';
import { SourceDrawer } from '@/src/features/source/SourceDrawer';
import { SourceExplorerTab } from '@/src/features/source/SourceExplorerTab';
import { CommandPalette } from '@/src/features/workspace/CommandPalette';
import { ImportModal } from '@/src/features/workspace/ImportModal';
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
    importOpen,
    setImportOpen,
    cmdOpen,
    setCmdOpen,
    sourceTarget,
    setSourceTarget,
    selectedEvidenceId,
    setSelectedEvidenceId,
    selectEvidenceAndNavigate,
    openAudit,
    openGuide,
    openSkillReader,
    switchProject,
    loadWorkspace,
    loadProject,
  } = useWorkbenchStore();

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, selectedProjectId]);

  const tabs = useMemo(() => {
    const issuesCount = project?.artifacts.review?.issues?.length ?? 0;
    return WORKBENCH_TABS.map((tab) => ({
      id: tab.id,
      label: tab.label,
      count: tab.id === 'audit' && issuesCount > 0 ? issuesCount : undefined,
    }));
  }, [project]);

  const archetype = project?.artifacts.mechanism?.skill_archetype;

  return (
    <>
      <WorkbenchShell contentScrollRef={contentScrollRef}>
        {wsError ? (
          <div className="rounded-panel border border-err/30 bg-err-soft p-6 text-sm text-err">
            {wsError}
          </div>
        ) : !selectedProjectId ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
          >
            <EmptyStatePanel
              title="Skill 白盒审查工作台"
              description="工作区位于项目根目录 ./.skill-analyzer-workspace。点击右上角“导入”即可创建不可变快照并启动静态安全解剖。"
              className="p-12"
              action={
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="ds-btn-primary inline-flex items-center gap-1.5 whitespace-nowrap rounded-control px-5 py-2.5 text-xs font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>导入首个 Skill</span>
                </button>
              }
            />
          </motion.div>
        ) : projectLoading ? (
          <div className="space-y-5">
            <div className="h-16 animate-pulse rounded-panel bg-surface" />
            <div className="h-52 animate-pulse rounded-panel bg-surface" />
            <div className="h-72 animate-pulse rounded-panel bg-surface" />
          </div>
        ) : projectError ? (
          <div className="rounded-panel border border-err/30 bg-err-soft p-6 text-sm text-err">
            {projectError}
          </div>
        ) : project ? (
          <div className="space-y-6">
            {/* 项目头部与平滑下划线 Tab 导航 */}
            <section className="px-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                <span>
                  {DOMAIN_LABELS[project.artifacts.mechanism?.domain || 'unclassified'] || '未归类'}
                </span>
                {(project.artifacts.mechanism?.profile_id || archetype) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {project.artifacts.mechanism?.profile_id
                        ? PROFILE_LABELS[project.artifacts.mechanism.profile_id] ||
                          project.artifacts.mechanism.profile_id
                        : ARCHETYPE_LABELS[archetype!] || archetype}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatShortTime(project.state.source_meta.imported_at)} 更新
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-4">
                <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-[28px]">
                  {project.state.skill_name}
                </h1>
              </div>

              <nav
                role="tablist"
                aria-label="项目视图导航"
                className="mt-4 flex gap-5 overflow-x-auto border-b border-line"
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
                      className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-0.5 py-2.5 text-[13px] transition-colors ${
                        isActive
                          ? 'font-semibold text-ink'
                          : 'font-medium text-ink-muted hover:text-ink'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.count !== undefined && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isActive ? 'text-brand' : 'text-ink-faint'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                      {isActive && (
                        <motion.span
                          layoutId="activeMainTabIndicator"
                          transition={SPRING_UI}
                          className="absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-brand"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </section>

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
                    onReportGenerated={() => loadProject(project.state.project_id)}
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

      <SourceDrawer
        projectId={selectedProjectId}
        target={sourceTarget}
        onClose={() => setSourceTarget(null)}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(newId) => {
          setActiveTab('decision');
          loadWorkspace(newId);
        }}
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
        onOpenImport={() => setImportOpen(true)}
      />
    </>
  );
}
