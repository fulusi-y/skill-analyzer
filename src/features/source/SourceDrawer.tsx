import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, WrapText, X } from 'lucide-react';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { useEscapeKey } from '@/src/hooks/useEscapeKey';
import { fetchProjectSource } from '@/src/lib/api';
import type { SourceTarget } from '@/src/types';
import { formatBytes } from '@/src/utils/format';

interface SourceDrawerProps {
  projectId: string | null;
  target: SourceTarget | null;
  onClose: () => void;
}

const INITIAL_LINE_LIMIT = 1500;

export function SourceDrawer({ projectId, target, onClose }: SourceDrawerProps) {
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [showAllLines, setShowAllLines] = useState(false);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!projectId || !target) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setContent('');
    setShowAllLines(false);

    fetchProjectSource(projectId, target.path)
      .then((res) => {
        if (!cancelled) {
          setContent(res.content);
          setLoading(false);
          if (target.line && target.line > INITIAL_LINE_LIMIT) {
            setShowAllLines(true);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '读取源码失败');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, target]);

  useEffect(() => {
    if (target && !loading && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [target, loading, content, showAllLines]);

  useEffect(() => {
    if (target) {
      closeBtnRef.current?.focus();
    }
  }, [target]);

  useEscapeKey(Boolean(target), onClose);

  const lines = useMemo(() => (content ? content.split(/\r?\n/) : []), [content]);
  const byteSize = useMemo(() => (content ? new Blob([content]).size : 0), [content]);
  const isTruncated = !showAllLines && lines.length > INITIAL_LINE_LIMIT;
  const visibleLines = useMemo(
    () => (isTruncated ? lines.slice(0, INITIAL_LINE_LIMIT) : lines),
    [isTruncated, lines],
  );

  const handleCopyPath = async () => {
    if (!target) return;
    const label = target.line ? `${target.path}:${target.line}` : target.path;
    try {
      await navigator.clipboard.writeText(label);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <AnimatePresence>
      {target && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="源码检查器"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[3px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.5 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className="relative z-10 flex h-full w-full max-w-4xl flex-col border-l border-line-strong bg-surface-solid shadow-2xl"
          >
            <header className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-medium text-ink-muted">
                  <span>快照源码</span>
                  {!loading && !error && lines.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {lines.length.toLocaleString()} 行 · {formatBytes(byteSize)}
                      </span>
                    </>
                  )}
                </div>
                <h2 className="mt-0.5 truncate font-mono text-sm font-semibold text-ink">
                  {target.path}
                  {target.line ? `:${target.line}` : ''}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWrapLines((prev) => !prev)}
                  aria-pressed={wrapLines}
                  title="切换自动换行"
                  className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border px-2.5 text-xs font-medium transition-colors ${
                    wrapLines
                      ? 'border-brand/40 bg-brand-soft text-brand'
                      : 'border-line bg-surface text-ink-secondary hover:bg-surface-hover'
                  }`}
                >
                  <WrapText className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">换行</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-ok" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? '已复制' : '复制路径'}</span>
                </button>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={onClose}
                  aria-label="关闭源码检查器"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary transition-colors hover:bg-surface-hover"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-auto bg-code-bg p-4 font-mono text-xs leading-6">
              {loading ? (
                <div className="space-y-2 p-2">
                  {Array.from({ length: 14 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-4 animate-pulse rounded bg-surface-subtle"
                      style={{ width: `${62 + ((idx * 17) % 36)}%` }}
                    />
                  ))}
                </div>
              ) : error ? (
                <div className="rounded-control border border-err/30 bg-err-soft p-4 text-sm text-err">
                  {error}
                </div>
              ) : (
                <>
                  <div className={wrapLines ? 'w-full' : 'min-w-max'}>
                    {visibleLines.map((lineText, idx) => {
                      const lineNum = idx + 1;
                      const isHighlighted = target.line === lineNum;
                      return (
                        <div
                          key={lineNum}
                          ref={isHighlighted ? activeLineRef : undefined}
                          className={`flex gap-4 rounded-sm px-2.5 py-0.5 transition-colors ${
                            isHighlighted
                              ? 'bg-warn-soft text-ink ring-1 ring-warn/30'
                              : 'text-ink-secondary hover:bg-surface-hover'
                          }`}
                        >
                          <span className="w-10 shrink-0 select-none text-right tabular-nums text-ink-faint">
                            {lineNum}
                          </span>
                          <span
                            className={
                              wrapLines ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'
                            }
                          >
                            {lineText || ' '}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {isTruncated && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface-solid px-4 py-3 font-sans text-xs">
                      <span className="text-ink-muted">
                        文件较大（共 {lines.length.toLocaleString()} 行），为保持流畅已默认展示前{' '}
                        {INITIAL_LINE_LIMIT.toLocaleString()} 行。
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllLines(true)}
                        className="font-medium text-brand hover:underline"
                      >
                        展开剩余 {(lines.length - INITIAL_LINE_LIMIT).toLocaleString()} 行
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
