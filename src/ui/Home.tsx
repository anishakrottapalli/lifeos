import { timeAgo, useStore, type Route } from "./hooks";

export function Home({ go }: { go: (r: Route) => void }) {
  const store = useStore();
  const recent = store.index.recent(10);
  const today = new Date();

  return (
    <div className="page">
      <header className="page-head home-head">
        <div className="eyebrow">Dashboard</div>
        <h1 className="hero">{today.toLocaleDateString("en-GB", { weekday: "long" })}</h1>
        <div className="hero-date">{today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</div>
      </header>

      <section>
        <h2>Recent</h2>
        {recent.length === 0 ? (
          <p className="muted">Nothing yet. Pick an app on the left and add your first item.</p>
        ) : (
          <ul className="list">
            {recent.map((i) => {
              const m = store.module(store.index.hostId(i.module));
              return (
                <li key={i.id} className="row" onClick={() => go({ view: "item", id: i.id })}>
                  <span className="row-icon">{m?.icon}</span>
                  <span className="row-title">{store.index.displayTitle(i)}</span>
                  <span className="muted small">{m?.name}</span>
                  <span className="muted small right">{timeAgo(i.updated)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2>Apps</h2>
        <div className="app-grid">
          {store.modules
            .filter((m) => !m.hidden)
            .map((m) => (
              <button key={m.id} className="app-card" onClick={() => go({ view: "module", id: m.id })}>
                <span className="app-card-icon">{m.icon}</span>
                <span className="app-card-name">{m.name}</span>
                <span className="muted small">
                  {(() => {
                    const n = store.index.countFor(m.id);
                    return `${n} item${n === 1 ? "" : "s"}`;
                  })()}
                </span>
              </button>
            ))}
        </div>
      </section>
    </div>
  );
}
