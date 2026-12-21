import { create } from 'zustand';
import {
  DARK_STORAGE_KEY,
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  VISUAL_STORAGE_KEY,
} from '@/src/constants/themes';
import type { VisualThemeId } from '@/src/types';

function readInitialDark(): boolean {
  try {
    return localStorage.getItem(DARK_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

function readInitialVisualTheme(): VisualThemeId {
  try {
    const saved = localStorage.getItem(VISUAL_STORAGE_KEY);
    if (saved === 'precision' || saved === 'editorial' || saved === 'console') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'precision';
}

function readInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface ThemeState {
  dark: boolean;
  visualTheme: VisualThemeId;
  sidebarCollapsed: boolean;
  toggleDark: () => void;
  setDark: (dark: boolean) => void;
  setVisualTheme: (theme: VisualThemeId) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  dark: readInitialDark(),
  visualTheme: readInitialVisualTheme(),
  sidebarCollapsed: readInitialSidebarCollapsed(),

  toggleDark: () =>
    set((state) => {
      const next = !state.dark;
      try {
        localStorage.setItem(DARK_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {
        // Ignore storage errors
      }
      return { dark: next };
    }),

  setDark: (dark) => {
    try {
      localStorage.setItem(DARK_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
    set({ dark });
  },

  setVisualTheme: (visualTheme) => {
    try {
      localStorage.setItem(VISUAL_STORAGE_KEY, visualTheme);
    } catch {
      // Ignore storage errors
    }
    set({ visualTheme });
  },

  setSidebarCollapsed: (sidebarCollapsed) => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, sidebarCollapsed ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
    set({ sidebarCollapsed });
  },
}));
