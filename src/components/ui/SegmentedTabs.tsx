import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { SPRING_UI } from '@/src/constants/motion';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: ReactNode;
}

interface SegmentedTabsProps<T extends string> {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedTabsProps<T>) {
  const padCls = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-control border border-line bg-surface-subtle p-1 ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-inner ${padCls} transition-colors ${
              active ? 'font-semibold text-ink' : 'font-medium text-ink-muted hover:text-ink'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_UI}
                className="absolute inset-0 rounded-inner bg-surface-solid shadow-xs"
              />
            )}
            {item.icon && <span className="relative z-10 inline-flex shrink-0">{item.icon}</span>}
            <span className="relative z-10">{item.label}</span>
            {item.count !== undefined && (
              <span
                className={`relative z-10 font-mono text-[10px] tabular-nums ${
                  active ? 'text-brand' : 'text-ink-faint'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
