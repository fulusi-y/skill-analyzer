import type { AnalysisLevel } from '@/src/types';

export interface AnalysisLevelOption {
  id: AnalysisLevel;
  label: string;
  summary: string;
  description: string;
}

export const ANALYSIS_LEVEL_OPTIONS: AnalysisLevelOption[] = [
  {
    id: 'quick',
    label: 'quick',
    summary: '3 项核心产物',
    description: '证据索引、机制与触发审计、五维审查',
  },
  {
    id: 'standard',
    label: 'standard',
    summary: '5 项完整建模',
    description: '含系统/数据建模及基线对照评测',
  },
  {
    id: 'deep',
    label: 'deep',
    summary: '5 项含实测验证',
    description: '含真实或半程实测对照（外部授权型诚实预留）',
  },
];
