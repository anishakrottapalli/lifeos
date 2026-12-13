import { useState } from "react";
import type { Item } from "../core/types";
import { displayValue, timeAgo, useStore, type Route } from "./hooks";
import { Modal } from "./Modal";
import { PROJECT_GROUPS, type ProjectGroup } from "../core/projects";

export function ProjectsView({ go }: { go: (r: Route) => void }) {
  const store = useStore();
  const mod = store.module("projects")!;
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<"All" | ProjectGroup>("All");
  const allProjects = store.index.projects();
  const projects = allProjects.filter((p) => tab === "All" || displayValue(p.fields["Type"]) === tab);
  // Sub-projects stay tucked under their project until you open its dropdown.
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpened((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]));
  const children = (p: Item) => allProjects.filter((q) => store.index.parentProject(q)?.id === p.id);
  const shown = new Set(projects.map((p) => p.id));
  const rows: { p: Item; depth: number; kids: number }[] = [];
  const addRow = (p: Item, depth: number) => {
    const kids = children(p);
    rows.push({ p, depth, kids: kids.length });
    if (opened.has(p.id)) kids.forEach((k) => addRow(k, depth + 1));
  };
  // A project is listed on its own unless the project it sits in is in this tab too.
  projects.filter((p) => !shown.has(store.index.parentProject(p)?.id ?? "")).forEach((p) => addRow(p, 0));

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-title-row">
          <h1>
            <span className="title-icon">{mod.icon}</span> Projects
          </h1>
          <div className="actions">
            <button onClick={() => store.storage.mkdir(mod.folder).then(() => store.storage.reveal(mod.folder))}>Show in Finder</button>
            <button className="primary" onClick={() => setCreating(true)}>
              New project
            </button>
          </div>
        </div>
        <p className="muted">
          {allProjects.length} project{allProjects.length === 1 ? "" : "s"} · Personal and Ventures
        </p>
      </header>

      <div className="tabs" role="tablist" aria-label="Show">
        {(["All", "Personal", "Venture"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>
            {t === "Venture" ? "Ventures" : t}
          </button>
        ))}
      </div>

      {tab === "Venture" && <VenturePlan ventures={projects} open={(id) => go({ view: "item", id })} />}

      {projects.length === 0 ? (
        <div className="empty">
          <p>No projects yet.</p>
          <button className="primary" onClick={() => setCreating(true)}>
            Create the first one
          </button>
        </div>
      ) : (
        <table className="table flat-table projects-table">
          <thead>
            <tr>
              <th>Project</th>
              <th>{tab === "Venture" ? "Division" : "Type"}</th>
              <th>Sub-projects</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, depth, kids }) => (
              <tr key={p.id} onClick={() => go({ view: "item", id: p.id })}>
                <td className="strong">
                  <span style={{ paddingLeft: depth * 22 }}>
                    {kids > 0 ? (
                      <button
                        className="sub-toggle"
                        aria-expanded={opened.has(p.id)}
                        aria-label={`${opened.has(p.id) ? "Hide" : "Show"} sub-projects of ${p.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle(p.id);
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M9 6l6 6-6 6" />
                        </svg>
                      </button>
                    ) : (
                      <span className="sub-toggle" aria-hidden="true" />
                    )}
                    <svg className="folder-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                    </svg>
                    {p.title}
                  </span>
                </td>
                <td>{tab === "Venture" ? displayValue(p.fields["Division"]) || "—" : displayValue(p.fields["Type"])}</td>
                <td className="muted">{kids || "—"}</td>
                <td className="muted">{timeAgo(p.updated)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {store.index.looseProjectNotes().length > 0 && (
        <section className="loose">
          <h2>Notes that aren't projects yet</h2>
          <p className="muted small">Plain notes in the Projects folder. Turn one into a project to give it its own folder and artboard.</p>
          <ul className="list">
            {store.index.looseProjectNotes().map((n) => (
              <li key={n.id} className="row">
                <span className="row-icon">📝</span>
                <span className="row-title">{n.title}</span>
                <span className="muted small">{n.folder}</span>
                <span className="right row-actions">
                  <button onClick={() => go({ view: "item", id: n.id })}>Open</button>
                  <button
                    className="primary"
                    onClick={async () => {
                      const p = await store.convertToProject(n);
                      go({ view: "item", id: p.id });
                    }}
                  >
                    Turn into project
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {creating && (
        <NewProjectModal
          close={() => setCreating(false)}
          create={async (title, folder, fields) => {
            const p = await store.createProject(title, folder, fields);
            setCreating(false);
            go({ view: "item", id: p.id });
          }}
        />
      )}
    </div>
  );
}

/** The overall business plan shown above the Ventures table: the umbrella company and its divisions. */
const UMBRELLA = {
  name: "[Umbrella Company Name]",
  nameIdeas: ["Foundry", "Actualized"],
  tagline: "Where creative vision meets expert execution.",
  description: "A multi-division creative house built to launch stories, software, and service that resonate—with purpose and impact.",
  divisions: [
    { name: "Content Division", field: "Content" },
    { name: "Software & Applications Division", field: "Software" },
    { name: "Service Division", field: "Service" },
  ],
};

function VenturePlan({ ventures, open }: { ventures: Item[]; open: (id: string) => void }) {
  return (
    <section className="venture-plan" aria-label="Business plan">
      <div className="vp-umbrella">
        <span className="vp-label">Umbrella company</span>
        <div className="vp-name">{UMBRELLA.name}</div>
        <div className="vp-ideas muted small">
          Name ideas:{" "}
          {UMBRELLA.nameIdeas.map((n) => (
            <span key={n} className="vp-chip">
              {n}
            </span>
          ))}
        </div>
        <p className="vp-tagline">{UMBRELLA.tagline}</p>
        <p className="vp-desc muted">{UMBRELLA.description}</p>
      </div>
      <div className="vp-stem" aria-hidden="true" />
      <div className="vp-divisions">
        {UMBRELLA.divisions.map((d) => (
          <div key={d.name} className="vp-division">
            <span className="vp-label">Division</span>
            <div className="vp-division-name">{d.name}</div>
            {ventures
              .filter((v) => displayValue(v.fields["Division"]) === d.field)
              .map((v) => (
                <button key={v.id} className="vp-project" onClick={() => open(v.id)}>
                  {v.title}
                </button>
              ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export function NewProjectModal({
  close,
  create,
  fixedFolder,
  heading = "New project",
}: {
  close: () => void;
  create: (title: string, folder: string, fields: Record<string, unknown>) => void;
  fixedFolder?: string;
  heading?: string;
}) {
  const [title, setTitle] = useState("");
  const [group, setGroup] = useState<ProjectGroup>("Personal");
  const top = PROJECT_GROUPS[group];
  const isSub = fixedFolder !== undefined;

  return (
    <Modal close={close} className="new-project">
      <h2>{heading}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const folder = isSub ? fixedFolder : top;
          create(title.trim(), folder, isSub ? {} : { Type: group });
        }}
      >
        <div className="form-rows">
          <label className="field">
            <span className="field-label">Name</span>
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Create my handwriting font" />
          </label>
          {!isSub && (
            <div className="field">
              <span className="field-label">Is it personal or a venture?</span>
              <div className="choice-row">
                {(Object.keys(PROJECT_GROUPS) as ProjectGroup[]).map((g) => (
                  <button key={g} type="button" className={group === g ? "primary" : ""} onClick={() => setGroup(g)}>
                    {g}
                  </button>
                ))}
              </div>
              <span className="muted small">
                Saves to <span className="strong">Projects/{top}/{title.trim() || "Name of project"}</span>
              </span>
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" type="submit" disabled={!title.trim()}>
            Create
          </button>
        </div>
      </form>
    </Modal>
  );
}
