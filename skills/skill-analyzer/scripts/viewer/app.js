'use strict';

/* ──────────────────────────────────────────────────────────────────────────
   Skill Analyzer · white-box workbench
   Zero-dependency, offline, CSP-safe (external CSS/JS, no inline handlers).
   ────────────────────────────────────────────────────────────────────────── */

const THEME_KEY = 'skill-analyzer-theme';
const REQUIRED_BY_LEVEL = {
  quick: ['evidence', 'mechanism', 'review'],
  standard: ['evidence', 'mechanism', 'architecture', 'data_model', 'integrations', 'review', 'examples_eval'],
  deep: ['evidence', 'mechanism', 'architecture', 'data_model', 'integrations', 'review', 'examples_eval', 'runtime_eval', 'ecosystem'],
};

const STAGE_LABELS = {
  static: '静态扫描', evidence: '证据', mechanism: '机制', architecture: '架构',
  data_model: '数据模型', integrations: '集成', review: '审查', examples_eval: '示例实测',
  runtime_eval: '运行时验证', ecosystem: '生态', verify: '回归验证',
};

const DOMAIN_LABELS = {
  software_engineering: '软件工程', data_analytics: '数据分析', content_creative: '内容创作',
  product_research: '产品研究', devops_infra: 'DevOps / 基础设施', business_ops: '业务运营',
  agent_meta: 'Agent 元技能', other: '其他',
};

const QUADRANT = {
  high_value_core: { label: '高价值核心', short: 'CORE', tone: 'ok' },
  stability_moat: { label: '稳定性护城河', short: 'MOAT', tone: 'info' },
  over_engineered: { label: '过度工程', short: 'OVER', tone: 'warn' },
  high_risk: { label: '高风险', short: 'RISK', tone: 'critical' },
};

const SEVERITY_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };
const SEVERITY_LABEL = { P0: 'P0 致命', P1: 'P1 严重', P2: 'P2 一般', P3: 'P3 轻微' };
const STATUS_LABEL = {
  pass: '通过', partial: '部分', fail: '失败', unverified: '未验证', not_applicable: '不适用',
};
const DIMENSION_LABEL = {
  goal_value: '目标价值', structure: '结构规范', methodology: '方法论', workflow: '流程',
  data_state: '数据状态', security_spec: '安全规范', cost_efficiency: '成本效率',
};
const RUNTIME_LABEL = {
  not_assessed: '未评估', static_supported: '静态支持', runtime_verified: '真实运行已验证',
  externally_supported: '外部来源支持', contradicted: '与证据矛盾',
};

const TABS = [
  { id: 'overview', label: '总览', icon: 'i-grid' },
  { id: 'mechanism', label: '机制', icon: 'i-flow' },
  { id: 'models', label: '模型', icon: 'i-layers' },
  { id: 'review', label: '审查', icon: 'i-shield' },
  { id: 'evidence', label: '证据', icon: 'i-file' },
  { id: 'runtime', label: '实测', icon: 'i-pulse' },
  { id: 'report', label: '报告', icon: 'i-report' },
];

const state = {
  workspace: null,
  projectId: null,
  data: null,
  tab: 'overview',
  issueSeverity: 'ALL',
  evidenceKind: 'ALL',
  issueQuery: '',
  evidenceQuery: '',
  projectQuery: '',
  domain: 'ALL',
  highlightEvidence: null,
  currentSourcePath: '',
  overlay: null,
  lastFocus: null,
  toastTimer: null,
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => escapeMap[ch]);
const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true"><use href="#${name}"></use></svg>`;
const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const fmt = (value) => num(value).toLocaleString('en-US');
const fmtTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return esc(value);
  return date.toISOString().slice(0, 16).replace('T', ' ') + 'Z';
};
const fmtShortTime = (value) => {
  const full = fmtTime(value);
  return full === '—' ? full : full.slice(5, 16);
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const pct = (part, total) => total ? Math.round((part / total) * 100) : 0;
const domainLabel = (domain) => DOMAIN_LABELS[domain] || domain || 'unclassified';
const sevClass = (severity) => ({ P0: 'sev-P0', P1: 'sev-P1', P2: 'sev-P2', P3: 'sev-P3' }[severity] || 'chip-muted');
const sevLabel = (severity) => SEVERITY_LABEL[severity] || severity || '—';
const statusLabel = (status) => STATUS_LABEL[status] || status || '—';
const dimensionLabel = (dimension) => DIMENSION_LABEL[dimension] || dimension || '—';
const runtimeLabel = (status) => RUNTIME_LABEL[status] || status || '—';

async function api(path) {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    const detail = response.status === 404 ? '资源不存在' : `HTTP ${response.status}`;
    throw new Error(`${detail}: ${path}`);
  }
  return response.json();
}

function splitRef(ref) {
  const match = String(ref || '').match(/^(.+?):(\d+)(?:-\d+)?$/);
  return match ? { path: match[1], line: Number(match[2]) } : null;
}

function sourceAttrs(path, line) {
  if (!path) return '';
  return ` data-source="${esc(path)}" data-line="${Number(line) || 0}"`;
}

function pathLink(path, line, text) {
  if (!path) return `<span class="mono small">—</span>`;
  return `<button type="button" class="path-link"${sourceAttrs(path, line)}>${esc(text || `${path}:${line || 1}`)}</button>`;
}

function evidenceIdsHtml(ids) {
  const list = Array.isArray(ids) ? ids.filter(Boolean) : [];
  if (!list.length) return '';
  return `<div class="evidence-ids">${list.map((id) => `<button type="button" class="evidence-chip" data-evidence-id="${esc(id)}">${esc(id)}</button>`).join('')}</div>`;
}

function chip(text, tone = '') {
  return `<span class="chip ${tone ? `chip-${tone}` : ''}">${esc(text)}</span>`;
}

function stageInfo(stage) {
  return state.data?.state?.stages?.[stage] || { status: 'pending' };
}

function stageCovered(stage) {
  const info = stageInfo(stage);
  return info.status === 'completed' || (info.status === 'skipped' && String(info.reason || '').trim());
}

function requiredStages() {
  const level = state.data?.state?.analysis_level || 'standard';
  return REQUIRED_BY_LEVEL[level] || REQUIRED_BY_LEVEL.standard;
}

function analysisData() {
  return state.data || {};
}

function artifacts() {
  return state.data?.artifacts || {};
}

function missingRequired() {
  return requiredStages().filter((stage) => !stageCovered(stage));
}

function coverageSummary() {
  const required = requiredStages();
  const completed = required.filter((stage) => stageInfo(stage).status === 'completed');
  const skipped = required.filter((stage) => stageInfo(stage).status === 'skipped' && String(stageInfo(stage).reason || '').trim());
  const missing = required.filter((stage) => !stageCovered(stage));
  return { required, completed, skipped, missing, covered: completed.length + skipped.length };
}

function issueCounts(review = artifacts().review) {
  const counts = { P0: 0, P1: 0, P2: 0, P3: 0 };
  for (const issue of review?.issues || []) {
    if (counts[issue.severity] !== undefined) counts[issue.severity] += 1;
  }
  return counts;
}

function sortedIssues(review = artifacts().review) {
  return [...(review?.issues || [])].sort((a, b) => {
    const sev = (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9);
    return sev || String(a.file_path || '').localeCompare(String(b.file_path || ''));
  });
}

