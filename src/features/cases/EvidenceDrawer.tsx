import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, FileCode2, X } from 'lucide-react';
import { EVIDENCE_KIND_LABELS } from '@/src/constants/labels';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { useEscapeKey } from '@/src/hooks/useEscapeKey';
import type { EvidenceArtifact, SourceTarget } from '@/src/types';
import { formatShortTime } from '@/src/utils/format';
import { parseSourceLocator } from '@/src/utils/sourceLocator';

interface EvidenceDrawerProps {
  evidenceId: string | null;
  evidence: EvidenceArtifact | null;
  onClose: () => void;
  onOpenSource: (target: SourceTarget) => void;
  onOpenInAudit: (evidenceId: string) => void;
}

const CONFIDENCE_LABELS: Record<string, { label: string; className: string }> = {
  high: { label: '高置信', className: 'text-ok' },
  medium: { label: '中置信', className: 'text-warn' },
  low: { label: '低置信', className: 'text-ink-muted' },
};

export function EvidenceDrawer({
  evidenceId,
  evidence,
  onClose,
  onOpenSource,
  onOpenInAudit,
}: EvidenceDrawerProps) {
  useEscapeKey(Boolean(evidenceId), onClose);

  const item = evidenceId
    ? evidence?.evidence?.find((e) => e.evidence_id === evidenceId) || null
    : null;
  const sourceLoc = item ? parseSourceLocator(item.locator) : null;
  const conf = item ? CONFIDENCE_LABELS[item.confidence] || CONFIDENCE_LABELS.medium : null;

  return (
    <AnimatePresence>
      {evidenceId && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="证据详情"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: '100%', opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.6 }}
            transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
            className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-line-strong bg-surface-solid shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
                  <span className="font-mono font-semibold text-brand">{evidenceId}</span>
                  {item && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{EVIDENCE_KIND_LABELS[item.kind] || item.kind}</span>
                      {conf && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={conf.className}>{conf.label}</span>
                        </>
                      )}
                    </>
                  )}
                </div>
                <h2 className="mt-1 font-display text-base font-semibold text-ink">
                  就地查看依据详情
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭证据详情"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-ink-secondary transition-colors hover:border-ink hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 text-xs">
              {item ? (
                <>
                  <div className="space-y-1.5 border-b border-line-subtle pb-5">
                    <div className="text-[11px] text-ink-faint">定位</div>
                    <div className="font-mono text-[12px] break-all text-ink">{item.locator}</div>
                    {sourceLoc && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenSource(sourceLoc);
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 font-medium text-brand hover:underline"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        <span>在源码检查器中打开</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] text-ink-faint">摘录或观察记录</div>
                    <p className="text-[13px] leading-[1.85] text-ink-secondary">
                      {item.excerpt_or_observation || '（暂无摘录说明）'}
                    </p>
                  </div>

                  <div className="border-t border-line-subtle pt-4 text-[11px] text-ink-faint">
                    记录时间：{formatShortTime(item.collected_at)}
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-ink-muted">
                  未在当前项目的 <code className="font-mono">02_evidence.json</code> 中找到{' '}
                  <span className="font-mono text-ink">{evidenceId}</span>。
                </div>
              )}
            </div>

            {item && (
              <footer className="flex items-center justify-between gap-3 border-t border-line px-6 py-3.5 text-xs">
                <span className="text-ink-faint">不打断当前阅读位置</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInAudit(evidenceId);
                  }}
                  className="inline-flex items-center gap-1 font-medium text-ink-secondary transition-colors hover:text-brand"
                >
                  <span>去「安全与质量」查看关联问题</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </footer>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
