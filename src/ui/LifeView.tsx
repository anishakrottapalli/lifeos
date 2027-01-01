// The Life app: a page that lists its pages (Life Resume, Want To Dos; Goals and the rest come next).
// Each page is ONE document in the Life folder holding a table (Date, text, Tag). Here it is a table you can edit
// by clicking into a cell; rows do not open.

import { useMemo, useState } from "react";
import { LIFE_PAGES, sortRows, type LifePage, type LifeRow } from "../core/lifetable";
import { parseResumeDate, showResumeDate } from "../core/resume";
import { useStore } from "./hooks";
import { Modal } from "./Modal";

export function LifeView() {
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
          const count = store.lifeRows(p).length;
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
  const [text, setText] = useState("");
  const [date, setDate] = useState("");
  const [tag, setTag] = useState("");
  const [error, setError] = useState("");

  const rows = useMemo(
    () => sortRows(store.lifeRows(page)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.index.items, store.version],
  );
  if (!mod) return <div className="page">Unknown app.</div>;

  const save = (next: LifeRow[]) => store.saveLifeRows(page, next);
  const change = (i: number, patch: Partial<LifeRow>) => save(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  async function create() {
    if (!text.trim()) return;
    const when = parseResumeDate(date);
    if (when === undefined) return setError("I couldn't read that date. Try 2014, May 2018 or 5/31/2025.");
    const tags = tag.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean);
    await save([...rows, { date: when, text: text.trim(), tags }]);
    setAdding(false);
    setText("");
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
            <button onClick={() => store.storage.reveal("Life")}>Show in Finder</button>
            <button className="primary" onClick={() => setAdding(true)}>
              + Add
            </button>
          </div>
        </div>
      </header>

      {rows.length === 0 ? (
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
              <th>{page.whatColumn}</th>
              <th>Tag</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              // The key holds the row's words, so a row that moves (after a date change) redraws with its new words.
              <tr key={`${i}|${r.date}|${r.text}|${r.tags.join(",")}`}>
                <td className="resume-date">
                  <input
                    className="cell-input"
                    aria-label="Date"
                    placeholder="—"
                    defaultValue={showResumeDate(r.date)}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v === showResumeDate(r.date)) return;
                      change(i, { date: parseResumeDate(v) ?? v });
                    }}
                  />
                </td>
                <td>
                  <input
                    className="cell-input"
                    aria-label={page.whatColumn}
                    defaultValue={r.text}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v === r.text) return;
                      if (!v) return void (e.target.value = r.text);
                      change(i, { text: v });
                    }}
                  />
                </td>
                <td>
                  <input
                    className="cell-input"
                    aria-label="Tag"
                    placeholder="—"
                    defaultValue={r.tags.join(", ")}
                    onBlur={(e) => {
                      const tags = e.target.value.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean);
                      if (tags.join(", ") === r.tags.join(", ")) return;
                      change(i, { tags });
                    }}
                  />
                </td>
                <td className="row-x">
                  <button
                    className="cell-delete"
                    title="Delete this row"
                    aria-label="Delete this row"
                    onClick={() => window.confirm(`Delete "${r.text}"?`) && save(rows.filter((_, k) => k !== i))}
                  >
                    ×
                  </button>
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
              <input value={text} placeholder={page.placeholder} onChange={(e) => setText(e.target.value)} />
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
              <button className="primary" type="submit" disabled={!text.trim()}>
                Add
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
