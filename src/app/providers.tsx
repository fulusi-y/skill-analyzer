import { useEffect, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { useThemeStore } from '@/src/stores/useThemeStore';
import { useWorkbenchStore } from '@/src/stores/useWorkbenchStore';

interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  const dark = useThemeStore((s) => s.dark);
  const visualTheme = useThemeStore((s) => s.visualTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', visualTheme);
  }, [visualTheme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useWorkbenchStore.getState().setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
