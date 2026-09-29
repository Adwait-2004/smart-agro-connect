const express = require("express");
const pool = require("../db");

const router = express.Router();

router.get("/overview", async (_req, res) => {
  try {
    const [[users], [farmers], [consumers], [products], [orders]] = await Promise.all([
      pool.query("SELECT COUNT(*) AS count FROM users"),
      pool.query("SELECT COUNT(*) AS count FROM users WHERE role = 'farmer'"),
      pool.query("SELECT COUNT(*) AS count FROM users WHERE role = 'consumer'"),
      pool.query("SELECT COUNT(*) AS count FROM products WHERE is_active = 1"),
      pool.query("SELECT COUNT(*) AS count FROM orders")
    ]);

    return res.json({
      totalUsers: Number(users[0]?.count || 0),
      totalProducts: Number(products[0]?.count || 0),
      totalOrders: Number(orders[0]?.count || 0),
      registeredFarmers: Number(farmers[0]?.count || 0),
      registeredConsumers: Number(consumers[0]?.count || 0),
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch dashboard stats", error: error.message });
  }
});

module.exports = router;
