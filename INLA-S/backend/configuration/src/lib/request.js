function readBody(event) {
  if (!event.body) return {};
  const text = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      const error = new Error("Invalid body.");
      error.name = "ValidationError";
      throw error;
    }
    return parsed;
  } catch (error) {
    if (error.name === "ValidationError") throw error;
    const invalid = new Error("Invalid JSON body.");
    invalid.name = "ValidationError";
    throw invalid;
  }
}

module.exports = { readBody };
