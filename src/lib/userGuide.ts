import type { CapabilitySignal } from '@/src/lib/capabilities';
import type {
  EvaluationArtifact,
  MechanismArtifact,
  ReviewArtifact,
  StaticArtifact,
  SystemModelArtifact,
} from '@/src/types';

export interface SimpleFlowStep {
  title: string;
  description: string;
  /** Optional link to the underlying technical workflow step for progressive disclosure */
  nodeId?: string;
  sourceRef?: string;
}

export interface PlainUserGuide {
  oneLiner: string;
  subDescription: string;
  inputs: string[];
  outputs: string[];
  bestFor: string[];
  notFor: string[];
  simpleFlow: SimpleFlowStep[];
  examplePrompts: string[];
  avoidPromptNote: string | null;
  safetyNote: string;
  safetyLevel: 'safe' | 'caution' | 'hold' | 'pending';
  safetyHeadline: string;
  installNeed: string;
  fileImpact: string;
  networkImpact: string;
  hasNativeUserGuide: boolean;
}

const ENG_PARENS_RE = /\s*[（(][a-zA-Z0-9_./:-]{2,32}[)）]\s*/g;
const TECH_TERM_MAP: Array<[RegExp, string]> = [
  [/\bAST\+正则\b/gi, '代码与文本'],
  [/\bPython AST\b/gi, '代码结构'],
  [/\bAST\b/g, '代码结构'],
  [/\bSHA-256\s*/gi, ''],
  [/\bCLI\b/g, '命令行工具'],
  [/\bSchema\s*与\s*ID\s*唯一校验\b/gi, '格式校验'],
  [/\bSchema\b/gi, '格式规范'],
  [/\bCRUD\b/g, '读写'],
  [/\bDiff\b/gi, '修改对比'],
  [/\bToken\s*预算/gi, '对话开销'],
  [/\bTokens?\b/gi, '篇幅开销'],
  [/\bFrontmatter\b/gi, '基础信息'],
  [/\bSKILL\.md\b/gi, '说明文件'],
  [/\bworking-copy\b/gi, '独立副本'],
  [/\bapprove\s*门禁\b/gi, '人工确认'],
  [/\bapprove\b/gi, '人工确认'],
  [/\bPrompt Injection\b/gi, '恶意指令'],
  [/\bPrompt\b/gi, '提示语'],
  [/\bwhite-?box|白盒/gi, '深度'],
  [/\b0[0-7]_[a-z_]+\.json\b/gi, '阶段结果'],
  [/（v\d+\.\d+）/gi, ''],
];

/** Clean raw engineering text for fallback display on legacy artifacts lacking user_guide. */
export function humanizeText(raw?: string): string {
  if (!raw) return '';
  let text = raw.replace(ENG_PARENS_RE, ' ').trim();
  for (const [pattern, replacement] of TECH_TERM_MAP) {
    text = text.replace(pattern, replacement);
  }
  return text
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([，。；：、])/g, '$1')
    .replace(/([，。；：、])\s+/g, '$1')
    .replace(/^[·•\-–—\s]+/, '')
    .trim();
}

function shortStepTitle(raw: string, fallbackIndex: number): string {
  const cleaned = humanizeText(raw)
    .replace(/^判断是否/, '判断是否')
    .replace(/与.*$/, '')
    .replace(/并.*$/, '')
    .replace(/（.*$/, '')
    .trim();
  if (!cleaned) return `第 ${fallbackIndex + 1} 步`;
  return cleaned.length > 9 ? `${cleaned.slice(0, 9)}` : cleaned;
}

function extractFirstSentence(raw?: string): string {
  const cleaned = humanizeText(raw);
  if (!cleaned) return '';
  const match = cleaned.match(/^[^。！？!?；;]+[。！？!?]?/);
  return match ? match[0].trim() : cleaned;
}

function deriveInputsFallback(st: StaticArtifact | null, mc: MechanismArtifact | null): string[] {
  const text = `${mc?.summary || ''} ${mc?.goal?.core_problem || ''} ${(mc?.goal?.in_scope || []).join(' ')} ${st?.frontmatter?.description || ''}`;
  const out: string[] = [];
  if (/本地目录|文件夹|仓库|ZIP|Git|源码/i.test(text)) out.push('目标文件夹、压缩包或仓库链接');
  if (/图片|截图|设计稿|Figma/i.test(text)) out.push('截图或设计参考');
  if (/网址|URL|链接/i.test(text) && !out.some((x) => x.includes('链接'))) out.push('相关网页或文档链接');
  if (/两份|对比/.test(text)) out.push('要对比的对象');
  if (out.length === 0) out.push('用一句话描述你的任务和目标');
  return out.slice(0, 2);
}

