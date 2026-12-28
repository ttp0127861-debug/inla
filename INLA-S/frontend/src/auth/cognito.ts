import { Amplify } from "aws-amplify";
import {
  confirmResetPassword,
  confirmSignIn,
  fetchAuthSession,
  fetchUserAttributes,
  signIn,
  signOut,
} from "aws-amplify/auth";
import { canAccessPath, mapPermittedURLs } from "./routeAccess";

export { canAccessPath, canEditForm, mapPermittedURLs } from "./routeAccess";

export const cognitoConfig = {
  region: "ap-southeast-1",
  userPoolId: "ap-southeast-1_2d8iwcBko",
  userPoolClientId: "34g1h5s3oji7qjnj6695s21759",
} as const;

const groupOrder = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "QA", "R&D", "ACCOUNTING"] as const;

const homeByGroup: Record<(typeof groupOrder)[number], string> = {
  ADMIN: "/dashboard/admin",
  DIRECTOR: "/dashboard/director",
  EXECUTOR: "/dashboard/executor",
  SALES: "/dashboard",
  QA: "/dashboard/qa",
  "R&D": "/dashboard/rnd",
  ACCOUNTING: "/dashboard/accounting",
};

export type AuthUser = {
  email: string;
  /** Cognito username — so sánh với sales_owner_username (viết thường). */
  username: string;
  /** Mã sale (backend) — 3 chữ số trong Số YCBG; thiếu → 000. */
  userId?: string | number | null;
  phoneNumber?: string;
  name: string;
  initials: string;
  groups: string[];
  role: string;
  level: string;
};

export type SignInStep =
  | { step: "done"; user: AuthUser }
  | { step: "new-password" }
  | { step: "reset-password" };

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: cognitoConfig.userPoolId,
      userPoolClientId: cognitoConfig.userPoolClientId,
      userPoolEndpoint: `https://cognito-idp.${cognitoConfig.region}.amazonaws.com`,
      loginWith: { email: true },
    },
  },
});

/**
 * Menu «Công việc» (`tasks`, GET `/tasks`) chỉ cho role có task workflow: SALES, QA, R&D, EXECUTOR.
 * ADMIN, ACCOUNTING, DIRECTOR không có menu này (user 2026-12-08). Menu «Báo giá» chỉ ADMIN.
 */
const sectionsByRole: Record<string, string[]> = {
  ADMIN: ["overview", "quotations", "customers", "reports", "admin"],
  DIRECTOR: ["overview", "reports"],
  EXECUTOR: ["overview", "tasks", "reports"],
  SALES: ["overview", "tasks", "customers"],
  QA: ["overview", "tasks"],
  "R&D": ["overview", "tasks"],
  /** Trưởng phòng Kế hoạch: như EXECUTOR nhưng không có task workflow nên không có «Công việc». */
  ACCOUNTING: ["overview", "reports"],
};

/** Hợp menu của mọi nhóm (cùng luật với `mapPermittedURLs`); không có nhóm nào đã biết → như SALES. */
export function sectionsFor(groups: readonly string[]): string[] {
  const sections = new Set(groups.flatMap((group) => sectionsByRole[group] ?? []));
  return sections.size > 0 ? [...sections] : sectionsByRole.SALES;
}

/** Error and demo shells are allow-listed so the redirect does not loop. They are not a place to resume after login. */
const postLoginDeadEnds = ["/shared/forbidden", "/shared/not-found"] as const;

export function destinationFor(groups: string[], from?: string): string {
  const home = homeFor(groups);
  const permitted = mapPermittedURLs(groups);
  if (from && isResumePath(from) && canAccessPath(permitted, from)) {
    return from;
  }
  return home;
}

function isResumePath(from: string): boolean {
  if (!from.startsWith("/") || from === "/" || from.startsWith("/forgot") || from.startsWith("/reset")) return false;
  const path = from.split("?")[0]?.split("#")[0] ?? from;
  return !postLoginDeadEnds.some((deadEnd) => path === deadEnd);
}

export function homeFor(groups: string[]): string {
  const role = orderedGroups(groups)[0];
  if (role && role in homeByGroup) return homeByGroup[role as keyof typeof homeByGroup];
  return "/dashboard";
}

export function orderedGroups(groups: string[]): string[] {
  const known = groupOrder.filter((group) => groups.includes(group));
  const extra = groups.filter((group) => !groupOrder.includes(group as (typeof groupOrder)[number]));
  return [...known, ...extra];
}

export async function currentUser(): Promise<AuthUser | null> {
  const session = await fetchAuthSession();
  const payload = session.tokens?.idToken?.payload;
  if (!payload) return null;
  return userFromToken(payload);
}

export async function accessToken(): Promise<string> {
  const session = await fetchAuthSession();
  const token = session.tokens?.accessToken?.toString();
  if (!token) throw new Error("Missing Cognito access token.");
  return token;
}

