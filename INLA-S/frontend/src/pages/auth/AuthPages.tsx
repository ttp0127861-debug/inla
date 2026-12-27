import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { authErrorMessage, cognitoConfirmReset, destinationFor, resetErrorMessage } from "../../auth/cognito";
import { Button } from "../../components/ui/Button";
import { Field } from "../../components/ui/Field";
import { fieldIcons } from "../../components/ui/fieldIcons";
import { Logo } from "../../components/ui/Logo";

const AUTH_LOGIN_SHELL_CLASS =
  "relative flex min-h-screen flex-col items-center justify-center px-4 py-10";

const AUTH_LOGIN_CARD_CLASS =
  "flex w-full max-w-[min(100%,480px)] shrink-0 flex-col rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-white/35 p-6 shadow-none backdrop-blur-md md:max-w-[min(100%,26.5rem)]";

function AuthLoginBackground() {
  return (
    <>
      <div
        className="absolute inset-0 bg-gradient-to-br from-[#efe1d8] via-[var(--color-surface-background)] to-[#e8e0d8]"
        aria-hidden
      />
      <picture className="absolute inset-0" aria-hidden>
        <source
          type="image/webp"
          srcSet="/images/bg-4-1280.webp 1280w, /images/bg-4-1920.webp 1920w"
          sizes="100vw"
        />
        <img
          src="/images/bg-4-1920.jpg"
          srcSet="/images/bg-4-1280.jpg 1280w, /images/bg-4-1920.jpg 1920w"
          sizes="100vw"
          alt=""
          decoding="async"
          fetchPriority="high"
          className="h-full w-full object-cover object-center"
        />
      </picture>
    </>
  );
}

export function AuthCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[var(--color-surface-background)]">
      <AuthLoginBackground />
      <div className="absolute inset-0 bg-[rgba(10,13,17,0.05)]" aria-hidden />
      <div className={AUTH_LOGIN_SHELL_CLASS}>
        <section className={AUTH_LOGIN_CARD_CLASS}>
          <div className="flex w-full shrink-0 justify-center [&_a]:rounded-none">
            <Logo className="h-[72px] w-[min(168px,100%)] max-w-[9.5rem] object-contain" />
          </div>
          <div className="mt-5 flex flex-col items-center justify-center gap-5">
            <h1 className="text-center font-[family-name:var(--font-serif)] text-2xl leading-8 font-bold text-[var(--color-brand-title)] md:text-xl">
              {title}
            </h1>
            <div className="flex w-full min-w-0 flex-col items-stretch gap-5">{children}</div>
          </div>
        </section>
      </div>
    </div>
  );
}

const textLinkClass = [
  "inline-flex h-8 items-center justify-center rounded-[8px] px-4 text-center text-sm leading-[14px] font-semibold tracking-[0.35px] text-[var(--color-text-body)] uppercase",
  "hover:bg-[var(--color-text-button-hover)] hover:text-[#111827]",
  "focus-visible:bg-[var(--color-text-button-focus)] focus-visible:shadow-[0px_0px_0px_3px_rgba(107,114,128,0.22)] focus-visible:outline-none",
  "active:bg-[var(--color-text-button-hover)] active:text-[#111827]",
].join(" ");