function emptyPanel(title, body, command = '') {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon('i-file')}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(body)}</p>
      ${command ? `<pre class="command">${esc(command)}</pre>` : ''}
    </div>`;
}

function renderWorkspaceMeta() {
  const ws = state.workspace || {};
  const rawPath = ws.workspace_path || '~/.skill-analyzer-workspace';
  const shortPath = rawPath
    .replace(/^[A-Za-z]:\\Users\\[^\\]+/i, '~')
    .replace(/^\/home\/[^/]+/, '~')
    .replace(/^\/Users\/[^/]+/, '~');
  $('#workspace-path').textContent = shortPath;
  $('#workspace-path').title = rawPath;
  const projects = Object.values(ws.projects || {});
  $('#project-count').textContent = String(projects.length);
}

function projectList() {
  const projects = Object.values(state.workspace?.projects || {});
  const query = state.projectQuery.trim().toLowerCase();
  return projects
    .filter((project) => state.domain === 'ALL' || project.domain === state.domain)
    .filter((project) => {
      if (!query) return true;
      const haystack = [project.skill_name, project.project_id, project.domain, project.sub_domain, project.goal_summary]
        .filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
}

function renderDomains() {
  const select = $('#domain-filter');
  const domains = state.workspace?.domains || {};
  const previous = state.domain;
  const options = [`<option value="ALL">全部领域 (${Object.keys(state.workspace?.projects || {}).length})</option>`];
  for (const domain of Object.keys(domains).sort()) {
    options.push(`<option value="${esc(domain)}">${esc(domainLabel(domain))} (${domains[domain].length})</option>`);
  }
  select.innerHTML = options.join('');
  select.value = Object.prototype.hasOwnProperty.call(domains, previous) || previous === 'ALL' ? previous : 'ALL';
  state.domain = select.value;
}

function renderProjects() {
  const list = $('#project-list');
  const projects = projectList();
  if (!projects.length) {
    const hasProjects = Object.keys(state.workspace?.projects || {}).length > 0;
    list.innerHTML = hasProjects
      ? `<div class="empty-inline"><strong>没有匹配项目</strong>调整搜索或领域筛选</div>`
      : `<div class="empty-inline"><strong>工作区为空</strong>用 CLI 导入第一个 Skill</div>`;
    return;
  }
  list.innerHTML = projects.map((project) => {
    const p0 = num(project.metrics?.p0_issues);
    const active = project.project_id === state.projectId ? ' is-active' : '';
    return `
      <button type="button" class="project-item${active}" data-project-id="${esc(project.project_id)}" role="listitem">
        <strong>${esc(project.skill_name || project.project_id)}</strong>
        <span class="project-meta">
          <span class="project-domain">${esc(domainLabel(project.domain))}</span>
          <span class="project-p0${p0 ? '' : ' is-zero'}">P0 ${p0}</span>
        </span>
      </button>`;
  }).join('');
}

function renderTabs() {
  const tabs = $('#tabs');
  if (!state.data) {
    tabs.innerHTML = '';
    return;
  }
  const review = artifacts().review;
  const evidence = artifacts().evidence;
  const examples = artifacts().examples_eval;
  const runtime = artifacts().runtime_eval;
  const architecture = artifacts().architecture;
  const dataModel = artifacts().data_model;
  const integrations = artifacts().integrations;
  const counts = {
    review: review?.issues?.length || 0,
    evidence: evidence?.evidence?.length || 0,
    runtime: (runtime?.cases?.length || 0) + (examples?.cases?.length || 0),
    models: (architecture?.modules?.length || 0) + (dataModel?.entities?.length || 0) + (integrations?.integrations?.length || 0),
  };
  tabs.innerHTML = TABS.map((tab) => {
    const count = counts[tab.id] || 0;
    const selected = state.tab === tab.id;
    return `
      <button type="button" class="tab" role="tab" id="tab-${tab.id}"
        aria-selected="${selected}" aria-controls="panel-${tab.id}" data-tab="${tab.id}">
        ${icon(tab.icon)}${esc(tab.label)}
        ${count ? `<span class="tab-count">${fmt(count)}</span>` : ''}
      </button>`;
  }).join('');
}

function renderHeader() {
  const data = state.data;
  if (!data) return;
  const mech = artifacts().mechanism;
  const review = artifacts().review;
  const counts = issueCounts(review);
  const coverage = coverageSummary();
  const missing = coverage.missing;
  const level = data.state?.analysis_level || 'standard';
  const domain = mech?.domain || 'unclassified';
  const sub = mech?.sub_domain ? ` / ${mech.sub_domain}` : '';
  const quadrant = mech?.profile?.verdict_quadrant;
  const snapshot = data.state?.source_meta?.snapshot_hash || '';
  const hash = snapshot.replace(/^sha256:/, '').slice(0, 12);
  const intact = data.snapshot_intact;

  $('#crumb-project').textContent = data.state?.skill_name || data.state?.project_id || '未命名项目';
  $('#project-domain').textContent = `${domainLabel(domain)}${sub}`;
  $('#project-title').textContent = data.state?.skill_name || data.state?.project_id || '未命名项目';
  const skipText = coverage.skipped.length ? ` · ${coverage.skipped.length} 跳过` : '';
  $('#project-sub').textContent = `分析深度 ${level} · ${coverage.covered}/${coverage.required.length} 必需阶段已覆盖${skipText} · 快照 ${hash || '—'}`;
  document.title = `${data.state?.skill_name || 'Skill'} · Skill Analyzer`;

  const badges = [
    chip(level, 'accent'),
    `<span class="chip">${esc(domainLabel(domain))}</span>`,
  ];
  if (quadrant) {
    const q = QUADRANT[quadrant] || { label: quadrant, tone: 'muted' };
    badges.push(chip(q.label, q.tone));
  }
  badges.push(counts.P0 ? chip(`P0 ${counts.P0}`, 'critical') : chip('P0 0', 'ok'));
  badges.push(missing.length
    ? chip(`缺失 ${missing.length} 阶段`, 'warn')
    : coverage.skipped.length
      ? chip(`${coverage.skipped.length} 跳过`, 'warn')
      : chip('覆盖完整', 'ok'));
  if (intact === true) badges.push(chip('快照完整', 'muted'));
  else if (intact === false) badges.push(chip('快照被篡改', 'critical'));
  else badges.push(chip('快照未校验', 'muted'));
  $('#head-badges').innerHTML = badges.join('');

  const snapshotChip = $('#snapshot-chip');
  snapshotChip.textContent = `snapshot ${hash || '—'}`;
  snapshotChip.className = `chip mono ${intact === false ? 'chip-critical' : 'chip-muted'}`;
  $('#refresh-project').disabled = false;
}

function renderCoverageCard() {
  const coverage = coverageSummary();
  const percent = pct(coverage.completed.length, coverage.required.length);
  const circumference = 2 * Math.PI * 48;
  const stageRows = coverage.required.map((stage) => {
    const info = stageInfo(stage);
    const status = info.status || 'pending';
    const label = status === 'completed' ? 'done' : status === 'skipped' ? 'skipped' : 'pending';
    const reason = status === 'skipped' ? String(info.reason || '') : '';
    return `
      <div class="stage-row is-${esc(status)}" title="${esc(reason)}">
        <span class="stage-dot"></span>
        <span class="stage-name">${esc(STAGE_LABELS[stage] || stage)}</span>
        <span class="stage-state">${label}</span>
      </div>`;
  }).join('');
  const statusChip = coverage.missing.length
    ? chip(`缺 ${coverage.missing.length}`, 'warn')
    : coverage.skipped.length
      ? chip(`${coverage.skipped.length} 跳过`, 'warn')
      : chip('完整', 'ok');
  const kicker = `${coverage.completed.length} / ${coverage.required.length} 完成${coverage.skipped.length ? ` · ${coverage.skipped.length} 跳过` : ''}`;
  return `
    <article class="card span-5 coverage-card">
      <div class="ring" aria-label="必需阶段完成 ${percent}%">
        <svg viewBox="0 0 118 118">
          <circle class="ring-track" cx="59" cy="59" r="48"></circle>
          <circle class="ring-fill" cx="59" cy="59" r="48"
            data-ring-percent="${percent}" data-ring-circ="${circumference.toFixed(2)}"
            stroke-dasharray="${circumference.toFixed(2)}" stroke-dashoffset="${circumference.toFixed(2)}"></circle>
        </svg>
        <div class="ring-center"><strong>${percent}%</strong><span>completed</span></div>
      </div>
      <div class="grow">
        <div class="row-between mb-2">
          <div><div class="card-title">交付覆盖</div><div class="card-kicker">${esc(kicker)}</div></div>
          ${statusChip}
        </div>
        <div class="stage-list">${stageRows}</div>
      </div>
    </article>`;
}

function renderKpis() {
  const st = artifacts().static;
  const review = artifacts().review;
  const evidence = artifacts().evidence;
  const counts = issueCounts(review);
  const files = st?.file_count || 0;
  const tokens = st?.total_est_tokens || 0;
  const evidenceCount = evidence?.evidence?.length || 0;
  const runtimeCount = (artifacts().runtime_eval?.cases?.length || 0) + (artifacts().examples_eval?.cases?.length || 0);
  return [
    {
      icon: 'i-file', tone: '', label: 'Files', value: files,
      sub: `SKILL.md ~${fmt(st?.skill_md_tokens || 0)} tokens${st?.bloat_warning ? ' · 臃肿' : ''}`,
    },
    {
      icon: 'i-code', tone: 'info', label: 'Est. tokens', value: tokens,
      sub: '静态估算 · 全量文本',
    },
    {
      icon: 'i-shield', tone: counts.P0 ? 'risk' : 'ok', label: 'P0 / P1', value: counts.P0,
      sub: `P1 ${fmt(counts.P1)} · 共 ${fmt((review?.issues || []).length)} 个问题`,
    },
    {
      icon: 'i-layers', tone: 'warn', label: 'Evidence', value: evidenceCount,
      sub: `runtime / example 用例 ${fmt(runtimeCount)}`,
    },
  ].map((kpi) => `
    <article class="card span-3 kpi">
      <div class="kpi-top">
        <span class="kpi-icon ${kpi.tone ? `is-${kpi.tone}` : ''}">${icon(kpi.icon)}</span>
        <span class="kpi-label">${esc(kpi.label)}</span>
      </div>
      <div class="kpi-value" data-count="${num(kpi.value)}">${fmt(kpi.value)}</div>
      <div class="kpi-sub">${esc(kpi.sub)}</div>
    </article>`).join('');
}

function renderHeroCard() {
  const mech = artifacts().mechanism;
  const quadrant = mech?.profile?.verdict_quadrant;
  const q = QUADRANT[quadrant] || { label: '未定级', short: 'N/A', tone: 'muted' };
  const qClass = q.tone === 'critical' ? 'is-risk' : q.tone === 'warn' ? 'is-warn' : '';
  const goal = mech?.goal || {};
  const profile = mech?.profile || {};
  const types = (profile.skill_types || []).map((item) => chip(item, 'muted')).join('');
  const values = (profile.value_sources || []).map((item) => chip(item, 'muted')).join('');
  const scopes = [
    ['适用', (profile.in_scope || []).join('、') || '—'],
    ['不适用', (profile.out_of_scope || []).join('、') || '—'],
    ['成功标准', goal.success_criteria || '—'],
  ].map(([label, value]) => `
    <div class="goal-item"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');
  return `
    <article class="card card-hero span-7 overview-hero">
      <div class="row-between">
        <div class="eyebrow">VERDICT / 价值判断</div>
        <span class="chip ${q.tone === 'critical' ? 'chip-critical' : q.tone === 'warn' ? 'chip-warn' : 'chip-accent'}">${esc(q.label)}</span>
      </div>
      <div class="verdict-row">
        <div class="quadrant ${qClass}">${esc(q.short)}</div>
        <div class="verdict-copy">
          <h2>${esc(mech?.summary || '机制尚未还原')}</h2>
          <p>${esc(goal.core_problem || '先提交 mechanism 产物，才能给出领域、目标和机制判断。')}</p>
        </div>
      </div>
      <div class="verdict-meta">${types}${values}</div>
      <div class="goal-grid cols-2">
        <div class="goal-item"><dt>目标用户</dt><dd>${esc(goal.target_users || '—')}</dd></div>
        ${scopes}
      </div>
      ${evidenceIdsHtml(mech?.evidence_ids)}
    </article>`;
}

