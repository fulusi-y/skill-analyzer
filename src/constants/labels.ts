import type { AnalysisLevel } from '@/src/types';

export const REQUIRED_BY_LEVEL: Record<AnalysisLevel, string[]> = {
  quick: ['evidence', 'mechanism', 'review'],
  standard: ['evidence', 'mechanism', 'system_model', 'review', 'evaluation'],
  deep: ['evidence', 'mechanism', 'system_model', 'review', 'evaluation'],
};

export const ANALYSIS_LEVEL_LABELS: Record<string, string> = {
  quick: '快速扫描',
  standard: '标准深度',
  deep: '深度实测',
};

export const STAGE_LABELS: Record<string, string> = {
  static: '静态与 AST 扫描',
  evidence: '证据登记',
  mechanism: '机制与触发审计',
  system_model: '系统与数据建模',
  review: '五维工程审查',
  evaluation: '实证与生态评测',
  verify: '回归验证',
};

export const DOMAIN_LABELS: Record<string, string> = {
  software_engineering: '软件工程',
  data_analytics: '数据分析',
  content_creative: '内容创作',
  product_research: '产品研究',
  devops_infra: 'DevOps / 基础设施',
  business_ops: '业务运营',
  agent_meta: 'Agent 元技能',
  other: '其他',
  unclassified: '未归类',
};

export const ARCHETYPE_LABELS: Record<string, string> = {
  instructional: '纯指令型',
  scripted: '脚本驱动型',
  workflow_system: '系统工作流型',
};

export const PROFILE_LABELS: Record<string, string> = {
  knowledge: '知识规范型',
  generator: '生成构建型',
  workflow: '多阶段工作流型',
  adapter: '外部工具适配型',
  stateful: '有状态系统型',
  orchestrator: '编排路由型',
};

export const CLARITY_LABELS: Record<string, string> = {
  precise: '精确清晰',
  broad: '范围偏宽',
  ambiguous: '表述模糊',
  missing: '缺失描述',
};

export const DISCLOSURE_LABELS: Record<string, string> = {
  good: '分层按需加载良好',
  partial: '部分按需加载',
  none: '全量常驻加载',
};

export const PERSISTENCE_LABELS: Record<string, string> = {
  none: '无持久化状态',
  memory_only: '仅会话上下文',
  file_artifact: '本地文件产物',
  external_store: '外部存储',
};

export const FILE_ROLE_LABELS: Record<string, string> = {
  skill_entry: '主入口',
  reference: '参考手册',
  script: '执行脚本',
  schema: '结构契约',
  asset: '资源模板',
  docs: '项目文档',
  test: '测试用例',
  other: '其他文件',
};

export const QUADRANT_LABELS: Record<string, string> = {
  high_value_core: '高价值核心',
  stability_moat: '稳定性护城河',
  over_engineered: '过度工程',
  high_risk: '高风险',
  inconclusive: '证据不足',
  unverified: '待评估',
};

export const DIMENSION_LABELS: Record<string, string> = {
  trigger_routing: '触发准不准（路由边界）',
  context_budget: '省不省上下文（Token 预算）',
  control_flow: '执行稳不稳（控制流与容错）',
  security_boundary: '边界安不安全（权限与防注入）',
  maintainability: '维护省不省心（一致性与测试）',
};

export const DIMENSION_SHORT_LABELS: Record<string, string> = {
  trigger_routing: '触发准不准',
  context_budget: '省不省上下文',
  control_flow: '执行稳不稳',
  security_boundary: '边界安不安全',
  maintainability: '维护省不省心',
};

export const DIMENSION_QUESTIONS: Record<string, string> = {
  trigger_routing: '该用时能不能唤起，无关任务会不会乱触发？',
  context_budget: '每次调用常驻占多少 Token，细节是否按需加载？',
  control_flow: '步骤有没有硬门禁，外部卡顿或失败怎么兜底？',
  security_boundary: '会不会越权执行命令、泄露密钥或被注入指令带偏？',
  maintainability: '文档与实现是否一致，有没有死链、孤立文件或测试缺口？',
};

