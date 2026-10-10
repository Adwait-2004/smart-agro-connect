// Simulated order tracking.
//
// There is no real courier behind this: every order moves through the phases
// below on a timer, measured from the moment it was placed. The whole journey
// finishes in TOTAL_MINUTES (7 hours) - comfortably inside the 24-hour
// delivery promise. Farmers/admins can still push an order forward by hand;
// the timer only ever moves an order forward, never back.
//
// Set TRACKING_SPEED in the environment to fast-forward for demos
// (e.g. TRACKING_SPEED=60 makes the 7 hours pass in 7 minutes).
const pool = require("./db");

const PROMISE_HOURS = 24;

// offsetMinutes = how long after the order was placed this phase begins.
const STAGES = [
  { key: "pending",          label: "Order placed",          detail: "We received your order.",                       offsetMinutes: 0 },
  { key: "confirmed",        label: "Confirmed by farmer",   detail: "The farmer accepted your order.",               offsetMinutes: 20 },
  { key: "processing",       label: "Harvested & packed",    detail: "Fresh produce picked and packed.",              offsetMinutes: 120 },
  { key: "shipped",          label: "Picked up",             detail: "Order left the farm with our delivery partner.", offsetMinutes: 210 },
  { key: "out_for_delivery", label: "Out for delivery",      detail: "Your order is on its way to you.",              offsetMinutes: 330 },
  { key: "delivered",        label: "Delivered",             detail: "Order delivered. Enjoy your fresh produce!",    offsetMinutes: 420 }
];

const TOTAL_MINUTES = STAGES[STAGES.length - 1].offsetMinutes;
const ORDER_STATUSES = [...STAGES.map((s) => s.key), "cancelled"];

function speed() {
  const n = Number(process.env.TRACKING_SPEED);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function rankOf(status) {
  return STAGES.findIndex((s) => s.key === status);
}

// Seconds (real time) from order placement until a stage begins.
function stageOffsetSeconds(stage) {
  return (stage.offsetMinutes * 60) / speed();
}

async function ensureTrackingTable() {
  await pool.query(`CREATE TABLE IF NOT EXISTS order_events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_id INT NOT NULL,
    status VARCHAR(32) NOT NULL,
    note VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_order_events_order (order_id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  ) CHARACTER SET utf8mb4`);
}

async function recordEvent(conn, orderId, status, note = null) {
  await conn.query("INSERT INTO order_events (order_id, status, note) VALUES (?, ?, ?)", [orderId, status, note]);
}

// Moves every in-progress order to the phase its age says it should be in.
// Safe to call as often as you like (it is a no-op when nothing is due).
async function syncOrderProgress() {
  const [rows] = await pool.query(
    `SELECT id, COALESCE(status, 'pending') AS status,
            UNIX_TIMESTAMP(created_at) AS created_unix,
            UNIX_TIMESTAMP(NOW()) AS now_unix
     FROM orders
     WHERE COALESCE(status, 'pending') NOT IN ('delivered', 'cancelled')
       AND COALESCE(payment_status, 'cod') NOT IN ('pending', 'failed')`
  );

  for (const o of rows) {
    const elapsed = Number(o.now_unix) - Number(o.created_unix);
    let target = 0;
    STAGES.forEach((s, i) => {
      if (elapsed >= stageOffsetSeconds(s)) target = i;
    });
    const current = Math.max(rankOf(o.status), 0);
    if (target <= current) continue;

    // Conditional update so two overlapping syncs never log a phase twice.
    const [result] = await pool.query("UPDATE orders SET status = ? WHERE id = ? AND status = ?", [
      STAGES[target].key,
      o.id,
      o.status
    ]);
    if (!result.affectedRows) continue;

    for (let i = current + 1; i <= target; i += 1) {
      const when = Number(o.created_unix) + Math.round(stageOffsetSeconds(STAGES[i]));
      await pool.query(
        "INSERT INTO order_events (order_id, status, note, created_at) VALUES (?, ?, 'Automatic update', FROM_UNIXTIME(?))",
        [o.id, STAGES[i].key, when]
      );
    }
  }
}

// Everything the tracking screen needs for one order.
async function getTracking(orderId) {
  const [[order]] = await pool.query(
    `SELECT order_code, COALESCE(status, 'pending') AS status,
            UNIX_TIMESTAMP(created_at) AS created_unix, UNIX_TIMESTAMP(NOW()) AS now_unix
     FROM orders WHERE id = ?`,
    [orderId]
  );
  const [events] = await pool.query(
    "SELECT status, note, UNIX_TIMESTAMP(created_at) AS at_unix FROM order_events WHERE order_id = ? ORDER BY created_at, id",
    [orderId]
  );

  // Epoch seconds -> ISO, so the DB/Node timezone setting can never skew times.
  const iso = (unix) => new Date(Number(unix) * 1000).toISOString();
  const reachedAt = {};
  for (const e of events) if (!reachedAt[e.status]) reachedAt[e.status] = iso(e.at_unix);
  reachedAt.pending = reachedAt.pending || iso(order.created_unix);

  const cancelled = order.status === "cancelled";
  const currentRank = cancelled ? -1 : rankOf(order.status);
  const createdMs = Number(order.created_unix) * 1000;

  return {
    orderCode: order.order_code,
    status: order.status,
    cancelled,
    placedAt: iso(order.created_unix),
    serverNow: iso(order.now_unix),
    estimatedDelivery: new Date(createdMs + (TOTAL_MINUTES * 60 * 1000) / speed()).toISOString(),
    promiseDeadline: new Date(createdMs + (PROMISE_HOURS * 3600 * 1000) / speed()).toISOString(),
    promiseHours: PROMISE_HOURS,
    progressPercent: cancelled ? 0 : Math.round((Math.max(currentRank, 0) / (STAGES.length - 1)) * 100),
    stages: STAGES.map((s, i) => ({
      key: s.key,
      label: s.label,
      detail: s.detail,
      done: !cancelled && i <= currentRank,
      current: !cancelled && i === currentRank,
      at: !cancelled && i <= currentRank ? reachedAt[s.key] || null : null
    }))
  };
}

module.exports = {
  STAGES,
  ORDER_STATUSES,
  ensureTrackingTable,
  recordEvent,
  syncOrderProgress,
  getTracking
};
