import type { Item } from "../core/types";
import { useStore, type Route } from "./hooks";
import { FieldInput, ItemView } from "./ItemView";
import { FindPill } from "./FindPill";
import { Board, projectPages } from "./Board";
import { dirName, extName } from "../core/paths";

const IMAGE = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp"];
const VIDEO = [".mp4", ".mov", ".m4v", ".webm"];
function iconFor(name: string) {
  const e = extName(name).toLowerCase();
  return IMAGE.includes(e) ? "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4" : VIDEO.includes(e) ? "M4 6h16v12H4z M10 9.5l5 2.5-5 2.5z" : "M7 3h7l5 5v13H7z M14 3v5h5";
}

/**
 * A project, laid out like Figma: the left side lists everything on the artboard (pages as tabs, then
 * pictures, videos, files and text), and the artboard, or the page you opened, is on the right.
 */
export function ProjectView({
  project,
  selectedId,
  details = false,
  go,
}: {
  project: Item;
  selectedId: string;
  details?: boolean;
  go: (r: Route) => void;
}) {
  const store = useStore();
  const parts = store.index.partsOf(project);
  const parents: Item[] = [];
  let cur = store.index.parentProject(project);
  while (cur) {
    parents.unshift(cur);
    cur = store.index.parentProject(cur);
  }
  const onBoard = selectedId === project.id && !details;
  const selectedKind = store.index.items.get(selectedId)?.kind;
  const isPlainPage = (selectedKind === "project" && details) || selectedKind === "section" || selectedKind === "docs";
  const pages = projectPages(store.index, project);

  /** Select something on the artboard (going back to the artboard first if a page is open). */
  function showOnBoard(key: string) {
    if (!onBoard) go({ view: "item", id: project.id });
    setTimeout(() => window.dispatchEvent(new CustomEvent("board-select", { detail: key })), onBoard ? 0 : 200);
  }
  const textCards = (project.board ?? []).filter((c) => c.type === "text" || c.type === "sticky" || c.type === "shape" || c.type === "embed" || c.type === "section");

  const navItem = (i: Item, label: string) => (
    <button key={i.id} className={`nav-item ${selectedId === i.id ? "active" : ""}`} onClick={() => go({ view: "item", id: i.id })}>
      <span className="nav-label">{label}</span>
    </button>
  );

  /** Projects › parent projects (› this one, on the artboard screen). */
  const crumbTrail = (here: boolean) => (
    <nav className="crumbs small" aria-label="Where you are">
      <button className="link" onClick={() => go({ view: "module", id: "projects" })}>
        Projects
      </button>
      {parents.map((p) => (
        <span key={p.id} className="crumb-step">
          <span aria-hidden="true">›</span>
          <button className="link" onClick={() => go({ view: "item", id: p.id })}>
            {p.title}
          </button>
        </span>
      ))}
      {here && (
        <span className="crumb-step">
          <span aria-hidden="true">›</span>
          <span className="crumb-here">{project.title}</span>
        </span>
      )}
    </nav>
  );
  const nameInput = (
    <input
      className="project-title project-title-input"
      key={project.title}
      defaultValue={project.title}
      aria-label="Project name"
      onBlur={async (e) => {
        const t = e.target.value.trim();
        const o = store.index.items.get(project.id) ?? project;
        if (t && t !== o.title) await store.moveProject({ ...o, title: t }, t, dirName(o.folder));
      }}
    />
  );
  const fields = (store.module("projects")?.fields ?? []).map((f) => (
          <FieldInput
            key={f.key}
            def={f}
            value={project.fields[f.key]}
            onChange={(v) => {
              const o = store.index.items.get(project.id) ?? project;
              store.saveItem({ ...o, fields: { ...o.fields, [f.key]: v } });
            }}
          />
        ));

  return (
    <div className={`project ${onBoard ? "project-screen" : ""}`}>
      {onBoard && (
        <>
          <div className="ps-top">
            {crumbTrail(true)}
            <FindPill />
          </div>
          <header className="ps-title">{nameInput}</header>
          <div className="ps-details" role="toolbar" aria-label="Project details">
            {fields}
            <button onClick={() => store.storage.reveal(dirName(project.path))}>Show in Finder</button>
          </div>
        </>
      )}
      <div className="ps-body">
      <aside className="project-nav">
        {!onBoard && (
          <>
            {crumbTrail(false)}
            {nameInput}
            <div className="project-settings">{fields}</div>
          </>
        )}

        <button className={`nav-item ${onBoard ? "active" : ""}`} onClick={() => go({ view: "item", id: project.id })}>
          <span className="nav-label">Artboard</span>
        </button>

        {(pages.length > 0 || project.files.length > 0 || textCards.length > 0) && (
          <>
            <div className="nav-group-title">On the artboard</div>
            {pages.map((p) => {
              const active = p.open.view === "item" && (p.open.page === "details" ? selectedId === project.id && details : selectedId === p.open.id);
              return (
                <button key={p.key} className={`nav-item ${active ? "active" : ""}`} onClick={() => go(p.open)} title="Open this page">
                  <span className="nav-icon">
                    <MiniIcon d={DOC} />
                  </span>
                  <span className="nav-label">{p.title}</span>
                </button>
              );
            })}
            {project.files.map((f) => (
              <button key={"f:" + f} className="nav-item" onClick={() => showOnBoard("f:" + f)} title="Show on the artboard">
                <span className="nav-icon">
                  <MiniIcon d={iconFor(f)} />
                </span>
                <span className="nav-label">{f}</span>
              </button>
            ))}
            {textCards.map((c) => (
              <button key={"t:" + c.id} className="nav-item" onClick={() => showOnBoard("t:" + c.id)} title="Show on the artboard">
                <span className="nav-icon">
                  <MiniIcon d={c.type === "embed" ? "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" : c.type === "section" ? "M4 6h5 M4 6v12h16V6h-7 M4 6h16" : c.type === "sticky" ? "M5 5h14v9l-5 5H5z M19 14h-5v5" : c.type === "shape" ? "M4 6h16v12H4z" : "M5 6h14 M12 6v13 M9 19h6"} />
                </span>
                <span className="nav-label">{(c.text ?? "").trim().split("\n")[0].slice(0, 40) || ({ section: "Section", sticky: "Sticky note", shape: c.shape === "ellipse" ? "Circle" : "Rectangle" } as Record<string, string>)[c.type] || "Text"}</span>
              </button>
            ))}
          </>
        )}

        {parts.notes.length > 0 && (
          <>
            <div className="nav-group-title">Other notes</div>
            {parts.notes.map((n) => navItem(n, n.title))}
          </>
        )}
        <button
          className="nav-item danger project-delete"
          onClick={async () => {
            if (!confirm(`Move the whole "${project.title}" project folder (its pages, modules and sub-projects) to LifeOS's trash? (It's kept in LifeOS/.trash.)`)) return;
            const parent = store.index.parentProject(project);
            await store.deleteProject(store.index.items.get(project.id) ?? project);
            go(parent ? { view: "item", id: parent.id } : { view: "module", id: "projects" });
          }}
        >
          <span className="nav-label">Delete project</span>
        </button>
      </aside>

      <div className={`project-main ${onBoard ? "on-board" : ""}`}>
        {onBoard ? (
          <Board project={project} go={go} />
        ) : (
          <>
            {!isPlainPage && (
              <button className="link back-to-board small" onClick={() => go({ view: "item", id: project.id })}>
                ← Artboard
              </button>
            )}
            <ItemView key={selectedId + (details ? ":d" : "")} itemId={selectedId} go={go} embedded />
          </>
        )}
      </div>
      </div>
    </div>
  );
}

const DOC = "M7 3h7l5 5v13H7z M14 3v5h5";
function MiniIcon({ d }: { d: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split(" M").map((seg, i) => (
        <path key={i} d={(i === 0 ? "" : "M") + seg} />
      ))}
    </svg>
  );
}
