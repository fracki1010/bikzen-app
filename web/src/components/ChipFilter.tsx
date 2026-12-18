// One-tap filter: a row of pill buttons, one selected at a time. Scrolls sideways when there are many options.
export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

export function ChipFilter<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-label-lg font-semibold transition-colors ${
              selected ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface hover:bg-surface-container-high"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
