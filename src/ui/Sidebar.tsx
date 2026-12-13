import logo from "../assets/logo.svg";
import { useStore, type Route } from "./hooks";
import { Icon } from "./icons";

export function Sidebar({
  route,
  go,
  collapsed,
  toggle,
}: {
  route: Route;
  go: (r: Route) => void;
  collapsed: boolean;
  toggle: () => void;
}) {
  const store = useStore();
  const current =
    route.view === "module" ? route.id : route.view === "program" ? "courses" : route.view === "item" ? store.index.items.get(route.id)?.module : undefined;
  // A note from an app folded into another (a quote in Wisdom Drops) lights up the app it is shown in.
  const activeModule = current ? store.index.hostId(current) : undefined;

  return (
    <nav className={`sidebar ${collapsed ? "collapsed" : ""}`}>
      <div className="brand-row">
        <div className="brand" onClick={() => go({ view: "home" })} title="Home">
          <img className="brand-mark" src={logo} alt="" />
          <span className="side-text">LifeOS</span>
        </div>
        <button className="collapse-button" onClick={toggle} aria-label={collapsed ? "Expand sidebar" : "Minimize sidebar"} title={collapsed ? "Expand sidebar" : "Minimize sidebar"}>
          {/* A panel with its sidebar bar; the arrow shows which way a click moves it. */}
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="4" />
            <path d="M8 8.5v7" />
            <path d={collapsed ? "M13 9l3 3-3 3" : "M16 9l-3 3 3 3"} />
          </svg>
        </button>
      </div>
      <button className={`nav-item ${route.view === "home" ? "active" : ""}`} onClick={() => go({ view: "home" })} title="Home">
          <span className="nav-icon"><Icon id="home" /></span> <span className="nav-label">Home</span>
      </button>
      {store.modules
        .filter((m) => !m.hidden)
        .map((m) => (
          <button
            key={m.id}
            className={`nav-item ${activeModule === m.id ? "active" : ""}`}
            onClick={() => go({ view: "module", id: m.id })}
            title={collapsed ? m.name : m.description}
          >
            <span className="nav-icon"><Icon id={m.id} fallback={m.icon} /></span>
            <span className="nav-label">{m.name}</span>
            {m.storage === "anywhere" && <span className="badge side-text" title="Anywhere group: syncs">☁</span>}
            {m.locked && <span className="badge side-text" title="Locked: private">🔒</span>}
          </button>
        ))}
      <div className="sidebar-foot">
        <button className={`nav-item ${route.view === "settings" ? "active" : ""}`} onClick={() => go({ view: "settings" })} title="Settings">
          <span className="nav-icon"><Icon id="settings" /></span> <span className="nav-label">Settings</span>
        </button>
      </div>
    </nav>
  );
}
