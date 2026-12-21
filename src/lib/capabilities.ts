import { RUNTIME_FILE_ROLES } from '@/src/constants/labels';
import type {
  EvaluationArtifact,
  MechanismArtifact,
  ReviewArtifact,
  StaticArtifact,
  StaticSecurityAlert,
  SystemModelArtifact,
} from '@/src/types';

export type CapabilityKey = 'shell' | 'network' | 'filesystem' | 'secrets' | 'global_config';

export interface CapabilitySignal {
  key: CapabilityKey;
  label: string;
  question: string;
  level: 'detected' | 'caution' | 'none';
  statusText: string;
  summary: string;
  details: string[];
  sampleLocation?: { path: string; line?: number };
  hitCount: number;
}

export interface HonestVerdict {
  tag: string;
  title: string;
  toneClass: string;
  reasons: string[];
}

export interface DynamicHighlight {
  id: string;
  label: string;
  headline: string;
  detail: string;
  tone: 'ok' | 'warn' | 'err' | 'brand' | 'neutral';
  actionLabel?: string;
  actionTarget?:
    | { kind: 'files' }
    | { kind: 'guide'; subView?: 'breakdown' | 'crafts' | 'skillmd' | 'diagrams' }
    | { kind: 'audit'; subView: 'issues' | 'permissions' | 'evals' | 'report'; sev?: 'ALL' | 'P0' | 'P1' | 'P2' | 'P3' };
}

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(text));
}

function collectRuntimeAlerts(st: StaticArtifact | null): StaticSecurityAlert[] {
  return (st?.security_alerts || []).filter((a) => RUNTIME_FILE_ROLES.has(a.file_role));
}

/**
 * Returns true only when config_or_secrets actually mentions an env var or config,
 * filtering out phrases like "无", "none", "无外部密钥", "无独立密钥配置", "无额外配置".
 */
export function hasRealConfigOrSecret(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed || /^(-|—|none|n\/a)$/i.test(trimmed)) return false;
  if (/^无(外部|独立|额外)?(密钥|配置|依赖|环境变量)?/.test(trimmed)) return false;
  return true;
}

function extractEnvNames(text: string): string[] {
  const matches = text.match(/\b[A-Z][A-Z0-9_]{2,}\b/g) || [];
  const filtered = matches.filter(
    (m) => !['API', 'CLI', 'HTTP', 'HTTPS', 'POST', 'GET', 'JSON', 'URL', 'MCP', 'UTF', 'CDP'].includes(m),
  );
  return Array.from(new Set(filtered));
}

/**
 * Derive honest, accurately attributed capability & permission signals.
 * Never broadcasts unrelated integration names into Secrets or Global Config.
 */
