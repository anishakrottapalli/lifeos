import { Icon } from "./icons";

/** The Find ⌘F button at the top right of every page. */
export function FindPill() {
  return (
    <button className="find-pill" onClick={() => window.dispatchEvent(new Event("open-search"))} title="Search every app">
      <Icon id="search" size={18} />
      <span className="grow">Find</span>
      <kbd>⌘F</kbd>
    </button>
  );
}
