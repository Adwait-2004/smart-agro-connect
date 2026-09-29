#!/usr/bin/env node
"use strict";
// Local-dev helper: creates the schema if needed and upserts the admin user
// from ADMIN_PHONE / ADMIN_PASSWORD in backend/.env.
// Unlike the automatic startup seed, this also works when an admin already exists
// (it resets that phone number's password and makes sure its role is admin).
//   npm run seed:admin
const path = require("path");
require(path.join(__dirname, "..", "backend", "node_modules", "dotenv")).config({
  path: path.join(__dirname, "..", "backend", ".env")
});

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to run seed-admin in production. Use ADMIN_PHONE/ADMIN_PASSWORD on first start instead.");
  process.exit(1);
}

const bcrypt = require(path.join(__dirname, "..", "backend", "node_modules", "bcryptjs"));
const pool = require("../backend/src/db");
const { initDb } = require("../backend/src/initDb");

async function main() {
  const phone = process.env.ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password) throw new Error("Set ADMIN_PHONE and ADMIN_PASSWORD in backend/.env");

  await initDb({ retries: 1 });
  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO users (name, phone, location, password_hash, role)
     VALUES (?, ?, 'System', ?, 'admin')
     ON DUPLICATE KEY UPDATE role = 'admin', password_hash = VALUES(password_hash)`,
    [process.env.ADMIN_NAME || "Admin User", phone, hash]
  );
  console.log(`Admin ready. Log in on the Admin tab with phone ${phone}.`);
}

main()
  .catch((e) => {
    console.error("seed-admin failed:", e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
