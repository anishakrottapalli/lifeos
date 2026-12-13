// What every project is made of. A project is a folder:
//
//   Projects/My Business/Software/LifeOS/
//   ├── details.md                 ← the project itself: its fields, notes and Overview (see projectFiles.ts)
//   ├── 02 Market Research.md      ← Venture sections, one note each
//   ├── …
//   ├── 10 Deck.md                 ← attach the deck here
//   ├── Documentation.md           ← the project's build log
//   └── Modules/
//       └── Journal.md             ← a module's own documentation + build log
//
// Sub-projects are folders inside a project folder. Module pages don't get the
// Venture sections (only projects do).

export type ProjectKind = "project" | "section" | "docs" | "module";

export interface SectionDef {
  /** File name without .md, also the section title. */
  file: string;
  title: string;
}

/** Pages some projects already have (made by an earlier version), in the order they're listed. */
export const SECTIONS: SectionDef[] = [
  { file: "02 Market Research", title: "Market Research" },
  { file: "03 Customer Development", title: "Customer Development" },
  { file: "04 UI-UX", title: "UI/UX" },
  { file: "05 Planning", title: "Planning" },
  { file: "06 Marketing", title: "Marketing" },
  { file: "07 Operations", title: "Operations" },
  { file: "08 Funding", title: "Funding" },
  { file: "09 Financials", title: "Financials" },
  { file: "10 Deck", title: "Deck" },
];

/** The artboard's page for details.md (what the project is, its goals and notes). The key is the old "main" page's, so it keeps its place. */
export const DETAILS_KEY = "main";
export const DETAILS_TEMPLATE = `What this project is, in one or two sentences.

## Goals

## Notes
`;

export const DOCS_FILE = "Documentation";

export function moduleTemplate(): string {
  return `What this module does and how it works.

## What it does

## How it works

## Open questions
`;
}

export const MODULES_FOLDER = "Modules";

/** Top folders inside Projects for each kind of project. */
export const PROJECT_GROUPS = { Personal: "Personal", Venture: "Ventures" } as const;
export type ProjectGroup = keyof typeof PROJECT_GROUPS;