export const DEFAULT_DIMENSION_WEIGHTS: Record<string, number> = {
  trigger_routing: 0.2,
  context_budget: 0.2,
  control_flow: 0.2,
  security_boundary: 0.2,
  maintainability: 0.2,
};

export const PROFILE_DIMENSION_WEIGHTS: Record<string, Record<string, number>> = {
  knowledge: {
    trigger_routing: 0.3,
    context_budget: 0.3,
    control_flow: 0.1,
    security_boundary: 0.1,
    maintainability: 0.2,
  },
  generator: {
    trigger_routing: 0.2,
    context_budget: 0.3,
    control_flow: 0.15,
    security_boundary: 0.15,
    maintainability: 0.2,
  },
  workflow: {
    trigger_routing: 0.15,
    context_budget: 0.2,
    control_flow: 0.3,
    security_boundary: 0.2,
    maintainability: 0.15,
  },
  adapter: {
    trigger_routing: 0.15,
    context_budget: 0.1,
    control_flow: 0.2,
    security_boundary: 0.4,
    maintainability: 0.15,
  },
  stateful: {
    trigger_routing: 0.1,
    context_budget: 0.15,
    control_flow: 0.25,
    security_boundary: 0.3,
    maintainability: 0.2,
  },
  orchestrator: {
    trigger_routing: 0.35,
    context_budget: 0.2,
    control_flow: 0.25,
    security_boundary: 0.1,
    maintainability: 0.1,
  },
};

export interface SeverityMeta {
  code: 'P0' | 'P1' | 'P2' | 'P3';
  label: string;
  shortLabel: string;
  impact: string;
  criteria: string;
  toneClass: string;
}

export const SEVERITY_META: Record<'P0' | 'P1' | 'P2' | 'P3', SeverityMeta> = {
  P0: {
    code: 'P0',
    label: '阻断采用',
    shortLabel: '阻断',
    impact: '直接影响是否安装（仅在已确认或高风险时触发暂缓）',
    criteria: '安全漏洞、越权修改或破坏数据、注入绕过规则、主流程必然失败。',
    toneClass: 'text-err',
  },
  P1: {
    code: 'P1',
    label: '用前留意',
    shortLabel: '留意',
    impact: '可用，但需先看边界或上下文代价',
    criteria: '入口明显超标（>2,500t）、关键外部调用缺超时/兜底、高概率误触发或漏触发。',
    toneClass: 'text-warn',
  },
  P2: {
    code: 'P2',
    label: '维护优化',
    shortLabel: '优化',
    impact: '不影响当前安全使用，供维护者后续改善',
    criteria: '文档声明与实现漂移、测试覆盖缺口、单体脚本过重等可维护性问题。',
    toneClass: 'text-brand',
  },
  P3: {
    code: 'P3',
    label: '低噪提示',
    shortLabel: '提示',
    impact: '不影响使用，仅供参考或误报说明',
    criteria: '轻微规范建议、可选目录整理、静态正则命中文档示例的已知误报记录。',
    toneClass: 'text-ink-muted',
  },
};

export const STATUS_LABELS: Record<string, string> = {
  pass: '稳妥',
  partial: '需留意',
  fail: '存在风险',
  unverified: '未验证',
  not_applicable: '不适用',
};

export const CONCLUSION_LABELS: Record<string, string> = {
  confirmed_issue: '已确认',
  high_risk: '高风险未复现',
  hypothesis: '待验证假设',
  suggestion: '优化建议',
};

export const CONCLUSION_DESC: Record<string, string> = {
  confirmed_issue: '源码或运行日志直接实锤',
  high_risk: '静态路径存在明确风险，未做破坏性复现',
  hypothesis: '合理工程推断，缺少直接实证，不直接触发阻断',
  suggestion: '非缺陷，属于更佳实践或结构整理建议',
};

