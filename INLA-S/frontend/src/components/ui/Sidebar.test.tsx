import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../auth/cognito";
import { Sidebar } from "./Sidebar";

const auth = { user: null as AuthUser | null };

vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));

function renderFor(role: string) {
  auth.user = {
    email: "u@example.com",
    username: "u",
    name: "U",
    initials: "U",
    groups: [role],
    role,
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
