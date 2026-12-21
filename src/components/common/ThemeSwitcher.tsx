import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Palette } from 'lucide-react';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { THEME_OPTIONS } from '@/src/constants/themes';
import { useClickOutside } from '@/src/hooks/useClickOutside';
import { useEscapeKey } from '@/src/hooks/useEscapeKey';
import type { VisualThemeId } from '@/src/types';

interface ThemeSwitcherProps {
  value: VisualThemeId;
  dark: boolean;
  onChange: (theme: VisualThemeId) => void;
}

export function ThemeSwitcher({ value, dark, onChange }: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const current = THEME_OPTIONS.find((t) => t.id === value) || THEME_OPTIONS[0];

  useClickOutside(open, containerRef, () => setOpen(false));
  useEscapeKey(open, () => setOpen(false));

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="切换视觉方向"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-line bg-surface px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-line-strong hover:bg-surface-hover hover:text-ink"
      >
        <Palette className="h-3.5 w-3.5 text-brand" />
        <span className="hidden sm:inline">{current.label}</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            className="ds-float absolute right-0 z-50 mt-2 w-64 origin-top-right p-1.5"
          >
            <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-ink-muted">
              视觉语言 · 实时切换
            </div>
            <div className="space-y-0.5">
              {THEME_OPTIONS.map((opt) => {
                const active = opt.id === value;
                const [bg, accent] = dark ? opt.swatchDark : opt.swatchLight;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onChange(opt.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-inner px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'bg-brand-soft text-ink'
                        : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line"
                      style={{ backgroundColor: bg }}
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <span>{opt.label}</span>
                        <span className="font-mono text-[10px] font-normal text-ink-faint">
                          {opt.fontHint}
                        </span>
                      </div>
                      <div className="truncate text-[11px] text-ink-muted">{opt.desc}</div>
                    </div>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-brand" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
