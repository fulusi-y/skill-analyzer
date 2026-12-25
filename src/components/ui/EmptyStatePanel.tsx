import type { ReactNode } from 'react';

interface EmptyStatePanelProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyStatePanel({
  title,
  description,
  action,
  className = '',
}: EmptyStatePanelProps) {
  return (
    <div
      className={`rounded-panel border border-dashed border-line-strong px-8 py-14 text-center ${className}`}
    >
      <p className="font-display text-lg font-semibold tracking-tight text-ink">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-ink-muted">
          {description}
        </p>
      )}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
