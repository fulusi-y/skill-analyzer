import type { VisualThemeId } from '@/src/types';

export const DARK_STORAGE_KEY = 'skill-analyzer-workbench-theme';
export const VISUAL_STORAGE_KEY = 'skill-analyzer-visual-theme';
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'skill-analyzer-sidebar-collapsed';

export interface ThemeOption {
  id: VisualThemeId;
  label: string;
  desc: string;
  fontHint: string;
  swatchLight: [string, string];
  swatchDark: [string, string];
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'precision',
    label: '瑞士精密',
    desc: '冷瓷档案纸与钴蓝制图细线',
    fontHint: 'Plus Jakarta Sans',
    swatchLight: ['#f5f6f8', '#1b4fd6'],
    swatchDark: ['#0b0e13', '#7098ff'],
  },
  {
    id: 'editorial',
    label: '纸感研报',
    desc: '棉纸暖白与松青衬线排印',
    fontHint: 'Source Serif 4',
    swatchLight: ['#f7f3eb', '#0f5c55'],
    swatchDark: ['#12100d', '#48cbb9'],
  },
  {
    id: 'console',
    label: '暗房工台',
    desc: '钛灰建筑网格与克制靛墨',
    fontHint: 'Outfit + Mono',
    swatchLight: ['#f2f3f5', '#3e3bc9'],
    swatchDark: ['#090a0d', '#959dfb'],
  },
];
