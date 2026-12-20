const {
  CognitoIdentityProviderClient,
  ListUsersCommand,
  AdminGetUserCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminUpdateUserAttributesCommand,
  AdminDisableUserCommand,
  AdminUserGlobalSignOutCommand,
  AdminEnableUserCommand,
  AdminResetUserPasswordCommand,
  AdminAddUserToGroupCommand,
  AdminRemoveUserFromGroupCommand,
  AdminListGroupsForUserCommand,
  ListGroupsCommand,
  ListUsersInGroupCommand,
} = require("@aws-sdk/client-cognito-identity-provider");
const { ROLES } = require("./validation");

const USER_POOL_ID = process.env.USER_POOL_ID;
const client = new CognitoIdentityProviderClient({});

function attributesOf(user) {
  const source = user.Attributes || user.UserAttributes || [];
  return Object.fromEntries(source.map((attribute) => [attribute.Name, attribute.Value]));
}

const DEFAULT_USER_ID = 999;
const MAX_USER_ID = 999;

function parseStoredUserId(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return null;
  }
  const parsed = Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function userIdFrom(attributes) {
  const parsed = parseStoredUserId(attributes["custom:userid"]);
  return parsed === null ? DEFAULT_USER_ID : parsed;
}

function userIdForMax(attributes) {
  return parseStoredUserId(attributes["custom:userid"]) ?? 0;
}

async function maxUserIdInGroup(role) {
  let max = 0;
  let nextToken;
  do {
    const page = await client.send(new ListUsersInGroupCommand({
      UserPoolId: USER_POOL_ID,
      GroupName: role,
      NextToken: nextToken,
      Limit: 60,
    }));
    for (const user of page.Users || []) {
      max = Math.max(max, userIdForMax(attributesOf(user)));
    }
    nextToken = page.NextToken;
  } while (nextToken);
  return max;
}

async function nextUserIdForRole(role) {
  const next = (await maxUserIdInGroup(role)) + 1;
  if (next > MAX_USER_ID) {
    const error = new Error("User id limit reached for this role.");
    error.name = "ValidationError";
    throw error;
  }
  return next;
}

function formatUserIdForCognito(userId) {
  return String(userId).padStart(3, "0");
}

function present(user, groupNames) {
  const attributes = attributesOf(user);
  const roles = ROLES.filter((role) => groupNames.includes(role));
  return {
    username: user.Username,
    email: attributes.email || user.Username,
    name: attributes.name || "",
    phoneNumber: attributes.phone_number || "",
    level: attributes["custom:level"] || "",
    userId: userIdFrom(attributes),
    role: roles[0] || null,
    roles,
    enabled: Boolean(user.Enabled),
    status: user.UserStatus,
  };
}

async function groupNamesFor(username) {
  const groups = [];
  let nextToken;
  do {
    const page = await client.send(new AdminListGroupsForUserCommand({
      UserPoolId: USER_POOL_ID,
      Username: username,
      NextToken: nextToken,
      Limit: 60,
    }));
    groups.push(...(page.Groups || []).map((group) => group.GroupName));
    nextToken = page.NextToken;
  } while (nextToken);
  return groups;
}

async function groupsByUsername() {
  const map = new Map();
  await Promise.all(ROLES.map(async (role) => {
    let nextToken;
    do {
      const page = await client.send(new ListUsersInGroupCommand({
        UserPoolId: USER_POOL_ID,
        GroupName: role,
        NextToken: nextToken,
        Limit: 60,
      }));
      for (const user of page.Users || []) {
        const names = map.get(user.Username) || [];
        names.push(role);
        map.set(user.Username, names);
      }
      nextToken = page.NextToken;
    } while (nextToken);
  }));
  return map;
}

async function listUsers() {
  const users = [];
  let paginationToken;
  do {
    const page = await client.send(new ListUsersCommand({
      UserPoolId: USER_POOL_ID,
      PaginationToken: paginationToken,
      Limit: 60,
    }));
    users.push(...(page.Users || []));
    paginationToken = page.PaginationToken;
  } while (paginationToken && users.length < 1000);

  const groups = await groupsByUsername();
  return users.map((user) => present(user, groups.get(user.Username) || []));
}

async function getUser(username) {
  const user = await client.send(new AdminGetUserCommand({
    UserPoolId: USER_POOL_ID,
    Username: username,
  }));
  return present(user, await groupNamesFor(username));
}

async function activeExecutorCount(exceptUsername) {
  const excluded = (exceptUsername || "").toLowerCase();
  let count = 0;
  let nextToken;
  do {
    const page = await client.send(new ListUsersInGroupCommand({
      UserPoolId: USER_POOL_ID,
      GroupName: "EXECUTOR",
      NextToken: nextToken,
      Limit: 60,
    }));
    count += (page.Users || []).filter((user) => {
      return user.Enabled && user.Username.toLowerCase() !== excluded;
    }).length;
    nextToken = page.NextToken;
  } while (nextToken);
  return count;
}

