import type { VisualThemeId } from '@/src/types';

interface AmbientBackdropProps {
  theme: VisualThemeId;
}

/**
 * Tactile architectural backdrop:
 * - Solid canvas ground with delicate micro-grain SVG filter
 * - Theme-specific drafting lines / editorial rules (zero gradient blobs)
 * - Subtle geometric registration accents in the far right margin
 */
export function AmbientBackdrop({ theme }: AmbientBackdropProps) {
  const textureClass =
    theme === 'editorial'
      ? 'backdrop-texture-editorial'
      : theme === 'console'
        ? 'backdrop-texture-console'
        : 'backdrop-texture-precision';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Architectural hairline drafting / ledger grid */}
      <div className={`absolute inset-0 ${textureClass}`} />

      {/* Subtle tactile cotton/vellum grain (SVG turbulence, very low opacity) */}
      <svg
        className="absolute inset-0 h-full w-full"
        style={{ opacity: 'var(--ds-grain-opacity)' }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="archival-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.72"
            numOctaves="2"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#archival-grain)" />
      </svg>

      {/* Whisper-quiet architectural compass / registration motif in upper-right space */}
      <svg
        viewBox="0 0 420 420"
        fill="none"
        className="absolute -top-24 -right-24 hidden h-[420px] w-[420px] lg:block"
        style={{ opacity: theme === 'editorial' ? 0.08 : 0.065 }}
      >
        <circle cx="240" cy="180" r="158" stroke="var(--ds-ink)" strokeWidth="0.75" />
        <circle
          cx="240"
          cy="180"
          r="112"
          stroke="var(--ds-ink)"
          strokeWidth="0.75"
          strokeDasharray="3 6"
        />
        <line x1="240" y1="0" x2="240" y2="380" stroke="var(--ds-ink)" strokeWidth="0.6" />
        <line x1="40" y1="180" x2="420" y2="180" stroke="var(--ds-ink)" strokeWidth="0.6" />
      </svg>
    </div>
  );
}
