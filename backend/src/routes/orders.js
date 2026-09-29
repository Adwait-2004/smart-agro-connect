const express = require("express");
const pool = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

const ORDER_STATUSES = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"];
let hasOrdersStatusColumnCache = null;

async function hasOrdersStatusColumn() {
  if (hasOrdersStatusColumnCache !== null) {
    return hasOrdersStatusColumnCache;
  }
  try {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'orders'
         AND COLUMN_NAME = 'status'`
    );
    hasOrdersStatusColumnCache = Number(rows[0]?.count || 0) > 0;
  } catch (_error) {
    hasOrdersStatusColumnCache = false;
  }
  return hasOrdersStatusColumnCache;
}

function generateOrderId() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let id = "SAC-";
  for (let i = 0; i < 8; i += 1) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

router.get("/", requireAuth, async (req, res) => {
  try {
    const role = req.user.role;
    const uid = Number(req.user.id);
    const hasStatusColumn = await hasOrdersStatusColumn();
    const statusSelect = hasStatusColumn ? "COALESCE(o.status, 'pending') AS status" : "'pending' AS status";
    const orderGroupBy = `GROUP BY
      o.id, o.order_code, o.user_id, o.customer_name, o.phone, o.address, o.pincode,
      o.payment_method, o.subtotal, o.delivery_charge, o.total, o.created_at${
        hasStatusColumn ? ", o.status" : ""
      }`;

    const baseSelect = `
      SELECT
          o.id,
          o.order_code,
          o.user_id,
          o.customer_name,
          o.phone,
          o.address,
          o.pincode,
          o.payment_method,
          o.subtotal,
          o.delivery_charge,
          o.total,
          o.created_at,
          ${statusSelect},
          COALESCE(GROUP_CONCAT(oi.product_name SEPARATOR ', '), '') AS products
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id`;

    if (role === "admin") {
      const [rows] = await pool.query(
        `${baseSelect} ${orderGroupBy} ORDER BY o.created_at DESC`
      );
      return res.json(rows);
    }

    if (role === "farmer") {
      const [rows] = await pool.query(
        `${baseSelect}
         WHERE o.id IN (
           SELECT DISTINCT oi3.order_id FROM order_items oi3
           INNER JOIN products p ON p.id = oi3.product_id AND p.seller_id = ?
         )
         ${orderGroupBy}
         ORDER BY o.created_at DESC`,
        [uid]
      );
      return res.json(rows);
    }

    const [rows] = await pool.query(
      `${baseSelect}
       WHERE o.user_id = ?
       ${orderGroupBy}
       ORDER BY o.created_at DESC`,
      [uid]
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch orders", error: error.message });
  }
});

router.patch("/:orderCode/status", requireAuth, requireRole(["farmer", "admin"]), async (req, res) => {
  try {
    const { orderCode } = req.params;
    const { status } = req.body;
    if (!status || !ORDER_STATUSES.includes(String(status))) {
      return res.status(400).json({ message: "Invalid or missing status" });
    }

    const [found] = await pool.query("SELECT id, user_id FROM orders WHERE order_code = ?", [orderCode]);
    if (!found.length) {
      return res.status(404).json({ message: "Order not found" });
    }
    const orderRow = found[0];

    if (req.user.role === "farmer") {
      const [inv] = await pool.query(
        `SELECT 1 FROM order_items oi
         JOIN products p ON p.id = oi.product_id AND p.seller_id = ?
         WHERE oi.order_id = ? LIMIT 1`,
        [Number(req.user.id), orderRow.id]
      );
      if (!inv.length) {
        return res.status(403).json({ message: "This order does not include your products" });
      }
    }

    await pool.query("UPDATE orders SET status = ? WHERE id = ?", [status, orderRow.id]);
    const [rows] = await pool.query(
      `SELECT id, order_code, user_id, customer_name, phone, address, pincode,
              payment_method, subtotal, delivery_charge, total, created_at,
              COALESCE(status, 'pending') AS status
       FROM orders WHERE id = ?`,
      [orderRow.id]
    );
    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: "Failed to update status", error: error.message });
  }
});

router.post("/", requireAuth, async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { items, delivery, payment = "cod", promo = null } = req.body;
    if (!Array.isArray(items) || items.length === 0 || !delivery) {
      connection.release();
      return res.status(400).json({ message: "Items and delivery details are required" });
    }

    const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.qty), 0);
    const promoDiscountPercent = promo ? Number(promo.discountPercent) : 0;
    const discount = Number.isFinite(promoDiscountPercent) && promoDiscountPercent > 0
      ? Math.floor(subtotal * (promoDiscountPercent / 100))
      : 0;
    const deliveryCharge = subtotal >= 500 ? 0 : 40;
    const total = subtotal - discount + deliveryCharge;
    const orderId = generateOrderId();
    const hasStatusColumn = await hasOrdersStatusColumn();

    await connection.beginTransaction();
    const orderInsertSql = hasStatusColumn
      ? `INSERT INTO orders
          (order_code, user_id, customer_name, phone, address, pincode, payment_method, subtotal, delivery_charge, total, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      : `INSERT INTO orders
          (order_code, user_id, customer_name, phone, address, pincode, payment_method, subtotal, delivery_charge, total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const [orderResult] = await connection.query(orderInsertSql, [
      orderId,
      req.user.id,
      delivery.name,
      delivery.phone,
      delivery.address,
      delivery.pincode,
      payment,
      subtotal,
      deliveryCharge,
      total
    ]);

    for (const item of items) {
      await connection.query(
        "INSERT INTO order_items (order_id, product_id, product_name, price, qty, unit, emoji) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
          orderResult.insertId,
          item.id || null,
          item.name,
          Number(item.price),
          Number(item.qty),
          item.unit || "kg",
          item.emoji || "🌾"
        ]
      );
    }

    await connection.commit();
    connection.release();
    return res.status(201).json({
      id: orderId,
      subtotal,
      discount,
      deliveryCharge,
      total,
      items,
      status: "pending"
    });
  } catch (error) {
    await connection.rollback();
    connection.release();
    return res.status(500).json({ message: "Failed to place order", error: error.message });
  }
});

router.delete("/:orderCode", requireAuth, async (req, res) => {
  try {
    const { orderCode } = req.params;
    const [rows] = await pool.query("SELECT id, user_id FROM orders WHERE order_code = ?", [orderCode]);
    if (rows.length === 0) {
      return res.status(404).json({ message: "Order not found" });
    }

    const order = rows[0];
    const isOwner = Number(order.user_id) === Number(req.user.id);
    if (req.user.role !== "admin" && !isOwner) {
      return res.status(403).json({ message: "You can delete only your own orders" });
    }

    await pool.query("DELETE FROM orders WHERE id = ?", [order.id]);
    return res.json({ message: "Order deleted successfully" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete order", error: error.message });
  }
});

module.exports = router;
