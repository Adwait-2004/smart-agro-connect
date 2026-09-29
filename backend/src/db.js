const mysql = require("mysql2/promise");
require("dotenv").config();

const env = process.env;

// Priority: explicit DB_* variables -> Railway's MYSQL* variables -> local defaults.
// (Railway's MYSQL_URL is also supported.)
function fromUrl(url) {
  try {
    const u = new URL(url);
    return {
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.replace(/^\//, "")
    };
  } catch (_e) {
    return {};
  }
}

const urlCfg = env.MYSQL_URL ? fromUrl(env.MYSQL_URL) : {};

const pool = mysql.createPool({
  host: env.DB_HOST || env.MYSQLHOST || urlCfg.host || "localhost",
  port: Number(env.DB_PORT || env.MYSQLPORT || urlCfg.port || 3306),
  user: env.DB_USER || env.MYSQLUSER || urlCfg.user || "root",
  password: env.DB_PASSWORD || env.MYSQLPASSWORD || urlCfg.password || "",
  database: env.DB_NAME || env.MYSQLDATABASE || urlCfg.database || "smart_agro_connect",
  waitForConnections: true,
  connectionLimit: 10,
  charset: "utf8mb4"
});

module.exports = pool;
