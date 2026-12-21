import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  FileCode2,
  FileWarning,
  Folder,
  FolderOpen,
  Link2,
  Link2Off,
  List,
  ListTree,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { FILE_ROLE_LABELS, RUNTIME_FILE_ROLES } from '@/src/constants/labels';
import { SPRING_UI, VIEW_TRANSITION } from '@/src/constants/motion';
import {
  buildFileTree,
  collectFolderPaths,
  flattenVisibleTree,
  type SortKey,
} from '@/src/features/source/utils/fileTree';
import type { InventoryArtifact, SourceTarget, StaticArtifact } from '@/src/types';
import { formatBytes } from '@/src/utils/format';
import { isSkillRuntimePath } from '@/src/utils/sourceLocator';

interface SourceExplorerTabProps {
  projectId: string;
  staticData: StaticArtifact | null;
  inventory: InventoryArtifact | null;
  onOpenSource: (target: SourceTarget) => void;
}

type ExplorerSubView = 'files' | 'alerts' | 'refs';
type FileViewMode = 'tree' | 'flat';

export function SourceExplorerTab({
  projectId,
  staticData,
  inventory,
  onOpenSource,
}: SourceExplorerTabProps) {
  const [subView, setSubView] = useState<ExplorerSubView>('files');
  const [viewMode, setViewMode] = useState<FileViewMode>('tree');
  const [fileFilter, setFileFilter] = useState('');
  const [packageScope, setPackageScope] = useState<'skill_only' | 'all'>('skill_only');
  const [roleFilter, setRoleFilter] = useState<'all' | 'instructions' | 'scripts' | 'other'>('all');
  const [sortBy, setSortBy] = useState<SortKey>('path');
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [alertScope, setAlertScope] = useState<'runtime_only' | 'all'>('runtime_only');
  const [alertSearch, setAlertSearch] = useState('');

  const skillRoot = staticData?.skill_root || '.';
  const hasScopedRoot = Boolean(skillRoot && skillRoot !== '.');
  const alerts = staticData?.security_alerts || [];
  const orphanFiles = inventory?.orphan_references || [];
  const references = inventory?.references || [];
  const brokenCount = inventory?.broken_references?.length ?? 0;

  // Merge metadata only (no source body fetched until user explicitly clicks)
  const mergedFiles = useMemo(() => {
    const invMap = new Map<string, { line_count?: number; size_bytes?: number; char_count?: number }>();
    (inventory?.files || []).forEach((f) => {
      invMap.set(f.path, {
        line_count: f.line_count,
        size_bytes: f.size_bytes,
        char_count: f.char_count,
      });
    });

    const alertCountMap = new Map<string, number>();
    alerts.forEach((a) => {
      alertCountMap.set(a.file, (alertCountMap.get(a.file) || 0) + 1);
    });

    const orphanSet = new Set(orphanFiles);

    return (staticData?.files || []).map((f) => {
      const inv = invMap.get(f.path);
      return {
        path: f.path,
        role: f.role || 'other',
        size_bytes: f.size_bytes || inv?.size_bytes || 0,
        est_tokens: f.est_tokens || 0,
        line_count: inv?.line_count,
        alert_count: alertCountMap.get(f.path) || 0,
        is_orphan: orphanSet.has(f.path),
        is_runtime: isSkillRuntimePath(f.path, f.role, skillRoot),
      };
    });
  }, [staticData?.files, inventory?.files, alerts, orphanFiles, skillRoot]);

  const skillRuntimeCount = useMemo(
    () => mergedFiles.filter((f) => f.is_runtime).length,
    [mergedFiles],
  );

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    const list = mergedFiles.filter((f) => {
      if (packageScope === 'skill_only' && !f.is_runtime) return false;
      if (
        roleFilter === 'instructions' &&
        !['skill_entry', 'reference', 'schema', 'asset'].includes(f.role)
      ) {
        return false;
      }
      if (roleFilter === 'scripts' && f.role !== 'script') return false;
      if (roleFilter === 'other' && !['docs', 'test', 'other'].includes(f.role)) return false;
      if (!q) return true;
      return f.path.toLowerCase().includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'alerts') {
        if (b.alert_count !== a.alert_count) return b.alert_count - a.alert_count;
        return b.est_tokens - a.est_tokens;
      }
      if (sortBy === 'path') {
        return a.path.localeCompare(b.path);
      }
      if (b.est_tokens !== a.est_tokens) return b.est_tokens - a.est_tokens;
      return a.path.localeCompare(b.path);
    });
  }, [mergedFiles, fileFilter, packageScope, roleFilter, sortBy]);

  const treeNodes = useMemo(
    () => buildFileTree(filteredFiles, sortBy),
    [filteredFiles, sortBy],
  );

  const allFolderPaths = useMemo(() => collectFolderPaths(treeNodes), [treeNodes]);

  // Default expand top-level folders for compact Skills; keep large repos tidy
  useEffect(() => {
    if (filteredFiles.length <= 40) {
      setExpandedFolders(new Set(allFolderPaths));
    } else {
      setExpandedFolders(new Set(treeNodes.filter((n) => n.kind === 'folder').map((n) => n.path)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, packageScope]);

  const isFiltering = Boolean(fileFilter.trim()) || roleFilter !== 'all';

  const visibleTreeRows = useMemo(
    () => flattenVisibleTree(treeNodes, expandedFolders, isFiltering),
    [treeNodes, expandedFolders, isFiltering],
  );

  const allExpanded =
    allFolderPaths.length > 0 && allFolderPaths.every((p) => expandedFolders.has(p));

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const toggleAllFolders = () => {
    if (allExpanded) {
      setExpandedFolders(new Set());
    } else {
      setExpandedFolders(new Set(allFolderPaths));
    }
  };

  const totalVisibleTokens = useMemo(
    () => Math.max(1, filteredFiles.reduce((sum, f) => sum + f.est_tokens, 0)),
    [filteredFiles],
  );

  const maxFlatTokens = useMemo(
    () => Math.max(1, ...filteredFiles.map((f) => f.est_tokens)),
    [filteredFiles],
  );

  const runtimeAlertCount = useMemo(
    () => alerts.filter((a) => RUNTIME_FILE_ROLES.has(a.file_role)).length,
    [alerts],
  );

  const visibleAlerts = useMemo(() => {
    const q = alertSearch.trim().toLowerCase();
    return alerts.filter((a) => {
      if (alertScope === 'runtime_only' && !RUNTIME_FILE_ROLES.has(a.file_role)) return false;
      if (!q) return true;
      return (
        a.file.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.snippet.toLowerCase().includes(q)
      );
    });
  }, [alerts, alertScope, alertSearch]);

  const budget = staticData?.token_budget;
  const entryTokens = budget?.entry_tokens ?? staticData?.skill_md_tokens ?? 0;
  const referencesTokens = budget?.references_tokens ?? 0;
  const scriptsTokens = budget?.scripts_tokens ?? budget?.runtime_scripts_tokens ?? 0;
  const assetsAndSchemasTokens = (budget?.schemas_tokens ?? 0) + (budget?.assets_tokens ?? 0);
  const nonRuntimeTokens = budget?.non_runtime_tokens ?? 0;
  const totalBudgetTokens = Math.max(
    1,
    entryTokens + referencesTokens + scriptsTokens + assetsAndSchemasTokens + nonRuntimeTokens,
  );
  const runtimeTotalTokens =
    entryTokens + referencesTokens + scriptsTokens + assetsAndSchemasTokens;

  const budgetSegments = [
    { key: 'entry', label: '主入口', val: entryTokens, barClass: 'bg-brand', dotClass: 'bg-brand' },
    { key: 'ref', label: '参考手册', val: referencesTokens, barClass: 'bg-ok', dotClass: 'bg-ok' },
    { key: 'script', label: '执行脚本', val: scriptsTokens, barClass: 'bg-warn', dotClass: 'bg-warn' },
    {
      key: 'schema',
      label: 'Schema/资源',
      val: assetsAndSchemasTokens,
      barClass: 'bg-ink-secondary',
      dotClass: 'bg-ink-secondary',
    },
    {
      key: 'host',
      label: '宿主机/非运行',
      val: nonRuntimeTokens,
      barClass: 'bg-line-strong',
      dotClass: 'bg-line-strong',
    },
  ].filter((s) => s.val > 0);

  const subTabs: Array<{
    id: ExplorerSubView;
    label: string;
    count?: number;
    icon: typeof FileCode2;
  }> = [
    { id: 'files', label: '文件清单', count: skillRuntimeCount || mergedFiles.length, icon: FileCode2 },
    { id: 'alerts', label: '安全预扫', count: runtimeAlertCount || undefined, icon: ShieldAlert },
    {
      id: 'refs',
      label: '引用拓扑',
      count: brokenCount + orphanFiles.length || undefined,
      icon: Link2,
    },
  ];

  return (
    <div className="space-y-5 pb-8">
      {/* 精简版单行比例 Token 预算条 */}
      {staticData && (
        <section className="ds-panel px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-semibold text-ink">Token 预算分布</span>
              <span className="text-ink-muted tabular-nums">
                运行时 ~{runtimeTotalTokens.toLocaleString()}t
                {hasScopedRoot ? ` · 根目录 ${skillRoot}/` : ''}
              </span>
            </div>
            <div className="font-mono text-xs tabular-nums text-ink-secondary">
              SKILL.md {entryTokens.toLocaleString()} / 2,500t
              <span
                className={
                  staticData.bloat_warning
                    ? 'ml-1.5 font-sans font-medium text-warn'
                    : 'ml-1.5 font-sans font-medium text-ok'
                }
              >
                {staticData.bloat_warning ? '偏高' : '健康'}
              </span>
            </div>
          </div>

          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
            {budgetSegments.map((seg) => (
              <div
                key={seg.key}
                className={`${seg.barClass} transition-all duration-300`}
                style={{ width: `${Math.max(1.2, (seg.val / totalBudgetTokens) * 100)}%` }}
                title={`${seg.label}: ~${seg.val.toLocaleString()} tokens`}
              />
            ))}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
            {budgetSegments.map((seg) => (
              <span key={seg.key} className="inline-flex items-center gap-1.5 tabular-nums">
                <span className={`h-2 w-2 rounded-full ${seg.dotClass}`} />
                <span>{seg.label}</span>
                <span className="font-mono text-ink-secondary">~{seg.val.toLocaleString()}t</span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* 子视图切换条 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="源码与预扫视图"
          className="inline-flex flex-wrap gap-0.5 rounded-control bg-surface-subtle p-1"
        >
          {subTabs.map(({ id, label, count, icon: Icon }) => {
            const active = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubView(id)}
                className={`relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-inner px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sourceSubviewPill"
                    transition={SPRING_UI}
                    className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{label}</span>
                {count !== undefined && (
                  <span
                    className={`relative z-10 font-mono text-[10px] tabular-nums ${
                      active ? 'text-brand' : 'text-ink-faint'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span className="text-[11px] text-ink-faint">
          默认仅加载元数据，点击任意文件按需读取源码
        </span>
      </div>

      <AnimatePresence mode="wait">
        {subView === 'files' && (
          <motion.section key="src-files" {...VIEW_TRANSITION} className="ds-panel overflow-hidden">
            {/* 单行过滤工具栏 */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-ink-faint" />
                  <input
                    type="search"
                    value={fileFilter}
                    onChange={(e) => setFileFilter(e.target.value)}
                    placeholder="筛选文件路径..."
                    className="w-44 rounded-control border border-line bg-surface-subtle py-1.5 pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface-solid focus:outline-none sm:w-52"
                  />
                </div>

                <div className="inline-flex gap-0.5 rounded-control bg-surface-subtle p-0.5">
                  {(
                    [
                      ['skill_only', `Skill 包 (${skillRuntimeCount})`],
                      ['all', `全部 (${mergedFiles.length})`],
                    ] as const
                  ).map(([k, label]) => {
                    const active = packageScope === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPackageScope(k)}
                        className={`whitespace-nowrap rounded-inner px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          active ? 'bg-surface-solid text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* 目录树 / 平铺 切换 */}
                <div className="inline-flex gap-0.5 rounded-control bg-surface-subtle p-0.5">
                  {(
                    [
                      ['tree', '目录树', ListTree],
                      ['flat', '平铺', List],
                    ] as const
                  ).map(([k, label, Icon]) => {
                    const active = viewMode === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setViewMode(k)}
                        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-inner px-2 py-1 text-[11px] font-medium transition-colors ${
                          active ? 'bg-surface-solid text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <div className="inline-flex gap-0.5 rounded-control bg-surface-subtle p-0.5">
                  {(
                    [
                      ['all', '全部角色'],
                      ['instructions', '规范'],
                      ['scripts', '脚本'],
                      ['other', '其他'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setRoleFilter(k)}
                      className={`whitespace-nowrap rounded-inner px-2 py-1 font-medium transition-colors ${
                        roleFilter === k
                          ? 'bg-surface-solid text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="排序方式"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="rounded-control border border-line bg-surface-subtle px-2.5 py-1 text-[11px] text-ink-secondary focus:border-brand focus:outline-none"
                >
                  <option value="path">按目录名称</option>
                  <option value="tokens">按 Token 降序</option>
                  <option value="alerts">按告警优先</option>
                </select>

                {viewMode === 'tree' && allFolderPaths.length > 0 && !isFiltering && (
                  <button
                    type="button"
                    onClick={toggleAllFolders}
                    className="whitespace-nowrap px-1.5 py-1 font-medium text-ink-muted transition-colors hover:text-ink"
                  >
                    {allExpanded ? '全部折叠' : '全部展开'}
                  </button>
                )}
              </div>
            </div>

            {filteredFiles.length ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[11px] text-ink-muted">
                      <th className="px-5 py-2.5 font-medium">
                        {viewMode === 'tree' ? '目录结构' : '文件路径'}
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        {viewMode === 'tree' ? '角色 / 文件数' : '角色'}
                      </th>
                      <th className="px-3 py-2.5 text-right font-medium">行数 / 体积</th>
                      <th className="px-3 py-2.5 font-medium">
                        {viewMode === 'tree' ? 'Token 占比' : '预估 Token'}
                      </th>
                      <th className="px-3 py-2.5 text-right font-medium">预扫</th>
                      <th className="px-5 py-2.5 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {viewMode === 'tree'
                      ? visibleTreeRows.map((node) => {
                          const isOpen = isFiltering || expandedFolders.has(node.path);
                          const pct = Math.max(
                            node.estTokens > 0 ? 2 : 0,
                            Math.round((node.estTokens / totalVisibleTokens) * 100),
                          );
                          const indentPx = node.depth * 20;

                          if (node.kind === 'folder') {
                            return (
                              <tr
                                key={`dir:${node.path}`}
                                onClick={() => toggleFolder(node.path)}
                                className="cursor-pointer bg-surface-subtle/35 transition-colors hover:bg-surface-hover/65"
                              >
                                <td className="px-5 py-2.5">
                                  <div
                                    className="relative flex items-center gap-2 font-mono text-xs font-medium text-ink"
                                    style={{ paddingLeft: `${indentPx}px` }}
                                  >
                                    {Array.from({ length: node.depth }).map((_, i) => (
                                      <span
                                        key={i}
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-[-10px] bottom-[-10px] w-px bg-line"
                                        style={{ left: `${i * 20 + 7}px` }}
                                      />
                                    ))}
                                    <button
                                      type="button"
                                      aria-expanded={isOpen}
                                      aria-label={isOpen ? `折叠 ${node.name}` : `展开 ${node.name}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleFolder(node.path);
                                      }}
                                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-ink-faint"
                                    >
                                      <ChevronRight
                                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                                          isOpen ? 'rotate-90 text-ink-secondary' : ''
                                        }`}
                                      />
                                    </button>
                                    {isOpen ? (
                                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-brand/85" />
                                    ) : (
                                      <Folder className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                                    )}
                                    <span className="truncate">{node.name}/</span>
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-[11px] tabular-nums text-ink-muted">
                                  {node.fileCount} 项
                                  {node.orphanCount > 0 ? (
                                    <span className="ml-1.5 text-warn">· {node.orphanCount} 孤立</span>
                                  ) : null}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-ink-muted">
                                  {node.lineCount > 0 ? `${node.lineCount.toLocaleString()} 行 · ` : ''}
                                  {formatBytes(node.sizeBytes)}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5">
                                  <div className="flex items-center gap-2.5">
                                    <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-surface-subtle sm:block">
                                      <div
                                        className="h-full rounded-full bg-ink-secondary/45"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                      ~{node.estTokens.toLocaleString()}t
                                    </span>
                                  </div>
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums">
                                  {node.alertCount > 0 ? (
                                    <span className="inline-flex items-center gap-1 font-medium text-warn">
                                      <AlertTriangle className="h-3 w-3" />
                                      <span>{node.alertCount}</span>
                                    </span>
                                  ) : (
                                    <span className="text-ink-faint">—</span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-5 py-2.5 text-right text-[11px] text-ink-faint">
                                  {isOpen ? '收起' : '展开'}
                                </td>
                              </tr>
                            );
                          }

                          const f = node.file!;
                          return (
                            <tr
                              key={f.path}
                              className="group transition-colors hover:bg-surface-hover/55"
                            >
                              <td className="px-5 py-2.5">
                                <div
                                  className="relative flex items-center gap-2"
                                  style={{ paddingLeft: `${indentPx}px` }}
                                >
                                  {Array.from({ length: node.depth }).map((_, i) => (
                                    <span
                                      key={i}
                                      aria-hidden="true"
                                      className="pointer-events-none absolute top-[-10px] bottom-[-10px] w-px bg-line"
                                      style={{ left: `${i * 20 + 7}px` }}
                                    />
                                  ))}
                                  <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                                  <button
                                    type="button"
                                    onClick={() => onOpenSource({ path: f.path })}
                                    className="inline-flex max-w-[360px] items-center gap-2 text-left font-mono text-xs text-ink transition-colors hover:text-brand"
                                    title={f.path}
                                  >
                                    <FileCode2
                                      className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                                        f.role === 'skill_entry'
                                          ? 'text-brand'
                                          : 'text-ink-faint group-hover:text-brand'
                                      }`}
                                    />
                                    <span
                                      className={`truncate ${
                                        f.role === 'skill_entry' ? 'font-semibold' : ''
                                      }`}
                                    >
                                      {node.name}
                                    </span>
                                  </button>
                                  {f.is_orphan && (
                                    <span className="shrink-0 text-[11px] text-warn">未引用</span>
                                  )}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-ink-secondary">
                                {FILE_ROLE_LABELS[f.role] || f.role}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-ink-muted">
                                {f.line_count ? `${f.line_count.toLocaleString()} 行 · ` : ''}
                                {formatBytes(f.size_bytes)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5">
                                <div className="flex items-center gap-2.5">
                                  <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-surface-subtle sm:block">
                                    <div
                                      className="h-full rounded-full bg-brand/70"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                                    ~{f.est_tokens.toLocaleString()}t
                                  </span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums">
                                {f.alert_count > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertScope('all');
                                      setAlertSearch(f.path);
                                      setSubView('alerts');
                                    }}
                                    className="inline-flex items-center gap-1 font-medium text-warn hover:underline"
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    <span>{f.alert_count}</span>
                                  </button>
                                ) : (
                                  <span className="text-ink-faint">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-5 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => onOpenSource({ path: f.path })}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-faint transition-colors hover:text-brand group-hover:text-brand"
                                >
                                  <span>查看</span>
                                  <ArrowUpRight className="h-3 w-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      : filteredFiles.map((f) => {
                          const pct = Math.max(
                            f.est_tokens > 0 ? 3 : 0,
                            Math.round((f.est_tokens / maxFlatTokens) * 100),
                          );
                          return (
                            <tr
                              key={f.path}
                              className="group transition-colors hover:bg-surface-hover/55"
                            >
                              <td className="px-5 py-2.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenSource({ path: f.path })}
                                  className="inline-flex max-w-[380px] items-center gap-2 text-left font-mono text-xs text-ink transition-colors hover:text-brand"
                                >
                                  <FileCode2
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      f.role === 'skill_entry'
                                        ? 'text-brand'
                                        : 'text-ink-faint group-hover:text-brand'
                                    }`}
                                  />
                                  <span className="truncate">{f.path}</span>
                                </button>
                                {f.is_orphan && (
                                  <span className="ml-2 text-[11px] text-warn">未引用</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-ink-secondary">
                                {FILE_ROLE_LABELS[f.role] || f.role}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-ink-muted">
                                {f.line_count ? `${f.line_count.toLocaleString()} 行 · ` : ''}
                                {formatBytes(f.size_bytes)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5">
                                <div className="flex items-center gap-2.5">
                                  <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-surface-subtle sm:block">
                                    <div
                                      className="h-full rounded-full bg-brand/70"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                                    ~{f.est_tokens.toLocaleString()}t
                                  </span>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums">
                                {f.alert_count > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAlertScope('all');
                                      setAlertSearch(f.path);
                                      setSubView('alerts');
                                    }}
                                    className="inline-flex items-center gap-1 font-medium text-warn hover:underline"
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    <span>{f.alert_count}</span>
                                  </button>
                                ) : (
                                  <span className="text-ink-faint">—</span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-5 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => onOpenSource({ path: f.path })}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-faint transition-colors hover:text-brand group-hover:text-brand"
                                >
                                  <span>查看</span>
                                  <ArrowUpRight className="h-3 w-3" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-5 py-12 text-center text-xs text-ink-muted">
                没有匹配当前筛选条件的文件。
              </div>
            )}
          </motion.section>
        )}

        {subView === 'alerts' && (
          <motion.section key="src-alerts" {...VIEW_TRANSITION} className="ds-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex gap-0.5 rounded-control bg-surface-subtle p-0.5">
                  {(
                    [
                      ['runtime_only', `仅运行时 (${runtimeAlertCount})`],
                      ['all', `全部 (${alerts.length})`],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setAlertScope(k)}
                      className={`whitespace-nowrap rounded-inner px-3 py-1 text-xs font-medium transition-colors ${
                        alertScope === k
                          ? 'bg-surface-solid text-ink shadow-xs'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {alertSearch && (
                  <button
                    type="button"
                    onClick={() => setAlertSearch('')}
                    className="text-[11px] text-brand hover:underline"
                  >
                    清除过滤
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-ink-faint" />
                <input
                  type="search"
                  value={alertSearch}
                  onChange={(e) => setAlertSearch(e.target.value)}
                  placeholder="搜索文件或规则..."
                  className="w-48 rounded-control border border-line bg-surface-subtle py-1.5 pr-2.5 pl-8 text-xs text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface-solid focus:outline-none sm:w-56"
                />
              </div>
            </div>

            {visibleAlerts.length ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[11px] text-ink-muted">
                      <th className="px-5 py-2.5 font-medium">严重度</th>
                      <th className="px-3 py-2.5 font-medium">方式</th>
                      <th className="px-3 py-2.5 font-medium">代码位置</th>
                      <th className="px-3 py-2.5 font-medium">规则说明</th>
                      <th className="px-5 py-2.5 font-medium">命中片段</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {visibleAlerts.map((alert, idx) => (
                      <tr
                        key={`${alert.file}-${alert.line}-${idx}`}
                        className="transition-colors hover:bg-surface-hover/55"
                      >
                        <td className="whitespace-nowrap px-5 py-3 font-medium">
                          <span
                            className={
                              alert.severity === 'high'
                                ? 'inline-flex items-center gap-1 text-err'
                                : alert.severity === 'medium'
                                  ? 'inline-flex items-center gap-1 text-warn'
                                  : 'inline-flex items-center gap-1 text-ink-muted'
                            }
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {alert.severity === 'high'
                              ? '高风险'
                              : alert.severity === 'medium'
                                ? '中风险'
                                : '提示'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-ink-muted">
                          {alert.detection_method === 'ast' ? 'AST' : '正则'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenSource({ path: alert.file, line: alert.line })}
                            className="inline-flex items-center gap-1 font-mono text-brand hover:underline"
                          >
                            <span>
                              {alert.file}:{alert.line}
                            </span>
                            <ArrowUpRight className="h-3 w-3 opacity-70" />
                          </button>
                        </td>
                        <td className="px-3 py-3 text-ink-secondary">{alert.description}</td>
                        <td className="max-w-xs truncate px-5 py-3 font-mono text-[11px] text-ink-muted">
                          {alert.snippet}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-5 py-12 text-center text-xs text-ink-muted">
                当前过滤范围内无静态安全告警。
              </div>
            )}
          </motion.section>
        )}

        {subView === 'refs' && (
          <motion.section key="src-refs" {...VIEW_TRANSITION} className="ds-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5 text-xs">
              <span className="font-semibold text-ink">文档引用拓扑</span>
              <span className="font-mono tabular-nums text-ink-muted">
                引用 {references.length} · 断链 {brokenCount} · 孤立 {orphanFiles.length}
              </span>
            </div>

            {orphanFiles.length > 0 && (
              <div className="border-b border-line bg-warn-soft px-5 py-3 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-warn">
                  <FileWarning className="h-3.5 w-3.5" />
                  <span>未被 SKILL.md 显式引用的文件</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]">
                  {orphanFiles.map((opath) => (
                    <button
                      key={opath}
                      type="button"
                      onClick={() => onOpenSource({ path: opath })}
                      className="text-brand hover:underline"
                    >
                      {opath}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {references.length ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-[11px] text-ink-muted">
                      <th className="px-5 py-2.5 font-medium">源文件</th>
                      <th className="px-3 py-2.5 font-medium">引用目标</th>
                      <th className="px-3 py-2.5 font-medium">解析路径</th>
                      <th className="px-5 py-2.5 text-right font-medium">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {references.map((ref, idx) => (
                      <tr
                        key={`${ref.source}-${ref.target}-${idx}`}
                        className="transition-colors hover:bg-surface-hover/55"
                      >
                        <td className="whitespace-nowrap px-5 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenSource({ path: ref.source })}
                            className="font-mono text-brand hover:underline"
                          >
                            {ref.source}
                          </button>
                        </td>
                        <td className="px-3 py-3 font-mono text-ink-secondary">{ref.target}</td>
                        <td className="px-3 py-3 font-mono text-[11px] text-ink-muted">
                          {ref.resolved || '—'}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-medium">
                          {ref.exists ? (
                            <span className="text-ok">有效</span>
                          ) : ref.external_or_anchor ? (
                            <span className="text-ink-muted">越界/外链</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-err">
                              <Link2Off className="h-3.5 w-3.5" />
                              断链
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-5 py-12 text-center text-xs text-ink-muted">
                未检测到 Markdown 本地文件引用关系。
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
