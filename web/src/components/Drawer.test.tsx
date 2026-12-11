// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Drawer } from "./Drawer";

afterEach(cleanup);

describe("drawer", () => {
  it("renders its title and content only while open", () => {
    const { rerender } = render(
      <Drawer open={false} title="Registrar compra" onClose={() => {}}>
        <p>CONTENIDO</p>
      </Drawer>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <Drawer open title="Registrar compra" onClose={() => {}}>
        <p>CONTENIDO</p>
      </Drawer>,
    );
    expect(screen.getByRole("dialog", { name: "Registrar compra" })).toBeTruthy();
    expect(screen.getByText("CONTENIDO")).toBeTruthy();
  });

  it("closes with the close button and with Escape", () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Registrar ajuste" onClose={onClose}>
        <p>CONTENIDO</p>
      </Drawer>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
