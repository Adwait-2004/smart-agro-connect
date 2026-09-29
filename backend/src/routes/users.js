const express = require("express");
const pool = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

// GET /users — admin: list all users
router.get("/", requireAuth, requireRole(["admin"]), async (_req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, name, phone, location, role, created_at FROM users ORDER BY created_at DESC"
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch users", error: error.message });
  }
});

router.patch("/:id", requireAuth, requireRole(["admin"]), async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const { name, location, role } = req.body;
    if (!userId) {
      return res.status(400).json({ message: "Invalid user id" });
    }

    const allowedRoles = ["consumer", "farmer", "admin"];
    if (role && !allowedRoles.includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const [result] = await pool.query(
      `UPDATE users
       SET name = COALESCE(?, name),
           location = COALESCE(?, location),
           role = COALESCE(?, role)
       WHERE id = ?`,
      [name || null, location || null, role || null, userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const [rows] = await pool.query(
      "SELECT id, name, phone, location, role, created_at FROM users WHERE id = ?",
      [userId]
    );
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: "Failed to update user", error: error.message });
  }
});

router.delete("/:id", requireAuth, requireRole(["admin"]), async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (!userId) {
      return res.status(400).json({ message: "Invalid user id" });
    }
    if (Number(req.user.id) === userId) {
      return res.status(400).json({ message: "Admin cannot delete own account" });
    }

    const [result] = await pool.query("DELETE FROM users WHERE id = ?", [userId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }
    return res.json({ message: "User deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete user", error: error.message });
  }
});

module.exports = router;
