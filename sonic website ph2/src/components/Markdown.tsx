import type { ReactNode } from "react";
import { cn, isExternal, isSafeHref } from "@/lib/utils";

/* A small Markdown renderer that builds React elements (no raw HTML, so no XSS surface). */

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link && isSafeHref(link[2])) {
      const external = isExternal(link[2]);
      return (
        <a key={i} href={link[2]} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
          {link[1]}
        </a>
      );
    }
    return part;
  });
}

const LIST = /^\s*([-*•]|\d+[.)])\s+/;
const HEADING = /^(#{1,4})\s+(.*)$/;

export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = blocks.length;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      blocks.push(<pre key={key}><code>{code.join("\n")}</code></pre>);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const Tag = heading[1].length <= 2 ? "h2" : "h3";
      blocks.push(<Tag key={key}>{inline(heading[2])}</Tag>);
      i++;
      continue;
    }
    if (LIST.test(line)) {
      const Tag = /^\s*\d/.test(line) ? "ol" : "ul";
      const items: string[] = [];
      for (; i < lines.length && LIST.test(lines[i]); i++) items.push(lines[i].replace(LIST, ""));
      blocks.push(<Tag key={key}>{items.map((item, n) => <li key={n}>{inline(item)}</li>)}</Tag>);
      continue;
    }
    if (line.startsWith(">")) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) quote.push(lines[i].replace(/^>\s?/, ""));
      blocks.push(<blockquote key={key}>{inline(quote.join(" "))}</blockquote>);
      continue;
    }
    const paragraph: string[] = [];
    for (; i < lines.length && lines[i].trim() && !LIST.test(lines[i]) && !HEADING.test(lines[i]) && !lines[i].startsWith(">") && !lines[i].startsWith("```"); i++) {
      paragraph.push(lines[i]);
    }
    blocks.push(
      <p key={key}>
        {paragraph.map((p, n) => (
          <span key={n}>
            {n > 0 && <br />}
            {inline(p)}
          </span>
        ))}
      </p>,
    );
  }
  return <div className={cn("prose-sonic", className)}>{blocks}</div>;
}
