const assert = require("node:assert/strict");
const { afterEach, beforeEach, describe, test } = require("node:test");

process.env.USER_POOL_ID = process.env.USER_POOL_ID || "pool-test";

const cognito = require("../src/services/cognito");
const { handler } = require("../src/index");

const SELF = "person@inla.vn";
const OTHER = "other@inla.vn";
const NON_ADMIN_ROLES = ["SALES", "QA", "DIRECTOR", "EXECUTOR", "R&D", "ACCOUNTING"];

const original = {
  getUser: cognito.getUser,
  listUsers: cognito.listUsers,
  updateUser: cognito.updateUser,
};

const calls = {
  getUser: [],
  listUsers: 0,
  updateUser: 0,
};

function userNotFound() {
  const error = new Error("User does not exist.");
  error.name = "UserNotFoundException";
  return error;
}

function stubGetUser(impl) {
  cognito.getUser = async (username) => {
    calls.getUser.push(username);
    if (impl) return impl(username);
    return { username };
  };
}

beforeEach(() => {
  calls.getUser = [];
  calls.listUsers = 0;
  calls.updateUser = 0;
  process.env.USER_POOL_ID = "pool-test";
  stubGetUser();
  cognito.listUsers = async () => {
    calls.listUsers += 1;
    return [];
  };
  cognito.updateUser = async () => {
    calls.updateUser += 1;
    return { username: SELF };
  };
});

afterEach(() => {
  cognito.getUser = original.getUser;
  cognito.listUsers = original.listUsers;
  cognito.updateUser = original.updateUser;
});

function event(routeKey, { username, claims } = {}) {
  const request = { routeKey };
  if (routeKey.includes("{username}")) {
    request.pathParameters = {};
    if (username !== undefined) request.pathParameters.username = username;
  }
  if (claims) request.requestContext = { authorizer: { jwt: { claims } } };
  return request;
}

async function invoke(request) {
  const response = await handler(request);
  return { status: response.statusCode, body: JSON.parse(response.body) };
}

function identityClaims(groups, identity) {
  return { "cognito:groups": groups, ...identity };
}

