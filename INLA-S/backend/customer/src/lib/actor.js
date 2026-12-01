const { getPrincipal } = require("../middleware/auth");

function createdByFromEvent(event) {
  const { username } = getPrincipal(event);
  if (!username || !String(username).trim()) return null;
  const text = String(username).trim();
  return text.length > 256 ? text.slice(0, 256) : text;
}

module.exports = { createdByFromEvent };