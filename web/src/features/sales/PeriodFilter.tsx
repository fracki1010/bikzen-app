import { useState } from "react";
import { ChipFilter } from "../../components/ChipFilter";
import { firstOfMonth, lastOfPreviousMonth, previousMonthStart, shiftDays, todayArg } from "../../lib/dateRanges";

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

const CUSTOM = "Personalizado";

// One selector for the period, shared by the cash sessions and the sales list. The dates appear only for a custom
// period. Dates are Argentine days. `allLabel` adds a first option with no dates at all.
export function PeriodFilter({
  from,
  to,
  onChange,
  initialPreset,
  allLabel,
  quick,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  initialPreset: string;
  allLabel?: string;
  // Presets that are also one tap away, above the selector.
  quick?: string[];
}) {
  const [picked, setPicked] = useState(initialPreset);
  const presets = allLabel ? [{ label: allLabel, range: () => ({ from: "", to: "" }) }, ...DATE_PRESETS] : DATE_PRESETS;
  const current = presets.find((preset) => preset.label === picked)?.range();
  // "Hoy" left open past midnight is no longer today: it is shown as the dates it really is.
  const selected = current && current.from === from && current.to === to ? picked : CUSTOM;

  const pick = (label: string) => {
    setPicked(label);
    const preset = presets.find((option) => option.label === label);
    if (preset) onChange(preset.range());
  };

  return (
    <>
      {quick && (
        <ChipFilter label="Períodos rápidos" options={quick.map((label) => ({ value: label, label }))} value={selected} onChange={pick} />
      )}
      <label className="flex items-center gap-3 text-label-lg text-on-surface">
        Período
        <select
          value={selected}
          onChange={(e) => pick(e.target.value)}
          className={`${DATE_INPUT} min-w-0 flex-1`}
        >
          {presets.map((preset) => (
            <option key={preset.label}>{preset.label}</option>
          ))}
          <option>{CUSTOM}</option>
        </select>
      </label>
      {selected === CUSTOM && (
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
            Desde
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => {
                setPicked(CUSTOM);
                onChange({ from: e.target.value, to });
              }}
              className={DATE_INPUT}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-label-md text-on-surface-variant">
            Hasta
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setPicked(CUSTOM);
                onChange({ from, to: e.target.value });
              }}
              className={DATE_INPUT}
            />
          </label>
        </div>
      )}
    </>
  );
}
