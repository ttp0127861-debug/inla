import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

const user = { email: "u@x.com", username: "u", name: "U", initials: "U", groups: ["SALES"], role: "SALES", level: "" };
vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ user }),
  useSignOutAction: () => () => {},
}));

function setup() {
  render(
    <MemoryRouter initialEntries={["/tasks"]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/tasks" element={<div>tasks</div>} />
          <Route path="/customers" element={<div>customers</div>} />
          <Route path="/dashboard" element={<div>dash</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("AppShell drawer (mobile)", () => {
  it("nút menu mở drawer", () => {
    setup();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mở menu" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mở menu" })).toHaveAttribute("aria-expanded", "true");
  });

  it("Esc đóng drawer", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Mở menu" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("bấm nền đóng drawer", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Mở menu" }));
    fireEvent.click(screen.getByTestId("nav-scrim"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("bấm một mục menu đóng drawer và đổi route", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Mở menu" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("link", { name: /Khách hàng/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("customers")).toBeInTheDocument();
  });
});
