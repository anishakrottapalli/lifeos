import { useCallback, useEffect, useState } from "react";
import { useStore, type Route } from "./hooks";
import { Sidebar } from "./Sidebar";
import { Home } from "./Home";
import { ModuleView } from "./ModuleView";
import { BlankApp, LIST_APPS, SHOW_APP_LISTS } from "./BlankApp";
import { JournalDay, JournalList } from "./JournalView";
import { LifeView } from "./LifeView";
import { ProgramView } from "./ProgramView";
import { ItemView } from "./ItemView";
import { SettingsView } from "./SettingsView";
import { SearchPalette } from "./SearchPalette";
import { FindPill } from "./FindPill";
import { DEFAULT_COLOR, isLight } from "../core/colors";
import { ProjectView } from "./ProjectView";
import { ProjectsView } from "./ProjectsView";

export function App() {
  const store = useStore();
  const [route, setRoute] = useState<Route>({ view: "home" });
  const [searchOpen, setSearchOpen] = useState(false);
  const go = useCallback((r: Route) => setRoute(r), []);
  // Minimized sidebar (icons only). Remembered between openings; works without storage too.
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("lifeos-sidebar-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleSidebar = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("lifeos-sidebar-collapsed", c ? "0" : "1");
      } catch {
        /* not remembered, still works */
      }
      return !c;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      }
      if (e.key === "Escape") setSearchOpen(false);
    };
    // Screens that draw their own Find button ask for search with this.
    const onSearch = () => setSearchOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-search", onSearch);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-search", onSearch);
    };
  }, [toggleSidebar]);

  // Anything inside a project (its Overview, sections, module pages) opens in the project layout.
  function renderItem(id: string, details: boolean) {
    const item = store.index.items.get(id);
    const project = item && store.index.projectFor(item);
    if (item && project) return <ProjectView key={project.id} project={project} selectedId={id} details={details} go={go} />;
    if (item?.module === "journal") return <JournalDay key={id} itemId={id} go={go} />;
    return <ItemView key={id} itemId={id} go={go} />;
  }

  if (store.error) {
    return (
      <div className="center-screen">
        <h2>LifeOS couldn't open its folder</h2>
        <p className="muted">{store.error}</p>
      </div>
    );
  }
  if (!store.ready) {
    return <div className="center-screen muted">Opening your LifeOS folder…</div>;
  }

  // A project's artboard has its own top row (trail and Find) and fills the window.
  const shown = route.view === "item" ? store.index.items.get(route.id) : undefined;
  const boardScreen = route.view === "item" && route.page !== "details" && !!shown && store.index.projectFor(shown)?.id === shown.id;

  // Which app's page this is, for its background colour.
  const module =
    route.view === "module" ? route.id : route.view === "program" ? "courses" : route.view === "item" ? shown?.module : undefined;
  const appId = module ? store.index.hostId(module) : route.view === "settings" ? "settings" : "home";
  const color = store.colors[appId] ?? DEFAULT_COLOR;

  return (
    <div className="app">
      <Sidebar route={route} go={go} collapsed={collapsed} toggle={toggleSidebar} />
      <main className={`main ${boardScreen ? "board-screen" : ""} ${isLight(color) ? "light" : ""}`} style={{ "--app-bg": color } as React.CSSProperties}>
        {store.storage.kind === "memory" && (
          <div className="preview-banner">Preview mode: sample data in memory. In the Mac app, this is your real LifeOS folder.</div>
        )}
        {!boardScreen && (
          <div className="topbar">
            <FindPill />
          </div>
        )}
        {route.view === "home" && <Home go={go} />}
        {route.view === "module" &&
          (route.id === "projects" ? <ProjectsView go={go} /> : route.id === "journal" ? <JournalList go={go} /> : route.id === "life" ? <LifeView go={go} /> : (SHOW_APP_LISTS || LIST_APPS.has(route.id) ? <ModuleView key={route.id} moduleId={route.id} go={go} /> : <BlankApp key={route.id} moduleId={route.id} />))}
        {route.view === "program" && <ProgramView key={route.dir} dir={route.dir} go={go} />}
        {route.view === "item" && renderItem(route.id, route.page === "details")}
        {route.view === "settings" && <SettingsView />}
      </main>
      {searchOpen && <SearchPalette go={go} close={() => setSearchOpen(false)} />}
    </div>
  );
}
