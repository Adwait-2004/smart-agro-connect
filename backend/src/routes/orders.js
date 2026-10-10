const express = require("express");
const pool = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

const { ORDER_STATUSES, recordEvent, syncOrderProgress, getTracking } = require("../tracking");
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
    // Bring simulated tracking up to date so every dashboard sees the same status.
    await syncOrderProgress().catch((e) => console.error("[tracking sync]", e.message));
    const role = req.user.role;
    const uid = Number(req.user.id);
    const hasStatusColumn = await hasOrdersStatusColumn();
    const statusSelect = hasStatusColumn ? "COALESCE(o.status, 'pending') AS status" : "'pending' AS status";
    const orderGroupBy = `GROUP BY
      o.id, o.order_code, o.user_id, o.customer_name, o.phone, o.address, o.pincode,
      o.payment_method, o.payment_status, o.subtotal, o.delivery_charge, o.total, o.created_at${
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
          COALESCE(o.payment_status, 'cod') AS payment_status,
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

// Can this user see this order? (owner, a farmer whose product is in it, or admin)
async function canViewOrder(user, orderRow) {
  if (user.role === "admin") return true;
  if (user.role === "farmer") {
    const [inv] = await pool.query(
      `SELECT 1 FROM order_items oi
       JOIN products p ON p.id = oi.product_id AND p.seller_id = ?
       WHERE oi.order_id = ? LIMIT 1`,
      [Number(user.id), orderRow.id]
    );
    return inv.length > 0;
  }
  return Number(orderRow.user_id) === Number(user.id);
}

router.get("/:orderCode/tracking", requireAuth, async (req, res) => {
  try {
    const [found] = await pool.query("SELECT id, user_id FROM orders WHERE order_code = ?", [req.params.orderCode]);
    if (!found.length) return res.status(404).json({ message: "Order not found" });
    if (!(await canViewOrder(req.user, found[0]))) {
      return res.status(403).json({ message: "You can only track your own orders" });
    }
    await syncOrderProgress().catch((e) => console.error("[tracking sync]", e.message));
    return res.json(await getTracking(found[0].id));
  } catch (error) {
    console.error("[tracking]", error.message);
    return res.status(500).json({ message: "Could not load tracking details" });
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
    await recordEvent(pool, orderRow.id, status, `Updated by ${req.user.role}`);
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

class OrderError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function normalizePhone(value) {
  let v = String(value || "").replace(/[\s-]/g, "");
  if (/^\+91\d{10}$/.test(v)) v = v.slice(3);
  else if (/^0\d{10}$/.test(v)) v = v.slice(1);
  return v;
}

const PAYMENT_METHODS = ["cod", "upi", "card", "netbanking"];

router.post("/", requireAuth, async (req, res) => {
  const { items, delivery, payment = "cod", promo = null } = req.body || {};

  // ---- 1. Check what the customer typed (no database needed yet) ----
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "Your cart is empty. Add some products first." });
  }
  if (items.length > 50) {
    return res.status(400).json({ message: "Too many different items in one order (maximum 50)." });
  }
  if (!delivery || typeof delivery !== "object") {
    return res.status(400).json({ message: "Please enter your delivery details." });
  }
  const dName = String(delivery.name || "").trim();
  const dPhone = normalizePhone(delivery.phone);
  const dAddress = String(delivery.address || "").trim();
  const dPincode = String(delivery.pincode || "").trim();
  if (dName.length < 2 || dName.length > 100) {
    return res.status(400).json({ message: "Delivery name must be between 2 and 100 characters." });
  }
  if (!/^[6-9]\d{9}$/.test(dPhone)) {
    return res.status(400).json({ message: "Enter a valid 10-digit delivery phone number." });
  }
  if (dAddress.length < 10 || dAddress.length > 300) {
    return res.status(400).json({ message: "Please enter a full delivery address (10 to 300 characters)." });
  }
  if (!/^\d{6}$/.test(dPincode)) {
    return res.status(400).json({ message: "Enter a valid 6-digit pincode." });
  }
  if (!PAYMENT_METHODS.includes(String(payment))) {
    return res.status(400).json({ message: "Please choose a valid payment method." });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // ---- 2. Re-check every item against the database (never trust prices from the browser) ----
    const lines = [];
    let subtotal = 0;
    for (const item of items) {
      const productId = Number(item && item.id);
      const wantQty = Number(item && item.qty);
      if (!Number.isInteger(productId) || productId <= 0) {
        throw new OrderError("One of the items in your cart is no longer valid. Please remove it and try again.");
      }
      if (!Number.isInteger(wantQty) || wantQty <= 0) {
        throw new OrderError("Item quantity must be a whole number of at least 1.");
      }
      const [rows] = await connection.query(
        "SELECT id, name, price, qty, unit, emoji, is_active FROM products WHERE id = ? FOR UPDATE",
        [productId]
      );
      const product = rows[0];
      if (!product || !product.is_active) {
        throw new OrderError(`"${(item && item.name) || "A product"}" is no longer available. Please remove it from your cart.`);
      }
      if (Number(product.qty) < wantQty) {
        throw new OrderError(
          Number(product.qty) <= 0
            ? `Sorry, "${product.name}" is out of stock.`
            : `Only ${product.qty} ${product.unit} of "${product.name}" available, but you asked for ${wantQty}. Please reduce the quantity.`
        );
      }
      const price = Number(product.price);
      subtotal += price * wantQty;
      lines.push({ product, qty: wantQty, price });
    }

    // ---- 3. Promo code is looked up on the server too ----
    let discount = 0;
    if (promo && promo.code) {
      const code = String(promo.code).trim().toUpperCase();
      const [promoRows] = await connection.query(
        "SELECT discount_percent FROM promo_codes WHERE code = ? AND is_active = 1 LIMIT 1",
        [code]
      );
      if (!promoRows.length) {
        throw new OrderError(`Promo code "${code}" is not valid any more. Remove it and try again.`);
      }
      discount = Math.floor(subtotal * (Number(promoRows[0].discount_percent) / 100));
    }

    const deliveryCharge = subtotal >= 500 ? 0 : 40;
    const total = subtotal - discount + deliveryCharge;
    const orderId = generateOrderId();
    const hasStatusColumn = await hasOrdersStatusColumn();

    const orderInsertSql = hasStatusColumn
      ? `INSERT INTO orders
          (order_code, user_id, customer_name, phone, address, pincode, payment_method, subtotal, delivery_charge, total, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      : `INSERT INTO orders
          (order_code, user_id, customer_name, phone, address, pincode, payment_method, subtotal, delivery_charge, total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    const [orderResult] = await connection.query(orderInsertSql, [
      orderId, req.user.id, dName, dPhone, dAddress, dPincode,
      String(payment), subtotal, deliveryCharge, total
    ]);

    // Online payments start as 'pending' until the (mock) gateway confirms them.
    const paymentStatus = String(payment) === "cod" ? "cod" : "pending";
    await connection.query("UPDATE orders SET payment_status = ? WHERE id = ?", [paymentStatus, orderResult.insertId]);

    for (const line of lines) {
      await connection.query(
        "INSERT INTO order_items (order_id, product_id, product_name, price, qty, unit, emoji) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [orderResult.insertId, line.product.id, line.product.name, line.price, line.qty, line.product.unit || "kg", line.product.emoji || "🌾"]
      );
      // Reduce stock so the same produce cannot be sold twice.
      await connection.query("UPDATE products SET qty = qty - ? WHERE id = ?", [line.qty, line.product.id]);
    }

    await recordEvent(connection, orderResult.insertId, "pending", "Order placed");
    await connection.commit();
    return res.status(201).json({
      id: orderId,
      subtotal,
      discount,
      deliveryCharge,
      total,
      items: lines.map(l => ({ id: l.product.id, name: l.product.name, price: l.price, qty: l.qty, unit: l.product.unit })),
      status: "pending",
      payment,
      paymentStatus
    });
  } catch (error) {
    try { await connection.rollback(); } catch (_e) { /* ignore */ }
    if (error instanceof OrderError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error("[place order]", error.message);
    return res.status(500).json({ message: "We could not place your order. Please try again." });
  } finally {
    connection.release();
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