export async function cognitoSignIn(email: string, password: string): Promise<SignInStep> {
  try {
    const output = await signIn({
      username: email.trim(),
      password,
      options: { authFlowType: "USER_SRP_AUTH" },
    });
    return stepFromSignIn(output.isSignedIn, output.nextStep.signInStep);
  } catch (error) {
    if (errorName(error) === "UserAlreadyAuthenticatedException") {
      const user = await currentUser();
      if (user) return { step: "done", user };
    }
    if (errorName(error) === "PasswordResetRequiredException") return { step: "reset-password" };
    throw error;
  }
}

export async function cognitoConfirmPassword(password: string): Promise<AuthUser> {
  const output = await confirmSignIn({ challengeResponse: password });
  if (!output.isSignedIn) {
    throw new Error("Cognito did not finish the new-password step.");
  }
  const user = await currentUser();
  if (!user) throw new Error("Signed in, but the session has no ID token.");
  return user;
}

/** Đặt mật khẩu mới bằng mã trong email (sau AdminResetUserPassword). */
export async function cognitoConfirmReset(email: string, code: string, newPassword: string): Promise<void> {
  await confirmResetPassword({ username: email.trim(), confirmationCode: code.trim(), newPassword });
}

export async function cognitoSignOut(): Promise<void> {
  await signOut();
}

export function authErrorMessage(error: unknown): string {
  const name = errorName(error);
  if (name === "NotAuthorizedException" || name === "UserNotFoundException") {
    return "Email hoặc mật khẩu không đúng.";
  }
  if (name === "InvalidPasswordException" || name === "InvalidParameterException") {
    return "Mật khẩu mới cần tối thiểu 12 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.";
  }
  if (name === "PasswordResetRequiredException" || name === "PasswordResetException") {
    return "Tài khoản cần đặt mật khẩu mới trước khi đăng nhập.";
  }
  if (name === "TooManyRequestsException" || name === "LimitExceededException") {
    return "Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.";
  }
  if (name === "UserNotConfirmedException") {
    return "Tài khoản chưa được xác nhận.";
  }
  if (name === "ResourceNotFoundException") {
    return "Không tìm thấy user pool hoặc app client. Kiểm tra lại cấu hình Cognito.";
  }
  return "Không thể đăng nhập. Vui lòng thử lại.";
}

export function resetErrorMessage(error: unknown): string {
  const name = errorName(error);
  if (name === "CodeMismatchException" || name === "UserNotFoundException") {
    return "Mã xác nhận không đúng. Kiểm tra lại email và mã.";
  }
  if (name === "ExpiredCodeException") {
    return "Mã xác nhận đã hết hạn. Liên hệ quản trị viên để được gửi mã mới.";
  }
  if (name === "InvalidPasswordException") {
    return "Mật khẩu mới cần tối thiểu 12 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.";
  }
  if (name === "InvalidParameterException") {
    return "Mã xác nhận hoặc mật khẩu mới không hợp lệ.";
  }
  if (name === "NotAuthorizedException") {
    return "Không thể đặt lại mật khẩu cho tài khoản này. Liên hệ quản trị viên.";
  }
  if (name === "TooManyRequestsException" || name === "TooManyFailedAttemptsException" || name === "LimitExceededException") {
    return "Bạn đã thử quá nhiều lần. Vui lòng đợi rồi thử lại.";
  }
  return "Không thể đặt lại mật khẩu. Vui lòng thử lại.";
}

async function stepFromSignIn(isSignedIn: boolean, signInStep: string): Promise<SignInStep> {
  if (signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED") {
    return { step: "new-password" };
  }
  if (signInStep === "RESET_PASSWORD") {
    return { step: "reset-password" };
  }
  if (isSignedIn || signInStep === "DONE") {
    const user = await currentUser();
    if (!user) throw new Error("Signed in, but the session has no ID token.");
    return { step: "done", user };
  }
  throw new Error(`Unsupported Cognito sign-in step: ${signInStep}`);
}

async function userFromToken(payload: Record<string, unknown>): Promise<AuthUser> {
  const groups = orderedGroups(claimGroups(payload["cognito:groups"]));
  let name = claimString(payload.name);
  let email = claimString(payload.email);
  let level = claimString(payload["custom:level"]);
  let userId = claimString(payload["custom:userId"]) || claimString(payload["custom:userid"]);

  if (!name || !email || !level || !userId) {
    const attributes = await fetchUserAttributes();
    name = name || attributes.name || "";
    email = email || attributes.email || "";
    level = level || attributes["custom:level"] || "";
    userId = userId || attributes["custom:userId"] || attributes["custom:userid"] || "";
  }

  const displayName = name || email || "Người dùng";
  const username =
    claimString(payload["cognito:username"]) ||
    claimString(payload.preferred_username) ||
    (email.includes("@") ? email.split("@")[0]! : email);
  return {
    email,
    username,
    userId: userId.trim() || null,
    name: displayName,
    initials: initialsFrom(displayName),
    groups,
    role: groups[0] ?? "USER",
    level,
  };
}

function claimString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function claimGroups(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string" && value.length > 0) return [value];
  return [];
}

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : parts[0]?.[1] ?? "";
  return `${first}${last}`.toLocaleUpperCase("vi");
}

function errorName(error: unknown): string {
  if (typeof error === "object" && error !== null && "name" in error) return String(error.name);
  return "";
}
