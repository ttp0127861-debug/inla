import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Header } from "./Header";

vi.mock("../../auth/AuthContext", () => ({
  useSignOutAction: () => () => {},
}));

afterEach(cleanup);

describe("Header breadcrumb", () => {
  it("dưới md ẩn tên hệ thống, luôn hiện tên màn", () => {
    render(
      <MemoryRouter>
        <Header crumb="Tổng quan" role="SALES" name="U" initials="U" />
      </MemoryRouter>,
    );
    const prefix = screen.getByText("Hệ thống quản lý báo giá thùng carton INLA-S /");
    expect(prefix).toHaveClass("hidden", "md:inline");
    expect(prefix).not.toHaveTextContent("Tổng quan");
    expect(prefix.parentElement).toHaveTextContent("Hệ thống quản lý báo giá thùng carton INLA-S / Tổng quan");
  });
});
