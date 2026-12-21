import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT_EXPO } from '@/src/constants/motion';
import { useEscapeKey } from '@/src/hooks/useEscapeKey';

interface SlideOverDrawerProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  widthClassName?: string;
  children: ReactNode;
}

export function SlideOverDrawer({
  open,
  onClose,
  ariaLabel,
  widthClassName = 'w-full max-w-[820px]',
  children,
}: SlideOverDrawerProps) {
  useEscapeKey(open, onClose);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className={`relative z-10 flex h-full ${widthClassName} flex-col border-l border-line-strong bg-surface-solid`}
            style={{ boxShadow: 'var(--ds-shadow-float)' }}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
