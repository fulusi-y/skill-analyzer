export type AnalysisLevel = 'quick' | 'standard' | 'deep';
export type StageStatus = 'pending' | 'completed' | 'skipped';
export type FileRole =
  | 'skill_entry'
  | 'reference'
  | 'script'
  | 'schema'
  | 'asset'
  | 'docs'
  | 'test'
  | 'other';

export type TabId = 'decision' | 'cases' | 'guide' | 'audit' | 'files';
export type GuideSubView = 'breakdown' | 'crafts' | 'skillmd' | 'diagrams';
export type RiskSubView = 'issues' | 'permissions' | 'evals' | 'report';
export type VisualThemeId = 'precision' | 'editorial' | 'console';
export type SeverityFilter = 'ALL' | 'P0' | 'P1' | 'P2' | 'P3';

export interface SourceTarget {
  path: string;
  line?: number;
}

export interface StageState {
  status: StageStatus;
  updated_at?: string;
  reason?: string;
}

export interface TokenBudget {
  entry_tokens: number;
  references_tokens: number;
  scripts_tokens?: number;
  schemas_tokens?: number;
  assets_tokens?: number;
  runtime_scripts_tokens: number;
  non_runtime_tokens: number;
  total_tokens: number;
}

export interface ProjectIndexEntry {
  project_id: string;
  skill_name: string;
  domain: string;
  sub_domain?: string;
  skill_archetype?: string;
  goal_summary?: string;
  analysis_level: AnalysisLevel;
  updated_at: string;
  stages: Record<string, StageState>;
  metrics?: {
    entry_tokens?: number;
    total_tokens?: number;
    est_tokens?: number;
    security_alerts?: number;
    p0_issues?: number;
    p1_issues?: number;
    verdict_quadrant?: string;
    recommendation?: 'adopt' | 'caution' | 'hold' | string | null;
    testability_tier?: TestabilityTier | null;
    evaluation_mode?: EvaluationMode | null;
    value_gain?: ValueGain | null;
  };
}

export interface WorkspaceIndex {
  schema_version?: string;
  created_at?: string;
  updated_at?: string;
  workspace_path?: string;
  workspace_display?: string;
  domains: Record<string, string[]>;
  projects: Record<string, ProjectIndexEntry>;
}

export interface ProjectState {
  schema_version: string;
  project_id: string;
  skill_name: string;
  analysis_level: AnalysisLevel;
  source_meta: {
    source_origin: string;
    source_type: string;
    imported_at: string;
    snapshot_hash: string;
  };
  stages: Record<string, StageState>;
  human_gates: {
    improvement_approved: boolean;
    approved_at?: string;
    note?: string;
  };
}

export interface InventoryArtifact {
  file_count: number;
  token_budget?: TokenBudget;
  files: Array<{
    path: string;
    role?: FileRole;
    suffix: string;
    size_bytes: number;
    est_tokens?: number;
    line_count?: number;
    char_count?: number;
    read_error?: string;
  }>;
  references: Array<{
    source: string;
    target: string;
    resolved: string | null;
    exists: boolean;
    external_or_anchor: boolean;
  }>;
  broken_references: Array<{
    source: string;
    target: string;
    resolved: string | null;
  }>;
  orphan_references?: string[];
}

export interface FrontmatterAudit {
  has_frontmatter: boolean;
  has_name: boolean;
  has_description: boolean;
  description_length: number;
  has_negative_boundary: boolean;
  warnings: string[];
}

export interface StaticSecurityAlert {
  rule_id: string;
  severity: 'high' | 'medium' | 'low';
  detection_method?: 'ast' | 'regex';
  file: string;
  file_role: FileRole | string;
  line: number;
  snippet: string;
  description: string;
}

export interface StaticArtifact {
  scanned_at: string;
  file_count: number;
  token_budget?: TokenBudget;
  total_est_tokens: number;
  skill_md_tokens: number;
  bloat_warning: boolean;
  skill_root: string;
  frontmatter: Record<string, string>;
  frontmatter_audit?: FrontmatterAudit;
  scripts_found: string[];
  dead_links: Array<{ file: string; broken_link: string }>;
  security_alerts: StaticSecurityAlert[];
  read_errors: Array<{ file: string; error: string }>;
  files: Array<{ path: string; role?: FileRole; size_bytes: number; est_tokens: number }>;
}

