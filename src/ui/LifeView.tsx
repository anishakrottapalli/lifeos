// The Life app: a page that lists its pages (so far only "Life Resume"; Goals and the rest come next).
// Life Resume is a plain read-only table (Date, What happened, Tag) of the notes in "Life/Resume/", newest first.

import { useMemo, useState } from "react";
import { parseResumeDate, showResumeDate } from "../core/resume";
import { displayValue, useStore, type Route } from "./hooks";
import { Modal } from "./Modal";

export const RESUME_FOLDER = "Resume";

/** The pages of the Life app. Each is a table of notes in its own folder inside Life. */
export const LIFE_PAGES = [
  { id: "resume", name: "Life Resume", folder: RESUME_FOLDER, section: "Resume", placeholder: "e.g. Went paragliding in Tennessee", ask: "What happened?" },
  { id: "wants", name: "Want To Dos", folder: "Want To Dos", section: "Want to do", placeholder: "e.g. Go glamping", ask: "What do you want to do?" },
] as const;
type LifePage = (typeof LIFE_PAGES)[number];

export function LifeView(_: { go: (r: Route) => void }) {
  const [page, setPage] = useState<LifePage | null>(null);
  return page ? <LifeTable key={page.id} page={page} back={() => setPage(null)} /> : <LifeHome open={setPage} />;
}

function LifeHome({ open }: { open: (p: LifePage) => void }) {
  const store = useStore();
  const mod = store.module("life");
  if (!mod) return <div className="page">Unknown app.</div>;
  return (
    <div className="page">
      <header className="page-head">
        <div className="page-title-row">
          <h1>
            <span className="title-icon">{mod.icon}</span> Life
          </h1>
        </div>
      </header>
      <ul className="list day-list">
        {LIFE_PAGES.map((p) => {
          const count = store.index.inModule("life").filter((i) => i.folder === p.folder).length;
          return (
            <li key={p.id} className="row" onClick={() => open(p)}>
              <span className="row-title strong">{p.name}</span>
              <span className="muted">
                {count} {count === 1 ? "entry" : "entries"}
              </span>
              <span className="muted">›</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LifeTable({ page, back }: { page: LifePage; back: () => void }) {
  const store = useStore();
  const mod = store.module("life");
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [tag, setTag] = useState("");
  const [error, setError] = useState("");

  // Everything in this page's folder, newest first (notes with no date go last).
  const entries = useMemo(
    () =>
      store.index
        .inModule("life")
        .filter((i) => i.folder === page.folder || i.folder.startsWith(page.folder + "/"))
        .sort((a, b) => {
          const da = displayValue(a.fields["Date"]);
          const db = displayValue(b.fields["Date"]);
          return Number(!da) - Number(!db) || db.localeCompare(da) || a.title.localeCompare(b.title);
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.index.items, store.version],
  );

  if (!mod) return <div className="page">Unknown app.</div>;

  async function create() {
    if (!title.trim()) return;
    const when = parseResumeDate(date);
    if (when === undefined) return setError("I couldn't read that date. Try 2014, May 2018 or 5/31/2025.");
    const item = await store.createItem("life", title.trim(), page.folder, { Section: page.section, Date: when });
    const tagName = tag.trim().replace(/^#/, "");
    if (tagName) await store.saveItem({ ...item, tags: [tagName] });
    setAdding(false);
    setTitle("");
    setDate("");
    setTag("");
    setError("");
  }

  return (
    <div className="page">
      <header className="page-head">
        <div className="crumbs">
          <button className="link" onClick={back}>
            {mod.icon} Life
          </button>
          <span className="crumb-step">› <span className="crumb-here">{page.name}</span></span>
        </div>
        <div className="page-title-row">
          <h1>{page.name}</h1>
          <div className="actions">
            <button onClick={() => store.storage.mkdir(`${mod.folder}/${page.folder}`).then(() => store.storage.reveal(`${mod.folder}/${page.folder}`))}>Show in Finder</button>
            <button className="primary" onClick={() => setAdding(true)}>
              + Add
            </button>
          </div>
        </div>
      </header>

      {entries.length === 0 ? (
        <div className="empty">
          <p>Nothing here yet.</p>
          <button className="primary" onClick={() => setAdding(true)}>
            Add the first one
          </button>
        </div>
      ) : (
        <table className="table flat-table resume-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>{page.id === "resume" ? "What happened" : "What"}</th>
              <th>Tag</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((i) => (
              <tr key={i.id}>
                <td className="muted resume-date">{showResumeDate(displayValue(i.fields["Date"])) || "—"}</td>
                <td>{i.title}</td>
                <td>
                  {i.tags.map((t) => (
                    <span key={t} className="pill">
                      {t}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {adding && (
        <Modal close={() => setAdding(false)}>
          <h2>Add to {page.name}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <label className="field">
              <span className="field-label">Date</span>
              <input autoFocus value={date} placeholder="e.g. May 2018 (optional)" onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">{page.ask}</span>
              <input value={title} placeholder={page.placeholder} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Tag</span>
              <input value={tag} placeholder="e.g. LA 2025 (optional)" onChange={(e) => setTag(e.target.value)} />
            </label>
            {error && <p className="error small">{error}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={!title.trim()}>
                Add
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