function renderSecurityCard() {
  const st = artifacts().static;
  const alerts = st?.security_alerts || [];
  const roleCounts = {};
  for (const alert of alerts) {
    const role = alert.file_role || 'unknown';
    roleCounts[role] = (roleCounts[role] || 0) + 1;
  }
  const roleChips = Object.entries(roleCounts).sort().map(([role, count]) => chip(`${role} ${count}`, 'muted')).join('');
  const rows = alerts.slice(0, 8).map((alert) => `
    <button type="button" class="alert-row"${sourceAttrs(alert.file, alert.line)}>
      <span class="badge ${sevClass(alert.severity)}">${esc(alert.severity || '?')}</span>
      <span class="alert-role">${esc(alert.file_role || 'unknown')}</span>
      <span class="alert-file" title="${esc(alert.file)}:${esc(alert.line)}">${esc(alert.file)}:${esc(alert.line)}</span>
      <span class="alert-desc">${esc(alert.description || alert.rule_id || '')}</span>
    </button>`).join('');
  return `
    <article class="card span-7 stack-card">
      <div class="card-head">
        <div>
          <h2 class="card-title">静态安全预扫</h2>
          <p class="card-kicker">正则命中是风险信号，不等于已确认漏洞</p>
        </div>
        <div class="row wrap">${chip(`死链 ${fmt(st?.dead_links?.length || 0)}`, 'muted')}${chip(`读取失败 ${fmt(st?.read_errors?.length || 0)}`, 'muted')}</div>
      </div>
      <div class="row wrap">${roleChips || chip('无命中', 'ok')}</div>
      <div class="alert-list">${rows || `<div class="empty-inline"><strong>未发现静态安全预警</strong>仍需结合源码与运行证据判断</div>`}</div>
      ${alerts.length > 8 ? `<div class="muted tiny">仅显示前 8 条，共 ${fmt(alerts.length)} 条。</div>` : ''}
    </article>`;
}

function renderIssuesPreviewCard() {
  const review = artifacts().review;
  const issues = sortedIssues(review).slice(0, 5);
  const counts = issueCounts(review);
  const rows = issues.map((issue) => `
    <button type="button" class="issue-row"${sourceAttrs(issue.file_path, issue.line_start)}>
      <span class="badge ${sevClass(issue.severity)}">${esc(issue.severity)}</span>
      <span class="issue-main">
        <span class="issue-title">${esc(issue.title)}</span>
        <span class="issue-meta">${esc(issue.file_path)}:${esc(issue.line_start || '?')} · ${esc(issue.category || issue.conclusion_type || '')}</span>
      </span>
      <span class="issue-arrow">${icon('i-chevron')}</span>
    </button>`).join('');
  return `
    <article class="card span-5 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">问题清单</h2><p class="card-kicker">P0 ${counts.P0} · P1 ${counts.P1} · P2 ${counts.P2} · P3 ${counts.P3}</p></div>
        <button type="button" class="btn btn-outline" data-go-tab="review">查看审查</button>
      </div>
      <div class="issue-list">${rows || `<div class="empty-inline"><strong>未提交问题</strong>这不等于无问题；先查看审查覆盖与未验证维度</div>`}</div>
      ${(review?.issues || []).length > 5 ? `<div class="muted tiny">仅显示前 5 条，共 ${fmt(review.issues.length)} 条。</div>` : ''}
    </article>`;
}

function renderLocationsCard() {
  const mech = artifacts().mechanism;
  const locations = (mech?.key_locations || []).slice(0, 6);
  const rows = locations.map((location) => `
    <button type="button" class="location-row"${sourceAttrs(location.file_path, location.line_start)}>
      <span>
        <span class="location-role">${esc(location.role)}</span>
        <span class="location-path">${esc(location.file_path)}:${esc(location.line_start || '?')}</span>
      </span>
      <span class="location-desc">${esc(location.description || '')}</span>
    </button>`).join('');
  return `
    <article class="card span-5 stack-card">
      <div class="card-head"><div><h2 class="card-title">关键位置</h2><p class="card-kicker">入口、规则与门禁</p></div>${chip(`${locations.length}`, 'muted')}</div>
      <div class="location-list">${rows || `<div class="empty-inline"><strong>尚未标注关键位置</strong>提交 mechanism 后出现</div>`}</div>
    </article>`;
}

function renderEvidencePreviewCard() {
  const evidence = artifacts().evidence;
  const entries = evidence?.evidence || [];
  const st = artifacts().static;
  const skipped = requiredStages().filter((stage) => stageInfo(stage).status === 'skipped');
  const kinds = {};
  for (const entry of entries) kinds[entry.kind || 'unknown'] = (kinds[entry.kind || 'unknown'] || 0) + 1;
  const kindChips = Object.entries(kinds).sort().map(([kind, count]) => chip(`${kind} ${count}`, 'muted')).join('');
  const preview = entries.slice(0, 4).map((entry) => `
    <div class="row-between gap-2">
      <button type="button" class="path-link" data-locator="${esc(entry.locator || '')}">${esc(entry.locator || '—')}</button>
      <span class="tag">${esc(entry.evidence_id)}</span>
    </div>`).join('');
  const skipChips = skipped.map((stage) => chip(`${STAGE_LABELS[stage] || stage} 跳过`, 'warn')).join('');
  return `
    <article class="card span-7 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">证据与限制</h2><p class="card-kicker">结论必须在证据索引中可追溯</p></div>
        <button type="button" class="btn btn-outline" data-go-tab="evidence">查看证据</button>
      </div>
      <div class="row wrap">${kindChips || chip('尚未提交证据', 'warn')}</div>
      <div class="stack">${preview || `<div class="empty-inline"><strong>没有证据记录</strong>先提交 evidence 产物，再提交带 evidence_ids 的结论</div>`}</div>
      <div class="divider"></div>
      <div class="row wrap">
        ${chip(`死链 ${fmt(st?.dead_links?.length || 0)}`, 'muted')}
        ${chip(`读取失败 ${fmt(st?.read_errors?.length || 0)}`, 'muted')}
        ${skipChips || chip('无跳过阶段', 'ok')}
      </div>
    </article>`;
}

function renderOverview() {
  const st = artifacts().static;
  if (!st && !artifacts().mechanism && !artifacts().review) {
    return emptyPanel('还没有分析产物', '导入项目后先运行静态扫描和机制还原。', 'python scripts/cli.py init ./my-skill --level standard');
  }
  return `<div class="bento">
    ${renderHeroCard()}
    ${renderCoverageCard()}
    ${renderKpis()}
    ${renderSecurityCard()}
    ${renderIssuesPreviewCard()}
    ${renderLocationsCard()}
    ${renderEvidencePreviewCard()}
  </div>`;
}

function renderMechanism() {
  const mech = artifacts().mechanism;
  if (!mech) {
    return emptyPanel('机制尚未还原', '先提交 mechanism 产物：领域、目标、流程、数据流、状态与工具兜底。', 'python scripts/cli.py commit <project_id> --artifact mechanism --file _draft_mechanism.json');
  }
  const goal = mech.goal || {};
  const profile = mech.profile || {};
  const methodology = mech.methodology || {};
  const nodes = mech.workflow?.nodes || [];
  const flow = nodes.map((node, index) => {
    const ref = splitRef(node.source_ref);
    const tag = ref ? 'button' : 'div';
    const attrs = ref ? ` type="button"${sourceAttrs(ref.path, ref.line)}` : '';
    return `<${tag} class="flow-node node-${esc(node.node_type || 'step')}"${attrs}>
      <div class="node-type">${esc(node.node_type || 'step')} · ${esc(node.id || '')}</div>
      <div class="node-label">${esc(node.label || '')}</div>
    </${tag}>${index < nodes.length - 1 ? `<span class="flow-arrow">${icon('i-chevron')}</span>` : ''}`;
  }).join('');
  const dataRows = (mech.data_flow || []).map((item) => `
    <tr>
      <td><strong>${esc(item.stage)}</strong></td>
      <td>${esc((item.inputs || []).join(', '))}</td>
      <td>${esc(item.transformation || '')}</td>
      <td>${esc((item.outputs || []).join(', '))}</td>
      <td class="muted">${esc(item.risk || '—')}</td>
    </tr>`).join('');
  const tools = (mech.tools || []).map((tool) => `
    <tr>
      <td><strong>${esc(tool.name)}</strong></td>
      <td>${esc(tool.purpose || '')}</td>
      <td>${tool.has_error_fallback ? chip('有兜底', 'ok') : chip('无兜底', 'critical')}</td>
      <td class="muted">${esc(tool.fallback_detail || '—')}</td>
    </tr>`).join('');
  const assumptions = (methodology.unverified_assumptions || []).map((item) => `<li>${esc(item)}</li>`).join('');
  return `<div class="bento">
    <article class="card span-7 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">目标与价值</h2><p class="card-kicker">${esc(domainLabel(mech.domain))}${mech.sub_domain ? ` / ${esc(mech.sub_domain)}` : ''}</p></div>
        ${chip(QUADRANT[profile.verdict_quadrant]?.label || profile.verdict_quadrant || '未定级', profile.verdict_quadrant === 'high_risk' ? 'critical' : 'accent')}
      </div>
      <p>${esc(mech.summary || '—')}</p>
      <div class="goal-grid">
        <div class="goal-item"><dt>解决的问题</dt><dd>${esc(goal.core_problem || '—')}</dd></div>
        <div class="goal-item"><dt>目标用户</dt><dd>${esc(goal.target_users || '—')}</dd></div>
        <div class="goal-item"><dt>成功标准</dt><dd>${esc(goal.success_criteria || '—')}</dd></div>
      </div>
      <div class="row wrap">${(profile.skill_types || []).map((item) => chip(item, 'muted')).join('')}${(profile.value_sources || []).map((item) => chip(item, 'muted')).join('')}</div>
      <div class="kv-grid">
        <div class="kv"><dt>适用</dt><dd>${esc((profile.in_scope || []).join('、') || '—')}</dd></div>
        <div class="kv"><dt>不适用</dt><dd>${esc((profile.out_of_scope || []).join('、') || '—')}</dd></div>
      </div>
      ${evidenceIdsHtml(mech.evidence_ids)}
    </article>
    <article class="card span-5 stack-card">
      <div class="card-head"><div><h2 class="card-title">专业方法论</h2><p class="card-kicker">核心方法与渐进披露</p></div></div>
      <div class="kv"><dt>核心方法</dt><dd>${esc(methodology.core_approach || '—')}</dd></div>
      <div class="kv"><dt>渐进式加载</dt><dd>${esc(methodology.progressive_disclosure || '—')}</dd></div>
      <div>
        <div class="card-kicker mb-1">未验证假设</div>
        ${assumptions ? `<ul class="markdown assumption-list">${assumptions}</ul>` : `<div class="empty-inline">无记录</div>`}
      </div>
    </article>
    <article class="card span-12 stack-card">
      <div class="card-head"><div><h2 class="card-title">核心流程拓扑</h2><p class="card-kicker">${nodes.length} 个节点 · 点击节点定位源码</p></div></div>
      <div class="flow">${flow || `<div class="empty-inline">未记录流程节点</div>`}</div>
    </article>
    <article class="card span-7 stack-card">
      <div class="card-head"><div><h2 class="card-title">数据流转</h2><p class="card-kicker">输入 → 转换 → 输出 → 风险</p></div></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>阶段</th><th>输入</th><th>转换</th><th>输出</th><th>风险</th></tr></thead><tbody>${dataRows || `<tr><td colspan="5" class="muted">未记录</td></tr>`}</tbody></table></div>
    </article>
    <article class="card span-5 stack-card">
      <div class="card-head"><div><h2 class="card-title">状态与工具兜底</h2><p class="card-kicker">持久化 · 降级 · 风险</p></div></div>
      <div class="kv"><dt>状态持久化</dt><dd>${esc(mech.state_model?.persistence_mechanism || '—')} — ${esc(mech.state_model?.risk_notes || '')}</dd></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>工具</th><th>用途</th><th>兜底</th><th>说明</th></tr></thead><tbody>${tools || `<tr><td colspan="4" class="muted">未记录</td></tr>`}</tbody></table></div>
    </article>
  </div>`;
}

