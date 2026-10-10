// Idempotent schema setup. Safe to run on every start: it only creates what is
// missing and NEVER deletes data (unlike backend/database.sql, which is a
// local "reset and reseed" script).
const bcrypt = require("bcryptjs");
const pool = require("./db");
const { isProduction } = require("./config");
const { ensureTrackingTable } = require("./tracking");

const TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    phone VARCHAR(20) NOT NULL UNIQUE,
    location VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('consumer', 'farmer', 'admin') NOT NULL DEFAULT 'consumer',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) CHARACTER SET utf8mb4`,
  `CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    seller_id INT NOT NULL,
    name VARCHAR(120) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'other',
    price DECIMAL(10,2) NOT NULL,
    qty INT NOT NULL,
    unit VARCHAR(20) NOT NULL DEFAULT 'kg',
    emoji VARCHAR(8) DEFAULT '🌾',
    image LONGTEXT NULL,
    description TEXT,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (seller_id) REFERENCES users(id)
  ) CHARACTER SET utf8mb4`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_code VARCHAR(20) NOT NULL UNIQUE,
    user_id INT NOT NULL,
    customer_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    address TEXT NOT NULL,
    pincode VARCHAR(10) NOT NULL,
    payment_method VARCHAR(30) NOT NULL,
    subtotal DECIMAL(10,2) NOT NULL,
    delivery_charge DECIMAL(10,2) NOT NULL,
    total DECIMAL(10,2) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  ) CHARACTER SET utf8mb4`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    product_id INT NULL,
    product_name VARCHAR(120) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    qty INT NOT NULL,
    unit VARCHAR(20) NOT NULL DEFAULT 'kg',
    emoji VARCHAR(8) DEFAULT '🌾',
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`,
  `CREATE TABLE IF NOT EXISTS promo_codes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL UNIQUE,
    discount_percent INT NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) CHARACTER SET utf8mb4`,
  // Mock payment gateway attempts (no card numbers/CVV are ever stored).
  `CREATE TABLE IF NOT EXISTS payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    reference VARCHAR(30) NOT NULL UNIQUE,
    method VARCHAR(30) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    status VARCHAR(16) NOT NULL,
    detail VARCHAR(80) NULL,
    failure_reason VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_payments_order (order_id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`
];

// Columns added after the first version of the schema.
const LATE_COLUMNS = [
  { table: "products", column: "image", ddl: "ALTER TABLE products ADD COLUMN image LONGTEXT NULL" },
  {
    table: "orders",
    column: "status",
    ddl: "ALTER TABLE orders ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'pending'"
  },
  {
    // cod | pending (waiting for online payment) | paid | failed
    table: "orders",
    column: "payment_status",
    ddl: "ALTER TABLE orders ADD COLUMN payment_status VARCHAR(16) NOT NULL DEFAULT 'cod'"
  }
];

async function ensureColumns() {
  for (const { table, column, ddl } of LATE_COLUMNS) {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS n FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, column]
    );
    if (Number(rows[0].n) === 0) await pool.query(ddl);
  }
}

// Creates the first admin from ADMIN_PHONE / ADMIN_PASSWORD, only when no admin exists.
async function ensureAdmin() {
  const [rows] = await pool.query("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'");
  if (Number(rows[0].n) > 0) return;

  const phone = process.env.ADMIN_PHONE;
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password) {
    console.warn(
      "[init] No admin account exists. Set ADMIN_PHONE and ADMIN_PASSWORD and redeploy to create one."
    );
    return;
  }
  if (password.length < 8) {
    console.warn("[init] ADMIN_PASSWORD must be at least 8 characters; admin not created.");
    return;
  }

  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO users (name, phone, location, password_hash, role)
     VALUES (?, ?, 'System', ?, 'admin')
     ON DUPLICATE KEY UPDATE role = 'admin', password_hash = VALUES(password_hash)`,
    [process.env.ADMIN_NAME || "Admin User", phone, hash]
  );
  console.log("[init] Admin account created for the phone number in ADMIN_PHONE.");
}

async function initDb({ retries = 10, delayMs = 3000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      for (const sql of TABLES) await pool.query(sql);
      await ensureColumns();
      await ensureTrackingTable();
      await ensureAdmin();
      console.log("[init] Database schema is ready.");
      return;
    } catch (error) {
      console.error(`[init] Database not ready (attempt ${attempt}/${retries}): ${error.message}`);
      if (attempt === retries) {
        if (isProduction) throw error;
        console.warn("[init] Continuing without DB init (development mode).");
        return;
      }
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

module.exports = { initDb };
