// Order tracking UI shared by the consumer, farmer and admin dashboards.
// Depends on api.js (api.getOrderTracking) and main.js (showToast, openModal).

const TRACK_LABELS = {
  pending: "Order placed",
  confirmed: "Confirmed",
  processing: "Packed",
  shipped: "Picked up",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled"
};
const TRACK_STATUS_OPTIONS = ["pending", "confirmed", "processing", "shipped", "out_for_delivery", "delivered", "cancelled"];

function trackLabel(status) {
  const key = String(status || "pending").toLowerCase();
  return TRACK_LABELS[key] || key;
}

function trackBadge(status) {
  const key = String(status || "pending").toLowerCase();
  const color = key === "delivered" ? "badge-green" : key === "cancelled" ? "badge-red" : key === "pending" ? "badge-gold" : "badge-blue";
  return `<span class="badge-tag ${color}">${trackLabel(key)}</span>`;
}

function trackEsc(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function trackTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function trackCountdown(ms) {
  if (ms <= 0) return "any moment now";
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `in about ${Math.max(mins, 1)} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `in about ${h}h${m ? " " + m + "m" : ""}`;
}

// ---- Modal -----------------------------------------------------------------
let trackTimer = null;
let trackCode = null;

function ensureTrackModal() {
  let overlay = document.getElementById("trackModal");
  if (overlay) return overlay;
  overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "trackModal";
  overlay.innerHTML = `
    <div class="modal track-modal">
      <div class="modal-header">
        <h3>🚚 Track order <code id="trackModalCode"></code></h3>
        <button type="button" class="modal-close" id="trackModalClose" aria-label="Close">✕</button>
      </div>
      <div id="trackModalBody">Loading…</div>
    </div>`;
  document.body.appendChild(overlay);
  const close = () => closeTrackModal();
  overlay.querySelector("#trackModalClose").addEventListener("click", close);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  return overlay;
}

function closeTrackModal() {
  const overlay = document.getElementById("trackModal");
  if (overlay) overlay.classList.remove("open");
  clearInterval(trackTimer);
  trackTimer = null;
  trackCode = null;
}

function renderTracking(t) {
  const body = document.getElementById("trackModalBody");
  if (!body) return;
  const now = new Date(t.serverNow).getTime();
  const eta = new Date(t.estimatedDelivery).getTime();
  const delivered = t.status === "delivered";

  let banner;
  if (t.cancelled) {
    banner = `<div class="track-banner track-banner-bad">This order was cancelled.</div>`;
  } else if (delivered) {
    banner = `<div class="track-banner track-banner-ok">✅ Delivered — within our ${t.promiseHours}-hour promise.</div>`;
  } else {
    banner = `<div class="track-banner">Estimated delivery <strong>${trackTime(t.estimatedDelivery)}</strong> (${trackCountdown(eta - now)}). We deliver within ${t.promiseHours} hours.</div>`;
  }

  const steps = t.stages
    .map(
      (s) => `
      <li class="track-step${s.done ? " done" : ""}${s.current ? " current" : ""}">
        <span class="track-dot">${s.done ? "✓" : ""}</span>
        <div>
          <div class="track-step-label">${trackEsc(s.label)}</div>
          <div class="track-step-detail">${trackEsc(s.detail)}</div>
          ${s.at ? `<div class="track-step-time">${trackTime(s.at)}</div>` : ""}
        </div>
      </li>`
    )
    .join("");

  body.innerHTML = `
    ${banner}
    <div class="track-bar"><div class="track-bar-fill" style="width:${Number(t.progressPercent) || 0}%"></div></div>
    <ol class="track-steps">${steps}</ol>
    <p class="track-foot">This screen refreshes automatically.</p>`;
}

async function loadTracking() {
  if (!trackCode) return;
  try {
    renderTracking(await api.getOrderTracking(trackCode));
  } catch (err) {
    const body = document.getElementById("trackModalBody");
    if (body) body.textContent = err.message || "Could not load tracking details.";
  }
}

function openTrackModal(orderCode) {
  const overlay = ensureTrackModal();
  trackCode = orderCode;
  document.getElementById("trackModalCode").textContent = orderCode;
  document.getElementById("trackModalBody").textContent = "Loading…";
  overlay.classList.add("open");
  loadTracking();
  clearInterval(trackTimer);
  trackTimer = setInterval(loadTracking, 15000);
}

// ---- Live polling ----------------------------------------------------------
// Calls fetchOrders() every few seconds (only while the tab is visible) and
// hands the fresh list to onChange(orders, changes) when any status moved.
function startOrderPolling(fetchOrders, onChange, intervalMs = 20000) {
  let known = null;
  const run = async () => {
    if (document.hidden) return;
    let orders;
    try { orders = await fetchOrders(); } catch (_e) { return; }
    if (!Array.isArray(orders)) return;
    const next = new Map(orders.map((o) => [o.order_code, String(o.status || "pending")]));
    if (known) {
      const changes = [];
      next.forEach((status, code) => {
        if (known.has(code) && known.get(code) !== status) changes.push({ code, status });
        if (!known.has(code)) changes.push({ code, status });
      });
      if (changes.length) onChange(orders, changes);
    }
    known = next;
  };
  run();
  const id = setInterval(run, intervalMs);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) run(); });
  return () => clearInterval(id);
}
