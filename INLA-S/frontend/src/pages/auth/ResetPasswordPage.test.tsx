import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage, ResetPasswordPage } from "./AuthPages";

const amplify = vi.hoisted(() => ({
  signIn: vi.fn(),
  confirmResetPassword: vi.fn(),
}));

vi.mock("aws-amplify/auth", () => ({
  confirmResetPassword: amplify.confirmResetPassword,
  confirmSignIn: vi.fn(),
  fetchAuthSession: vi.fn(),
  fetchUserAttributes: vi.fn(),
  signIn: amplify.signIn,
  signOut: vi.fn(),
}));

vi.mock("../../auth/AuthContext", async () => {
  const { cognitoSignIn } = await import("../../auth/cognito");
  return {
    useAuth: () => ({ status: "anonymous", user: null, signInWithPassword: cognitoSignIn }),
  };
});

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/reset" element={<ResetPasswordPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillReset(user: ReturnType<typeof userEvent.setup>, confirm = "NewSecret123!") {
  await user.type(screen.getByPlaceholderText("Nhập mã xác nhận"), " 123456 ");
  await user.type(screen.getByPlaceholderText("Nhập mật khẩu mới"), "NewSecret123!");
  await user.type(screen.getByPlaceholderText("Nhập lại mật khẩu mới"), `${confirm}{Enter}`);
}

describe("Đặt lại mật khẩu bằng mã xác nhận", () => {
  afterEach(cleanup);
  beforeEach(() => {
    amplify.signIn.mockReset();
    amplify.confirmResetPassword.mockReset();
    amplify.confirmResetPassword.mockResolvedValue(undefined);
  });

  it.each([
    ["bước RESET_PASSWORD", () => amplify.signIn.mockResolvedValue({ isSignedIn: false, nextStep: { signInStep: "RESET_PASSWORD" } })],
    ["PasswordResetRequiredException", () => amplify.signIn.mockRejectedValue({ name: "PasswordResetRequiredException" })],
  ])("đăng nhập gặp %s: sang /reset kèm email, gọi confirmResetPassword đúng tham số", async (_label, arrange) => {
    arrange();
    const user = userEvent.setup();
    renderAt("/");
    await user.type(screen.getByPlaceholderText("nhapemail@inla.vn"), "sales@inla.vn");
    await user.type(screen.getByPlaceholderText("Nhập mật khẩu"), "OldSecret123!{Enter}");

    await screen.findByPlaceholderText("Nhập mã xác nhận");
    expect(screen.getByPlaceholderText("nhapemail@inla.vn")).toHaveValue("sales@inla.vn");

    await fillReset(user);
    await waitFor(() =>
      expect(amplify.confirmResetPassword).toHaveBeenCalledWith({
        username: "sales@inla.vn",
        confirmationCode: "123456",
        newPassword: "NewSecret123!",
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Đã đặt mật khẩu mới");
  });

  it("mật khẩu xác nhận không khớp thì không gửi", async () => {
    const user = userEvent.setup();
    renderAt("/reset");
    await user.type(screen.getByPlaceholderText("nhapemail@inla.vn"), "sales@inla.vn");
    await fillReset(user, "Other123456!");
    expect(screen.getByRole("alert")).toHaveTextContent("không khớp");
    expect(amplify.confirmResetPassword).not.toHaveBeenCalled();
  });

  it.each([
    ["CodeMismatchException", "Mã xác nhận không đúng"],
    ["ExpiredCodeException", "đã hết hạn"],
    ["InvalidPasswordException", "tối thiểu 12 ký tự"],
  ])("lỗi %s hiện thông báo tiếng Việt", async (name, message) => {
    amplify.confirmResetPassword.mockRejectedValue({ name });
    const user = userEvent.setup();
    renderAt("/reset");
    await user.type(screen.getByPlaceholderText("nhapemail@inla.vn"), "sales@inla.vn");
    await fillReset(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Lưu mật khẩu mới" })).toBeEnabled();
  });
});