export function deriveCapabilities(
  st: StaticArtifact | null,
  mc: MechanismArtifact | null,
  sm: SystemModelArtifact | null,
): CapabilitySignal[] {
  const alerts = collectRuntimeAlerts(st);
  const integrations = sm?.integrations || [];
  const tools = mc?.tools || [];

  // 1. Shell / subprocess execution
  const shellAlerts = alerts.filter((a) =>
    matchesAny(`${a.rule_id} ${a.description} ${a.snippet} ${a.file}`, [
      /exec/i,
      /spawn/i,
      /subprocess/i,
      /os\.system/i,
      /popen/i,
      /child_process/i,
      /shell/i,
    ]),
  );
  const shellInts = integrations.filter((it) => it.type === 'cli' || it.type === 'script');
  const shellTools = tools.filter((t) =>
    /bash|shell|exec|cli|run|command/i.test(`${t.name} ${t.purpose}`),
  );
  const shellDetails: string[] = [];
  integrations.forEach((it) => {
    (it.exec_commands || []).forEach((cmd) => shellDetails.push(cmd));
  });
  if (!shellDetails.length) shellInts.forEach((it) => shellDetails.push(it.name));
  if (!shellDetails.length) shellTools.slice(0, 2).forEach((t) => shellDetails.push(t.name));
  const uniqueShellDetails = Array.from(new Set(shellDetails));
  const shellHigh = shellAlerts.some((a) => a.severity === 'high');

  // 2. Network & external requests
  const netAlerts = alerts.filter((a) =>
    matchesAny(`${a.rule_id} ${a.description} ${a.snippet} ${a.file}`, [
      /fetch\b/i,
      /http/i,
      /request/i,
      /urllib/i,
      /axios/i,
      /curl/i,
      /network/i,
      /socket/i,
      /git clone/i,
    ]),
  );
  const netInts = integrations.filter(
    (it) =>
      it.type === 'api' ||
      it.type === 'mcp' ||
      (it.network_hosts && it.network_hosts.length > 0) ||
      (it.side_effects || []).some((s) => /网络|HTTPS|HTTP|出站|远端|请求|API|api\./i.test(s)),
  );
  const netDetails: string[] = [];
  netInts.forEach((it) => {
    if (it.network_hosts?.length) {
      netDetails.push(`${it.name}（${it.network_hosts.join(', ')}）`);
    } else {
      const netSide = (it.side_effects || []).find((s) => /HTTPS|HTTP|出站|远端|请求|api\./i.test(s));
      netDetails.push(netSide ? `${it.name}（${netSide}）` : it.name);
    }
  });
  const netHigh = netAlerts.some((a) => a.severity === 'high');

  // 3. Local filesystem writes/deletes
  const fsAlerts = alerts.filter((a) =>
    matchesAny(`${a.rule_id} ${a.description} ${a.snippet} ${a.file}`, [
      /write/i,
      /unlink/i,
      /rmdir/i,
      /rmtree/i,
      /fs\./i,
      /shutil/i,
      /mkdir/i,
      /delete/i,
      /chmod/i,
    ]),
  );
  const fsSideEffects: string[] = [];
  integrations.forEach((it) => {
    (it.fs_write_paths || []).forEach((p) => fsSideEffects.push(p));
  });
  if (!fsSideEffects.length) {
    integrations.forEach((it) => {
      (it.side_effects || []).forEach((s) => {
        if (/写|删除|覆盖|创建|落盘|更新|file|disk|write/i.test(s)) {
          fsSideEffects.push(s);
        }
      });
    });
  }
  const fsHigh = fsAlerts.some((a) => a.severity === 'high');

  // 4. Environment variables & secrets (prefer structured env_vars!)
  const secretAlerts = alerts.filter((a) =>
    matchesAny(`${a.rule_id} ${a.description} ${a.snippet}`, [
      /secret/i,
      /api[_-]?key/i,
      /credential/i,
      /password/i,
      /process\.env/i,
      /os\.environ/i,
    ]),
  );
  const envItems: string[] = [];
  const envVarNames: string[] = [];
  integrations.forEach((it) => {
    if (it.env_vars?.length) {
      it.env_vars.forEach((ev) => {
        envVarNames.push(ev.name);
        envItems.push(
          `${ev.name}${ev.required ? '（必填）' : '（可选）'}${ev.purpose ? ` — ${ev.purpose}` : ''}`,
        );
      });
      return;
    }
    if (it.type === 'env' || hasRealConfigOrSecret(it.config_or_secrets)) {
      const cfg = it.config_or_secrets || it.name;
      const names = extractEnvNames(cfg);
      if (names.length) {
        envVarNames.push(...names);
        envItems.push(`${names.join(' / ')} — ${it.name}`);
      } else {
        envItems.push(cfg);
      }
    }
  });
  const uniqueEnvNames = Array.from(new Set(envVarNames));
  const secretHigh = secretAlerts.some((a) => a.severity === 'high');

  // 5. Global config / host home directory modifications (prefer structured global_config_paths!)
  const globalAlerts = alerts.filter((a) =>
    matchesAny(`${a.rule_id} ${a.description} ${a.snippet}`, [
      /--global/i,
      /install-hook/i,
      /\.claude/i,
      /\.gitconfig/i,
      /~\/|\$HOME|expanduser/i,
      /registry/i,
    ]),
  );
  const globalSideEffects: string[] = [];
  integrations.forEach((it) => {
    (it.global_config_paths || []).forEach((p) => globalSideEffects.push(p));
  });
  if (!globalSideEffects.length) {
    integrations.forEach((it) => {
      (it.side_effects || []).forEach((s) => {
        if (/全局|hook|主目录|~\/|global|settings\.json|home/i.test(s)) {
          globalSideEffects.push(s);
        }
      });
      (it.permissions || []).forEach((p) => {
        if (/全局|主目录|global|home|root|sudo/i.test(p)) {
          globalSideEffects.push(p);
        }
      });
    });
  }
  const uniqueGlobal = Array.from(new Set(globalSideEffects));
  const globalHigh = globalAlerts.some((a) => a.severity === 'high');

  return [
    {
      key: 'shell',
      label: '执行本地命令',
      question: '会调用 Shell 或子进程吗？',
      level: uniqueShellDetails.length || shellAlerts.length ? 'caution' : 'none',
      statusText: shellHigh
        ? '高敏权限'
        : uniqueShellDetails.length || shellAlerts.length
          ? '需留意'
          : '未检出',
      summary:
        uniqueShellDetails.length > 0
          ? `${uniqueShellDetails.slice(0, 2).join('、')}${shellAlerts.length ? `（${shellAlerts.length} 处调用）` : ''}`
          : shellAlerts.length > 0
            ? `静态扫描命中 ${shellAlerts.length} 处命令/子进程调用`
            : '运行时未检测到子进程或命令行调用',
      details: uniqueShellDetails,
      sampleLocation: shellAlerts[0]
        ? { path: shellAlerts[0].file, line: shellAlerts[0].line }
        : undefined,
      hitCount: shellAlerts.length + shellInts.length + shellTools.length,
    },
    {
      key: 'network',
      label: '联网与外部请求',
      question: '会向外发请求或拉取数据吗？',
      level: netHigh
        ? 'caution'
        : netDetails.length || netAlerts.length
          ? 'detected'
          : 'none',
      statusText: netHigh
        ? '高敏权限'
        : netDetails.length || netAlerts.length
          ? '已使用'
          : '未检出',
      summary:
        netDetails.length > 0
          ? netInts.slice(0, 2).map((i) => i.name).join('、')
          : netAlerts.length > 0
            ? `静态扫描命中 ${netAlerts.length} 处网络请求`
            : '未检出主动外网请求',
      details: netDetails,
      sampleLocation: netAlerts[0]
        ? { path: netAlerts[0].file, line: netAlerts[0].line }
        : undefined,
      hitCount: netAlerts.length + netInts.length,
    },
    {
      key: 'filesystem',
      label: '读写本地文件',
      question: '会在磁盘创建、覆盖或删除文件吗？',
      level: fsHigh
        ? 'caution'
        : fsSideEffects.length || fsAlerts.length
          ? 'detected'
          : 'none',
      statusText: fsHigh
        ? '高敏权限'
        : fsSideEffects.length || fsAlerts.length
          ? '已使用'
          : '未检出',
      summary:
        fsSideEffects.length > 0
          ? fsSideEffects[0]
          : fsAlerts.length > 0
            ? `静态扫描命中 ${fsAlerts.length} 处磁盘读写`
            : '未检测到写入或删除本地文件',
      details: Array.from(new Set(fsSideEffects)),
      sampleLocation: fsAlerts[0]
        ? { path: fsAlerts[0].file, line: fsAlerts[0].line }
        : undefined,
      hitCount: fsAlerts.length + fsSideEffects.length,
    },
    {
      key: 'secrets',
      label: '环境变量与密钥',
      question: '会读取 API Key 或环境变量吗？',
      level: secretHigh
        ? 'caution'
        : uniqueEnvNames.length || envItems.length || secretAlerts.length
          ? 'detected'
          : 'none',
      statusText: secretHigh
        ? '高敏权限'
        : uniqueEnvNames.length || envItems.length || secretAlerts.length
          ? '可选配置'
          : '未检出',
      summary:
        uniqueEnvNames.length > 0
          ? `环境变量：${uniqueEnvNames.slice(0, 3).join('、')}`
          : envItems.length > 0
            ? envItems[0]
            : secretAlerts.length > 0
              ? `命中 ${secretAlerts.length} 处环境变量或密钥引用`
              : '无需外部 API Key 或敏感凭据',
      details: envItems,
      sampleLocation: secretAlerts[0]
        ? { path: secretAlerts[0].file, line: secretAlerts[0].line }
        : undefined,
      hitCount: secretAlerts.length + envItems.length,
    },
    {
      key: 'global_config',
      label: '修改全局配置',
      question: '会不会改动宿主机或全局目录？',
      level: globalHigh || uniqueGlobal.length || globalAlerts.length ? 'caution' : 'none',
      statusText: globalHigh
        ? '高敏权限'
        : uniqueGlobal.length || globalAlerts.length
          ? '需留意'
          : '未检出',
      summary:
        uniqueGlobal.length > 0
          ? uniqueGlobal[0]
          : globalAlerts.length > 0
            ? `命中 ${globalAlerts.length} 处主目录或全局配置引用`
            : '仅作用于当前项目或工作区目录',
      details: uniqueGlobal,
      sampleLocation: globalAlerts[0]
        ? { path: globalAlerts[0].file, line: globalAlerts[0].line }
        : undefined,
      hitCount: globalAlerts.length + uniqueGlobal.length,
    },
  ];
}

