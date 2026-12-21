import type { ReactNode } from 'react';
import { slugifyHeading } from '@/src/utils/markdown';

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
      return (
        <code
          key={i}
          className="rounded-inner bg-surface-subtle px-1.5 py-0.5 font-mono text-[12px] text-ink"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 4) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      const isExternal = /^https?:\/\//i.test(href);
      return isExternal ? (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand underline decoration-brand/35 underline-offset-2 hover:decoration-brand"
        >
          {label}
        </a>
      ) : (
        <span key={i} className="font-mono text-[12px] text-brand">
          {label}
        </span>
      );
    }
    return tok;
  });
}

function splitTableRow(rowLine: string): string[] {
  return rowLine
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isSeparatorRow(rowLine: string): boolean {
  const cells = splitTableRow(rowLine);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function SafeMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  let headingIdx = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={blocks.length} className="my-6 border-line" />);
      i += 1;
      continue;
    }
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={blocks.length}
          className="overflow-x-auto rounded-control border border-line bg-code-bg p-4 font-mono text-xs leading-relaxed text-ink-secondary"
        >
          {codeLines.join('\n')}
        </pre>,
      );
      continue;
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={blocks.length} className="overflow-x-auto rounded-control border border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-subtle text-ink-muted">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-4 py-2.5 font-medium">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 text-ink-secondary">
                      {renderInline(row[cIdx] || '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (line.startsWith('# ')) {
      const text = line.slice(2);
      const id = slugifyHeading(text.replace(/[`*_]/g, '').trim(), headingIdx++);
      blocks.push(
        <h1
          key={blocks.length}
          id={id}
          className="font-display scroll-mt-6 pt-2 text-2xl font-bold tracking-tight text-ink"
        >
          {renderInline(text)}
        </h1>,
      );
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      const text = line.slice(3);
      const id = slugifyHeading(text.replace(/[`*_]/g, '').trim(), headingIdx++);
      blocks.push(
        <h2
          key={blocks.length}
          id={id}
          className="font-display scroll-mt-6 border-b border-line pt-7 pb-2 text-lg font-semibold tracking-tight text-ink"
        >
          {renderInline(text)}
        </h2>,
      );
      i += 1;
      continue;
    }
    if (line.startsWith('### ')) {
      const text = line.slice(4);
      const id = slugifyHeading(text.replace(/[`*_]/g, '').trim(), headingIdx++);
      blocks.push(
        <h3
          key={blocks.length}
          id={id}
          className="scroll-mt-6 pt-4 text-sm font-semibold text-ink"
        >
          {renderInline(text)}
        </h3>,
      );
      i += 1;
      continue;
    }
    if (line.startsWith('#### ')) {
      blocks.push(
        <h4 key={blocks.length} className="pt-2 text-xs font-semibold text-ink">
          {renderInline(line.slice(5))}
        </h4>,
      );
      i += 1;
      continue;
    }
    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quoteLines.push(lines[i].slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={blocks.length}
          className="rounded-control border border-warn/25 bg-warn-soft px-4 py-3 text-xs leading-relaxed text-ink"
        >
          {quoteLines.map((q, idx) => (
            <p key={idx}>{renderInline(q)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={blocks.length}
          className="max-w-[76ch] list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-secondary"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={blocks.length}
          className="max-w-[76ch] list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-secondary"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }
    blocks.push(
      <p key={blocks.length} className="max-w-[76ch] text-sm leading-[1.78] text-ink-secondary">
        {renderInline(line)}
      </p>,
    );
    i += 1;
  }

  return <div className="space-y-3.5">{blocks}</div>;
}
