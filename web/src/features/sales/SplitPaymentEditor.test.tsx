// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SplitPaymentEditor } from "./SplitPaymentEditor";

const options = [
  { value: "cash", label: "Efectivo" },
  { value: "transfer", label: "Transferencia" },
  { value: "account", label: "A cuenta" },
];

afterEach(() => cleanup());

describe("SplitPaymentEditor", () => {
  it("shows what is still missing and adds a row with an unused method", () => {
    const onChange = vi.fn();
    render(
      <SplitPaymentEditor
        totalCents={8000}
        options={options}
        rows={[{ method: "cash", amount: "30" }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByText("Faltan $ 50,00 de $ 80,00")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Agregar parte" }));
    expect(onChange).toHaveBeenCalledWith([
      { method: "cash", amount: "30" },
      { method: "transfer", amount: "" },
    ]);
  });

  it("says the split is complete when the rows add up to the total", () => {
    render(
      <SplitPaymentEditor
        totalCents={8000}
        options={options}
        rows={[
          { method: "cash", amount: "30" },
          { method: "account", amount: "50" },
        ]}
        onChange={() => {}}
      />,
    );
    expect(screen.getByText("Completo: Efectivo + A cuenta")).toBeTruthy();
  });
});
