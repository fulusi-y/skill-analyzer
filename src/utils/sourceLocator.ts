import { RUNTIME_FILE_ROLES } from '@/src/constants/labels';
import type { SourceTarget, StaticArtifact } from '@/src/types';

export function isSkillRuntimePath(
  filePath: string,
  role: string | undefined,
  skillRoot?: string,
): boolean {
  const root = (skillRoot || '.').replace(/^\.\/+/, '').replace(/\/+$/, '');
  if (root && root !== '.') {
    return filePath === root || filePath.startsWith(`${root}/`);
  }
  return RUNTIME_FILE_ROLES.has(role || 'other');
}

export function countSkillRuntimeFiles(staticData: StaticArtifact | null): {
  runtimeCount: number;
  runtimeTokens: number;
  totalCount: number;
} {
  if (!staticData) {
    return { runtimeCount: 0, runtimeTokens: 0, totalCount: 0 };
  }
  const files = staticData.files || [];
  let runtimeCount = 0;
  let runtimeTokens = 0;
  for (const f of files) {
    if (isSkillRuntimePath(f.path, f.role, staticData.skill_root)) {
      runtimeCount += 1;
      runtimeTokens += f.est_tokens || 0;
    }
  }
  return {
    runtimeCount,
    runtimeTokens,
    totalCount: staticData.file_count ?? files.length,
  };
}

export function parseSourceLocator(locator?: string): SourceTarget | null {
  if (!locator) return null;
  const trimmed = locator.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return null;
  const match = trimmed.match(/^([^:#\s]+?)(?::(\d+)(?:-\d+)?)?$/);
  if (!match) return null;
  const filePath = match[1];
  if (!filePath.includes('.') && !filePath.includes('/')) return null;
  return {
    path: filePath,
    line: match[2] ? Number(match[2]) : undefined,
  };
}