describe("GET /users/{username}", () => {
  test("missing claims returns 401 and does not call Cognito", async () => {
    const response = await invoke(event("GET /users/{username}", { username: SELF }));
    assert.equal(response.status, 401);
    assert.deepEqual(response.body, {
      error: { code: "UNAUTHORIZED", message: "A valid Cognito access token is required." },
    });
    assert.deepEqual(calls.getUser, []);
  });

  test("a caller with no groups reads their own username", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: SELF,
      claims: identityClaims([], { username: SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { user: { username: SELF } });
    assert.deepEqual(calls.getUser, [SELF]);
  });

  for (const role of NON_ADMIN_ROLES) {
    test(`${role} reads their own profile`, async () => {
      const response = await invoke(event("GET /users/{username}", {
        username: SELF,
        claims: identityClaims([role], { username: SELF }),
      }));
      assert.equal(response.status, 200);
      assert.deepEqual(calls.getUser, [SELF]);
    });

    test(`${role} reading another user returns 403 and does not call Cognito`, async () => {
      const response = await invoke(event("GET /users/{username}", {
        username: OTHER,
        claims: identityClaims([role], { username: SELF }),
      }));
      assert.equal(response.status, 403);
      assert.deepEqual(response.body, {
        error: { code: "FORBIDDEN", message: "You can only read your own profile." },
      });
      assert.deepEqual(calls.getUser, []);
    });
  }

  test("SALES reading a missing user still returns 403 and does not call Cognito", async () => {
    stubGetUser(() => {
      throw userNotFound();
    });
    const response = await invoke(event("GET /users/{username}", {
      username: OTHER,
      claims: identityClaims(["SALES"], { username: SELF }),
    }));
    assert.equal(response.status, 403);
    assert.equal(response.body.error.message, "You can only read your own profile.");
    assert.deepEqual(calls.getUser, []);
  });

  test("ADMIN reads another user", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: OTHER,
      claims: identityClaims(["ADMIN"], { username: "admin@inla.vn" }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { user: { username: OTHER } });
    assert.deepEqual(calls.getUser, [OTHER]);
  });

  test("a token that includes ADMIN and SALES reads another user", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: OTHER,
      claims: identityClaims(["ADMIN", "SALES"], { username: SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, [OTHER]);
  });

  test("ADMIN reading a missing user returns 404", async () => {
    stubGetUser(() => {
      throw userNotFound();
    });
    const response = await invoke(event("GET /users/{username}", {
      username: OTHER,
      claims: identityClaims(["ADMIN"], { username: "admin@inla.vn" }),
    }));
    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { error: { code: "NOT_FOUND", message: "User not found." } });
    assert.deepEqual(calls.getUser, [OTHER]);
  });

  test("reading a missing own profile returns 404", async () => {
    stubGetUser(() => {
      throw userNotFound();
    });
    const response = await invoke(event("GET /users/{username}", {
      username: SELF,
      claims: identityClaims(["QA"], { username: SELF }),
    }));
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, "NOT_FOUND");
    assert.deepEqual(calls.getUser, [SELF]);
  });

  test("cognito:username claim matches the path", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: SELF,
      claims: identityClaims(["QA"], { "cognito:username": SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, [SELF]);
  });

  test("email claim matches the path", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: SELF,
      claims: identityClaims(["DIRECTOR"], { email: SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, [SELF]);
  });

  test("self match ignores username case and Cognito receives the decoded path", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: "Person@inla.vn",
      claims: identityClaims(["QA"], { username: SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, ["Person@inla.vn"]);
  });

  test("URL-encoded email matches the caller and is decoded before Cognito", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: "person%40inla.vn",
      claims: identityClaims(["QA"], { username: SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, [SELF]);
  });

  test("string group QA can read self", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: SELF,
      claims: identityClaims("QA", { username: SELF }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, [SELF]);
  });

  test("string group ADMIN can read another user", async () => {
    const response = await invoke(event("GET /users/{username}", {
      username: OTHER,
      claims: identityClaims("ADMIN", { username: "admin@inla.vn" }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(calls.getUser, [OTHER]);
  });

  test("signed-in caller with no username returns 400", async () => {
    const response = await invoke(event("GET /users/{username}", {
      claims: identityClaims(["SALES"], { username: SELF }),
    }));
    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { error: { code: "VALIDATION_ERROR", message: "Invalid username." } });
    assert.deepEqual(calls.getUser, []);
  });

  test("missing claims and missing username returns 401", async () => {
    const response = await invoke(event("GET /users/{username}"));
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "UNAUTHORIZED");
    assert.deepEqual(calls.getUser, []);
  });

  test("missing USER_POOL_ID returns 500 and does not call Cognito", async () => {
    delete process.env.USER_POOL_ID;
    try {
      const response = await invoke(event("GET /users/{username}", {
        username: OTHER,
        claims: identityClaims(["ADMIN"], { username: "admin@inla.vn" }),
      }));
      assert.equal(response.status, 500);
      assert.deepEqual(response.body, {
        error: { code: "INTERNAL_ERROR", message: "USER_POOL_ID is not configured." },
      });
      assert.deepEqual(calls.getUser, []);
    } finally {
      process.env.USER_POOL_ID = "pool-test";
    }
  });
});

describe("route auth regressions", () => {
  test("QA cannot list users", async () => {
    const response = await invoke(event("GET /users", {
      claims: identityClaims(["QA"], { username: SELF }),
    }));
    assert.equal(response.status, 403);
    assert.equal(response.body.error.message, "Only ADMIN or SALES can list users.");
    assert.equal(calls.listUsers, 0);
  });

  test("list users without claims returns 401", async () => {
    const response = await invoke(event("GET /users"));
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "UNAUTHORIZED");
    assert.equal(calls.listUsers, 0);
  });

  for (const role of ["SALES", "ADMIN"]) {
    test(`${role} can list users`, async () => {
      const response = await invoke(event("GET /users", {
        claims: identityClaims([role], { username: SELF }),
      }));
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.users, []);
      assert.equal(calls.listUsers, 1);
    });
  }

  test("SALES cannot update their own user", async () => {
    const response = await invoke(event("PUT /users/{username}", {
      username: SELF,
      claims: identityClaims(["SALES"], { username: SELF }),
    }));
    assert.equal(response.status, 403);
    assert.deepEqual(response.body, {
      error: { code: "FORBIDDEN", message: "Only the ADMIN group can manage users." },
    });
    assert.equal(calls.updateUser, 0);
  });

  test("ADMIN cannot change their own role away from ADMIN", async () => {
    const request = event("PUT /users/{username}", {
      username: SELF,
      claims: identityClaims(["ADMIN"], { username: SELF }),
    });
    request.body = JSON.stringify({ role: "SALES" });
    const response = await invoke(request);
    assert.equal(response.status, 403);
    assert.equal(calls.updateUser, 0);
  });

  test("ADMIN can change another user's role", async () => {
    const request = event("PUT /users/{username}", {
      username: OTHER,
      claims: identityClaims(["ADMIN"], { username: SELF }),
    });
    request.body = JSON.stringify({ role: "SALES" });
    const response = await invoke(request);
    assert.equal(response.status, 200);
    assert.equal(calls.updateUser, 1);
  });
});