export interface EnvRequirement {
  label: string;
  detail: string;
}

export function deriveEnvironmentRequirements(
  st: StaticArtifact | null,
  sm: SystemModelArtifact | null,
  ev: EvaluationArtifact | null,
): EnvRequirement[] {
  const out: EnvRequirement[] = [];
  const scripts = st?.scripts_found || [];
  const hasPy = scripts.some((s) => s.endsWith('.py'));
  const hasJs = scripts.some((s) => /\.(m?js|cjs|ts)$/.test(s));
  const hasSh = scripts.some((s) => s.endsWith('.sh'));

  if (hasPy) out.push({ label: 'Python 3', detail: '运行随包辅助脚本' });
  if (hasJs) out.push({ label: 'Node.js', detail: '运行 JS/MJS 检查或构建脚本' });
  if (hasSh) out.push({ label: 'Shell', detail: '运行随包 Bash 脚本' });

  const envVars: string[] = [];
  (sm?.integrations || []).forEach((it) => {
    if (hasRealConfigOrSecret(it.config_or_secrets)) {
      const names = extractEnvNames(it.config_or_secrets || '');
      if (names.length) envVars.push(...names);
    }
  });
  const uniqueVars = Array.from(new Set(envVars));
  if (uniqueVars.length) {
    out.push({ label: '可选环境变量', detail: uniqueVars.slice(0, 4).join(' · ') });
  }

  if (ev?.runtime_validation?.environment && out.length < 3) {
    out.push({ label: '实测环境', detail: ev.runtime_validation.environment });
  }

  if (out.length === 0) {
    out.push({ label: '零外部依赖', detail: '纯说明驱动，开箱即用' });
  }

  return out;
}

