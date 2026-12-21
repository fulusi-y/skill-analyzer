export interface TocHeading {
  level: number;
  text: string;
  id: string;
}

export interface ParsedFrontmatter {
  meta: Record<string, string>;
  body: string;
}

export function stripFrontmatter(raw: string): ParsedFrontmatter {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { meta: {}, body: raw };
  }
  const meta: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  let currentKey = '';
  for (const line of lines) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv) {
      currentKey = kv[1];
      const val = kv[2].trim().replace(/^['"]|['"]$/g, '');
      meta[currentKey] = val === '|' || val === '>' ? '' : val;
    } else if (currentKey && /^\s+/.test(line)) {
      meta[currentKey] = `${meta[currentKey]} ${line.trim()}`.trim();
    }
  }
  return { meta, body: raw.slice(match[0].length) };
}

export function slugifyHeading(text: string, idx: number): string {
  const clean = text
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return clean ? `h-${clean}-${idx}` : `h-sec-${idx}`;
}

export function extractToc(markdown: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const lines = markdown.split(/\r?\n/);
  let inCode = false;
  let idx = 0;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const m = line.match(/^(#{1,3})\s+(.+)$/);
    if (m) {
      const text = m[2].replace(/[`*_]/g, '').trim();
      headings.push({
        level: m[1].length,
        text,
        id: slugifyHeading(text, idx),
      });
      idx += 1;
    }
  }
  return headings;
}
