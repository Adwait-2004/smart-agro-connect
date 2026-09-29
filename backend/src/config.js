require("dotenv").config();

const isProduction = process.env.NODE_ENV === "production";

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (isProduction) {
    // Refuse to run with a guessable secret on a public server.
    throw new Error("JWT_SECRET must be set (16+ characters) when NODE_ENV=production");
  }
  return "dev_secret";
}

module.exports = { isProduction, getJwtSecret };
