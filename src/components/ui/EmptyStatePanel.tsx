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
    <div className={`ds-panel border-dashed p-10 text-center ${className}`}>
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="mx-auto mt-1.5 max-w-md text-xs text-ink-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
