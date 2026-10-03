const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { getJwtSecret } = require("../config");

const router = express.Router();

// Strip spaces/dashes and a +91 / leading 0 so "98765 43210" == "9876543210".
function normalizePhone(value) {
  let v = String(value || "").replace(/[\s-]/g, "");
  if (/^\+91\d{10}$/.test(v)) v = v.slice(3);
  else if (/^0\d{10}$/.test(v)) v = v.slice(1);
  return v;
}

async function currentUserHandler(req, res) {
  try {
    const [rows] = await pool.query(
      "SELECT id, name, phone, location, role FROM users WHERE id = ? LIMIT 1",
      [req.user.id]
    );
    if (!rows.length) {
      return res.status(401).json({ message: "User not found" });
    }
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: "Failed to load user", error: error.message });
  }
}

router.post("/register", async (req, res) => {
  try {
    const { location, password, role = "consumer" } = req.body;
    const name = String(req.body.name || "").trim();
    const phone = normalizePhone(req.body.phone);

    if (!name || !phone || !String(location || "").trim() || !password) {
      return res.status(400).json({ message: "Please fill in your name, phone number, location and password." });
    }
    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ message: "Name must be between 2 and 80 characters." });
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ message: "Enter a valid 10-digit Indian mobile number (starts with 6, 7, 8 or 9)." });
    }
    if (String(location).trim().length < 3 || String(location).trim().length > 150) {
      return res.status(400).json({ message: "Location must be between 3 and 150 characters." });
    }
    {
      const missing = [];
      const pw = String(password);
      if (pw.length < 8) missing.push("8 or more characters");
      if (!/[A-Z]/.test(pw)) missing.push("an uppercase letter");
      if (!/[0-9]/.test(pw)) missing.push("a number");
      if (missing.length) {
        return res.status(400).json({ message: "Password still needs: " + missing.join(", ") + "." });
      }
      if (pw.length > 72) {
        return res.status(400).json({ message: "Password is too long (maximum 72 characters)." });
      }
    }

    // Public sign-up may only create consumer or farmer accounts.
    // Admins are created via ADMIN_PHONE/ADMIN_PASSWORD or by an existing admin.
    if (!["consumer", "farmer"].includes(role)) {
      return res.status(400).json({ message: "Please choose Consumer or Farmer." });
    }

    const [existing] = await pool.query("SELECT id FROM users WHERE phone = ?", [phone]);
    if (existing.length > 0) {
      return res.status(409).json({ message: "This phone number is already registered. Please log in instead." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      "INSERT INTO users (name, phone, location, password_hash, role) VALUES (?, ?, ?, ?, ?)",
      [name, phone, String(location).trim(), passwordHash, role]
    );

    const token = jwt.sign(
      { id: result.insertId, name, role, phone },
      getJwtSecret(),
      { expiresIn: "7d" }
    );

    return res.status(201).json({
      token,
      user: { id: result.insertId, name, phone, location: String(location).trim(), role }
    });
  } catch (error) {
    console.error("[register]", error.message);
    return res.status(500).json({ message: "Registration failed. Please try again." });
  }
});

// GET /api/auth/user (when router is mounted at /api/auth)
router.get("/user", requireAuth, currentUserHandler);

// JWT logout is client-side; endpoint confirms the token was valid
router.post("/logout", requireAuth, (_req, res) => {
  return res.json({ ok: true });
});

router.post("/login", async (req, res) => {
  try {
    const { password, role } = req.body;
    const phone = normalizePhone(req.body.phone);

    if (!phone || !password) {
      return res.status(400).json({ message: "Please enter your phone number and password." });
    }

    // Also match older accounts that were saved with spaces or dashes in the number.
    const [rows] = await pool.query(
      "SELECT * FROM users WHERE phone = ? OR REPLACE(REPLACE(phone, ' ', ''), '-', '') = ? LIMIT 1",
      [phone, phone]
    );
    if (rows.length === 0) {
      return res.status(401).json({ message: "Incorrect phone number or password." });
    }

    const user = rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: "Incorrect phone number or password." });
    }

    if (role && user.role !== role) {
      const labels = { consumer: "Consumer", farmer: "Farmer", admin: "Admin" };
      return res.status(403).json({
        message: `This account is registered as ${labels[user.role] || user.role}. Select the "${labels[user.role] || user.role}" option and try again.`
      });
    }

    const token = jwt.sign(
      { id: user.id, name: user.name, role: user.role, phone: user.phone },
      getJwtSecret(),
      { expiresIn: "7d" }
    );

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        location: user.location,
        role: user.role
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Login failed", error: error.message });
  }
});

router.currentUserHandler = currentUserHandler;
module.exports = router;
