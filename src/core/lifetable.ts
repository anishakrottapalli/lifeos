// The Life pages (Life Resume, Want To Dos) are each ONE Markdown document in the Life folder with a table in it:
//
//   | Date | What happened | Tag |
//   | --- | --- | --- |
//   | 2018-05 | Saw the Queen while bicycling in London | |
//
// The app reads and writes that table; the same file reads fine in any editor.

import { parseResumeDate } from "./resume";

export interface LifeRow {
  /** Sortable: "2014", "2018-05" or "2025-05-31" (or whatever was typed if it couldn't be read). Empty if none. */
  date: string;
  text: string;
  tags: string[];
}

export interface LifePage {
  id: string;
  name: string;
  /** The folder the older one-note-per-row version used, inside Life. */
  oldFolder: string;
  section: string;
  whatColumn: string;
  ask: string;
  placeholder: string;
}

export const LIFE_PAGES: LifePage[] = [
  { id: "resume", name: "Life Resume", oldFolder: "Resume", section: "Resume", whatColumn: "What happened", ask: "What happened?", placeholder: "e.g. Went paragliding in Tennessee" },
  { id: "wants", name: "Want To Dos", oldFolder: "Want To Dos", section: "Want to do", whatColumn: "What", ask: "What do you want to do?", placeholder: "e.g. Go glamping" },
];

export const lifePagePath = (p: LifePage) => `Life/${p.name}.md`;

const cell = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim();
const splitCells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.replace(/\\\|/g, "|").trim());

/** Newest first; rows with no date last; ties keep A to Z. */
export function sortRows(rows: LifeRow[]): LifeRow[] {
  return [...rows].sort((a, b) => Number(!a.date) - Number(!b.date) || b.date.localeCompare(a.date) || a.text.localeCompare(b.text));
}

export function parseTable(body: string): LifeRow[] {
  const rows: LifeRow[] = [];
  let seenHeader = false;
  for (const line of body.split("\n")) {
    if (!line.trim().startsWith("|")) continue;
    const cells = splitCells(line);
    if (!seenHeader) {
      seenHeader = true;
      continue;
    }
    if (cells.every((c) => /^:?-{2,}:?$/.test(c) || c === "")) continue;
    const [date = "", text = "", tag = ""] = cells;
    if (!text && !date) continue;
    rows.push({ date: parseResumeDate(date) ?? date, text, tags: tag.split(",").map((t) => t.trim()).filter(Boolean) });
  }
  return rows;
}

/** The whole file: a small fields block (so LifeOS knows what it is) and the table. */
export function serializeTable(page: LifePage, rows: LifeRow[]): string {
  const lines = sortRows(rows).map((r) => `| ${cell(r.date)} | ${cell(r.text)} | ${cell(r.tags.join(", "))} |`);
  return `---\ntitle: ${JSON.stringify(page.name)}\nSection: ${JSON.stringify(page.section)}\n---\n\n| Date | ${page.whatColumn} | Tag |\n| --- | --- | --- |\n${lines.join("\n")}\n`;
}