export function LoginPage() {
  const { status, user, signInWithPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const routeState = location.state as { from?: string; passwordReset?: boolean } | null;
  const from = routeState?.from;

  if (status === "authenticated" && user) {
    return <Navigate to={destinationFor(user.groups, from)} replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    // Đọc thẳng từ form: trình duyệt tự điền (autofill) có thể chưa bắn onChange vào state.
    const form = new FormData(event.currentTarget);
    const emailValue = String(form.get("email") ?? email);
    const passwordValue = String(form.get("password") ?? password);
    if (!emailValue.trim() || !passwordValue) {
      setError("Nhập email và mật khẩu.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const step = await signInWithPassword(emailValue, passwordValue);
      if (step.step === "new-password") {
        navigate("/reset", { state: { newPasswordRequired: true, from } });
        return;
      }
      if (step.step === "reset-password") {
        navigate("/reset", { state: { email: emailValue.trim(), from } });
        return;
      }
      navigate(destinationFor(step.groups, from), { replace: true });
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthCard title="Đăng nhập hệ thống">
      <form className="isolate flex w-full flex-col gap-5" onSubmit={onSubmit}>
        {routeState?.passwordReset ? (
          <p role="status" className="text-center text-sm text-[var(--color-text-body)]">
            Đã đặt mật khẩu mới. Vui lòng đăng nhập.
          </p>
        ) : null}
        <Field
          label="Email"
          required
          requiredInside
          type="email"
          name="email"
          icon={fieldIcons.email}
          autoComplete="username"
          placeholder="nhapemail@inla.vn"
          value={email}
          onChange={setEmail}
        />
        <Field
          label="Mật khẩu"
          required
          requiredInside
          type={show ? "text" : "password"}
          name="password"
          icon={fieldIcons.password}
          autoComplete="current-password"
          placeholder="Nhập mật khẩu"
          value={password}
          onChange={setPassword}
          trailing={
            <button
              type="button"
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[4px] hover:bg-[var(--color-text-button-hover)] focus-visible:bg-[var(--color-text-button-focus)] focus-visible:outline-none"
              onClick={() => setShow((value) => !value)}
              aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              <img src="/icons/eye.svg" alt="" width={20} height={20} className="block h-5 w-5" />
            </button>
          }
        />
        {error ? <p className="text-sm text-[var(--color-semantic-error)]">{error}</p> : null}
        <Button type="submit" block disabled={pending} loading={pending}>
          {pending ? "Đang đăng nhập" : "Đăng nhập"}
        </Button>
        <Link to="/forgot" className={textLinkClass}>
          Quên mật khẩu?
        </Link>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordPage() {
  return (
    <AuthCard title="Quên mật khẩu">
      <p className="text-center text-sm text-[var(--color-text-muted)]">
        Nhập email công ty. Hệ thống gửi mã xác nhận để đặt lại mật khẩu.
      </p>
      <form className="form-stack w-full">
        <Field label="Email" required requiredInside type="email" icon={fieldIcons.email} placeholder="nhapemail@inla.vn" />
        <Button to="/reset" block>Gửi yêu cầu</Button>
        <Link to="/" className={textLinkClass}>
          Quay lại đăng nhập
        </Link>
      </form>
    </AuthCard>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  disabled?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <Field
      label={label}
      required
      requiredInside
      icon={fieldIcons.password}
      type={show ? "text" : "password"}
      name={autoComplete}
      autoComplete={autoComplete}
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      onChange={onChange}
      trailing={
        <button
          type="button"
          className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-[4px] hover:bg-[var(--color-text-button-hover)] focus-visible:bg-[var(--color-text-button-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-[0.5]"
          onClick={() => setShow((visible) => !visible)}
          disabled={disabled}
          aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        >
          <img src="/icons/eye.svg" alt="" width={20} height={20} className="block h-5 w-5" />
        </button>
      }
    />
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { status, user, completeNewPassword } = useAuth();
  const routeState = location.state as { newPasswordRequired?: boolean; from?: string } | null;
  const newPasswordRequired = routeState?.newPasswordRequired === true;
  const from = routeState?.from;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const canSubmit = password.length > 0 && confirm.length > 0 && !pending;

  if (newPasswordRequired && status === "authenticated" && user) {
    return <Navigate to={destinationFor(user.groups, from)} replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newPasswordRequired) return;
    if (!password || !confirm) {
      setError("Nhập mật khẩu mới và xác nhận mật khẩu.");
      return;
    }
    if (password !== confirm) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const groups = await completeNewPassword(password);
      navigate(destinationFor(groups, from), { replace: true });
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setPending(false);
    }
  }

  if (newPasswordRequired) {
    return (
      <AuthCard title="Đặt lại mật khẩu">
        <form className="flex w-full flex-col gap-5" onSubmit={onSubmit}>
          <p className="text-center text-sm text-[var(--color-text-muted)]">
            Mật khẩu tạm thời cần được đổi trước khi vào hệ thống.
          </p>
          <PasswordField
            label="Mật khẩu mới"
            value={password}
            onChange={setPassword}
            placeholder="Nhập mật khẩu mới"
            autoComplete="new-password"
            disabled={pending}
          />
          <PasswordField
            label="Xác nhận mật khẩu mới"
            value={confirm}
            onChange={setConfirm}
            placeholder="Nhập lại mật khẩu mới"
            autoComplete="new-password"
            disabled={pending}
          />
          {error ? <p className="text-sm text-[var(--color-semantic-error)]">{error}</p> : null}
          <Button type="submit" block disabled={!canSubmit} loading={pending}>
            {pending ? "Đang lưu" : "Lưu mật khẩu mới"}
          </Button>
          <Link to="/" className={textLinkClass}>
            Quay lại đăng nhập
          </Link>
        </form>
      </AuthCard>
    );
  }

  return <ConfirmResetForm />;
}

/** Đặt mật khẩu mới bằng mã xác nhận gửi qua email. */
function ConfirmResetForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as { email?: string; from?: string } | null;
  const [email, setEmail] = useState(routeState?.email ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!email.trim() || !code.trim() || !password || !confirm) {
      setError("Nhập email, mã xác nhận, mật khẩu mới và xác nhận mật khẩu.");
      return;
    }
    if (password !== confirm) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await cognitoConfirmReset(email, code, password);
      navigate("/", { replace: true, state: { passwordReset: true, from: routeState?.from } });
    } catch (caught) {
      setError(resetErrorMessage(caught));
      setPending(false);
    }
  }

  return (
    <AuthCard title="Đặt lại mật khẩu">
      <form className="flex w-full flex-col gap-5" onSubmit={onSubmit} noValidate>
        <p className="text-center text-sm text-[var(--color-text-muted)]">
          Nhập mã xác nhận đã gửi tới email của bạn và mật khẩu mới.
        </p>
        <Field
          label="Email"
          required
          requiredInside
          type="email"
          name="email"
          icon={fieldIcons.email}
          autoComplete="username"
          placeholder="nhapemail@inla.vn"
          value={email}
          disabled={pending}
          onChange={setEmail}
        />
        <Field
          label="Mã xác nhận"
          required
          requiredInside
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="Nhập mã xác nhận"
          value={code}
          disabled={pending}
          onChange={setCode}
        />
        <PasswordField
          label="Mật khẩu mới"
          value={password}
          onChange={setPassword}
          placeholder="Nhập mật khẩu mới"
          autoComplete="new-password"
          disabled={pending}
        />
        <PasswordField
          label="Xác nhận mật khẩu mới"
          value={confirm}
          onChange={setConfirm}
          placeholder="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          disabled={pending}
        />
        {error ? <p role="alert" className="text-sm text-[var(--color-semantic-error)]">{error}</p> : null}
        <Button type="submit" block loading={pending}>
          {pending ? "Đang lưu" : "Lưu mật khẩu mới"}
        </Button>
        <Link to="/" className={textLinkClass}>
          Quay lại đăng nhập
        </Link>
      </form>
    </AuthCard>
  );
}

export function SessionExpiredPage() {
  return (
    <AuthCard title="Phiên đăng nhập hết hạn">
      <p className="text-center text-sm leading-5 text-black">
        Bạn không thao tác trong 5 phút. Vui lòng đăng nhập lại để tiếp tục.
      </p>
      <Button to="/" block className="mt-2">
        Đăng nhập lại
      </Button>
    </AuthCard>
  );
}

export function LoginRequiredPage() {
  return (
    <AuthCard title="Không tìm thấy thông tin đăng nhập">
      <p className="text-center text-sm leading-5 text-[var(--color-text-muted)]">
        Hệ thống không tìm thấy thông tin đăng nhập hợp lệ. Vui lòng đăng nhập lại.
      </p>
      <Button to="/" block className="mt-2">
        Đăng nhập lại
      </Button>
    </AuthCard>
  );
}
