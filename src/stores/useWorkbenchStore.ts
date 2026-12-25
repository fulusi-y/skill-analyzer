import { create } from 'zustand';
import { fetchProject, fetchWorkspace } from '@/src/lib/api';
import type {
  GuideSubView,
  ProjectPayload,
  RiskSubView,
  SeverityFilter,
  SourceTarget,
  TabId,
  WorkspaceIndex,
} from '@/src/types';

interface WorkbenchState {
  workspace: WorkspaceIndex | null;
  wsLoading: boolean;
  wsError: string | null;

  selectedProjectId: string | null;
  project: ProjectPayload | null;
  projectLoading: boolean;
  projectError: string | null;

  activeTab: TabId;
  guideSubView: GuideSubView;
  riskSubView: RiskSubView;
  auditSeverityFilter: SeverityFilter;

  searchQuery: string;
  domainFilter: string;
  statusFilter: 'ALL' | 'verified' | 'pending';
  sidebarOpen: boolean;
  cmdOpen: boolean;
  sourceTarget: SourceTarget | null;
  selectedEvidenceId: string | null;

  loadWorkspace: (preferredId?: string) => Promise<void>;
  loadProject: (projectId: string) => Promise<void>;
  switchProject: (projectId: string) => void;
  setActiveTab: (tab: TabId) => void;
  setGuideSubView: (view: GuideSubView) => void;
  setRiskSubView: (view: RiskSubView) => void;
  setSearchQuery: (q: string) => void;
  setDomainFilter: (d: string) => void;
  setStatusFilter: (s: 'ALL' | 'verified' | 'pending') => void;
  setSidebarOpen: (open: boolean) => void;
  setCmdOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  setSourceTarget: (target: SourceTarget | null) => void;
  setSelectedEvidenceId: (evidenceId: string | null) => void;
  selectEvidenceAndNavigate: (evidenceId: string | null) => void;
  openAudit: (subView: RiskSubView, sev?: SeverityFilter) => void;
  openCases: () => void;
  openGuide: (subView: GuideSubView) => void;
  openSkillReader: () => void;
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  workspace: null,
  wsLoading: true,
  wsError: null,

  selectedProjectId: null,
  project: null,
  projectLoading: false,
  projectError: null,

  activeTab: 'decision',
  guideSubView: 'breakdown',
  riskSubView: 'issues',
  auditSeverityFilter: 'ALL',

  searchQuery: '',
  domainFilter: 'ALL',
  statusFilter: 'ALL',
  sidebarOpen: false,
  cmdOpen: false,
  sourceTarget: null,
  selectedEvidenceId: null,

  loadWorkspace: async (preferredId?: string) => {
    set({ wsLoading: true, wsError: null });
    try {
      const ws = await fetchWorkspace();
      const ids = Object.keys(ws.projects || {});
      const prevId = get().selectedProjectId;
      const nextSelected =
        preferredId && ids.includes(preferredId)
          ? preferredId
          : prevId && ids.includes(prevId)
            ? prevId
            : ids[0] || null;
      set({ workspace: ws, selectedProjectId: nextSelected, wsLoading: false });
    } catch (err) {
      set({
        wsError: err instanceof Error ? err.message : '无法连接 Python 工作区接口',
        wsLoading: false,
      });
    }
  },

  loadProject: async (projectId: string) => {
    set({ projectLoading: true, projectError: null });
    try {
      const data = await fetchProject(projectId);
      set({ project: data, projectLoading: false });
    } catch (err) {
      set({
        projectError: err instanceof Error ? err.message : '加载项目详情失败',
        project: null,
        projectLoading: false,
      });
    }
  },

  switchProject: (projectId: string) => {
    set({
      selectedProjectId: projectId,
      selectedEvidenceId: null,
      auditSeverityFilter: 'ALL',
      guideSubView: 'breakdown',
      riskSubView: 'issues',
      sidebarOpen: false,
    });
  },

  setActiveTab: (activeTab) => set({ activeTab }),
  setGuideSubView: (guideSubView) => set({ guideSubView }),
  setRiskSubView: (riskSubView) => set({ riskSubView }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setDomainFilter: (domainFilter) => set({ domainFilter }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setCmdOpen: (open) =>
    set((state) => ({
      cmdOpen: typeof open === 'function' ? open(state.cmdOpen) : open,
    })),
  setSourceTarget: (sourceTarget) => set({ sourceTarget }),
  setSelectedEvidenceId: (selectedEvidenceId) => set({ selectedEvidenceId }),

  selectEvidenceAndNavigate: (evidenceId: string | null) => {
    if (evidenceId) {
      set({
        selectedEvidenceId: evidenceId,
        auditSeverityFilter: 'ALL',
        riskSubView: 'issues',
        activeTab: 'audit',
      });
    } else {
      set({ selectedEvidenceId: null });
    }
  },

  openAudit: (subView: RiskSubView, sev: SeverityFilter = 'ALL') => {
    if (subView === 'evals') {
      set({ activeTab: 'cases' });
      return;
    }
    set({
      riskSubView: subView,
      auditSeverityFilter: sev,
      activeTab: 'audit',
    });
  },

  openCases: () => {
    set({ activeTab: 'cases' });
  },

  openGuide: (subView: GuideSubView) => {
    set({
      guideSubView: subView,
      activeTab: 'guide',
    });
  },

  openSkillReader: () => {
    set({
      guideSubView: 'skillmd',
      activeTab: 'guide',
    });
  },
}));