function deriveOutputsFallback(st: StaticArtifact | null, mc: MechanismArtifact | null): string[] {
  const text = `${mc?.summary || ''} ${mc?.goal?.success_criteria || ''} ${(mc?.goal?.in_scope || []).join(' ')} ${st?.frontmatter?.description || ''}`;
  const out: string[] = [];
  if (/报告|清单|审计|评估|审查/i.test(text)) out.push('结构化分析报告与建议');
  if (/重构|修改|优化|改动|生成|构建|创建/i.test(text)) out.push('改动后的结果或方案对比');
  if (/对比/.test(text) && !out.some((x) => x.includes('对比'))) out.push('差异与冲突对比说明');
  if (out.length === 0) out.push('可直接参考的执行结果或建议');
  return out.slice(0, 2);
}

function compressWorkflowToSimpleFlow(mc: MechanismArtifact | null): SimpleFlowStep[] {
  const nodes = mc?.workflow?.nodes || [];
  if (nodes.length === 0) return [];

  // Keep <= 5 human-readable steps by sampling milestone phases when legacy workflows are long
  if (nodes.length <= 5) {
    return nodes.map((node, idx) => ({
      title: shortStepTitle(node.label, idx),
      description: humanizeText(node.label),
      nodeId: node.id,
      sourceRef: node.source_ref,
    }));
  }

  // Group into 5 balanced stages (start, early, middle, late/gate, finish)
  const indices = [
    0,
    Math.floor((nodes.length - 1) * 0.25),
    Math.floor((nodes.length - 1) * 0.5),
    Math.floor((nodes.length - 1) * 0.78),
    nodes.length - 1,
  ];
  const uniqueIdx = Array.from(new Set(indices));
  return uniqueIdx.map((i, stepPos) => {
    const node = nodes[i];
    const desc = humanizeText(node.label);
    return {
      title: shortStepTitle(node.label, stepPos),
      description: desc,
      nodeId: node.id,
      sourceRef: node.source_ref,
    };
  });
}

function deriveSafety(
  st: StaticArtifact | null,
  rv: ReviewArtifact | null,
  caps: CapabilitySignal[],
): {
  level: PlainUserGuide['safetyLevel'];
  headline: string;
  note: string;
  fileImpact: string;
  networkImpact: string;
} {
  const issues = rv?.issues || [];
  const isSolid = (c?: string) => !c || c === 'confirmed_issue' || c === 'high_risk';
  const p0Solid = issues.filter((i) => i.severity === 'P0' && isSolid(i.conclusion_type)).length;
  const p0Hyp = issues.filter((i) => i.severity === 'P0' && !isSolid(i.conclusion_type)).length;
  const p1Solid = issues.filter((i) => i.severity === 'P1' && isSolid(i.conclusion_type)).length;
  const shellCap = caps.find((c) => c.key === 'shell')?.level !== 'none';
  const fsCap = caps.find((c) => c.key === 'filesystem')?.level !== 'none';
  const netCap = caps.find((c) => c.key === 'network')?.level !== 'none';
  const globalCap = caps.find((c) => c.key === 'global_config')?.level !== 'none';
  const entryTokens = st?.token_budget?.entry_tokens ?? st?.skill_md_tokens ?? 0;
  const heavy = Boolean(st?.bloat_warning || entryTokens > 2500);

  const fileImpact = globalCap
    ? '可能修改系统或全局配置'
    : fsCap && shellCap
      ? '会运行本地命令并写入文件'
      : shellCap
        ? '会运行随包本地命令'
        : fsCap
          ? '会在当前目录创建或修改文件'
          : '不会改动你的本地文件';

  const networkImpact = netCap ? '可能会访问外部网络或服务' : '未发现主动联网行为';

  if (!rv) {
    return {
      level: 'pending',
      headline: '已完成基础检查',
      note: `${fileImpact}；${networkImpact}。详细体检尚未完成。`,
      fileImpact,
      networkImpact,
    };
  }

  if (p0Solid > 0) {
    return {
      level: 'hold',
      headline: `建议暂缓 · 有 ${p0Solid} 项阻断风险`,
      note: `检出 ${p0Solid} 项可能影响安全或正常使用的问题，建议先查看风险详情再决定。`,
      fileImpact,
      networkImpact,
    };
  }

  if (p0Hyp > 0 || p1Solid > 0 || globalCap || heavy) {
    const reasons: string[] = [];
    if (p0Hyp > 0) reasons.push(`${p0Hyp} 项待核实风险`);
    if (p1Solid > 0) reasons.push(`${p1Solid} 项用前留意项`);
    if (globalCap) reasons.push('可能改动全局配置');
    if (heavy) reasons.push('说明偏长、会多占对话空间');
    return {
      level: 'caution',
      headline: `可用，用前留意 ${reasons[0]}`,
      note: `${fileImpact}；${networkImpact}。建议先看一眼：${reasons.join('、')}。`,
      fileImpact,
      networkImpact,
    };
  }

  return {
    level: 'safe',
    headline: '放心用 · 未见高危风险',
    note: `未发现阻断或用前留意级问题。${fileImpact}；${networkImpact}。`,
    fileImpact,
    networkImpact,
  };
}

