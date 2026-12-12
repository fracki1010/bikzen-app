export type ThemeChoice = "system" | "light" | "dark";

const STORAGE_KEY = "bikzen-theme";

// Per-viewer preference only: stored in this browser, never sent to the API.
export function getTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === "light" || value === "dark") return value;
  } catch {
    // Storage blocked (private window, disabled site data): fall back to the system choice.
  }
  return "system";
}

export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // The page still switches for this visit.
  }
}
