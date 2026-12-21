import type { AnalysisLevel, ProjectPayload, WorkspaceIndex } from '@/src/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const text = await res.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text };
    }
  }
  if (!res.ok) {
    const errObj = payload as { error?: unknown; hint?: string; missing_required?: string[] } | null;
    if (errObj?.error && typeof errObj.error === 'object') {
      const nested = errObj.error as { hint?: string; missing_required?: string[] };
      if (nested.missing_required?.length) {
        throw new Error(`缺少必需阶段：${nested.missing_required.join(', ')}。${nested.hint || ''}`);
      }
      throw new Error(JSON.stringify(errObj.error));
    }
    throw new Error(typeof errObj?.error === 'string' ? errObj.error : `请求失败 (${res.status})`);
  }
  return payload as T;
}

export function fetchWorkspace(): Promise<WorkspaceIndex> {
  return requestJson<WorkspaceIndex>('/api/workspace');
}

export function fetchProject(projectId: string): Promise<ProjectPayload> {
  return requestJson<ProjectPayload>(`/api/project/${encodeURIComponent(projectId)}`);
}

export function fetchProjectSource(
  projectId: string,
  relPath: string,
): Promise<{ path: string; content: string }> {
  const params = new URLSearchParams({ path: relPath });
  return requestJson<{ path: string; content: string }>(
    `/api/project/${encodeURIComponent(projectId)}/source?${params.toString()}`,
  );
}

export function initSkillProject(source: string, level: AnalysisLevel): Promise<{ project_id: string }> {
  return requestJson<{ project_id: string }>('/api/projects/init', {
    method: 'POST',
    body: JSON.stringify({ source, level }),
  });
}

export function refreshProjectInventory(projectId: string): Promise<{ status: string }> {
  return requestJson<{ status: string }>(`/api/project/${encodeURIComponent(projectId)}/inventory`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function generateProjectReport(
  projectId: string,
  draft = false,
): Promise<{ report_file: string; draft: boolean }> {
  return requestJson<{ report_file: string; draft: boolean }>(
    `/api/project/${encodeURIComponent(projectId)}/report`,
    {
      method: 'POST',
      body: JSON.stringify({ draft }),
    },
  );
}
