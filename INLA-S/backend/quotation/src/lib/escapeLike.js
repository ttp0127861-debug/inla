// Escape LIKE wildcards (\, %, _) so user input matches literally (pair with ESCAPE '\').
const escapeLike = (s) => String(s).replace(/[\\%_]/g, "\\$&");

module.exports = { escapeLike };
