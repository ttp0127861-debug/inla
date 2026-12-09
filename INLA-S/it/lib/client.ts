import { loadAccounts, type Role } from "./accounts.ts";

/*
 * Client API của IT: gọi thẳng API Gateway từ Node bằng access token Cognito, không mở trình duyệt.
 * Đăng nhập bằng Cognito `InitiateAuth` (USER_PASSWORD_AUTH; app client `frontend` bật flow này, không có client secret).
 */

export const API_URL = (process.env.IT_API_URL || "https://0awsflv60a.execute-api.ap-southeast-1.amazonaws.com").replace(/\/$/, "");
export const ATTACHMENTS_BUCKET = process.env.IT_ATTACHMENTS_BUCKET || "inla-s-dev-quotation-attachments";
const COGNITO_REGION = process.env.IT_COGNITO_REGION || "ap-southeast-1";

/** Access token sống 60 phút; phiên cũ hơn 40 phút thì đăng nhập lại. */
const SESSION_MAX_AGE_MS = 40 * 60_000;

/** Phiên API của một role (một access token). Truyền vào mọi helper gọi API. */
export type Session = {
  readonly role: Role;
  /** Access token còn hạn (tự đăng nhập lại khi phiên quá 40 phút, trừ phiên `freshSession`). */
  token(): Promise<string>;
};

export type ApiResult = { status: number; json: unknown };

function clientId(): string {
  const id = (process.env.IT_COGNITO_CLIENT_ID || "").trim();
  if (!id) throw new Error("Thiếu biến IT_COGNITO_CLIENT_ID (client id của Cognito app client frontend, lấy từ output terraform).");
  return id;
}

/** Đăng nhập Cognito bằng email + mật khẩu của `role`; trả access token. */
export async function loginToken(role: Role): Promise<string> {
  const account = loadAccounts()[role];
  if (!account) throw new Error(`Thiếu tài khoản ${role} trong file tài khoản.`);
  const res = await fetch(`https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": "AWSCognitoIdentityProviderService.InitiateAuth",
    },
    body: JSON.stringify({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: clientId(),
      AuthParameters: { USERNAME: account.email, PASSWORD: account.password },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => null)) as {
    AuthenticationResult?: { AccessToken?: string };
    ChallengeName?: string;
    __type?: string;
    message?: string;
  } | null;
  const token = json?.AuthenticationResult?.AccessToken;
  if (!res.ok || !token) {
    const why = json?.ChallengeName ? `cần challenge ${json.ChallengeName}` : `${res.status} ${json?.__type ?? ""} ${json?.message ?? ""}`;
    throw new Error(`Đăng nhập Cognito ${account.email} không thành công: ${why}`);
  }
  return token;
}

const sessions = new Map<Role, { token: Promise<string>; at: number }>();

/** Phiên API dùng lại của `role` trong cả worker (đăng nhập một lần, làm mới sau 40 phút). */
export function session(role: Role): Session {
  return {
    role,
    token() {
      const cached = sessions.get(role);
      if (cached && Date.now() - cached.at < SESSION_MAX_AGE_MS) return cached.token;
      const token = loginToken(role);
      token.catch(() => sessions.delete(role));
      sessions.set(role, { token, at: Date.now() });
      return token;
    },
  };
}

/** Chạy `fn` với phiên API của một role. */
export async function asRole<T>(role: Role, fn: (api: Session) => Promise<T>): Promise<T> {
  return fn(session(role));
}

/** Chạy `fn` lần lượt với phiên API của từng role. */
export async function eachRole(roles: readonly Role[], fn: (api: Session, role: Role) => Promise<void>): Promise<void> {
  for (const role of roles) await fn(session(role), role);
}

/**
 * Phiên đăng nhập mới (token riêng, không dùng lại). Dùng cho case thu hồi / đăng xuất phiên, để không đụng phiên dùng
 * chung của các case khác.
 */
export async function freshSession(role: Role): Promise<Session> {
  const token = loginToken(role);
  await token;
  return { role, token: () => token };
}

function parse(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

async function callOnce(api: Session, method: string, path: string, body?: unknown): Promise<ApiResult> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${await api.token()}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, json: parse(await res.text()) };
}

/**
 * 503/429 do API Gateway trả (body chỉ có `message`, ví dụ `{"message":"Service Unavailable"}`): Lambda chưa chạy
 * (bị giới hạn đồng thời khi dựng nhiều báo giá song song), gửi lại an toàn. Lỗi do handler trả có `error.code`
 * nên không bị gửi lại.
 */
function isGatewayBusy(res: ApiResult): boolean {
  if (res.status !== 503 && res.status !== 429) return false;
  const json = res.json as { message?: unknown; error?: unknown } | null;
  return !!json && typeof json === "object" && "message" in json && !("error" in json);
}

/** Gọi API bằng access token của phiên, trả status + JSON. 503/429 của API Gateway được gửi lại tối đa 4 lần. */
export async function apiCall(api: Session, method: string, path: string, body?: unknown): Promise<ApiResult> {
  let res = await callOnce(api, method, path, body);
  for (let attempt = 1; attempt <= 4 && isGatewayBusy(res); attempt += 1) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    res = await callOnce(api, method, path, body);
  }
  return res;
}

/** Gọi API với header Authorization tùy ý (token hỏng, token đã thu hồi…); không gửi lại. */
export async function apiCallWithToken(token: string, method: string, path: string, body?: unknown): Promise<ApiResult> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, json: parse(await res.text()) };
}

/** Gọi API không kèm token (kiểm API Gateway trả 401); trả status. */
export async function apiNoAuth(method: string, path: string, body?: unknown): Promise<number> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  return res.status;
}

/** Status khi GET thẳng một URL (presign GET của S3: 200 = object còn; 403/404 = không còn). */
export async function urlStatus(url: string): Promise<number> {
  return (await fetch(url, { signal: AbortSignal.timeout(60_000) })).status;
}

/** PUT bytes lên URL presign của S3 (như frontend); trả status. */
export async function putToUrl(url: string, bytes: Uint8Array, contentType: string): Promise<number> {
  const res = await fetch(url, { method: "PUT", headers: { "content-type": contentType }, body: new Uint8Array(bytes), signal: AbortSignal.timeout(120_000) });
  return res.status;
}