export interface EvidenceArtifact {
  evidence: Array<{
    evidence_id: string;
    kind: 'source' | 'static' | 'runtime' | 'external' | 'user_input';
    locator: string;
    excerpt_or_observation?: string;
    collected_at: string;
    confidence: 'high' | 'medium' | 'low';
  }>;
}

export interface MechanismArtifact {
  domain: string;
  sub_domain?: string;
  skill_archetype: 'instructional' | 'scripted' | 'workflow_system';
  profile_id?: 'knowledge' | 'generator' | 'workflow' | 'adapter' | 'stateful' | 'orchestrator';
  summary: string;
  goal: {
    core_problem: string;
    solution_approach?: string;
    target_users: string;
    success_criteria: string;
    in_scope: string[];
    out_of_scope: string[];
  };
  user_guide?: {
    one_liner: string;
    best_for?: string[];
    not_for?: string[];
    inputs?: string[];
    outputs?: string[];
    simple_flow: Array<{
      title: string;
      description: string;
    }>;
    example_prompts?: string[];
    safety_note: string;
  };
  trigger_audit: {
    description_clarity: 'precise' | 'broad' | 'ambiguous' | 'missing';
    positive_triggers: string[];
    negative_boundaries: string[];
    false_trigger_risks: string;
  };
  context_design: {
    progressive_disclosure: 'good' | 'partial' | 'none';
    core_approach: string;
    unverified_assumptions: string[];
    loading_layers?: Array<{
      layer: 'entrypoint' | 'reference' | 'script' | 'schema' | 'asset';
      path_or_pattern: string;
      role_summary: string;
      load_timing: 'always' | 'on_demand' | 'tool_exec' | 'dev_only';
      trigger_condition: string;
    }>;
  };
  key_techniques?: Array<{
    title: string;
    category: 'prompt_craft' | 'workflow_gate' | 'context_trick' | 'deterministic_guard' | 'anti_pattern';
    why_it_works: string;
    implementation: string;
    source_ref?: string;
  }>;
  verdict_quadrant: 'high_value_core' | 'stability_moat' | 'over_engineered' | 'high_risk' | 'inconclusive';
  adoption_verdict?: {
    recommendation: 'adopt' | 'caution' | 'hold';
    headline: string;
    reasons: string[];
  };
  workflow: {
    nodes: Array<{
      id: string;
      label: string;
      node_type: 'start' | 'step' | 'decision' | 'tool_call' | 'human_gate' | 'end';
      source_ref?: string;
    }>;
    edges: Array<{
      from: string;
      to: string;
      condition?: string;
    }>;
  };
  state_model: {
    persistence_mechanism: string;
    risk_notes: string;
  };
  tools: Array<{
    name: string;
    purpose: string;
    has_error_fallback: boolean;
    fallback_detail?: string;
  }>;
  key_locations: Array<{
    role: string;
    file_path: string;
    line_start: number;
    description: string;
  }>;
  evidence_ids: string[];
}

export interface SystemModelArtifact {
  modules: Array<{
    id: string;
    name: string;
    responsibility: string;
    evidence_ids?: string[];
  }>;
  dependencies: Array<{
    from: string;
    to: string;
    kind: string;
    evidence_ids?: string[];
  }>;
  entities: Array<{
    id: string;
    name: string;
    purpose: string;
    fields: Array<{
      name: string;
      type: string;
      required?: boolean;
    }>;
  }>;
  relations: Array<{
    from: string;
    to: string;
    type: string;
  }>;
  operations: Array<{
    workflow_node: string;
    entity: string;
    operation: 'create' | 'read' | 'update' | 'delete';
    fields_changed?: string[];
    verification_status?: string;
    evidence_ids?: string[];
  }>;
  integrations: Array<{
    id: string;
    name: string;
    type: string;
    purpose: string;
    entrypoint: string;
    side_effects: string[];
    permissions?: string[];
    config_or_secrets?: string;
    env_vars?: Array<{
      name: string;
      required: boolean;
      purpose?: string;
    }>;
    network_hosts?: string[];
    global_config_paths?: string[];
    exec_commands?: string[];
    fs_write_paths?: string[];
    error_handling?: string;
    evidence_ids: string[];
  }>;
  evidence_ids: string[];
}