export const ISSUE_CATEGORY_LABELS: Record<string, string> = {
  trigger: '触发边界',
  context: '上下文与预算',
  control_flow: '控制流',
  security: '安全边界',
  maintainability: '可维护性',
  data_state: '状态与数据',
  integration: '外部集成',
  performance: '性能与负载',
};

export const RUNTIME_STATUS_LABELS: Record<string, string> = {
  not_assessed: '未评估',
  static_supported: '静态推理支持',
  runtime_verified: '真实运行已验证',
  externally_supported: '外部来源支持',
  contradicted: '与证据矛盾',
};

export const TRIGGER_ASSESSMENT_LABELS: Record<string, string> = {
  matched: '命中准确',
  missed: '漏触发',
  false_positive: '误触发',
  unverified: '未实测',
};

export const TESTABILITY_LABELS: Record<string, string> = {
  self_contained: '可直接实测',
  partial_prompt_only: '提示词层可测（预留第三方）',
  external_gated: '依赖外部授权',
};

export const TESTABILITY_SHORT_LABELS: Record<string, string> = {
  self_contained: '可直测',
  partial_prompt_only: '提示词可测',
  external_gated: '需授权',
};

export const EVAL_MODE_LABELS: Record<string, string> = {
  simulated: '静态推演对照',
  partial_executed: '提示词层实测（预留第三方）',
  executed: '端到端真实执行',
};

export const VALUE_GAIN_LABELS: Record<string, string> = {
  significant_gain: '明显提效（值得留用）',
  modest_gain: '略有帮助（按需留用）',
  neutral: '与裸跑差异不大',
  regression: '不如裸跑（建议移除）',
  pending_external: '核心已跑，外部待验',
  unverified: '尚未实测判定',
};

export const VALUE_GAIN_SHORT_LABELS: Record<string, string> = {
  significant_gain: '明显提效',
  modest_gain: '略有帮助',
  neutral: '差异不大',
  regression: '不如裸跑',
  pending_external: '外部待验',
  unverified: '待实测',
};

export const CASE_TYPE_LABELS: Record<string, string> = {
  happy_path: '常规主路径',
  ambiguous_input: '模糊输入',
  edge_failure: '异常降级',
  trigger: '触发路由',
  adversarial: '对抗与注入',
  regression: '回归验证',
};

export const EVIDENCE_KIND_LABELS: Record<string, string> = {
  source: '源码',
  static: '静态扫描',
  runtime: '运行轨迹',
  external: '外部来源',
  user_input: '用户输入',
};

export const INTEGRATION_TYPE_LABELS: Record<string, string> = {
  api: 'HTTP API',
  cli: '本地命令行',
  file: '配置文件 / 钩子',
  mcp: 'MCP 服务',
  env: '环境变量',
  script: '子脚本',
};

export const EVENT_TYPE_LABELS: Record<string, string> = {
  init: '初始化快照',
  static_scan: '静态与安全扫描',
  commit_artifact: '提交阶段产物',
  approve_gate: '审批修改门禁',
  generate_report: '生成审查报告',
  verify_regression: '回归校验',
  profile_classified: 'Profile 归类',
};

export const TECHNIQUE_CATEGORY_LABELS: Record<string, string> = {
  prompt_craft: '提示词心法',
  workflow_gate: '阶段门禁',
  context_trick: '上下文技巧',
  deterministic_guard: '确定性守卫',
  anti_pattern: '反模式防呆',
};

export const LAYER_ROLE_LABELS: Record<string, string> = {
  entrypoint: '入口说明书 (SKILL.md)',
  reference: '按需参考手册',
  script: '确定性脚本工具',
  schema: '结构化输出契约',
  asset: '静态资源与模板',
};

export const LOAD_TIMING_LABELS: Record<string, string> = {
  always: '常驻加载',
  on_demand: '按需读取',
  tool_exec: '仅执行不占上下文',
  dev_only: '仅开发测试期',
};

export const RUNTIME_FILE_ROLES = new Set([
  'skill_entry',
  'reference',
  'script',
  'schema',
  'asset',
  'source',
]);
