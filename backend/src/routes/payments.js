// MOCK payment gateway - for demos and college projects only.
//
// No real money moves and no real bank/UPI/card network is contacted. The
// outcome is decided by simple "test values" (see simulate() below), the same
// idea Razorpay/Stripe use for their test modes. Full card numbers, CVVs and
// passwords are NEVER stored: only a masked label such as "Card ending 4242".
//
// Turn the whole thing off with MOCK_PAYMENTS=false in backend/.env.
const express = require("express");
const crypto = require("crypto");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { recordEvent } = require("../tracking");

const router = express.Router();

const ENABLED = process.env.MOCK_PAYMENTS !== "false";
const UNPAID_EXPIRY_MINUTES = Number(process.env.UNPAID_EXPIRY_MINUTES || 15);

const BANKS = {
  demo: "Demo Bank",
  state_demo: "Demo State Bank",
  fail: "Test Bank (always fails)"
};

// Decide the outcome of a fake payment. Returns { ok, message, label }.
function simulate(method, d = {}) {
  if (method === "upi") {
    const vpa = String(d.vpa || "").trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,}@[a-z]{2,}$/.test(vpa)) {
      return { ok: false, message: "Enter a valid UPI ID, e.g. success@mock" };
    }
    const label = `UPI ${vpa.slice(0, 2)}***@${vpa.split("@")[1]}`;
    if (vpa.startsWith("fail@") || vpa.endsWith("@fail")) {
      return { ok: false, message: "Payment declined by the UPI app (test failure).", label };
    }
    return { ok: true, label };
  }

  if (method === "card") {
    const num = String(d.cardNumber || "").replace(/[\s-]/g, "");
    const exp = String(d.expiry || "").trim();
    const cvv = String(d.cvv || "").trim();
    if (!/^\d{16}$/.test(num)) return { ok: false, message: "Card number must be 16 digits." };
    const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(exp);
    if (!m) return { ok: false, message: "Expiry must be in MM/YY format." };
    const now = new Date();
    const expEnd = new Date(2000 + Number(m[2]), Number(m[1]), 1); // first day after expiry month
    if (expEnd <= now) return { ok: false, message: "This card has expired." };
    if (!/^\d{3,4}$/.test(cvv)) return { ok: false, message: "CVV must be 3 or 4 digits." };
    const label = `Card ending ${num.slice(-4)}`;
    if (num === "4000000000000002") return { ok: false, message: "Card declined (test card).", label };
    if (num === "4000000000009995") return { ok: false, message: "Insufficient funds (test card).", label };
    return { ok: true, label };
  }

  if (method === "netbanking") {
    const bank = String(d.bank || "");
    if (!BANKS[bank]) return { ok: false, message: "Please choose a bank." };
    if (bank === "fail") return { ok: false, message: "The bank rejected this payment (test failure).", label: BANKS[bank] };
    return { ok: true, label: `Net Banking - ${BANKS[bank]}` };
  }

  return { ok: false, message: "This order does not need an online payment." };
}

function newReference() {
  return "MOCK-" + crypto.randomBytes(5).toString("hex").toUpperCase();
}

// Cancel an unpaid order and put its stock back. Works on any connection.
async function cancelUnpaidOrder(conn, orderId, note) {
  await conn.query(
    `UPDATE products p JOIN order_items oi ON oi.product_id = p.id
     SET p.qty = p.qty + oi.qty WHERE oi.order_id = ?`,
    [orderId]
  );
  await conn.query("UPDATE orders SET status = 'cancelled', payment_status = 'failed' WHERE id = ?", [orderId]);
  await recordEvent(conn, orderId, "cancelled", note);
}

// Cancels online orders nobody paid for (e.g. the tab was closed on the payment screen).
async function expireUnpaidOrders() {
  const [rows] = await pool.query(
    `SELECT id FROM orders
     WHERE payment_status IN ('pending', 'failed')
       AND COALESCE(status, 'pending') = 'pending'
       AND created_at < (NOW() - INTERVAL ? MINUTE)`,
    [UNPAID_EXPIRY_MINUTES]
  );
  for (const { id } of rows) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [[o]] = await conn.query("SELECT payment_status, status FROM orders WHERE id = ? FOR UPDATE", [id]);
      if (o && ["pending", "failed"].includes(o.payment_status) && o.status === "pending") {
        await cancelUnpaidOrder(conn, id, "Cancelled - payment not completed in time");
      }
      await conn.commit();
    } catch (e) {
      try { await conn.rollback(); } catch (_e) { /* ignore */ }
      console.error("[expire unpaid]", e.message);
    } finally {
      conn.release();
    }
  }
}

