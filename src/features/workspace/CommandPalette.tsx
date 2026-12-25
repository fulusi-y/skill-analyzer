import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Compass,
  FileCode2,
  FolderOpen,
  Moon,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { WORKBENCH_TABS } from '@/src/constants/navigation';
import { THEME_OPTIONS } from '@/src/constants/themes';
import type {
  ProjectPayload,
  SourceTarget,
  TabId,
  VisualThemeId,
  WorkspaceIndex,
} from '@/src/types';
import { isSkillRuntimePath, parseSourceLocator } from '@/src/utils/sourceLocator';

interface CommandItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  icon: ReactNode;
  keywords?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  workspace: WorkspaceIndex | null;
  project: ProjectPayload | null;
  dark: boolean;
  onSelectProject: (projectId: string) => void;
  onNavigateTab: (tab: TabId) => void;
  onOpenSkillReader?: () => void;
  onOpenSource: (target: SourceTarget) => void;
  onSelectEvidence: (evidenceId: string) => void;
  onToggleDark: () => void;
  onSetTheme: (theme: VisualThemeId) => void;
  onRefreshWorkspace: () => void;
}

export function CommandPalette({
  open,
  onClose,
  workspace,
  project,
  dark,
  onSelectProject,
  onNavigateTab,
  onOpenSkillReader,
  onOpenSource,
  onSelectEvidence,
  onToggleDark,
  onSetTheme,
  onRefreshWorkspace,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const out: CommandItem[] = [];

    WORKBENCH_TABS.forEach((t, idx) => {
      out.push({
        id: `tab-${t.id}`,
        group: '视图导航',
        title: `${idx + 1}. ${t.label}`,
        subtitle: t.subtitle,
        icon: <Compass className="h-3.5 w-3.5" />,
        onSelect: () => {
          onNavigateTab(t.id);
          onClose();
        },
      });
    });

    if (onOpenSkillReader) {
      out.push({
        id: 'shortcut-skillmd',
        group: '视图导航',
        title: '阅读说明原文',
        subtitle: '带目录与基础信息卡片的排版阅读视图',
        icon: <BookOpen className="h-3.5 w-3.5" />,
        onSelect: () => {
          onOpenSkillReader();
          onClose();
        },
      });
    }

    Object.values(workspace?.projects || {}).forEach((p) => {
      out.push({
        id: `proj-${p.project_id}`,
        group: '切换项目',
        title: p.skill_name,
        subtitle: p.project_id,
        keywords: `${p.domain} ${p.sub_domain || ''}`,
        icon: <FolderOpen className="h-3.5 w-3.5" />,
        onSelect: () => {
          onSelectProject(p.project_id);
          onClose();
        },
      });
    });

    if (project) {
      (project.artifacts.mechanism?.key_techniques || []).forEach((tech, i) => {
        const parsed = parseSourceLocator(tech.source_ref);
        out.push({
          id: `tech-${i}`,
          group: '核心技巧与心法',
          title: tech.title,
          subtitle: tech.source_ref || '跳回总览查看详情',
          keywords: tech.why_it_works,
          icon: <Sparkles className="h-3.5 w-3.5" />,
          onSelect: () => {
            if (parsed) {
              onOpenSource(parsed);
            } else {
              onNavigateTab('guide');
            }
            onClose();
          },
        });
      });

      (project.artifacts.review?.issues || []).forEach((issue) => {
        out.push({
          id: `issue-${issue.id}`,
          group: '安全与质量问题',
          title: `[${issue.severity}] ${issue.title}`,
          subtitle: `${issue.file_path}${issue.line_start ? `:${issue.line_start}` : ''}`,
          keywords: issue.recommendation,
          icon: <AlertCircle className="h-3.5 w-3.5" />,
          onSelect: () => {
            if (issue.evidence_ids[0]) {
              onSelectEvidence(issue.evidence_ids[0]);
            } else {
              onNavigateTab('audit');
            }
            onClose();
          },
        });
      });

      (project.artifacts.evidence?.evidence || []).slice(0, 14).forEach((ev) => {
        out.push({
          id: `ev-${ev.evidence_id}`,
          group: '证据索引',
          title: ev.evidence_id,
          subtitle: ev.locator,
          keywords: ev.excerpt_or_observation || '',
          icon: <BookOpen className="h-3.5 w-3.5" />,
          onSelect: () => {
            onSelectEvidence(ev.evidence_id);
            onClose();
          },
        });
      });

      const skillRoot = project.artifacts.static?.skill_root;
      (project.artifacts.static?.files || [])
        .filter((f) => isSkillRuntimePath(f.path, f.role, skillRoot))
        .slice(0, 24)
        .forEach((f) => {
          out.push({
            id: `file-${f.path}`,
            group: '查看源码文件',
            title: f.path,
            subtitle: `~${f.est_tokens} tok`,
            icon: <FileCode2 className="h-3.5 w-3.5" />,
            onSelect: () => {
              onOpenSource({ path: f.path });
              onClose();
            },
          });
        });
    }

    out.push(
      {
        id: 'act-refresh',
        group: '快捷操作',
        title: '刷新同步工作区档案',
        subtitle: workspace?.workspace_display || './.skill-analyzer-workspace',
        icon: <RefreshCw className="h-3.5 w-3.5" />,
        onSelect: () => {
          onClose();
          onRefreshWorkspace();
        },
      },
      {
        id: 'act-dark',
        group: '快捷操作',
        title: dark ? '切换至浅色模式' : '切换至夜间模式',
        subtitle: '实时适配全局光学对比度',
        icon: dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        onSelect: () => {
          onToggleDark();
          onClose();
        },
      },
      ...THEME_OPTIONS.map((t) => ({
        id: `theme-${t.id}`,
        group: '视觉主题',
        title: `切换为：${t.label}`,
        subtitle: t.desc,
        icon: <Palette className="h-3.5 w-3.5" />,
        onSelect: () => {
          onSetTheme(t.id);
          onClose();
        },
      })),
    );

    return out;
  }, [
    workspace,
    project,
    dark,
    onClose,
    onNavigateTab,
    onRefreshWorkspace,
    onOpenSkillReader,
    onOpenSource,
    onSelectEvidence,
    onSelectProject,
    onSetTheme,
    onToggleDark,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        (item.subtitle || '').toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.keywords || '').toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-idx="${activeIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const grouped = useMemo(() => {
    const groups: Array<{ name: string; rows: Array<{ item: CommandItem; idx: number }> }> = [];
    const lookup = new Map<string, Array<{ item: CommandItem; idx: number }>>();
    filtered.forEach((item, idx) => {
      let arr = lookup.get(item.group);
      if (!arr) {
        arr = [];
        lookup.set(item.group, arr);
        groups.push({ name: item.group, rows: arr });
      }
      arr.push({ item, idx });
    });
    return groups;
  }, [filtered]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="全局快速跳转"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            className="ds-float relative z-10 w-full max-w-xl overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
              <Search className="h-4 w-4 shrink-0 text-ink-muted" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索 Skill、视图、技巧、问题、证据 ID 或源码文件..."
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <kbd className="shrink-0 rounded-inner border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                Esc
              </kbd>
            </div>

            <div ref={listRef} className="max-h-[54vh] overflow-y-auto p-2">
              {grouped.length ? (
                grouped.map((group) => (
                  <div key={group.name} className="mb-2 last:mb-0">
                    <div className="px-2.5 py-1.5 text-[11px] font-medium text-ink-faint">
                      {group.name}
                    </div>
                    <div className="space-y-0.5">
                      {group.rows.map(({ item, idx }) => {
                        const active = idx === activeIndex;
                        return (
                          <button
                            key={item.id}
                            data-idx={idx}
                            type="button"
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={item.onSelect}
                            className={`flex w-full items-center gap-3 rounded-inner px-3 py-2 text-left text-xs transition-colors ${
                              active
                                ? 'bg-brand-soft text-ink'
                                : 'text-ink-secondary hover:bg-surface-hover'
                            }`}
                          >
                            <span className={active ? 'text-brand' : 'text-ink-muted'}>
                              {item.icon}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-medium">
                              {item.title}
                            </span>
                            {item.subtitle && (
                              <span className="max-w-[40%] shrink-0 truncate font-mono text-[11px] text-ink-faint">
                                {item.subtitle}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-10 text-center text-xs text-ink-muted">
                  没有匹配 “{query}” 的结果。
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-line bg-surface-subtle px-4 py-2 text-[11px] text-ink-muted">
              <span>↑↓ 选择 · Enter 打开</span>
              <span className="font-mono">⌘K / Ctrl+K</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
