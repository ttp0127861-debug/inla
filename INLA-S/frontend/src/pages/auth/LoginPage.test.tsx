import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "./AuthPages";

const state = vi.hoisted(() => ({
  status: "unauthenticated" as string,
  signIn: vi.fn(),
}));

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({ status: state.status, user: null, signInWithPassword: state.signIn }),
}));

function renderLogin() {
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
  return {
    email: screen.getByPlaceholderText("nhapemail@inla.vn"),
    password: screen.getByPlaceholderText("Nhập mật khẩu"),
  };
}

describe("Đăng nhập bằng phím Enter", () => {
  afterEach(cleanup);
  beforeEach(() => {
    state.status = "unauthenticated";
    state.signIn.mockReset();
    state.signIn.mockResolvedValue({ step: "done", groups: ["SALES"] });
  });

  it("nhấn Enter trong ô Mật khẩu thì đăng nhập, không cần click", async () => {
    const user = userEvent.setup();
    const { email, password } = renderLogin();
    await user.type(email, "a@inla.vn");
    await user.type(password, "Secret123!{Enter}");
    await waitFor(() => expect(state.signIn).toHaveBeenCalledWith("a@inla.vn", "Secret123!"));
  });

  it("nhấn Enter trong ô Email (đã nhập mật khẩu) cũng đăng nhập", async () => {
    const user = userEvent.setup();
    const { email, password } = renderLogin();
    await user.type(password, "Secret123!");
    await user.type(email, "a@inla.vn{Enter}");
    await waitFor(() => expect(state.signIn).toHaveBeenCalledWith("a@inla.vn", "Secret123!"));
  });

  it("trình duyệt tự điền (không bắn onChange): Enter vẫn đăng nhập bằng giá trị trong ô", async () => {
    const user = userEvent.setup();
    const { email, password } = renderLogin();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setValue.call(email, "auto@inla.vn");
    setValue.call(password, "AutoPass1!");
    password.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(state.signIn).toHaveBeenCalledWith("auto@inla.vn", "AutoPass1!"));
  });

  it("Enter lần hai khi đang đăng nhập không gửi lại", async () => {
    state.signIn.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    const { email, password } = renderLogin();
    await user.type(email, "a@inla.vn");
    await user.type(password, "Secret123!{Enter}");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(state.signIn).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /Đang đăng nhập/ })).toBeDisabled();
  });

  it("phiên đăng nhập cũ còn đang kiểm tra (status loading): Enter vẫn đăng nhập", async () => {
    state.status = "loading";
    const user = userEvent.setup();
    const { email, password } = renderLogin();
    await user.type(email, "a@inla.vn");
    await user.type(password, "Secret123!{Enter}");
    await waitFor(() => expect(state.signIn).toHaveBeenCalledTimes(1));
  });
});
