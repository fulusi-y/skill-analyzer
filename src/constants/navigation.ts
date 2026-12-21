import type { TabId } from '@/src/types';

export interface WorkbenchTabMeta {
  id: TabId;
  label: string;
  subtitle: string;
}

export const WORKBENCH_TABS: WorkbenchTabMeta[] = [
  { id: 'decision', label: '概览', subtitle: '一句话看懂它能做什么、核心步骤与怎么直接用' },
  { id: 'guide', label: '流程与用法', subtitle: '白话步骤走读、适用场景、设计亮点与说明原文' },
  { id: 'audit', label: '安全与质量', subtitle: '安不安全、用前留意项、实测效果与完整报告' },
  { id: 'files', label: '技术与源码', subtitle: '目录树、按需查看源码与资源体积分布' },
];
