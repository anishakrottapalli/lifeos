// The Life app. For now it has one section: the Resume, a list of the exciting things that have happened.
// Each one is a note in "Life/Resume/" with a Date and a Category, shown newest first and grouped by year.

import { useMemo, useState } from "react";
import { parseResumeDate, showResumeDate } from "../core/resume";
import { displayValue, useStore, type Route } from "./hooks";
import { Modal } from "./Modal";

export const RESUME_FOLDER = "Resume";

export function LifeView({ go }: { go: (r: Route) => void }) {
  const store = useStore();
  const mod = store.module("life");
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [tag, setTag] = useState("");
  const [error, setError] = useState("");
  const [show, setShow] = useState("All");

  // Everything in Life/Resume, newest first (notes with no date go last).
  const entries = useMemo(
    () =>
      store.index
        .inModule("life")
        .filter((i) => i.folder === RESUME_FOLDER || i.folder.startsWith(RESUME_FOLDER + "/"))
        .sort((a, b) => displayValue(b.fields["Date"]).localeCompare(displayValue(a.fields["Date"])) || a.title.localeCompare(b.title)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.index.items, store.version],
  );
  const tags = [...new Set(entries.flatMap((i) => i.tags))].sort();
  const shown = show === "All" ? entries : entries.filter((i) => i.tags.includes(show));
  const yearOf = (i: { fields: Record<string, unknown> }) => displayValue(i.fields["Date"]).slice(0, 4) || "No date";
  const years = [...new Set(shown.map(yearOf))];

  if (!mod) return <div className="page">Unknown app.</div>;

  async function create() {
    if (!title.trim()) return;
    const when = parseResumeDate(date);
    if (when === undefined) return setError("I couldn't read that date. Try 2014, May 2018 or 5/31/2025.");
    const item = await store.createItem("life", title.trim(), RESUME_FOLDER, { Section: "Resume", Date: when });
    const tagName = tag.trim().replace(/^#/, "");
    if (tagName) await store.saveItem({ ...item, tags: [tagName] });
    setAdding(false);
    setTitle("");
    setDate("");
    setTag("");
    setError("");
    go({ view: "item", id: item.id });
  }

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-title-row">
          <h1>
            <span className="title-icon">{mod.icon}</span> Life
          </h1>
          <div className="actions">
            <button onClick={() => store.storage.mkdir(`${mod.folder}/${RESUME_FOLDER}`).then(() => store.storage.reveal(`${mod.folder}/${RESUME_FOLDER}`))}>Show in Finder</button>
            <button className="primary" onClick={() => setAdding(true)}>
              + Add to resume
            </button>
          </div>
        </div>
        <p className="muted">
          <strong>Resume</strong> · the exciting things that have happened in my life.
        </p>
      </header>

      {tags.length > 0 && (
        <div className="filter-pills" role="group" aria-label="Show">
          {["All", ...tags].map((c) => (
            <button key={c} className={`chip ${show === c ? "on" : ""}`} aria-pressed={show === c} onClick={() => setShow(c)}>
              {c}
            </button>
          ))}
        </div>
      )}

      {entries.length === 0 ? (
        <div className="empty">
          <p>Nothing on your resume yet.</p>
          <button className="primary" onClick={() => setAdding(true)}>
            Add the first one
          </button>
        </div>
      ) : (
        years.map((y) => (
          <section key={y} className="resume-year">
            <h3>{y}</h3>
            <ul className="list day-list">
              {shown
                .filter((i) => yearOf(i) === y)
                .map((i) => (
                  <li key={i.id} className="row" onClick={() => go({ view: "item", id: i.id })}>
                    <span className="row-title strong">{i.title}</span>
                    {i.tags.map((t) => (
                      <span key={t} className="pill">
                        {t}
                      </span>
                    ))}
                    <span className="muted resume-date">{showResumeDate(displayValue(i.fields["Date"]))}</span>
                    <span className="muted">›</span>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}

      {adding && (
        <Modal close={() => setAdding(false)}>
          <h2>Add to resume</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <label className="field">
              <span className="field-label">What happened?</span>
              <input autoFocus value={title} placeholder="e.g. Went paragliding in Tennessee" onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Date</span>
              <input value={date} placeholder="e.g. May 2018 (optional)" onChange={(e) => setDate(e.target.value)} />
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
