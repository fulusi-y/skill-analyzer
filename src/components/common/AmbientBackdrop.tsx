import type { VisualThemeId } from '@/src/types';

interface AmbientBackdropProps {
  theme: VisualThemeId;
}

export function AmbientBackdrop({ theme }: AmbientBackdropProps) {
  const textureClass =
    theme === 'editorial'
      ? 'ambient-grid-editorial'
      : theme === 'console'
        ? 'ambient-grid-console'
        : 'ambient-grid-precision';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Subtle drifting radial skylight blooms (compositor-only transform) */}
      <div
        className="animate-ambient-slow absolute -top-[18%] left-[12%] h-[620px] w-[780px] rounded-full"
        style={{
          background: 'radial-gradient(circle at center, var(--ds-bloom-1) 0%, transparent 66%)',
          filter: 'blur(36px)',
        }}
      />
      <div
        className="animate-ambient-reverse absolute -top-[10%] right-[4%] h-[520px] w-[640px] rounded-full"
        style={{
          background: 'radial-gradient(circle at center, var(--ds-bloom-2) 0%, transparent 68%)',
          filter: 'blur(42px)',
        }}
      />
      <div
        className="animate-ambient-slow absolute bottom-[-16%] left-[38%] h-[560px] w-[720px] rounded-full"
        style={{
          background: 'radial-gradient(circle at center, var(--ds-bloom-3) 0%, transparent 70%)',
          filter: 'blur(48px)',
        }}
      />

      {/* Theme-specific architectural texture overlay */}
      <div className={`absolute inset-0 ${textureClass}`} />
    </div>
  );
}
