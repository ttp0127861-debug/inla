const {
  CognitoIdentityProviderClient,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
} = require("@aws-sdk/client-cognito-identity-provider");

let client = null;
function getClient() {
  if (!client) {
    client = new CognitoIdentityProviderClient({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "ap-southeast-1",
    });
  }
  return client;
}

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

/**
 * Throws ValidationError (400) unless the user exists, is enabled and is in group SALES.
 * Other Cognito errors propagate (500).
 */
async function assertActiveSalesUser(email, cognito = getClient()) {
  const userPoolId = process.env.USER_POOL_ID;
  if (!userPoolId) {
    throw new Error("USER_POOL_ID is not configured.");
  }
  let user;
  try {
    user = await cognito.send(new AdminGetUserCommand({ UserPoolId: userPoolId, Username: email }));
  } catch (error) {
    if (error?.name === "UserNotFoundException") {
      throw validationError("salesUsername must be an existing SALES account.");
    }
    throw error;
  }
  if (user.Enabled !== true) {
    throw validationError("salesUsername account is disabled.");
  }
  const groups = [];
  let nextToken;
  do {
    const res = await cognito.send(
      new AdminListGroupsForUserCommand({ UserPoolId: userPoolId, Username: email, NextToken: nextToken })
    );
    for (const g of res.Groups || []) groups.push(g.GroupName);
    nextToken = res.NextToken;
  } while (nextToken);
  if (!groups.includes("SALES")) {
    throw validationError("salesUsername must be an existing SALES account.");
  }
}

module.exports = { assertActiveSalesUser };
