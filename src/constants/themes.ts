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
    desc: '矿瓷冷白与钴蓝天光点阵',
    fontHint: 'Plus Jakarta Sans',
    swatchLight: ['#f4f6fb', '#1d5bff'],
    swatchDark: ['#070a11', '#5b8cff'],
  },
  {
    id: 'editorial',
    label: '纸感研报',
    desc: '棉纸暖白与松青衬线排印',
    fontHint: 'Source Serif 4',
    swatchLight: ['#f7f4ee', '#0e6962'],
    swatchDark: ['#0f0e0c', '#2dd4bf'],
  },
  {
    id: 'console',
    label: '暗房工台',
    desc: '钛灰工程网格与紧凑仪表面板',
    fontHint: 'Outfit + Mono',
    swatchLight: ['#f2f3f7', '#4b46e5'],
    swatchDark: ['#07080b', '#818cf8'],
  },
];
