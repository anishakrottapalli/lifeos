// How a project looks in Finder:
//
//   Projects/Personal/Handwriting Font/
//   ├── details.md      ← title, Type, Status, Division, created, last edited, and your notes
//   ├── sketch.jpg      ← pictures, videos and documents, under their own names
//   ├── Ideas.md
//   ├── Try this.md     ← each text box and sticky note on the artboard
//   ├── Claude chat.webloc  ← each link on the artboard
//   └── .board.json     ← hidden: where everything sits, plus shapes and arrows
//
// The words live in their own files; .board.json only says where each one goes.

import type { BoardCard } from "./types";
import { asBoard, splitFrontmatter } from "./notes";
import { fileName, safeName } from "./paths";

export const DETAILS_FILE = "details.md";
export const LAYOUT_FILE = ".board.json";

export const isDetailsFile = (path: string) => fileName(path).toLowerCase() === DETAILS_FILE;

/** Board cards that are saved as a file of their own. */
export const hasOwnFile = (c: BoardCard) => c.type === "text" || c.type === "sticky" || c.type === "embed";

/** The name (without ending) for a card's file: its first words. */
export function cardStem(c: BoardCard, text = c.text ?? ""): string {
  const first = text.split("\n").map((l) => l.replace(/^[\s#>*\-[\]]+/, "").trim()).find(Boolean) ?? "";
  const name = first ? safeName(first.slice(0, 40).trim()) : "";
  const fallback = c.type === "sticky" ? "Sticky note" : c.type === "embed" ? "Link" : "Text";
  return !name || name.toLowerCase() === "details" ? fallback : name;
}

const escapeXml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescapeXml = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** A Mac web link file: double-click it in Finder and it opens in the browser. */
export function weblocText(url: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>URL</key>
\t<string>${escapeXml(url)}</string>
</dict>
</plist>
`;
}

export function weblocUrl(text: string): string | undefined {
  const m = text.match(/<key>URL<\/key>\s*<string>([^<]*)<\/string>/);
  return m ? unescapeXml(m[1]) : undefined;
}

/** The words in a card's Markdown file (fields at the top, if someone added some, aren't shown). */
export const cardWords = (file: string) => splitFrontmatter(file).body.replace(/\n$/, "");

/** The card's file with new words, keeping any fields at the top. */
export function cardFileText(old: string | null, words: string): string {
  const head = old?.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n(\r?\n)?/)?.[0] ?? "";
  return `${head}${words}\n`;
}

export function layoutText(board: BoardCard[]): string {
  const cards = board.map((c) => {
    if (!c.source || c.type === "embed") return c;
    const { text: _words, ...rest } = c; // the words are in the card's own file
    return rest;
  });
  return JSON.stringify({ cards }, null, 2) + "\n";
}

export function parseLayout(text: string): BoardCard[] | undefined {
  try {
    return asBoard(JSON.parse(text)?.cards);
  } catch {
    return undefined;
  }
}