function shortText(value, limit) {
  const text = String(value ?? '');
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function renderErDiagram(dm) {
  const entities = dm?.entities || [];
  if (!entities.length) {
    return `<div class="empty-inline"><strong>没有实体</strong>提交 data_model 后生成实体关系图</div>`;
  }
  const relations = dm?.relations || [];
  const cardW = 220;
  const cardH = 64;
  const count = entities.length;
  let width = 960;
  let height;
  let positions;
  if (count === 1) {
    height = 360;
    positions = [{ x: width / 2 - cardW / 2, y: height / 2 - cardH / 2 }];
  } else if (count <= 4) {
    height = 520;
    const cx = width / 2;
    const cy = height / 2;
    const radius = 190;
    positions = entities.map((_, index) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
      return { x: cx + Math.cos(angle) * radius - cardW / 2, y: cy + Math.sin(angle) * radius - cardH / 2 };
    });
  } else {
    const rows = Math.ceil(count / 2);
    height = rows * 150 + 80;
    positions = entities.map((_, index) => ({
      x: index % 2 === 0 ? 70 : 650,
      y: 60 + Math.floor(index / 2) * 150,
    }));
  }
  const indexByKey = new Map();
  entities.forEach((entity, index) => {
    indexByKey.set(String(entity.id), index);
    indexByKey.set(String(entity.name), index);
  });
  const edges = relations.map((relation) => {
    const fromIndex = indexByKey.get(String(relation.from));
    const toIndex = indexByKey.get(String(relation.to));
    if (fromIndex === undefined || toIndex === undefined) return '';
    const from = positions[fromIndex];
    const to = positions[toIndex];
    const ax = from.x + cardW / 2;
    const ay = from.y + cardH / 2;
    const bx = to.x + cardW / 2;
    const by = to.y + cardH / 2;
    if (ax === bx && ay === by) return '';
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const fromScale = 1 / Math.sqrt((ux / (cardW / 2 + 10)) ** 2 + (uy / (cardH / 2 + 10)) ** 2);
    const toScale = 1 / Math.sqrt((ux / (cardW / 2 + 10)) ** 2 + (uy / (cardH / 2 + 10)) ** 2);
    const sx = ax + ux * fromScale;
    const sy = ay + uy * fromScale;
    const tx = bx - ux * toScale;
    const ty = by - uy * toScale;
    const label = relation.type ? shortText(relation.type, 20) : '';
    return `<g class="er-edge-group">
      <path class="er-edge" d="M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}" marker-end="url(#er-arrow)"></path>
      ${label ? `<text class="er-edge-label" x="${((sx + tx) / 2).toFixed(1)}" y="${((sy + ty) / 2 - 5).toFixed(1)}">${esc(label)}</text>` : ''}
    </g>`;
  }).join('');
  const nodes = entities.map((entity, index) => {
    const position = positions[index];
    const fieldCount = (entity.fields || []).length;
    return `<g class="er-node">
      <title>${esc(entity.purpose || entity.name || '')}</title>
      <rect x="${position.x}" y="${position.y}" width="${cardW}" height="${cardH}" rx="12"></rect>
      <text class="er-name" x="${position.x + 14}" y="${position.y + 25}">${esc(shortText(entity.name || entity.id, 24))}</text>
      <text class="er-meta" x="${position.x + 14}" y="${position.y + 44}">${fieldCount} fields · ${relations.filter((relation) => String(relation.from) === String(entity.id) || String(relation.from) === String(entity.name)).length} out</text>
    </g>`;
  }).join('');
  return `<div class="er-canvas">
    <svg class="er-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="实体关系图">
      <defs><marker id="er-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path class="er-arrow-head" d="M0,0 L6,3 L0,6 Z"></path></marker></defs>
      ${edges}
      ${nodes}
    </svg>
  </div>
  <div class="er-legend"><span class="er-legend-node"></span>实体 / fields 数量<span class="er-legend-edge"></span>关系方向与类型</div>`;
}