function deriveInstallNeed(st: StaticArtifact | null, sm: SystemModelArtifact | null): string {
  const scripts = st?.scripts_found || [];
  const needs: string[] = [];
  if (scripts.some((s) => s.endsWith('.py'))) needs.push('Python 3');
  if (scripts.some((s) => /\.(m?js|cjs|ts)$/.test(s))) needs.push('Node.js');
  if (scripts.some((s) => s.endsWith('.sh'))) needs.push('命令行环境');
  const requiredEnv = (sm?.integrations || []).flatMap((it) =>
    (it.env_vars || []).filter((e) => e.required).map((e) => e.name),
  );
  if (needs.length === 0 && requiredEnv.length === 0) {
    return '不用，开箱即用';
  }
  const parts: string[] = [];
  if (needs.length) parts.push(`需要 ${needs.join(' / ')}`);
  if (requiredEnv.length) parts.push('需配置密钥或参数');
  return parts.join('，');
}

export function derivePlainUserGuide(
  st: StaticArtifact | null,
  mc: MechanismArtifact | null,
  sm: SystemModelArtifact | null,
  rv: ReviewArtifact | null,
  ev: EvaluationArtifact | null,
  caps: CapabilitySignal[],
): PlainUserGuide {
  const safety = deriveSafety(st, rv, caps);
  const installNeed = deriveInstallNeed(st, sm);
  const ug = mc?.user_guide;

  const fallbackExamples = (() => {
    const fromTests = (ev?.trigger_tests || [])
      .filter((t) => t.expected_trigger)
      .slice(0, 3)
      .map((t) => t.prompt);
    if (fromTests.length) return fromTests;
    return (mc?.trigger_audit?.positive_triggers || []).slice(0, 3);
  })();

  const avoidPromptNote = (() => {
    const fromTests = (ev?.trigger_tests || []).find((t) => !t.expected_trigger);
    if (fromTests) return fromTests.prompt;
    return (mc?.trigger_audit?.negative_boundaries || [])[0] || null;
  })();

  if (ug && ug.one_liner) {
    return {
      oneLiner: ug.one_liner,
      subDescription:
        ug.best_for?.length
          ? `适合：${ug.best_for.slice(0, 2).join('、')}`
          : extractFirstSentence(st?.frontmatter?.description) || '',
      inputs: ug.inputs?.length ? ug.inputs : deriveInputsFallback(st, mc),
      outputs: ug.outputs?.length ? ug.outputs : deriveOutputsFallback(st, mc),
      bestFor: ug.best_for || mc?.goal?.in_scope || [],
      notFor: ug.not_for || mc?.goal?.out_of_scope || [],
      simpleFlow: ug.simple_flow?.length ? ug.simple_flow : compressWorkflowToSimpleFlow(mc),
      examplePrompts: ug.example_prompts?.length ? ug.example_prompts : fallbackExamples,
      avoidPromptNote,
      safetyNote: ug.safety_note || safety.note,
      safetyLevel: safety.level,
      safetyHeadline: safety.headline,
      installNeed,
      fileImpact: safety.fileImpact,
      networkImpact: safety.networkImpact,
      hasNativeUserGuide: true,
    };
  }

  // Fallback for legacy artifacts generated before user_guide existed
  const fmFirst = extractFirstSentence(st?.frontmatter?.description);
  const summaryClean = extractFirstSentence(mc?.summary);
  const oneLiner =
    fmFirst && fmFirst.length >= 10 && fmFirst.length <= 68
      ? fmFirst
      : summaryClean
        ? summaryClean.split('：')[0].trim()
        : '已导入该工具，查看下方流程与示例了解它的具体用途。';

  const subDescription =
    mc?.goal?.target_users
      ? `适合：${humanizeText(mc.goal.target_users).replace(/。$/, '')}`
      : fmFirst && fmFirst !== oneLiner
        ? fmFirst
        : '';

  return {
    oneLiner,
    subDescription,
    inputs: deriveInputsFallback(st, mc),
    outputs: deriveOutputsFallback(st, mc),
    bestFor: (mc?.goal?.in_scope || []).map(humanizeText).filter(Boolean),
    notFor: (mc?.goal?.out_of_scope || []).map(humanizeText).filter(Boolean),
    simpleFlow: compressWorkflowToSimpleFlow(mc),
    examplePrompts: fallbackExamples,
    avoidPromptNote,
    safetyNote: safety.note,
    safetyLevel: safety.level,
    safetyHeadline: safety.headline,
    installNeed,
    fileImpact: safety.fileImpact,
    networkImpact: safety.networkImpact,
    hasNativeUserGuide: false,
  };
}
