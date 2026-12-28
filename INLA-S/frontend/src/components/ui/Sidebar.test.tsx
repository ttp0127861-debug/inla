import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import { Sidebar } from "./Sidebar";

const auth = { user: null as AuthUser | null };

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));

function renderFor(...groups: string[]) {
  auth.user = {
    email: "u@example.com",
    username: "u",
    name: "U",
    initials: "U",
    groups,
    role: groups[0]!,
    level: "",
  };
  render(
    <MemoryRouter>
      <Sidebar />
    </MemoryRouter>,
  );
  return within(screen.getByRole("navigation", { name: "Điều hướng chính" }));
}

afterEach(() => {
  cleanup();
});

describe("Sidebar menu «Công việc»", () => {
  it.each(["SALES", "QA", "R&D", "EXECUTOR"])("%s sees «Công việc» linking to /tasks", (role) => {
    const nav = renderFor(role);
    expect(nav.getByRole("link", { name: /Công việc/ })).toHaveAttribute("href", "/tasks");
  });

  it.each(["ADMIN", "ACCOUNTING", "DIRECTOR"])("%s has no «Công việc» item", (role) => {
    const nav = renderFor(role);
    expect(nav.queryByRole("link", { name: /Công việc/ })).not.toBeInTheDocument();
    expect(nav.getByRole("link", { name: /Tổng quan/ })).toBeInTheDocument();
  });
});

describe("Sidebar with several groups", () => {
  it("shows ADMIN+EXECUTOR «Công việc»", () => {
    const nav = renderFor("ADMIN", "EXECUTOR");
    expect(nav.getByRole("link", { name: /Công việc/ })).toBeInTheDocument();
  });

  it("shows DIRECTOR+SALES «Khách hàng», «Công việc», «Báo cáo»", () => {
    const nav = renderFor("DIRECTOR", "SALES");
    for (const name of [/Khách hàng/, /Công việc/, /Báo cáo/]) {
      expect(nav.getByRole("link", { name })).toBeInTheDocument();
    }
  });
});