function renderCrudMatrix(dm, mech) {
  const entities = dm?.entities || [];
  const operations = dm?.operations || [];
  if (!entities.length || !operations.length) {
    return `<div class="empty-inline"><strong>没有 CRUD 记录</strong>提交 data_model.operations 后生成矩阵</div>`;
  }
  const letter = { create: 'C', read: 'R', update: 'U', delete: 'D' };
  const order = { create: 0, read: 1, update: 2, delete: 3 };
  const nodeOrder = (mech?.workflow?.nodes || []).map((node) => String(node.id));
  const nodes = [...new Set(operations.map((operation) => String(operation.workflow_node)))]
    .sort((a, b) => {
      const ai = nodeOrder.indexOf(a);
      const bi = nodeOrder.indexOf(b);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi) || a.localeCompare(b);
    });
  const headers = entities.map((entity) => `<th>${esc(shortText(entity.name || entity.id, 18))}</th>`).join('');
  const rows = nodes.map((node) => {
    const cells = entities.map((entity) => {
      const matches = operations.filter((operation) => {
        const sameNode = String(operation.workflow_node) === node;
        const sameEntity = String(operation.entity) === String(entity.id) || String(operation.entity) === String(entity.name);
        return sameNode && sameEntity;
      });
      const letters = [...new Set(matches.map((operation) => operation.operation))]
        .sort((a, b) => (order[a] ?? 9) - (order[b] ?? 9))
        .map((operation) => `<span class="crud-letter is-${esc(operation)}">${esc(letter[operation] || '?')}</span>`)
        .join('');
      return `<td class="crud-cell">${letters || `<span class="crud-empty">·</span>`}</td>`;
    }).join('');
    const label = (mech?.workflow?.nodes || []).find((item) => String(item.id) === node);
    return `<tr><th scope="row"><span class="mono">${esc(node)}</span>${label ? `<span class="crud-node-label">${esc(label.label)}</span>` : ''}</th>${cells}</tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="table crud-matrix">
    <thead><tr><th>流程节点 / 实体</th>${headers}</tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <div class="crud-legend"><span class="crud-letter is-create">C</span>create <span class="crud-letter is-read">R</span>read <span class="crud-letter is-update">U</span>update <span class="crud-letter is-delete">D</span>delete</div>`;
}

function renderRuntimeTimeline(runtime) {
  const cases = runtime?.cases || [];
  if (!cases.length) {
    return `<div class="empty-inline"><strong>没有运行用例</strong>模拟走查不能标为 runtime_verified</div>`;
  }
  return `<ol class="timeline">${cases.map((item) => {
    const failed = Number(item.exit_code ?? 0) !== 0 || /拒绝|失败|error|fail/i.test(String(item.result || ''));
    const metrics = [
      item.duration_s !== undefined ? `${esc(item.duration_s)}s` : '',
      item.est_tokens !== undefined ? `~${esc(item.est_tokens)} tokens` : '',
      item.tool_calls !== undefined ? `${esc(item.tool_calls)} tools` : '',
    ].filter(Boolean).join(' · ');
    return `<li class="timeline-item ${failed ? 'is-fail' : 'is-pass'}">
      <span class="timeline-dot"></span>
      <div class="timeline-card">
        <div class="row-between">
          <div><span class="tag">${esc(item.case_id)}</span> <strong>${esc(item.case_type || 'case')}</strong></div>
          ${chip(failed ? '失败' : '通过', failed ? 'critical' : 'ok')}
        </div>
        ${item.prompt ? `<p class="timeline-prompt">${esc(item.prompt)}</p>` : ''}
        ${item.command ? `<div class="timeline-command">${esc(item.command)}</div>` : ''}
        <div class="timeline-result">${esc(item.result || '—')}</div>
        <div class="timeline-meta">${metrics}${item.run_record ? ` · ${esc(item.run_record)}` : ''}</div>
        ${evidenceIdsHtml(item.evidence_ids)}
      </div>
    </li>`;
  }).join('')}</ol>`;
}

function renderModels() {
  const arch = artifacts().architecture;
  const dm = artifacts().data_model;
  const mech = artifacts().mechanism;
  const integrations = artifacts().integrations;
  const eco = artifacts().ecosystem;
  if (!arch && !dm && !integrations && !eco) {
    return emptyPanel('模型与集成尚未提交', '架构、数据模型、集成清单和生态冲突会汇总在这里。', 'python scripts/cli.py commit <project_id> --artifact architecture --file _draft_architecture.json');
  }
  const modules = (arch?.modules || []).map((module) => `
    <div class="kv"><dt>${esc(module.name || module.id)}</dt><dd>${esc(module.responsibility || '—')}${evidenceIdsHtml(module.evidence_ids)}</dd></div>`).join('');
  const deps = (arch?.dependencies || []).map((dep) => `
    <tr><td class="mono">${esc(dep.from)}</td><td class="mono">${esc(dep.to)}</td><td>${esc(dep.kind || '')}</td><td>${evidenceIdsHtml(dep.evidence_ids)}</td></tr>`).join('');
  const entities = (dm?.entities || []).map((entity) => `
    <div class="kv">
      <dt>${esc(entity.name || entity.id)}</dt>
      <dd>${esc(entity.purpose || '—')}</dd>
      <div class="row wrap mt-2">${(entity.fields || []).map((field) => `<span class="tag">${esc(field.name)}:${esc(field.type)}${field.required ? ' *' : ''}</span>`).join('')}</div>
    </div>`).join('');
  const relations = (dm?.relations || []).map((relation) => `
    <tr><td class="mono">${esc(relation.from)}</td><td class="mono">${esc(relation.to)}</td><td>${esc(relation.type || '')}</td></tr>`).join('');
  const operations = (dm?.operations || []).map((op) => `
    <tr><td>${esc(op.workflow_node || '—')}</td><td>${esc(op.entity || '—')}</td><td><span class="tag">${esc(op.operation || '—')}</span></td><td>${esc(op.verification_status || '—')}</td><td>${evidenceIdsHtml(op.evidence_ids)}</td></tr>`).join('');
  const integrationRows = (integrations?.integrations || []).map((item) => `
    <tr>
      <td><strong>${esc(item.name || item.id)}</strong><div class="muted tiny">${esc(item.id || '')}</div></td>
      <td><span class="tag">${esc(item.type || '—')}</span></td>
      <td>${esc(item.purpose || '—')}</td>
      <td class="mono tiny">${esc(item.entrypoint || '—')}</td>
      <td>${esc((item.side_effects || []).join('、') || '—')}</td>
      <td>${evidenceIdsHtml(item.evidence_ids)}</td>
    </tr>`).join('');
  const conflicts = (eco?.conflicts || []).map((conflict) => `
    <div class="issue-card">
      <div class="issue-card-head">
        <h4 class="issue-card-title">vs ${esc(conflict.target_project)}</h4>
        <span class="badge ${conflict.severity === 'high' ? 'sev-P1' : conflict.severity === 'medium' ? 'sev-P2' : 'sev-P3'}">${esc(conflict.severity || '—')}</span>
      </div>
      <div class="issue-card-meta"><span class="tag">${esc(conflict.conflict_type || '—')}</span></div>
      <p class="issue-evidence">${esc(conflict.description || '')}</p>
      <p class="issue-reco"><strong>建议：</strong>${esc(conflict.resolution || '—')}</p>
    </div>`).join('');
  return `<div class="bento">
    ${dm ? `<article class="card span-12 stack-card">
      <div class="card-head"><div><h2 class="card-title">实体关系图</h2><p class="card-kicker">${(dm.entities || []).length} 个实体 · ${(dm.relations || []).length} 条关系</p></div>${evidenceIdsHtml(dm.evidence_ids)}</div>
      ${renderErDiagram(dm)}
    </article>
    <article class="card span-12 stack-card">
      <div class="card-head"><div><h2 class="card-title">CRUD 矩阵</h2><p class="card-kicker">流程节点 × 数据实体 × 操作</p></div>${evidenceIdsHtml(dm.evidence_ids)}</div>
      ${renderCrudMatrix(dm, mech)}
    </article>` : ''}
    <article class="card span-6 stack-card">
      <div class="card-head"><div><h2 class="card-title">架构与模块</h2><p class="card-kicker">${(arch?.modules || []).length} 个模块 · ${(arch?.dependencies || []).length} 条依赖</p></div>${evidenceIdsHtml(arch?.evidence_ids)}</div>
      <div class="module-list">${modules || `<div class="empty-inline">尚未提交架构模型</div>`}</div>
      <div class="table-wrap"><table class="table"><thead><tr><th>From</th><th>To</th><th>类型</th><th>证据</th></tr></thead><tbody>${deps || `<tr><td colspan="4" class="muted">未记录依赖</td></tr>`}</tbody></table></div>
    </article>
    <article class="card span-6 stack-card">
      <div class="card-head"><div><h2 class="card-title">数据模型</h2><p class="card-kicker">${(dm?.entities || []).length} 个实体 · ${(dm?.operations || []).length} 个操作</p></div>${evidenceIdsHtml(dm?.evidence_ids)}</div>
      <div class="module-list">${entities || `<div class="empty-inline">尚未提交数据模型</div>`}</div>
      <div class="table-wrap"><table class="table"><thead><tr><th>关系</th><th>目标</th><th>类型</th></tr></thead><tbody>${relations || `<tr><td colspan="3" class="muted">未记录关系</td></tr>`}</tbody></table></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>流程节点</th><th>实体</th><th>CRUD</th><th>验证</th><th>证据</th></tr></thead><tbody>${operations || `<tr><td colspan="5" class="muted">未记录操作</td></tr>`}</tbody></table></div>
    </article>
    <article class="card span-12 stack-card">
      <div class="card-head"><div><h2 class="card-title">工具与外部集成</h2><p class="card-kicker">入口、副作用、权限与错误处理</p></div>${chip(`${(integrations?.integrations || []).length}`, 'muted')}</div>
      <div class="table-wrap"><table class="table"><thead><tr><th>集成</th><th>类型</th><th>用途</th><th>入口</th><th>副作用</th><th>证据</th></tr></thead><tbody>${integrationRows || `<tr><td colspan="6" class="muted">尚未提交集成清单</td></tr>`}</tbody></table></div>
    </article>
    <article class="card span-12 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">生态冲突</h2><p class="card-kicker">同领域触发词、职责与规则互斥</p></div>
        <div class="row wrap">${(eco?.compared_projects || []).map((project) => chip(project, 'muted')).join('') || chip('未比较项目', 'muted')}</div>
      </div>
      ${conflicts || `<div class="empty-inline"><strong>未发现已记录冲突</strong>结论以 compared_projects 为限</div>`}
      ${evidenceIdsHtml(eco?.evidence_ids)}
    </article>
  </div>`;
}

function renderReviewCard() {
  const review = artifacts().review;
  if (!review) {
    return emptyPanel('审查尚未完成', '先提交 review 产物：分维度评分、覆盖范围和逐 Issue 证据。', 'python scripts/cli.py commit <project_id> --artifact review --file _draft_review.json');
  }
  const scores = (review.dimension_scores || []).map((score) => {
    const width = clamp(num(score.score) / 5 * 100, 0, 100);
    const status = score.status || 'unverified';
    const fillClass = status === 'fail' ? 'is-fail' : status === 'partial' ? 'is-partial' : status === 'unverified' ? 'is-unverified' : '';
    return `<div class="score-row">
      <span class="score-name">${esc(dimensionLabel(score.dimension))}</span>
      <div class="score-track"><div class="score-fill ${fillClass}" data-score="${width}"></div></div>
      <span class="score-value"><strong>${esc(score.score ?? 0)}</strong>/5 · ${esc(statusLabel(status))}</span>
    </div>`;
  }).join('');
  const coverage = review.coverage || {};
  const files = (coverage.files_reviewed || []).map((file) => chip(file, 'muted')).join('');
  const notReviewed = (coverage.not_reviewed || []).map((file) => chip(file, 'warn')).join('');
  const counts = issueCounts(review);
  const issues = sortedIssues(review).map((issue) => {
    const search = [issue.id, issue.title, issue.file_path, issue.evidence, issue.recommendation, ...(issue.evidence_ids || [])]
      .filter(Boolean).join(' ').toLowerCase();
    return `<article class="issue-card" data-severity="${esc(issue.severity)}" data-search="${esc(search)}">
      <div class="issue-card-head">
        <div>
          <div class="row wrap mb-1">
            <span class="badge ${sevClass(issue.severity)}">${esc(sevLabel(issue.severity))}</span>
            <span class="tag">${esc(issue.conclusion_type || '—')}</span>
            <span class="tag">${esc(issue.category || '—')}</span>
          </div>
          <h3 class="issue-card-title">${esc(issue.title)}</h3>
          <div class="issue-card-meta">${pathLink(issue.file_path, issue.line_start, `${issue.file_path}:${issue.line_start || '?'}`)}<span class="mono">${esc(issue.id || '')}</span></div>
        </div>
        <span class="issue-arrow">${icon('i-chevron')}</span>
      </div>
      <p class="issue-evidence">${esc(issue.evidence || '—')}</p>
      <p class="issue-reco"><strong>建议：</strong>${esc(issue.recommendation || '—')}</p>
      ${evidenceIdsHtml(issue.evidence_ids)}
    </article>`;
  }).join('');
  return `<div class="bento">
    <article class="card span-12 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">审查覆盖</h2><p class="card-kicker">${(coverage.files_reviewed || []).length} 个文件已审查 · ${(review.perspectives_used || []).length} 个视角</p></div>
        ${review.issues?.length ? chip(`${review.issues.length} issues`, 'muted') : chip('no issues', 'ok')}
      </div>
      <div class="row wrap">${files || chip('未记录 files_reviewed', 'warn')}${notReviewed}</div>
      <div class="muted small">${esc(coverage.limitations || '未填写 coverage.limitations')}</div>
    </article>
    <article class="card span-5 stack-card">
      <div class="card-head"><div><h2 class="card-title">分维度评分</h2><p class="card-kicker">未验证维度必须保持 unverified</p></div></div>
      <div class="score-list">${scores || `<div class="empty-inline">未记录维度</div>`}</div>
    </article>
    <article class="card span-7 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">分级问题</h2><p class="card-kicker">P0 ${counts.P0} · P1 ${counts.P1} · P2 ${counts.P2} · P3 ${counts.P3}</p></div>
        <span class="muted tiny" id="issue-visible-count"></span>
      </div>
      <div class="toolbar">
        ${['ALL', 'P0', 'P1', 'P2', 'P3'].map((severity) => `<button type="button" class="filter-btn${state.issueSeverity === severity ? ' is-active' : ''}" data-issue-filter="${severity}">${severity === 'ALL' ? '全部' : severity}</button>`).join('')}
        <input class="filter-search" id="issue-query" type="search" placeholder="搜索问题 / 文件 / 证据" value="${esc(state.issueQuery)}" aria-label="搜索问题">
      </div>
      <div id="issue-list">${issues || `<div class="empty-inline"><strong>未提交问题</strong>结合审查覆盖与未验证维度判断，不要读成“通过”。</div>`}</div>
    </article>
  </div>`;
}

function renderEvidence() {
  const evidence = artifacts().evidence;
  const entries = evidence?.evidence || [];
  if (!entries.length) {
    return emptyPanel('证据索引为空', '先提交 evidence 产物，再提交引用 evidence_id 的结论。', 'python scripts/cli.py commit <project_id> --artifact evidence --file _draft_evidence.json');
  }
  const kinds = {};
  for (const entry of entries) kinds[entry.kind || 'unknown'] = (kinds[entry.kind || 'unknown'] || 0) + 1;
  const kindChips = Object.entries(kinds).sort().map(([kind, count]) => `<span class="evidence-kind">${esc(kind)} ${fmt(count)}</span>`).join('');
  const rows = entries.map((entry) => {
    const search = [entry.evidence_id, entry.kind, entry.locator, entry.excerpt_or_observation, entry.confidence].filter(Boolean).join(' ').toLowerCase();
    return `<tr data-kind="${esc(entry.kind || 'unknown')}" data-search="${esc(search)}" data-evidence-row="${esc(entry.evidence_id)}">
      <td class="nowrap"><span class="tag">${esc(entry.evidence_id)}</span></td>
      <td><span class="evidence-kind is-${esc(entry.kind || 'unknown')}">${esc(entry.kind || '—')}</span></td>
      <td><button type="button" class="path-link" data-locator="${esc(entry.locator || '')}">${esc(entry.locator || '—')}</button></td>
      <td class="nowrap">${esc(entry.confidence || '—')}</td>
      <td class="clip" title="${esc(entry.excerpt_or_observation || '')}">${esc(entry.excerpt_or_observation || '—')}</td>
      <td class="mono tiny nowrap" title="${esc(fmtTime(entry.collected_at))}">${fmtShortTime(entry.collected_at)}</td>
    </tr>`;
  }).join('');
  return `<div class="bento">
    <article class="card span-12 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">证据索引</h2><p class="card-kicker">源码 / 静态 / 运行 / 外部 / 用户输入</p></div>
        <span class="muted tiny" id="evidence-visible-count"></span>
      </div>
      <div class="evidence-summary">${kindChips}</div>
      <div class="toolbar">
        ${['ALL', ...Object.keys(kinds).sort()].map((kind) => `<button type="button" class="filter-btn${state.evidenceKind === kind ? ' is-active' : ''}" data-evidence-filter="${esc(kind)}">${kind === 'ALL' ? '全部' : esc(kind)}</button>`).join('')}
        <input class="filter-search" id="evidence-query" type="search" placeholder="搜索 evidence_id / 文件 / 观察" value="${esc(state.evidenceQuery)}" aria-label="搜索证据">
      </div>
      <div class="table-wrap"><table class="table table-fixed">
        <colgroup><col class="c-id"><col class="c-kind"><col class="c-locator"><col class="c-conf"><col class="c-excerpt"><col class="c-time"></colgroup>
        <thead><tr><th>ID</th><th>Kind</th><th>Locator</th><th>Conf.</th><th>摘要</th><th>采集</th></tr></thead><tbody>${rows}</tbody></table></div>
    </article>
  </div>`;
}

function metricRow(label, baseline, target, max, tone) {
  const baseWidth = max ? clamp(num(baseline) / max * 100, 0, 100) : 0;
  const targetWidth = max ? clamp(num(target) / max * 100, 0, 100) : 0;
  return `<div class="metric-compare">
    <div class="metric-line"><span class="metric-label">${esc(label)}</span><div class="metric-track"><div class="metric-fill" data-metric-value="${baseWidth}"></div></div><span class="metric-value">B ${esc(baseline)}</span></div>
    <div class="metric-line"><span class="metric-label"></span><div class="metric-track"><div class="metric-fill is-target" data-metric-value="${targetWidth}"></div></div><span class="metric-value">T ${esc(target)}</span></div>
  </div>`;
}

function renderRuntime() {
  const runtime = artifacts().runtime_eval;
  const examples = artifacts().examples_eval;
  const verify = artifacts().verify;
  if (!runtime && !examples && !verify) {
    return emptyPanel('实测与回归尚未提交', 'runtime_eval、examples_eval 和 verify 会汇总在这里。', 'python scripts/cli.py commit <project_id> --artifact runtime_eval --file _draft_runtime.json');
  }
  const runtimeStatus = runtime?.verification_status || 'not_assessed';
  const runtimeTone = runtimeStatus === 'runtime_verified' ? 'is-verified' : runtimeStatus === 'contradicted' ? 'is-risk' : '';
  const exampleRows = (examples?.cases || []).map((item) => {
    const maxTurns = Math.max(num(item.baseline?.turns), num(item.target?.turns), 1);
    const maxTokens = Math.max(num(item.baseline?.est_tokens), num(item.target?.est_tokens), 1);
    const maxTools = Math.max(num(item.baseline?.tool_calls), num(item.target?.tool_calls), 1);
    return `<div class="case-card">
      <div class="row-between"><h4>${esc(item.case_id)} · ${esc(item.case_type || '')}</h4><span class="tag">${esc(item.case_type || '')}</span></div>
      <p>${esc(item.prompt || '')}</p>
      ${metricRow('turns', item.baseline?.turns ?? 0, item.target?.turns ?? 0, maxTurns)}
      ${metricRow('tokens', item.baseline?.est_tokens ?? 0, item.target?.est_tokens ?? 0, maxTokens)}
      ${metricRow('tools', item.baseline?.tool_calls ?? 0, item.target?.tool_calls ?? 0, maxTools)}
      <p class="issue-reco"><strong>差异：</strong>${esc(item.delta_analysis || '—')}</p>
      ${evidenceIdsHtml(item.evidence_ids)}
    </div>`;
  }).join('');
  const mode = examples?.evaluation_mode || 'simulated';
  const verifyText = verify
    ? `<div class="row wrap">
        ${chip(`变更文件 ${fmt(verify.changed_files?.length || 0)}`, 'muted')}
        ${chip(`Token ${num(verify.token_delta) >= 0 ? '+' : ''}${fmt(verify.token_delta)}`, num(verify.token_delta) > 0 ? 'high' : 'ok')}
        ${chip(`死链 ${num(verify.dead_links_delta) >= 0 ? '+' : ''}${fmt(verify.dead_links_delta)}`, num(verify.dead_links_delta) > 0 ? 'high' : 'ok')}
        ${chip(`安全预警 ${num(verify.security_alerts_delta) >= 0 ? '+' : ''}${fmt(verify.security_alerts_delta)}`, num(verify.security_alerts_delta) > 0 ? 'high' : 'ok')}
      </div>`
    : `<div class="empty-inline">尚未执行 verify</div>`;
  return `<div class="bento">
    <article class="card span-12 stack-card">
      <div class="runtime-banner ${runtimeTone}">
        <span class="runtime-icon">${icon('i-pulse')}</span>
        <div class="grow"><h3>运行时验证：${esc(runtimeLabel(runtimeStatus))}</h3><p>${esc(runtime?.environment || '未记录环境；runtime_verified 必须绑定 kind=runtime 证据')}</p></div>
        ${chip(runtimeLabel(runtimeStatus), runtimeStatus === 'runtime_verified' ? 'ok' : runtimeStatus === 'contradicted' ? 'critical' : 'muted')}
      </div>
      ${renderRuntimeTimeline(runtime)}
    </article>
    <article class="card span-12 stack-card">
      <div class="card-head">
        <div><h2 class="card-title">示例实证对比</h2><p class="card-kicker">Baseline（无 Skill） vs Target（有 Skill）</p></div>
        ${chip(mode === 'executed' ? '真实执行' : '模拟/设计对比', mode === 'executed' ? 'ok' : 'warn')}
      </div>
      ${examples ? `<p class="muted small">${esc(examples.overall_verdict || '')}</p>` : ''}
      <div class="case-grid">${exampleRows || `<div class="empty-inline">尚未提交 examples_eval</div>`}</div>
    </article>
    <article class="card span-12 stack-card">
      <div class="card-head"><div><h2 class="card-title">优化回归</h2><p class="card-kicker">快照 vs working-copy 的确定性对比</p></div>${verify ? chip('已生成', 'ok') : chip('未生成', 'muted')}</div>
      ${verifyText}
    </article>
  </div>`;
}

function renderDiff(patch) {
  if (!patch) return '';
  const lines = String(patch).replace(/\r\n/g, '\n').split('\n');
  return `<div class="diff">${lines.map((line) => {
    let cls = 'meta';
    if (line.startsWith('@@')) cls = 'hunk';
    else if (line.startsWith('+')) cls = 'add';
    else if (line.startsWith('-')) cls = 'del';
    return `<span class="diff-line ${cls}">${esc(line) || ' '}</span>`;
  }).join('')}</div>`;
}

function renderInline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function renderMarkdown(markdown) {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let inCode = false;
  let code = [];
  let listType = null;
  const closeList = () => {
    if (listType) { html.push(`</${listType}>`); listType = null; }
  };
  for (const raw of lines) {
    if (raw.startsWith('```')) {
      if (inCode) { html.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); code = []; inCode = false; }
      else { closeList(); inCode = true; }
      continue;
    }
    if (inCode) { code.push(raw); continue; }
    if (/^#{1,3}\s+/.test(raw)) {
      closeList();
      const match = raw.match(/^(#{1,3})\s+(.*)$/);
      html.push(`<h${match[1].length}>${renderInline(match[2])}</h${match[1].length}>`);
      continue;
    }
    if (/^>\s?/.test(raw)) {
      closeList();
      html.push(`<blockquote><p>${renderInline(raw.replace(/^>\s?/, ''))}</p></blockquote>`);
      continue;
    }
    const unordered = raw.match(/^(\s*)[-*]\s+(.*)$/);
    if (unordered) {
      if (listType !== 'ul') { closeList(); html.push('<ul>'); listType = 'ul'; }
      const depth = Math.min(3, Math.floor(unordered[1].replace(/\t/g, '  ').length / 2));
      html.push(`<li class="md-sub-${depth}">${renderInline(unordered[2])}</li>`);
      continue;
    }
    if (/^\d+\.\s+/.test(raw)) {
      if (listType !== 'ol') { closeList(); html.push('<ol>'); listType = 'ol'; }
      html.push(`<li>${renderInline(raw.replace(/^\d+\.\s+/, ''))}</li>`);
      continue;
    }
    if (!raw.trim()) { closeList(); continue; }
    closeList();
    html.push(`<p>${renderInline(raw)}</p>`);
  }
  closeList();
  if (inCode) html.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
  return html.join('');
}

function renderReport() {
  const report = state.data?.report;
  const patch = state.data?.patch;
  if (!report && !patch) {
    return emptyPanel('终稿报告尚未生成', '先完成必需阶段，再运行 report；草稿会带完整性警告。', 'python scripts/cli.py report <project_id>');
  }
  return `<div class="bento">
    ${report ? `<article class="card span-12 stack-card">
      <div class="report-toolbar">
        <div><h2 class="card-title">终稿报告</h2><p class="card-kicker">FINAL_REPORT.md · 由已提交产物机械汇总</p></div>
        <div class="row wrap">
          <button type="button" class="btn btn-outline" data-copy-report>${icon('i-copy')}复制 Markdown</button>
          <button type="button" class="btn btn-outline" data-download-report>${icon('i-download')}下载 .md</button>
        </div>
      </div>
      <div class="markdown">${renderMarkdown(report)}</div>
    </article>` : ''}
    ${patch ? `<article class="card span-12 stack-card">
      <div class="card-head"><div><h2 class="card-title">源码 Diff</h2><p class="card-kicker">snapshot → working-copy</p></div>${chip(`${fmt(state.data?.artifacts?.verify?.changed_files?.length || 0)} files`, 'muted')}</div>
      ${renderDiff(patch)}
    </article>` : ''}
  </div>`;
}

function renderEmptyWorkspace() {
  $('#crumb-project').textContent = '未选择项目';
  $('#project-domain').textContent = 'SELECT A PROJECT';
  $('#project-title').textContent = '白盒分析工作台';
  $('#project-sub').textContent = '从左侧选择分析项目，或运行 python scripts/cli.py init <skill> 创建。';
  $('#head-badges').innerHTML = '';
  $('#snapshot-chip').textContent = 'snapshot —';
  $('#snapshot-chip').className = 'chip mono chip-muted';
  $('#refresh-project').disabled = true;
  $('#tabs').innerHTML = '';
  $('#content').innerHTML = emptyPanel(
    '还没有分析项目',
    '用 CLI 导入一个 Skill，证据、审查和报告会在这里汇总。',
    'python scripts/cli.py init ./my-skill --level standard\npython scripts/cli.py viewer'
  );
}

function renderContent() {
  if (!state.data) { renderEmptyWorkspace(); return; }
  const renderers = {
    overview: renderOverview,
    mechanism: renderMechanism,
    models: renderModels,
    review: renderReviewCard,
    evidence: renderEvidence,
    runtime: renderRuntime,
    report: renderReport,
  };
  const renderer = renderers[state.tab] || renderOverview;
  $('#content').innerHTML = renderer();
  hydrate();
  if (state.tab === 'review') applyIssueFilter();
  if (state.tab === 'evidence') applyEvidenceFilter();
}

function hydrate() {
  hydrateCounters();
  hydrateBars();
  hydrateRings();
  hydrateMetricBars();
  if (state.highlightEvidence && state.tab === 'evidence') {
    const rows = $$('#content [data-evidence-row]');
    const target = rows.find((row) => row.dataset.evidenceRow === state.highlightEvidence);
    if (target) {
      target.classList.add('is-highlight');
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
}

function hydrateCounters() {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  $$('#content [data-count]').forEach((element) => {
    const target = num(element.dataset.count);
    if (reduce || target === 0) { element.textContent = fmt(target); return; }
    const start = performance.now();
    const duration = 520;
    const tick = (now) => {
      const progress = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = fmt(Math.round(target * eased));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function hydrateBars() {
  $$('#content [data-score]').forEach((element) => {
    const width = clamp(num(element.dataset.score), 0, 100);
    requestAnimationFrame(() => { element.style.width = `${width}%`; });
  });
}

function hydrateRings() {
  $$('#content [data-ring-percent]').forEach((element) => {
    const percent = clamp(num(element.dataset.ringPercent), 0, 100);
    const circumference = num(element.dataset.ringCirc);
    const offset = circumference * (1 - percent / 100);
    requestAnimationFrame(() => {
      element.style.strokeDasharray = `${circumference}`;
      element.style.strokeDashoffset = `${offset}`;
    });
  });
}

function hydrateMetricBars() {
  $$('#content [data-metric-value]').forEach((element) => {
    const width = clamp(num(element.dataset.metricValue), 0, 100);
    requestAnimationFrame(() => { element.style.width = `${width}%`; });
  });
}

function applyIssueFilter() {
  const input = $('#issue-query');
  if (input) state.issueQuery = input.value;
  const query = state.issueQuery.trim().toLowerCase();
  const cards = $$('#issue-list .issue-card');
  let visible = 0;
  for (const card of cards) {
    const matchesSeverity = state.issueSeverity === 'ALL' || card.dataset.severity === state.issueSeverity;
    const matchesQuery = !query || String(card.dataset.search || '').includes(query);
    const show = matchesSeverity && matchesQuery;
    card.hidden = !show;
    if (show) visible += 1;
  }
  for (const button of $$('#content [data-issue-filter]')) {
    button.classList.toggle('is-active', button.dataset.issueFilter === state.issueSeverity);
  }
  const counter = $('#issue-visible-count');
  if (counter) counter.textContent = `${visible} / ${cards.length}`;
}

function applyEvidenceFilter() {
  const input = $('#evidence-query');
  if (input) state.evidenceQuery = input.value;
  const query = state.evidenceQuery.trim().toLowerCase();
  const rows = $$('#content [data-evidence-row]');
  let visible = 0;
  for (const row of rows) {
    const matchesKind = state.evidenceKind === 'ALL' || row.dataset.kind === state.evidenceKind;
    const matchesQuery = !query || String(row.dataset.search || '').includes(query);
    const show = matchesKind && matchesQuery;
    row.hidden = !show;
    if (show) visible += 1;
  }
  for (const button of $$('#content [data-evidence-filter]')) {
    button.classList.toggle('is-active', button.dataset.evidenceFilter === state.evidenceKind);
  }
  const counter = $('#evidence-visible-count');
  if (counter) counter.textContent = `${visible} / ${rows.length}`;
}

function setTab(tab) {
  if (!TABS.some((item) => item.id === tab)) return;
  state.tab = tab;
  renderTabs();
  renderContent();
}

function focusEvidence(id) {
  const entries = artifacts().evidence?.evidence || [];
  if (!entries.some((entry) => entry.evidence_id === id)) {
    showToast(`没有找到证据 ${id}`);
    return;
  }
  state.highlightEvidence = id;
  state.tab = 'evidence';
  state.evidenceKind = 'ALL';
  state.evidenceQuery = '';
  renderTabs();
  renderContent();
}

function openLocator(locator) {
  const value = String(locator || '').trim();
  if (!value) return;
  if (/^https?:\/\//i.test(value)) {
    window.open(value, '_blank', 'noopener,noreferrer');
    return;
  }
  const match = value.match(/^(.+?):(\d+)(?:-\d+)?$/);
  if (match) { openSource(match[1], Number(match[2])); return; }
  copyText(value, '已复制 locator');
}

async function openSource(path, line = 0) {
  if (!state.projectId || !path) return;
  closeRail();
  state.lastFocus = document.activeElement;
  state.currentSourcePath = path;
  $('#drawer-title').textContent = path.split('/').pop() || '源码';
  $('#drawer-meta').textContent = '只读快照 · 加载中';
  $('#drawer-path').textContent = path;
  $('#source-view').textContent = '加载源码…';
  openDrawer();
  try {
    const payload = await api(`/api/project/${encodeURIComponent(state.projectId)}/source?path=${encodeURIComponent(path)}`);
    const content = String(payload.content || '').replace(/\r\n/g, '\n');
    const lines = content.split('\n');
    const fragment = document.createDocumentFragment();
    lines.forEach((text, index) => {
      const row = document.createElement('span');
      row.className = 'line';
      if (line && index + 1 === Number(line)) row.classList.add('is-hit');
      const number = document.createElement('span');
      number.className = 'ln';
      number.textContent = String(index + 1).padStart(4, ' ');
      row.append(number, document.createTextNode(text || ' '));
      fragment.append(row);
    });
    $('#source-view').replaceChildren(fragment);
    $('#drawer-meta').textContent = `${lines.length} 行 · 只读快照`;
    if (line) {
      const hit = $('#source-view .line.is-hit');
      if (hit) {
        const top = Math.max(0, (Number(line) - 4) * 18.7);
        $('#source-view').scrollTop = top;
      }
    } else {
      $('#source-view').scrollTop = 0;
    }
  } catch (error) {
    const reason = error.message.includes('404') ? '该文件不在快照中；确认文件已被导入，或路径是否已变化。' : error.message;
    $('#source-view').textContent = `无法读取源码\n\n${reason}`;
    $('#drawer-meta').textContent = '读取失败 · 只读快照';
    showToast(reason);
  }
}

function openDrawer() {
  const drawer = $('#source-drawer');
  const scrim = $('#scrim');
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  scrim.hidden = false;
  document.body.classList.add('overlay-open');
  state.overlay = 'drawer';
  requestAnimationFrame(() => scrim.classList.add('is-open'));
  const closeButton = $('#close-drawer');
  if (closeButton) closeButton.focus({ preventScroll: true });
}

function closeDrawer() {
  const drawer = $('#source-drawer');
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  if (state.overlay === 'drawer') state.overlay = null;
  hideScrimIfIdle();
  if (state.lastFocus && typeof state.lastFocus.focus === 'function' && state.lastFocus.isConnected) {
    state.lastFocus.focus({ preventScroll: true });
  }
}

function openRail() {
  closeDrawer();
  document.body.classList.add('rail-open');
  const scrim = $('#scrim');
  scrim.hidden = false;
  state.overlay = 'rail';
  requestAnimationFrame(() => scrim.classList.add('is-open'));
  document.body.classList.add('overlay-open');
}

function closeRail() {
  document.body.classList.remove('rail-open');
  if (state.overlay === 'rail') state.overlay = null;
  hideScrimIfIdle();
}

function closeOverlays() {
  closeDrawer();
  closeRail();
}

function hideScrimIfIdle() {
  if (state.overlay) return;
  const scrim = $('#scrim');
  scrim.classList.remove('is-open');
  document.body.classList.remove('overlay-open');
  window.setTimeout(() => {
    if (!state.overlay) scrim.hidden = true;
  }, 200);
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-open');
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove('is-open'), 2600);
}

function downloadReport() {
  const report = state.data?.report;
  if (!report) { showToast('没有可下载的报告'); return; }
  const safeName = String(state.data?.state?.skill_name || 'skill').replace(/[\\/:*?"<>|]+/g, '-');
  const filename = `${safeName}-FINAL_REPORT.md`;
  const blob = new Blob([report], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  showToast('报告已开始下载');
}

async function copyText(text, message = '已复制') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'clipboard-proxy';
    document.body.append(textarea);
    textarea.select();
    try { document.execCommand('copy'); showToast(message); }
    catch { showToast('复制失败'); }
    textarea.remove();
  }
}

function setRailStatus(message, isError = false) {
  const status = $('#rail-status');
  const dot = status?.querySelector('.status-dot');
  const text = status?.querySelector('span:last-child');
  if (dot) dot.classList.toggle('is-error', isError);
  if (text) text.textContent = message;
}

async function selectProject(projectId, options = {}) {
  if (!projectId) return;
  const preserveTab = Boolean(options.preserveTab);
  state.projectId = projectId;
  if (!preserveTab) {
    state.tab = 'overview';
    state.issueSeverity = 'ALL';
    state.evidenceKind = 'ALL';
    state.issueQuery = '';
    state.evidenceQuery = '';
    state.highlightEvidence = null;
  }
  renderProjects();
  $('#content').innerHTML = `<div class="bento">
    <div class="card span-12 skeleton skeleton-card"></div>
    <div class="card span-4 skeleton skeleton-card"></div>
    <div class="card span-4 skeleton skeleton-card"></div>
    <div class="card span-4 skeleton skeleton-card"></div>
  </div>`;
  try {
    const payload = await api(`/api/project/${encodeURIComponent(projectId)}`);
    state.data = payload;
    renderHeader();
    renderTabs();
    renderContent();
    setRailStatus(`${projectList().length} 个项目 · 已连接`);
    if (window.matchMedia('(max-width: 860px)').matches) closeRail();
  } catch (error) {
    state.data = null;
    $('#content').innerHTML = emptyPanel('项目读取失败', error.message, '检查工作区文件是否完整，或重新运行 viewer。');
    setRailStatus('项目读取失败', true);
    showToast(error.message);
  }
}

async function loadWorkspace(options = {}) {
  setRailStatus('读取工作区…');
  try {
    state.workspace = await api('/api/workspace');
    renderWorkspaceMeta();
    renderDomains();
    renderProjects();
    const visible = projectList();
    if (state.projectId && visible.some((project) => project.project_id === state.projectId)) {
      await selectProject(state.projectId, { preserveTab: Boolean(options.keepTab) });
      return;
    }
    if (visible.length) {
      await selectProject(visible[0].project_id);
      return;
    }
    state.projectId = null;
    state.data = null;
    renderEmptyWorkspace();
    setRailStatus('工作区为空');
  } catch (error) {
    setRailStatus('工作区读取失败', true);
    $('#content').innerHTML = emptyPanel('无法读取工作区', error.message, '确认已运行 python scripts/cli.py viewer，并在正确的工作区启动。');
    showToast(error.message);
  }
}

function initTheme() {
  let theme = 'light';
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') theme = stored;
  } catch { /* ignore */ }
  document.documentElement.dataset.theme = theme;
  updateThemeButton();
}

function updateThemeButton() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const button = $('#theme-btn');
  if (!button) return;
  button.innerHTML = icon(dark ? 'i-sun' : 'i-moon');
  button.title = dark ? '切换到浅色' : '切换到深色';
  button.setAttribute('aria-label', button.title);
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
  updateThemeButton();
}

function bindEvents() {
  $('#project-list').addEventListener('click', (event) => {
    const item = event.target.closest('[data-project-id]');
    if (item) selectProject(item.dataset.projectId);
  });

  $('#tabs').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (tab) setTab(tab.dataset.tab);
  });

  $('#tabs').addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const currentIndex = TABS.findIndex((tab) => tab.id === state.tab);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = TABS.length - 1;
    const nextTab = TABS[nextIndex];
    if (!nextTab) return;
    event.preventDefault();
    setTab(nextTab.id);
    const button = $(`[data-tab="${nextTab.id}"]`);
    if (button) button.focus();
  });

  $('#content').addEventListener('click', (event) => {
    const evidence = event.target.closest('[data-evidence-id]');
    if (evidence) { focusEvidence(evidence.dataset.evidenceId); return; }
    const locator = event.target.closest('[data-locator]');
    if (locator) { openLocator(locator.dataset.locator); return; }
    const source = event.target.closest('[data-source]');
    if (source) { openSource(source.dataset.source, Number(source.dataset.line || 0)); return; }
    const goTab = event.target.closest('[data-go-tab]');
    if (goTab) { setTab(goTab.dataset.goTab); return; }
    const issueFilter = event.target.closest('[data-issue-filter]');
    if (issueFilter) { state.issueSeverity = issueFilter.dataset.issueFilter; applyIssueFilter(); return; }
    const evidenceFilter = event.target.closest('[data-evidence-filter]');
    if (evidenceFilter) { state.evidenceKind = evidenceFilter.dataset.evidenceFilter; applyEvidenceFilter(); return; }
    const copyReport = event.target.closest('[data-copy-report]');
    if (copyReport) { copyText(state.data?.report || '', '已复制报告 Markdown'); return; }
    const download = event.target.closest('[data-download-report]');
    if (download) { downloadReport(); return; }
    const retry = event.target.closest('[data-retry]');
    if (retry) { loadWorkspace({ keepTab: true }); }
  });

  $('#content').addEventListener('input', (event) => {
    if (event.target.id === 'issue-query') { state.issueQuery = event.target.value; applyIssueFilter(); }
    if (event.target.id === 'evidence-query') { state.evidenceQuery = event.target.value; applyEvidenceFilter(); }
  });

  $('#project-search').addEventListener('input', (event) => {
    state.projectQuery = event.target.value;
    renderProjects();
  });

  $('#domain-filter').addEventListener('change', (event) => {
    state.domain = event.target.value;
    renderProjects();
  });

  $('#refresh-btn').addEventListener('click', () => loadWorkspace({ keepTab: true }));
  $('#refresh-project').addEventListener('click', () => {
    if (state.projectId) selectProject(state.projectId, { preserveTab: true });
  });
  $('#theme-btn').addEventListener('click', toggleTheme);
  $('#menu-btn').addEventListener('click', openRail);
  $('#rail-close').addEventListener('click', closeRail);
  $('#scrim').addEventListener('click', closeOverlays);
  $('#close-drawer').addEventListener('click', closeDrawer);
  $('#copy-source').addEventListener('click', () => {
    if (state.currentSourcePath) copyText(state.currentSourcePath, '已复制路径');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeOverlays(); return; }
    const tag = document.activeElement?.tagName;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);
    if (event.key === '/' && !typing) {
      event.preventDefault();
      $('#project-search').focus();
    }
  });

  window.addEventListener('resize', () => {
    if (!window.matchMedia('(max-width: 860px)').matches) closeRail();
  });
}

function init() {
  initTheme();
  bindEvents();
  loadWorkspace().catch((error) => showToast(error.message));
}

init();
