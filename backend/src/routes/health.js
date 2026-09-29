const express = require("express");
const pool = require("../db");

const router = express.Router();

// Lightweight liveness check (used by Railway).
router.get("/", (_req, res) => {
  res.json({ status: "ok", message: "Smart Agro backend is running" });
});

// Deeper check that also verifies the database connection.
router.get("/db", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    res.status(503).json({ status: "error", database: "unreachable" });
  }
});

module.exports = router;