router.use((_req, res, next) => {
  if (ENABLED) return next();
  return res.status(404).json({ message: "Mock payments are turned off on this server." });
});

// Lets the frontend ask which banks to show.
router.get("/mock/config", (_req, res) => {
  res.json({ mock: true, banks: BANKS });
});

// Load the order for the logged-in customer and lock it.
async function lockOwnOrder(conn, orderCode, user) {
  const [rows] = await conn.query(
    `SELECT id, user_id, total, payment_method, payment_status, COALESCE(status, 'pending') AS status
     FROM orders WHERE order_code = ? FOR UPDATE`,
    [orderCode]
  );
  if (!rows.length) return { error: [404, "Order not found"] };
  const order = rows[0];
  if (Number(order.user_id) !== Number(user.id)) return { error: [403, "You can only pay for your own orders"] };
  return { order };
}

router.post("/:orderCode/pay", requireAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { order, error } = await lockOwnOrder(conn, req.params.orderCode, req.user);
    if (error) {
      await conn.rollback();
      return res.status(error[0]).json({ message: error[1] });
    }
    if (order.payment_status === "paid") {
      await conn.rollback();
      return res.status(409).json({ message: "This order is already paid." });
    }
    if (order.status === "cancelled") {
      await conn.rollback();
      return res.status(409).json({ message: "This order was cancelled. Please place a new order." });
    }
    if (!["pending", "failed"].includes(order.payment_status)) {
      await conn.rollback();
      return res.status(400).json({ message: "This order does not need an online payment." });
    }

    // The method and amount come from the saved order, never from the browser.
    const result = simulate(order.payment_method, req.body || {});
    const reference = newReference();
    const status = result.ok ? "success" : "failed";

    await conn.query(
      `INSERT INTO payments (order_id, reference, method, amount, status, detail, failure_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [order.id, reference, order.payment_method, order.total, status, result.label || null, result.ok ? null : result.message]
    );
    await conn.query("UPDATE orders SET payment_status = ? WHERE id = ?", [result.ok ? "paid" : "failed", order.id]);
    if (result.ok) {
      await recordEvent(conn, order.id, order.status, `Payment received (test) - ${reference}`);
    }
    await conn.commit();

    return res.json({
      paid: result.ok,
      reference: result.ok ? reference : null,
      amount: Number(order.total),
      message: result.ok ? "Payment successful (test mode)." : result.message
    });
  } catch (error) {
    try { await conn.rollback(); } catch (_e) { /* ignore */ }
    console.error("[mock pay]", error.message);
    return res.status(500).json({ message: "Payment could not be processed. Please try again." });
  } finally {
    conn.release();
  }
});

// Customer closed the payment window: cancel the unpaid order and restore stock.
router.post("/:orderCode/cancel", requireAuth, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { order, error } = await lockOwnOrder(conn, req.params.orderCode, req.user);
    if (error) {
      await conn.rollback();
      return res.status(error[0]).json({ message: error[1] });
    }
    if (!["pending", "failed"].includes(order.payment_status) || order.status !== "pending") {
      await conn.rollback();
      return res.status(409).json({ message: "This order can no longer be cancelled here." });
    }
    await cancelUnpaidOrder(conn, order.id, "Cancelled - payment not completed");
    await conn.commit();
    return res.json({ message: "Order cancelled. Your items are back in stock." });
  } catch (error) {
    try { await conn.rollback(); } catch (_e) { /* ignore */ }
    console.error("[mock pay cancel]", error.message);
    return res.status(500).json({ message: "Could not cancel the order." });
  } finally {
    conn.release();
  }
});

module.exports = router;
module.exports.expireUnpaidOrders = expireUnpaidOrders;
module.exports.simulate = simulate;
