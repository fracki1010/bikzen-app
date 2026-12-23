import { Link } from "react-router";

// The way back to the parent screen. On desktop it is a quiet line above the title.
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="flex min-h-11 w-fit min-w-11 items-center gap-2 rounded-xl px-2 py-1 text-on-surface transition-transform duration-150 hover:bg-surface-container active:scale-95 lg:-ml-0.5 lg:min-h-8 lg:gap-1.5 lg:px-0 lg:text-on-surface-variant lg:hover:bg-transparent lg:hover:text-on-surface"
    >
      <span className="material-symbols-outlined lg:text-[20px]!" aria-hidden="true">arrow_back</span>
      <span className="text-headline-sm font-bold tracking-tight lg:text-label-lg lg:font-medium lg:tracking-normal">{label}</span>
    </Link>
  );
}

// Phones keep the way back in a sticky bar; on desktop it scrolls with the page.
export function BackHeader({ to, label }: { to: string; label: string }) {
  return (
    <header className="sticky top-0 z-40 flex items-center bg-surface/85 px-4 py-2 backdrop-blur-md lg:static lg:bg-transparent lg:pt-4 lg:pb-0 lg:backdrop-blur-none">
      <BackLink to={to} label={label} />
    </header>
  );
}
