import { useState } from "react";
import { firstOfMonth, lastOfPreviousMonth, previousMonthStart, shiftDays, todayArg } from "../../lib/dateRanges";
import { FILTER_CHIP } from "./cashUi";

const DATE_INPUT =
  "h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3 text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

interface DatePreset {
  label: string;
  range: () => { from: string; to: string };
}

const DATE_PRESETS: DatePreset[] = [
  { label: "Hoy", range: () => ({ from: todayArg(), to: todayArg() }) },
  { label: "Ayer", range: () => ({ from: shiftDays(todayArg(), -1), to: shiftDays(todayArg(), -1) }) },
  { label: "Este mes", range: () => ({ from: firstOfMonth(todayArg()), to: todayArg() }) },
  { label: "Mes pasado", range: () => ({ from: previousMonthStart(todayArg()), to: lastOfPreviousMonth(todayArg()) }) },
  { label: "Últimos 90 días", range: () => ({ from: shiftDays(todayArg(), -90), to: todayArg() }) },
];

// Quick ranges and custom dates, shared by the cash sessions and the sales list. Dates are Argentine days.
export function PeriodFilter({
  from,
  to,
  onChange,
  initialPreset,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  initialPreset?: string;
}) {
  const [picked, setPicked] = useState(initialPreset);

  return (
    <>
      <div role="group" aria-label="Rangos rápidos" className="flex flex-wrap gap-2">
        {DATE_PRESETS.map((preset) => {
          const range = preset.range();
          // Two presets can be the same days (the 1st of the month), so the one tapped decides.
          const selected = picked === preset.label && range.from === from && range.to === to;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                onChange(range);
                setPicked(preset.label);
              }}
              className={`${FILTER_CHIP} ${
                selected ? "bg-primary-container text-on-primary-container" : "bg-surface-container text-on-surface hover:bg-surface-container-high"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <p className="text-label-md text-on-surface-variant">Rango personalizado</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
          Desde
          <input type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} className={DATE_INPUT} />
        </label>
        <label className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
          Hasta
          <input type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} className={DATE_INPUT} />
        </label>
      </div>
    </>
  );
}