async function assertExecutorAvailable(exceptUsername) {
  if (await activeExecutorCount(exceptUsername) > 0) {
    const error = new Error("Only one active EXECUTOR is allowed.");
    error.name = "ExecutorConflict";
    throw error;
  }
}

async function createUser(input) {
  if (input.role === "EXECUTOR") await assertExecutorAvailable();
  const userId = await nextUserIdForRole(input.role);
  await client.send(new AdminCreateUserCommand({
    UserPoolId: USER_POOL_ID,
    Username: input.email,
    DesiredDeliveryMediums: ["EMAIL"],
    UserAttributes: [
      { Name: "email", Value: input.email },
      { Name: "email_verified", Value: "true" },
      { Name: "name", Value: input.name },
      { Name: "phone_number", Value: input.phoneNumber },
      { Name: "custom:level", Value: input.level },
      { Name: "custom:userid", Value: formatUserIdForCognito(userId) },
    ],
  }));
  try {
    await client.send(new AdminAddUserToGroupCommand({
      UserPoolId: USER_POOL_ID,
      Username: input.email,
      GroupName: input.role,
    }));
  } catch (error) {
    await client.send(new AdminDeleteUserCommand({
      UserPoolId: USER_POOL_ID,
      Username: input.email,
    })).catch((rollbackError) => {
      console.error("Rollback delete failed", rollbackError.name, rollbackError.message);
    });
    throw error;
  }
  return getUser(input.email);
}

async function setSingleRole(username, role, enabled) {
  if (role === "EXECUTOR" && enabled) await assertExecutorAvailable(username);
  const current = await groupNamesFor(username);
  // Role trùng một nhóm user đang có: giữ nguyên các nhóm khác (quyền là hợp các nhóm).
  const removable = current.includes(role)
    ? []
    : current.filter((group) => ROLES.includes(group) && group !== role);
  // Thêm nhóm mới trước, gỡ nhóm cũ sau: lỗi giữa chừng không để user mất hết vai trò.
  if (!current.includes(role)) {
    await client.send(new AdminAddUserToGroupCommand({
      UserPoolId: USER_POOL_ID,
      Username: username,
      GroupName: role,
    }));
  }
  for (const group of removable) {
    try {
      await client.send(new AdminRemoveUserFromGroupCommand({
        UserPoolId: USER_POOL_ID,
        Username: username,
        GroupName: group,
      }));
    } catch (error) {
      console.error("Remove old role failed; user may temporarily hold multiple roles", username, group, error.name, error.message);
      throw error;
    }
  }
}

async function updateUser(username, input) {
  const current = await getUser(username);
  if (input.role) await setSingleRole(username, input.role, current.enabled);
  const attributes = [];
  if (input.name) attributes.push({ Name: "name", Value: input.name });
  if (input.phoneNumber) attributes.push({ Name: "phone_number", Value: input.phoneNumber });
  if (input.level) attributes.push({ Name: "custom:level", Value: input.level });
  if (attributes.length > 0) {
    await client.send(new AdminUpdateUserAttributesCommand({
      UserPoolId: USER_POOL_ID,
      Username: username,
      UserAttributes: attributes,
    }));
  }
  return getUser(username);
}

async function setEnabled(username, enabled) {
  const current = await getUser(username);
  const groups = await groupNamesFor(username);
  if (enabled && !current.enabled && groups.includes("EXECUTOR")) {
    await assertExecutorAvailable(username);
  }
  const command = enabled
    ? new AdminEnableUserCommand({ UserPoolId: USER_POOL_ID, Username: username })
    : new AdminDisableUserCommand({ UserPoolId: USER_POOL_ID, Username: username });
  if (current.enabled !== enabled) {
    await client.send(command);
    if (!enabled) {
      try {
        await client.send(new AdminUserGlobalSignOutCommand({ UserPoolId: USER_POOL_ID, Username: username }));
      } catch (error) {
        console.error("AdminUserGlobalSignOut failed", { username, error: error.name, message: error.message });
      }
    }
  }
  return getUser(username);
}

async function resetPassword(username) {
  await getUser(username);
  await client.send(new AdminResetUserPasswordCommand({
    UserPoolId: USER_POOL_ID,
    Username: username,
  }));
}

async function listRoles() {
  const groups = [];
  let nextToken;
  do {
    const page = await client.send(new ListGroupsCommand({
      UserPoolId: USER_POOL_ID,
      NextToken: nextToken,
      Limit: 60,
    }));
    groups.push(...(page.Groups || []));
    nextToken = page.NextToken;
  } while (nextToken);
  return ROLES.flatMap((name) => {
    const group = groups.find((item) => item.GroupName === name);
    if (!group) return [];
    return [{ name: group.GroupName, description: group.Description || "", precedence: group.Precedence }];
  });
}

module.exports = {
  listUsers,
  getUser,
  createUser,
  updateUser,
  setEnabled,
  resetPassword,
  listRoles,
};