/**
 * Compute an honest, internally consistent adoption verdict by reconciling
 * P0/P1 issues, token bloat, global config changes, and the analyst's quadrant.
 */
export function deriveHonestVerdict(
  st: StaticArtifact | null,
  mc: MechanismArtifact | null,
  rv: ReviewArtifact | null,
  caps: CapabilitySignal[],
): HonestVerdict {
  const entryTokens = st?.token_budget?.entry_tokens ?? st?.skill_md_tokens ?? 0;
  const bloat = Boolean(st?.bloat_warning || entryTokens > 2500);
  const issues = rv?.issues || [];
  const isSolid = (conclusionType?: string) =>
    !conclusionType || conclusionType === 'confirmed_issue' || conclusionType === 'high_risk';

  const p0Solid = issues.filter((i) => i.severity === 'P0' && isSolid(i.conclusion_type)).length;
  const p0Hypothesis = issues.filter((i) => i.severity === 'P0' && !isSolid(i.conclusion_type)).length;
  const p1Solid = issues.filter((i) => i.severity === 'P1' && isSolid(i.conclusion_type)).length;
  const globalTouch = caps.find((c) => c.key === 'global_config')?.level !== 'none';
  const quadrant = mc?.verdict_quadrant;

  if (!rv) {
    return {
      tag: '待审查',
      title: '已完成静态扫描，等待深入审查',
      toneClass: 'text-ink-secondary',
      reasons: [],
    };
  }

  if (p0Solid > 0 || quadrant === 'high_risk') {
    const reasons: string[] = [];
    if (p0Solid > 0) reasons.push(`${p0Solid} 项阻断风险`);
    if (p1Solid > 0) reasons.push(`${p1Solid} 项用前留意`);
    if (bloat) reasons.push(`入口 ${entryTokens.toLocaleString()}t 偏重`);
    return {
      tag: '暂缓采用',
      title: '存在阻断级风险，建议先排查再使用',
      toneClass: 'text-err',
      reasons,
    };
  }

  const caveats: string[] = [];
  if (bloat) {
    caveats.push(`入口偏重（${entryTokens.toLocaleString()}t）`);
  }
  if (p0Hypothesis > 0) {
    caveats.push(`${p0Hypothesis} 项待核实高危假设`);
  }
  if (p1Solid > 0) {
    caveats.push(`${p1Solid} 项用前留意项`);
  }
  if (globalTouch) {
    caveats.push('含全局配置改动能力');
  }

  if (caveats.length > 0 || quadrant === 'over_engineered' || quadrant === 'inconclusive') {
    const shortLead =
      bloat && p1Solid > 0
        ? '有价值，但入口偏重且有用前留意项'
        : p0Hypothesis > 0
          ? '存在待核实的高危假设，建议验证后再用'
          : p1Solid > 0
            ? `有价值，但有 ${p1Solid} 项边界问题需用前留意`
            : bloat
              ? '有价值，但常驻上下文开销偏高'
              : quadrant === 'inconclusive'
                ? '证据尚不充分，建议补齐验证后再采用'
                : '有价值，但使用前需留意边界限制';
    return {
      tag: '留意采用',
      title: shortLead,
      toneClass: 'text-warn',
      reasons: caveats,
    };
  }

  return {
    tag: '推荐采用',
    title: '结构清晰稳健，可直接投入使用',
    toneClass: 'text-ok',
    reasons: [`常驻仅 ${entryTokens.toLocaleString()}t`, '无阻断或用前留意风险'],
  };
}

