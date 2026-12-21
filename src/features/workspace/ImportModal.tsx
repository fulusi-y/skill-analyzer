import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { ANALYSIS_LEVEL_OPTIONS } from '@/src/data/analysisLevels';
import { useEscapeKey } from '@/src/hooks/useEscapeKey';
import { initSkillProject } from '@/src/lib/api';
import type { AnalysisLevel } from '@/src/types';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (projectId: string) => void;
}

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [source, setSource] = useState('./skills/skill-analyzer');
  const [level, setLevel] = useState<AnalysisLevel>('standard');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(open, onClose);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!source.trim()) {
      setError('请输入本地路径、ZIP 路径或 Git 仓库地址');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await initSkillProject(source.trim(), level);
      onImported(res.project_id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="导入 Skill 源码"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[3px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="ds-float relative z-10 w-full max-w-lg p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold tracking-tight text-ink">
                  导入 Skill 至工作区
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  调用 Python 确定性引擎创建不可变快照并执行静态与安全预扫，不会运行任何目标脚本。
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭弹窗"
                className="inline-flex h-8 w-8 items-center justify-center rounded-control text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="skill-source-input"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  源码路径或仓库地址（支持本地目录 / .zip / Git 仓库或 GitHub 子目录链接）
                </label>
                <input
                  id="skill-source-input"
                  type="text"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="./skills/skill-analyzer 或 https://github.com/..."
                  className="mt-1.5 w-full rounded-control border border-line bg-surface-subtle px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface-solid focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-ink-secondary">分析深度契约</span>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {ANALYSIS_LEVEL_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLevel(opt.id)}
                      title={opt.description}
                      className={`rounded-control border px-3 py-2.5 text-left transition-all ${
                        level === opt.id
                          ? 'border-brand/50 bg-brand-soft text-ink'
                          : 'border-line bg-surface text-ink-secondary hover:bg-surface-hover'
                      }`}
                    >
                      <div className="text-xs font-semibold capitalize">{opt.label}</div>
                      <div className="mt-0.5 text-[11px] text-ink-muted">{opt.summary}</div>
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div className="rounded-control border border-err/30 bg-err-soft px-3 py-2 text-xs text-err">
                  {error}
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="whitespace-nowrap rounded-control border border-line px-4 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="ds-btn-primary whitespace-nowrap rounded-control px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {submitting ? '正在导入并扫描...' : '初始化快照与静态扫描'}
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
