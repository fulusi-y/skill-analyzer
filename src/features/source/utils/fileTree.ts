export type SortKey = 'tokens' | 'alerts' | 'path';

export interface FileMeta {
  path: string;
  role: string;
  size_bytes: number;
  est_tokens: number;
  line_count?: number;
  alert_count: number;
  is_orphan: boolean;
  is_runtime: boolean;
}

export interface TreeNode {
  kind: 'folder' | 'file';
  name: string;
  path: string;
  depth: number;
  children: TreeNode[];
  file?: FileMeta;
  fileCount: number;
  lineCount: number;
  sizeBytes: number;
  estTokens: number;
  alertCount: number;
  orphanCount: number;
}

export function buildFileTree(files: FileMeta[], sortBy: SortKey): TreeNode[] {
  const root: TreeNode = {
    kind: 'folder',
    name: '',
    path: '',
    depth: -1,
    children: [],
    fileCount: 0,
    lineCount: 0,
    sizeBytes: 0,
    estTokens: 0,
    alertCount: 0,
    orphanCount: 0,
  };

  const folderMap = new Map<string, TreeNode>([['', root]]);

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let parent = root;
    let currentPath = '';

    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      currentPath = currentPath ? `${currentPath}/${seg}` : seg;
      let folder = folderMap.get(currentPath);
      if (!folder) {
        folder = {
          kind: 'folder',
          name: seg,
          path: currentPath,
          depth: i,
          children: [],
          fileCount: 0,
          lineCount: 0,
          sizeBytes: 0,
          estTokens: 0,
          alertCount: 0,
          orphanCount: 0,
        };
        folderMap.set(currentPath, folder);
        parent.children.push(folder);
      }
      parent = folder;
    }

    const fileName = parts[parts.length - 1] || file.path;
    parent.children.push({
      kind: 'file',
      name: fileName,
      path: file.path,
      depth: Math.max(0, parts.length - 1),
      children: [],
      file,
      fileCount: 1,
      lineCount: file.line_count || 0,
      sizeBytes: file.size_bytes || 0,
      estTokens: file.est_tokens || 0,
      alertCount: file.alert_count || 0,
      orphanCount: file.is_orphan ? 1 : 0,
    });
  }

  const compareNodes = (a: TreeNode, b: TreeNode): number => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    if (sortBy === 'alerts') {
      if (b.alertCount !== a.alertCount) return b.alertCount - a.alertCount;
      if (b.estTokens !== a.estTokens) return b.estTokens - a.estTokens;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === 'tokens') {
      if (b.estTokens !== a.estTokens) return b.estTokens - a.estTokens;
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  };

  const aggregateAndSort = (node: TreeNode): void => {
    if (node.kind === 'file') return;
    let fileCount = 0;
    let lineCount = 0;
    let sizeBytes = 0;
    let estTokens = 0;
    let alertCount = 0;
    let orphanCount = 0;

    for (const child of node.children) {
      aggregateAndSort(child);
      fileCount += child.fileCount;
      lineCount += child.lineCount;
      sizeBytes += child.sizeBytes;
      estTokens += child.estTokens;
      alertCount += child.alertCount;
      orphanCount += child.orphanCount;
    }

    node.fileCount = fileCount;
    node.lineCount = lineCount;
    node.sizeBytes = sizeBytes;
    node.estTokens = estTokens;
    node.alertCount = alertCount;
    node.orphanCount = orphanCount;
    node.children.sort(compareNodes);
  };

  aggregateAndSort(root);
  return root.children;
}

export function collectFolderPaths(nodes: TreeNode[]): string[] {
  const out: string[] = [];
  const walk = (list: TreeNode[]) => {
    for (const n of list) {
      if (n.kind === 'folder') {
        out.push(n.path);
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return out;
}

export function flattenVisibleTree(
  nodes: TreeNode[],
  expanded: Set<string>,
  expandAllOverride: boolean,
): TreeNode[] {
  const result: TreeNode[] = [];
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      result.push(node);
      if (node.kind === 'folder' && (expandAllOverride || expanded.has(node.path))) {
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return result;
}