/**
 * Dynamically select the 3 most important signals tailored to THIS Skill,
 * rather than forcing every Skill into the same fixed 4 KPI + 5 card grid.
 */
export function deriveTopHighlights(
  st: StaticArtifact | null,
  mc: MechanismArtifact | null,
  rv: ReviewArtifact | null,
  ev: EvaluationArtifact | null,
  caps: CapabilitySignal[],
): DynamicHighlight[] {
  const entryTokens = st?.token_budget?.entry_tokens ?? st?.skill_md_tokens ?? 0;
  const bloat = Boolean(st?.bloat_warning || entryTokens > 2500);
  const ratio = Number((entryTokens / 2500).toFixed(1));
  const isSolid = (conclusionType?: string) =>
    !conclusionType || conclusionType === 'confirmed_issue' || conclusionType === 'high_risk';
  const p0Issue = rv?.issues?.find((i) => i.severity === 'P0' && isSolid(i.conclusion_type));
  const p1Issue = rv?.issues?.find((i) => i.severity === 'P1' && isSolid(i.conclusion_type));
  const globalCap = caps.find((c) => c.key === 'global_config' && c.level !== 'none');
  const techCount = mc?.key_techniques?.length ?? 0;
  const totalIssues = rv?.issues?.length ?? 0;
  const runtimeCases = ev?.runtime_validation?.cases?.length ?? 0;
  const triggerTests = ev?.trigger_tests || [];
  const triggerMatched = triggerTests.filter((t) => t.actual_assessment === 'matched').length;

  const items: DynamicHighlight[] = [];

  // Priority 1: Blocking / notice issue (only confirmed or high-risk)
  if (p0Issue) {
    items.push({
      id: 'p0',
      label: '首要阻断风险',
      headline: '发现阻断采用项',
      detail: p0Issue.title,
      tone: 'err',
      actionLabel: '查看证据',
      actionTarget: { kind: 'audit', subView: 'issues', sev: 'P0' },
    });
  } else if (p1Issue) {
    items.push({
      id: 'p1',
      label: '首要待留意项',
      headline: '用前需留意边界',
      detail: p1Issue.title,
      tone: 'warn',
      actionLabel: '定位原因',
      actionTarget: { kind: 'audit', subView: 'issues', sev: 'P1' },
    });
  }

  // Priority 2: Token bloat (if heavy, this is THE defining trait)
  if (bloat) {
    items.push({
      id: 'bloat',
      label: '常驻上下文开销',
      headline: `${entryTokens.toLocaleString()}t · 超标 ${ratio} 倍`,
      detail: '每次触发都会占满较高上下文预算（建议 ≤ 2,500t）',
      tone: 'warn',
      actionLabel: '查体积分布',
      actionTarget: { kind: 'files' },
    });
  }

  // Priority 3: Global host mutation capability (critical safety signal)
  if (globalCap && items.length < 3) {
    items.push({
      id: 'global',
      label: '权限边界提醒',
      headline: '可能改动全局配置',
      detail: globalCap.summary,
      tone: 'warn',
      actionLabel: '看全部权限',
      actionTarget: { kind: 'audit', subView: 'permissions' },
    });
  }

  // Fill remaining slots with positive differentiators for healthy Skills
  if (items.length < 3 && !bloat) {
    items.push({
      id: 'budget-ok',
      label: '常驻上下文开销',
      headline: `${entryTokens.toLocaleString()}t · 轻量`,
      detail: '远低于 2,500t 推荐阈值，按需加载其余资料',
      tone: 'ok',
      actionLabel: '看文件预算',
      actionTarget: { kind: 'files' },
    });
  }

  if (items.length < 3 && techCount > 0) {
    items.push({
      id: 'craft',
      label: '最值得学的心法',
      headline: `提炼 ${techCount} 项设计技巧`,
      detail: mc?.key_techniques?.[0]?.title || '查看可复用的工程设计与提示词做法',
      tone: 'brand',
      actionLabel: '去拆解学习',
      actionTarget: { kind: 'guide', subView: 'breakdown' },
    });
  }

  if (items.length < 3) {
    const verified = ev?.runtime_validation?.verification_status === 'runtime_verified';
    items.push({
      id: 'verify',
      label: '验证与可信度',
      headline: verified
        ? `已实测 · ${runtimeCases} 项运行验证`
        : triggerTests.length
          ? `触发命中 ${triggerMatched}/${triggerTests.length}`
          : `${totalIssues} 项改进建议`,
      detail: verified && triggerTests.length
        ? `触发路由测试 ${triggerMatched}/${triggerTests.length} 命中，结论绑定源码证据`
        : '所有结论均可点击回溯至源码与证据条目',
      tone: verified ? 'ok' : 'neutral',
      actionLabel: '看实测详情',
      actionTarget: { kind: 'audit', subView: verified || triggerTests.length ? 'evals' : 'issues' },
    });
  }

  return items.slice(0, 3);
}
