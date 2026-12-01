import { getUser, type ApiUser } from "../api/users";
import { currentUser, type AuthUser } from "./cognito";

export function mergeApiUser(base: AuthUser, api: ApiUser): AuthUser {
  const role = api.role || base.role;
  return {
    ...base,
    username: api.username || base.username,
    email: api.email || base.email,
    name: api.name || base.name,
    initials: base.initials,
    level: api.level || base.level,
    role,
    groups: base.groups,
    userId: api.userId ?? base.userId ?? null,
    phoneNumber: api.phoneNumber?.trim() ?? "",
  };
}

export async function hydrateAuthUser(base: AuthUser): Promise<AuthUser> {
  try {
    const { user } = await getUser(base.username, { redirectOnForbidden: false });
    return mergeApiUser(base, user);
  } catch {
    return base;
  }
}

let establishInflight: Promise<AuthUser | null> | null = null;

/** Cognito session + một lần Users API theo `username` (không gọi lại từng màn). */
export async function establishSession(): Promise<AuthUser | null> {
  if (establishInflight) return establishInflight;
  establishInflight = (async () => {
    const base = await currentUser();
    if (!base) return null;
    return hydrateAuthUser(base);
  })();
  try {
    return await establishInflight;
  } finally {
    establishInflight = null;
  }
}