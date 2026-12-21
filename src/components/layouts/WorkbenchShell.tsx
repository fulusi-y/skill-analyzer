import { type ReactNode, type RefObject, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { AmbientBackdrop } from '@/src/components/common/AmbientBackdrop';
import { ThemeSwitcher } from '@/src/components/common/ThemeSwitcher';
import {
  ANALYSIS_LEVEL_LABELS,
  DOMAIN_LABELS,
  QUADRANT_LABELS,
  REQUIRED_BY_LEVEL,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI } from '@/src/constants/motion';
import { useThemeStore } from '@/src/stores/useThemeStore';
import { useWorkbenchStore } from '@/src/stores/useWorkbenchStore';

interface WorkbenchShellProps {
  contentScrollRef: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

export function WorkbenchShell({ contentScrollRef, children }: WorkbenchShellProps) {
  const { dark, toggleDark, visualTheme, setVisualTheme, sidebarCollapsed, setSidebarCollapsed } =
    useThemeStore();
  const {
    workspace,
    wsLoading,
    selectedProjectId,
    project,
    searchQuery,
    setSearchQuery,
    domainFilter,
    setDomainFilter,
    sidebarOpen,
    setSidebarOpen,
    setImportOpen,
    setCmdOpen,
    loadWorkspace,
    switchProject,
  } = useWorkbenchStore();

  const projectsList = useMemo(() => {
    const entries = Object.values(workspace?.projects || {});
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((p) => {
        if (domainFilter !== 'ALL' && p.domain !== domainFilter) return false;
        if (!q) return true;
        return (
          p.skill_name.toLowerCase().includes(q) ||
          p.project_id.toLowerCase().includes(q) ||
          (p.domain || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  }, [workspace, searchQuery, domainFilter]);

  const domainOptions = useMemo(() => {
    const counts = new Map<string, number>();
    Object.values(workspace?.projects || {}).forEach((p) => {
      const d = p.domain || 'unclassified';
      counts.set(d, (counts.get(d) || 0) + 1);
    });
    return Array.from(counts.entries());
  }, [workspace]);

  const sidebarContent = (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <span className="font-display text-sm font-bold tracking-tight text-ink whitespace-nowrap shrink-0">
          Skill Analyzer
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            aria-label="折叠左侧栏"
            aria-expanded={!sidebarCollapsed}
            title="折叠左侧栏"
            className="hidden h-7 w-7 items-center justify-center rounded-inner text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink md:inline-flex"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="关闭侧栏"
            className="inline-flex h-7 w-7 items-center justify-center rounded-inner text-ink-muted hover:bg-surface-hover md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="space-y-2.5 border-b border-line p-3.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-ink-faint" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="筛选 Skill..."
            className="w-full rounded-control border border-line bg-surface-subtle py-1.5 pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface-solid focus:outline-none"
          />
        </div>

        <select
          aria-label="按领域过滤"
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          className="w-full rounded-control border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink-secondary transition-colors hover:border-line-strong focus:border-brand focus:outline-none"
        >
          <option value="ALL">全部领域 ({Object.keys(workspace?.projects || {}).length})</option>
          {domainOptions.map(([domain, count]) => (
            <option key={domain} value={domain}>
              {DOMAIN_LABELS[domain] || domain} ({count})
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        <div className="mb-2 flex items-center justify-between px-2.5 text-[11px] font-medium text-ink-faint">
          <span>已分析项目</span>
          <span className="font-mono tabular-nums">{projectsList.length}</span>
        </div>

        {wsLoading ? (
          <div className="space-y-2 px-1">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-control bg-surface-subtle" />
            ))}
          </div>
        ) : projectsList.length ? (
          <div className="space-y-1">
            {projectsList.map((entry) => {
              const active = entry.project_id === selectedProjectId;
              const req = REQUIRED_BY_LEVEL[entry.analysis_level] || REQUIRED_BY_LEVEL.standard;
              const done = req.filter((k) => {
                const s = entry.stages?.[k]?.status;
                return s === 'completed' || s === 'skipped';
              }).length;
              const progressPct = Math.round((done / Math.max(1, req.length)) * 100);
              const p0 = entry.metrics?.p0_issues ?? 0;
              const p1 = entry.metrics?.p1_issues ?? 0;
              return (
                <button
                  key={entry.project_id}
                  type="button"
                  onClick={() => switchProject(entry.project_id)}
                  className={`relative w-full rounded-control px-3 py-2.5 text-left transition-colors ${
                    active ? 'text-ink' : 'text-ink-secondary hover:bg-surface-hover/70'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeProjectRail"
                      transition={SPRING_UI}
                      className="absolute inset-0 rounded-control border border-line-strong bg-surface-solid"
                      style={{ boxShadow: 'var(--ds-shadow-panel)' }}
                    />
                  )}
                  <div className="relative z-10">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-xs ${
                          active ? 'font-semibold text-ink' : 'font-medium text-ink-secondary'
                        }`}
                      >
                        {entry.skill_name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-ink-faint">
                        {done}/{req.length}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-ink-muted">
                      {DOMAIN_LABELS[entry.domain] || entry.domain} ·{' '}
                      {entry.metrics?.verdict_quadrant
                        ? QUADRANT_LABELS[entry.metrics.verdict_quadrant] ||
                          entry.metrics.verdict_quadrant
                        : ANALYSIS_LEVEL_LABELS[entry.analysis_level] || entry.analysis_level}
                      {p0 > 0 ? (
                        <span className="text-err"> · 阻断 {p0}</span>
                      ) : p1 > 0 ? (
                        <span className="text-warn"> · 留意 {p1}</span>
                      ) : null}
                    </div>
                    <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className={`h-full rounded-full ${active ? 'bg-brand' : 'bg-ink-faint/50'}`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="px-2 py-8 text-center text-xs text-ink-muted">工作区暂无分析项目。</div>
        )}
      </div>

      <div className="border-t border-line p-3">
        <div
          className="mb-2 truncate px-1 font-mono text-[10px] text-ink-faint"
          title={workspace?.workspace_path || './.skill-analyzer-workspace'}
        >
          {workspace?.workspace_display || './.skill-analyzer-workspace'}
        </div>
        <button
          type="button"
          onClick={() => loadWorkspace()}
          className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>同步工作区</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="relative flex min-h-dvh flex-col bg-canvas text-ink transition-colors duration-200 md:h-dvh md:flex-row md:overflow-hidden">
      <AmbientBackdrop theme={visualTheme} />

      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 z-30 bg-slate-950/35 backdrop-blur-[2px] md:hidden"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="ds-chrome fixed inset-y-0 left-0 z-40 flex h-dvh w-[264px] shrink-0 flex-col overflow-hidden border-r border-line md:hidden"
              aria-label="项目工作区导航"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <aside
        className={`ds-chrome relative z-10 hidden shrink-0 flex-col overflow-hidden border-r border-line transition-[width,opacity] duration-200 md:flex md:h-full ${
          sidebarCollapsed ? 'w-0 border-r-0 opacity-0' : 'w-[248px] opacity-100'
        }`}
        aria-label="项目工作区导航"
        aria-hidden={sidebarCollapsed}
      >
        <div className="flex h-full w-[248px] flex-col">{sidebarContent}</div>
      </aside>

      <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col md:h-full md:overflow-hidden">
        <header className="ds-chrome flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="打开项目列表"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-secondary hover:bg-surface-hover md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="展开左侧栏"
                aria-expanded={!sidebarCollapsed}
                title="展开左侧栏"
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink md:inline-flex"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <nav className="flex min-w-0 items-center gap-2 text-xs text-ink-muted" aria-label="面包屑">
              <span className="hidden truncate font-mono sm:inline">
                {workspace?.workspace_display || './.skill-analyzer-workspace'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                /
              </span>
              <strong className="truncate font-semibold text-ink">
                {project?.state?.skill_name || selectedProjectId || '未选择项目'}
              </strong>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="打开全局快速跳转"
              className="inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-control border border-line bg-surface px-2.5 text-xs text-ink-muted transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">快速跳转</span>
              <kbd className="hidden rounded border border-line bg-surface-subtle px-1 font-mono text-[10px] text-ink-faint sm:inline">
                ⌘K
              </kbd>
            </button>

            <ThemeSwitcher value={visualTheme} dark={dark} onChange={setVisualTheme} />

            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? '切换浅色模式' : '切换夜间模式'}
              title={dark ? '切换浅色模式' : '切换夜间模式'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={dark ? 'sun' : 'moon'}
                  initial={{ rotate: -30, opacity: 0, scale: 0.8 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 30, opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex"
                >
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </motion.span>
              </AnimatePresence>
            </button>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="ds-btn-primary inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control px-3.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>导入</span>
            </button>
          </div>
        </header>

        <div ref={contentScrollRef} className="min-h-0 flex-1 overflow-x-hidden md:overflow-y-auto">
          <main className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:px-7 sm:py-7">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