export interface ReviewArtifact {
  perspectives_used: string[];
  dimension_scores: Array<{
    dimension: string;
    status: 'pass' | 'partial' | 'fail' | 'unverified' | 'not_applicable';
    score: number;
    rationale: string;
  }>;
  issues: Array<{
    id: string;
    title: string;
    severity: 'P0' | 'P1' | 'P2' | 'P3';
    conclusion_type: 'confirmed_issue' | 'high_risk' | 'hypothesis' | 'suggestion';
    category: string;
    file_path: string;
    line_start?: number;
    line_end?: number;
    evidence: string;
    recommendation: string;
    evidence_ids: string[];
  }>;
  coverage: {
    files_reviewed: string[];
    not_reviewed?: string[];
    limitations: string;
  };
  profile_checks?: Array<{
    check_id: string;
    status: 'pass' | 'partial' | 'fail' | 'unverified' | 'not_applicable';
    rationale: string;
    evidence_ids: string[];
  }>;
}

export type TestabilityTier = 'self_contained' | 'partial_prompt_only' | 'external_gated';
export type EvaluationMode = 'simulated' | 'partial_executed' | 'executed';
export type ValueGain =
  | 'significant_gain'
  | 'modest_gain'
  | 'neutral'
  | 'regression'
  | 'pending_external'
  | 'unverified';

export interface EvaluationArtifact {
  overall_verdict: string;
  value_gain?: ValueGain;
  testability?: {
    tier: TestabilityTier;
    tested_scope: string;
    external_blockers?: string[];
    manual_checklist?: string[];
  };
  trigger_tests: Array<{
    case_id: string;
    prompt: string;
    expected_trigger: boolean;
    actual_assessment: 'matched' | 'missed' | 'false_positive' | 'unverified';
    rationale?: string;
    evidence_ids: string[];
  }>;
  task_benchmarks: {
    evaluation_mode: EvaluationMode;
    cases: Array<{
      case_id: string;
      case_type: 'happy_path' | 'ambiguous_input' | 'edge_failure' | 'trigger' | 'adversarial' | 'regression';
      prompt: string;
      run_record?: string;
      external_step_note?: string;
      baseline: {
        turns: number;
        est_tokens: number;
        tool_calls: number;
        trajectory_summary: string;
        output_snippet: string;
        full_output?: string;
      };
      target: {
        turns: number;
        est_tokens: number;
        tool_calls: number;
        trajectory_summary: string;
        output_snippet: string;
        full_output?: string;
      };
      delta_analysis: string;
      evidence_ids: string[];
    }>;
  };
  runtime_validation: {
    verification_status:
      | 'not_assessed'
      | 'static_supported'
      | 'runtime_verified'
      | 'externally_supported'
      | 'contradicted';
    environment: string;
    cases: Array<{
      case_id: string;
      case_type: string;
      prompt: string;
      command: string;
      run_record: string;
      result: string;
      exit_code?: number;
      duration_s?: number;
      est_tokens?: number;
      tool_calls?: number;
      evidence_ids: string[];
    }>;
  };
  ecosystem?: {
    compared_projects: string[];
    conflicts: Array<{
      target_project: string;
      conflict_type: string;
      severity: 'high' | 'medium' | 'low';
      description: string;
      resolution: string;
    }>;
  };
}

export interface VerifyArtifact {
  verified_at: string;
  changed_files: string[];
  entry_tokens_before?: number;
  entry_tokens_after?: number;
  entry_tokens_delta?: number;
  total_tokens_before?: number;
  total_tokens_after?: number;
  total_tokens_delta?: number;
  token_delta: number;
  dead_links_delta: number;
  security_alerts_delta: number;
  new_security_alerts: StaticSecurityAlert[];
}

export interface ProjectEvent {
  timestamp: string;
  event_type: string;
  actor: string;
  detail: Record<string, unknown>;
}

export interface RunFileRecord {
  path: string;
  size_bytes: number;
  preview: string;
}

export interface ProjectPayload {
  state: ProjectState;
  snapshot_intact: boolean | null;
  artifacts: {
    inventory: InventoryArtifact | null;
    static: StaticArtifact | null;
    evidence: EvidenceArtifact | null;
    mechanism: MechanismArtifact | null;
    system_model: SystemModelArtifact | null;
    review: ReviewArtifact | null;
    evaluation: EvaluationArtifact | null;
    verify: VerifyArtifact | null;
  };
  patch: string | null;
  report: string | null;
  events: ProjectEvent[];
  runs: RunFileRecord[];
}
