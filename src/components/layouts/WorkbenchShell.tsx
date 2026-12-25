import { type ReactNode, type RefObject, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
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
  TESTABILITY_SHORT_LABELS,
} from '@/src/constants/labels';
import { EASE_OUT_EXPO, SPRING_UI } from '@/src/constants/motion';
import { useThemeStore } from '@/src/stores/useThemeStore';
import { useWorkbenchStore } from '@/src/stores/useWorkbenchStore';
import { formatShortTime } from '@/src/utils/format';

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
    statusFilter,
    setStatusFilter,
    sidebarOpen,
    setSidebarOpen,
    setCmdOpen,
    loadWorkspace,
    switchProject,
  } = useWorkbenchStore();
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleCopyAnalyzePrompt = async () => {
    const wsDisplay = workspace?.workspace_display || './.skill-analyzer-workspace';
    const text = `请使用本地 skill-analyzer 分析 <Skill 本地路径或 GitHub 地址>，优先跑通不依赖第三方授权的提示词与核心流程对照并预留外部调用步骤，结果同步到 ${wsDisplay}/ 目录。`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const projectsList = useMemo(() => {
    const entries = Object.values(workspace?.projects || {});
    const q = searchQuery.trim().toLowerCase();
    return entries
      .filter((p) => {
        if (domainFilter !== 'ALL' && p.domain !== domainFilter) return false;
        const mode = p.metrics?.evaluation_mode;
        const hasVerifiedRun = mode === 'executed' || mode === 'partial_executed';
        if (statusFilter === 'verified' && !hasVerifiedRun) return false;
        if (statusFilter === 'pending' && hasVerifiedRun) return false;
        if (!q) return true;
        return (
          p.skill_name.toLowerCase().includes(q) ||
          p.project_id.toLowerCase().includes(q) ||
          (p.domain || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  }, [workspace, searchQuery, domainFilter, statusFilter]);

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
      {/* Brand masthead in catalog rail */}
      <div className="flex h-15 shrink-0 items-center justify-between border-b border-line px-5">
        <div className="flex items-center gap-2.5">
          <svg
            viewBox="0 0 20 20"
            fill="none"
            className="h-4 w-4 shrink-0 text-ink"
            aria-hidden="true"
          >
            <rect x="2.5" y="2.5" width="15" height="15" stroke="currentColor" strokeWidth="1.4" />
            <line x1="2.5" y1="10" x2="17.5" y2="10" stroke="currentColor" strokeWidth="1.1" />
            <line x1="10" y1="2.5" x2="10" y2="17.5" stroke="currentColor" strokeWidth="1.1" />
            <circle cx="10" cy="10" r="2.2" fill="var(--ds-brand)" />
          </svg>
          <span className="font-display text-[13px] font-bold tracking-[0.02em] text-ink whitespace-nowrap shrink-0">
            Skill Analyzer
          </span>
        </div>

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

      {/* Quiet hairline search & domain filter */}
      <div className="space-y-3 px-5 pt-5 pb-4">
        <div className="relative border-b border-line focus-within:border-ink">
          <Search className="pointer-events-none absolute top-2 left-0 h-3.5 w-3.5 text-ink-faint" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="筛选档案..."
            className="w-full bg-transparent py-1.5 pl-6 text-xs text-ink placeholder:text-ink-faint focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="按领域过滤"
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="w-full cursor-pointer border-b border-line bg-transparent py-1.5 text-xs text-ink-secondary transition-colors hover:border-line-strong focus:border-ink focus:outline-none"
          >
            <option value="ALL">全部领域（{Object.keys(workspace?.projects || {}).length}）</option>
            {domainOptions.map(([domain, count]) => (
              <option key={domain} value={domain}>
                {DOMAIN_LABELS[domain] || domain}（{count}）
              </option>
            ))}
          </select>

          <select
            aria-label="按实测状态过滤"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'verified' | 'pending')}
            className="w-full cursor-pointer border-b border-line bg-transparent py-1.5 text-xs text-ink-secondary transition-colors hover:border-line-strong focus:border-ink focus:outline-none"
          >
            <option value="ALL">全部状态</option>
            <option value="verified">已实测</option>
            <option value="pending">待实测/推演</option>
          </select>
        </div>
      </div>

      {/* Archival catalog list — hairline rows, zero puffy floating boxes */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-4">
        <div className="mb-2 flex items-center justify-between px-2.5 text-[10px] font-medium tracking-[0.14em] uppercase text-ink-faint">
          <span>Archive Index</span>
          <span className="font-mono tabular-nums">{String(projectsList.length).padStart(2, '0')}</span>
        </div>

        {wsLoading ? (
          <div className="space-y-3 px-2 pt-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-inner bg-surface-subtle" />
            ))}
          </div>
        ) : projectsList.length ? (
          <div className="divide-y divide-line-subtle">
            {projectsList.map((entry, idx) => {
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
                  className={`group relative w-full px-2.5 py-3.5 text-left transition-colors ${
                    active ? 'text-ink' : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="activeProjectRail"
                      transition={SPRING_UI}
                      className="absolute inset-x-0 inset-y-1 rounded-inner bg-surface-subtle/85"
                    />
                  )}
                  <div className="relative z-10 flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 shrink-0 font-mono text-[10px] tabular-nums ${
                        active ? 'font-semibold text-brand' : 'text-ink-faint'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate text-[13px] tracking-[-0.01em] ${
                            active ? 'font-semibold text-ink' : 'font-medium text-ink-secondary group-hover:text-ink'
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
                        {entry.metrics?.evaluation_mode === 'executed' ? (
                          <span className="text-ok">端到端实测</span>
                        ) : entry.metrics?.evaluation_mode === 'partial_executed' ? (
                          <span className="text-ok">提示词实测</span>
                        ) : entry.metrics?.testability_tier ? (
                          <span>
                            {TESTABILITY_SHORT_LABELS[entry.metrics.testability_tier] ||
                              entry.metrics.testability_tier}
                          </span>
                        ) : entry.metrics?.verdict_quadrant ? (
                          QUADRANT_LABELS[entry.metrics.verdict_quadrant] ||
                          entry.metrics.verdict_quadrant
                        ) : (
                          ANALYSIS_LEVEL_LABELS[entry.analysis_level] || entry.analysis_level
                        )}
                        {p0 > 0 ? (
                          <span className="text-err"> · 阻断 {p0}</span>
                        ) : p1 > 0 ? (
                          <span className="text-warn"> · 留意 {p1}</span>
                        ) : null}
                      </div>

                      <div className="mt-2.5 h-px w-full overflow-hidden bg-line">
                        <div
                          className={`h-full transition-all duration-300 ${
                            active ? 'bg-brand' : 'bg-ink-faint/45'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="px-2 py-10 text-center text-xs text-ink-muted">工作区暂无分析项目。</div>
        )}
      </div>

      {/* Discreet catalog footer */}
      <div className="border-t border-line px-5 py-3.5">
        <div
          className="mb-1 truncate font-mono text-[10px] text-ink-faint"
          title={workspace?.workspace_path || './.skill-analyzer-workspace'}
        >
          {workspace?.workspace_display || './.skill-analyzer-workspace'}
        </div>
        {workspace?.updated_at && (
          <div className="mb-2.5 text-[10px] tabular-nums text-ink-faint">
            档案同步于 {formatShortTime(workspace.updated_at)}
          </div>
        )}
        <button
          type="button"
          onClick={() => loadWorkspace()}
          className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-line py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>刷新档案</span>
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
              className="fixed inset-0 z-30 bg-black/30 backdrop-blur-[2px] md:hidden"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="ds-chrome fixed inset-y-0 left-0 z-40 flex h-dvh w-[268px] shrink-0 flex-col overflow-hidden border-r border-line md:hidden"
              aria-label="项目工作区导航"
            >
              {sidebarContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <aside
        className={`ds-chrome relative z-10 hidden shrink-0 flex-col overflow-hidden border-r border-line transition-[width,opacity] duration-200 md:flex md:h-full ${
          sidebarCollapsed ? 'w-0 border-r-0 opacity-0' : 'w-[252px] opacity-100'
        }`}
        aria-label="项目工作区导航"
        aria-hidden={sidebarCollapsed}
      >
        <div className="flex h-full w-[252px] flex-col">{sidebarContent}</div>
      </aside>

      <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col md:h-full md:overflow-hidden">
        <header className="ds-chrome flex h-15 shrink-0 items-center justify-between gap-4 border-b border-line px-5 sm:px-8 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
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
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line text-ink-secondary transition-colors hover:border-line-strong hover:text-ink md:inline-flex"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            <nav className="flex min-w-0 items-center gap-2 text-xs text-ink-muted" aria-label="面包屑">
              <span className="hidden truncate font-mono text-[11px] sm:inline">
                {workspace?.workspace_display || './.skill-analyzer-workspace'}
              </span>
              <span className="hidden text-ink-faint sm:inline" aria-hidden="true">
                /
              </span>
              <strong className="truncate font-medium text-ink">
                {project?.state?.skill_name || selectedProjectId || '未选择项目'}
              </strong>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="打开全局快速跳转"
              className="inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-control px-2.5 text-xs text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">快速跳转</span>
              <kbd className="hidden font-mono text-[10px] text-ink-faint sm:inline">⌘K</kbd>
            </button>

            <span className="hidden h-4 w-px bg-line sm:block" aria-hidden="true" />

            <ThemeSwitcher value={visualTheme} dark={dark} onChange={setVisualTheme} />

            <button
              type="button"
              onClick={toggleDark}
              aria-label={dark ? '切换浅色模式' : '切换夜间模式'}
              title={dark ? '切换浅色模式' : '切换夜间模式'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={dark ? 'sun' : 'moon'}
                  initial={{ rotate: -24, opacity: 0, scale: 0.85 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 24, opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.14 }}
                  className="inline-flex"
                >
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </motion.span>
              </AnimatePresence>
            </button>

            <button
              type="button"
              onClick={handleCopyAnalyzePrompt}
              title="复制给本地 Agent 的分析与同步指令"
              className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-ink hover:text-ink"
            >
              {copiedCmd ? (
                <>
                  <Check className="h-3.5 w-3.5 text-ok" />
                  <span>已复制指令</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">分析指令</span>
                </>
              )}
            </button>
          </div>
        </header>

        <div ref={contentScrollRef} className="min-h-0 flex-1 overflow-x-hidden md:overflow-y-auto">
          <main className="mx-auto w-full min-w-0 max-w-[1280px] px-5 pt-8 pb-14 sm:px-8 sm:pt-10 lg:px-12">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
