import type { ProjectPayload, WorkspaceIndex } from '@/src/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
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
    const errObj = payload as { error?: unknown } | null;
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
