const express = require("express");
const pool = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

let promoTableReady = false;

async function ensurePromoTable() {
  if (promoTableReady) return;
  await pool.query(
    `CREATE TABLE IF NOT EXISTS promo_codes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(40) NOT NULL UNIQUE,
      discount_percent INT NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`
  );
  promoTableReady = true;
}

router.get("/", async (_req, res) => {
  try {
    await ensurePromoTable();
    const [rows] = await pool.query(
      `SELECT code, discount_percent AS discountPercent
       FROM promo_codes
       WHERE is_active = 1
       ORDER BY created_at DESC`
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch promo codes", error: error.message });
  }
});

router.get("/validate", async (req, res) => {
  try {
    await ensurePromoTable();
    const code = String(req.query.code || "").trim().toUpperCase();
    if (!code) return res.status(400).json({ message: "Promo code is required" });
    const [rows] = await pool.query(
      `SELECT code, discount_percent AS discountPercent
       FROM promo_codes
       WHERE code = ? AND is_active = 1
       LIMIT 1`,
      [code]
    );
    if (!rows.length) {
      return res.status(404).json({ message: "Invalid promo code" });
    }
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: "Failed to validate promo code", error: error.message });
  }
});

router.get("/admin", requireAuth, requireRole(["admin"]), async (_req, res) => {
  try {
    await ensurePromoTable();
    const [rows] = await pool.query(
      `SELECT id, code, discount_percent AS discountPercent, is_active AS isActive, created_at AS createdAt
       FROM promo_codes
       ORDER BY created_at DESC`
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch promo codes", error: error.message });
  }
});

router.post("/", requireAuth, requireRole(["admin"]), async (req, res) => {
  try {
    await ensurePromoTable();
    const code = String(req.body.code || "").trim().toUpperCase();
    const discountPercent = Number(req.body.discountPercent);
    if (!/^[A-Z0-9]{3,20}$/.test(code)) {
      return res.status(400).json({ message: "Promo code must be 3-20 alphanumeric characters" });
    }
    if (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 90) {
      return res.status(400).json({ message: "Discount must be an integer between 1 and 90" });
    }

    await pool.query(
      `INSERT INTO promo_codes (code, discount_percent, is_active, created_by)
       VALUES (?, ?, 1, ?)`,
      [code, discountPercent, Number(req.user.id) || null]
    );
    return res.status(201).json({ code, discountPercent, isActive: 1 });
  } catch (error) {
    if (String(error.message || "").toLowerCase().includes("duplicate")) {
      return res.status(409).json({ message: "Promo code already exists" });
    }
    return res.status(500).json({ message: "Failed to create promo code", error: error.message });
  }
});

router.delete("/:id", requireAuth, requireRole(["admin"]), async (req, res) => {
  try {
    await ensurePromoTable();
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid promo id" });
    }
    const [result] = await pool.query("DELETE FROM promo_codes WHERE id = ?", [id]);
    if (!result.affectedRows) {
      return res.status(404).json({ message: "Promo code not found" });
    }
    return res.json({ message: "Promo code deleted" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete promo code", error: error.message });
  }
});

module.exports = router;
