// Placeholder cards shown while a list or detail loads; the empty-state notices only render after a successful load.
export function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Cargando" className="flex flex-col gap-2.5">
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="h-16 animate-pulse rounded-xl border border-outline-variant/40 bg-surface-container-low"
        />
      ))}
    </div>
  );
}
