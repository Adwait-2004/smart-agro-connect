const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { getJwtSecret } = require("../config");

const router = express.Router();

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
    const { name, phone, location, password, role = "consumer" } = req.body;

    if (!name || !phone || !location || !password) {
      return res.status(400).json({ message: "All required fields must be provided" });
    }

    // Public sign-up may only create consumer or farmer accounts.
    // Admins are created via ADMIN_PHONE/ADMIN_PASSWORD or by an existing admin.
    if (!["consumer", "farmer"].includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const [existing] = await pool.query("SELECT id FROM users WHERE phone = ?", [phone]);
    if (existing.length > 0) {
      return res.status(409).json({ message: "Phone number is already registered" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      "INSERT INTO users (name, phone, location, password_hash, role) VALUES (?, ?, ?, ?, ?)",
      [name, phone, location, passwordHash, role]
    );

    const token = jwt.sign(
      { id: result.insertId, name, role, phone },
      getJwtSecret(),
      { expiresIn: "7d" }
    );

    return res.status(201).json({
      token,
      user: { id: result.insertId, name, phone, location, role }
    });
  } catch (error) {
    return res.status(500).json({ message: "Registration failed", error: error.message });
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
    const { phone, password, role } = req.body;

    if (!phone || !password) {
      return res.status(400).json({ message: "Phone and password are required" });
    }

    const [rows] = await pool.query("SELECT * FROM users WHERE phone = ?", [phone]);
    if (rows.length === 0) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const user = rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    if (role && user.role !== role) {
      return res.status(403).json({ message: "This account does not match selected role" });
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
