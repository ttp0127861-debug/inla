import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "./cognito";
import { hydrateAuthUser } from "./sessionUser";

const getUser = vi.hoisted(() => vi.fn());

vi.mock("../api/users", () => ({
  getUser: (username: string, init?: { redirectOnForbidden?: boolean }) => getUser(username, init),
}));

const rndUser: AuthUser = {
  email: "rnd@example.com",
  username: "rnd-user",
  name: "R&D",
  initials: "RD",
  groups: ["R&D"],
  role: "R&D",
  level: "staff",
};

describe("hydrateAuthUser", () => {
  it("keeps the signed-in user when GET /users is forbidden and does not redirect", async () => {
    getUser.mockRejectedValue(Object.assign(new Error("Forbidden."), { status: 403 }));

    await expect(hydrateAuthUser(rndUser)).resolves.toBe(rndUser);
    expect(getUser).toHaveBeenCalledWith("rnd-user", { redirectOnForbidden: false });
  });
});
