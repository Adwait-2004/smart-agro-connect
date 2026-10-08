// Role-based dashboard: consumer orders, farmer products/orders, admin overview.

// Status list + labels live in tracking.js (TRACK_STATUS_OPTIONS, trackLabel, trackBadge).

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateShort(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function setTableLoading(tbody, colspan, text = "Loading…") {
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="${Number(colspan)}">${escapeHtml(text)}</td></tr>`;
}

function renderAdminPromos(promoBody, promos) {
  if (!promoBody) return;
  promoBody.innerHTML = (Array.isArray(promos) ? promos : [])
    .map(
      (p) => `
    <tr>
      <td>${Number(p.id || 0)}</td>
      <td><strong>${escapeHtml(String(p.code || ""))}</strong></td>
      <td>${Number(p.discountPercent || 0)}%</td>
      <td>${Number(p.isActive) === 1 ? "Active" : "Inactive"}</td>
      <td>${formatDateShort(p.createdAt)}</td>
      <td><button type="button" class="btn btn-danger btn-sm admin-delete-promo" data-promo-id="${Number(p.id || 0)}">Delete</button></td>
    </tr>`
    )
    .join("") || "<tr><td colspan=\"6\">No promo codes.</td></tr>";
}

async function refreshAdminPromosSection(promoBody) {
  if (!promoBody) return;
  setTableLoading(promoBody, 6, "Refreshing promo codes…");
  try {
    const promos = await api.getAdminPromoCodes();
    renderAdminPromos(promoBody, promos);
  } catch (err) {
    renderAdminPromos(promoBody, []);
    showToast(err.message || "Failed to fetch promo codes.", "warning");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  await syncAuthSession();

  const token = localStorage.getItem("sac_token");
  const user = getCurrentUser();
  if (!token || !user) {
    window.location.replace("login.html?next=" + encodeURIComponent("dashboard.html"));
    return;
  }

  // main.js already initialized nav/cart/toasts; refresh links for this page.
  renderNavbarAuthLinks();
  highlightActiveNav();

  const role = String(user.role || "").toLowerCase();
  const allowedRoles = new Set(["consumer", "farmer", "admin"]);
  if (!allowedRoles.has(role)) {
    showToast("Invalid account role. Please sign in again.", "error");
   sessionStorage.removeItem("sac_user");
   localStorage.removeItem("sac_user_cache");
   localStorage.removeItem("sac_token");
    setTimeout(() => {
      window.location.replace("login.html?next=" + encodeURIComponent("dashboard.html"));
    }, 600);
    return;
  }
  const titleEl = document.getElementById("dashTitle");
  const subEl = document.getElementById("dashSubtitle");
  if (titleEl) titleEl.textContent = `Welcome, ${user.name || "User"}`;
  if (subEl) {
    subEl.textContent =
      role === "admin" ? "Administrator — users, orders, promos, and platform stats." :
      role === "farmer" ? "Manage your listings and orders that include your produce." :
      "Your order history and delivery status.";
  }

  document.querySelectorAll("[data-role-panel]").forEach((el) => {
    const r = el.getAttribute("data-role-panel");
    el.style.display = r === role ? "block" : "none";
  });

  try {
    if (role === "consumer") await loadConsumerDashboard();
    if (role === "farmer") await loadFarmerDashboard();
    if (role === "admin") await loadAdminDashboard();
  } catch (err) {
    showToast(err.message || "Could not load dashboard.", "error");
  }
});

function trackButton(code) {
  return `<button type="button" class="btn btn-outline btn-sm track-open" data-code="${encodeURIComponent(code)}">🚚 Track</button>`;
}

function bindTrackButtons(root) {
  root.querySelectorAll(".track-open").forEach((btn) => {
    btn.addEventListener("click", () => openTrackModal(decodeURIComponent(btn.getAttribute("data-code"))));
  });
}

function announceStatusChanges(changes) {
  changes.slice(0, 3).forEach((c) => showToast(`Order ${c.code}: ${trackLabel(c.status)}`, "success", 5000));
}

function renderConsumerOrders(tbody, orders) {
  if (!Array.isArray(orders) || orders.length === 0) {
    tbody.innerHTML = "<tr><td colspan=\"6\">No orders yet. Visit the marketplace to shop.</td></tr>";
    return;
  }
  tbody.innerHTML = orders
    .map(
      (o) => `
      <tr>
        <td><code>${escapeHtml(o.order_code)}</code></td>
        <td style="max-width:240px;">${escapeHtml(o.products || "—")}</td>
        <td>${formatINR(o.total || 0)}</td>
        <td>${trackBadge(o.status)}</td>
        <td>${formatDateShort(o.created_at)}</td>
        <td>${trackButton(o.order_code)}</td>
      </tr>`
    )
    .join("");
  bindTrackButtons(tbody);
}

async function loadConsumerDashboard() {
  const tbody = document.querySelector("#consumerOrdersTable tbody");
  if (!tbody) return;
  tbody.innerHTML = "<tr><td colspan=\"6\">Loading…</td></tr>";
  const orders = await api.getOrders();
  renderConsumerOrders(tbody, orders);
  startOrderPolling(() => api.getOrders(), (fresh, changes) => {
    renderConsumerOrders(tbody, fresh);
    announceStatusChanges(changes);
  });
}

async function loadFarmerDashboard() {
  const pBody = document.querySelector("#farmerProductsTable tbody");
  const oBody = document.querySelector("#farmerOrdersTable tbody");
  if (pBody) pBody.innerHTML = "<tr><td colspan=\"5\">Loading…</td></tr>";
  if (oBody) oBody.innerHTML = "<tr><td colspan=\"5\">Loading…</td></tr>";

  const [mine, orders] = await Promise.all([api.getMyProducts(), api.getOrders()]);

  if (pBody) {
    if (!Array.isArray(mine) || mine.length === 0) {
      pBody.innerHTML = "<tr><td colspan=\"5\">No products listed yet.</td></tr>";
    } else {
      pBody.innerHTML = mine
        .map(
          (p) => `
        <tr>
          <td><strong>${escapeHtml(p.name)}</strong></td>
          <td>${formatINR(p.price)}</td>
          <td>${escapeHtml(String(p.qty))}</td>
          <td>${escapeHtml(p.unit || "")}</td>
          <td><a class="btn btn-outline btn-sm" href="add-product.html?edit=${encodeURIComponent(String(p.id))}">Edit</a></td>
        </tr>`
        )
        .join("");
    }
  }

  if (oBody) {
    renderFarmerOrders(oBody, orders);
    startOrderPolling(() => api.getOrders(), (fresh, changes) => {
      renderFarmerOrders(oBody, fresh);
      announceStatusChanges(changes);
    });
  }
}

function renderFarmerOrders(oBody, orders) {
  if (!Array.isArray(orders) || orders.length === 0) {
    oBody.innerHTML = "<tr><td colspan=\"5\">No orders include your products yet.</td></tr>";
    return;
  }
  oBody.innerHTML = orders
    .map((o) => {
      const code = escapeHtml(o.order_code);
      const st = String(o.status || "pending");
      const opts = TRACK_STATUS_OPTIONS.map(
        (s) => `<option value="${s}"${s === st ? " selected" : ""}>${trackLabel(s)}</option>`
      ).join("");
      return `
      <tr data-order-code="${encodeURIComponent(o.order_code)}">
        <td><code>${code}</code></td>
        <td style="max-width:200px;">${escapeHtml(o.products || "—")}</td>
        <td>${formatINR(o.total || 0)}</td>
        <td class="farmer-status-label">${trackBadge(st)}</td>
        <td>
          <select class="form-control farmer-status-select" style="max-width:150px;display:inline-block;">
            ${opts}
          </select>
          <button type="button" class="btn btn-primary btn-sm farmer-save-status">Save</button>
          ${trackButton(o.order_code)}
        </td>
      </tr>`;
    })
    .join("");
  bindTrackButtons(oBody);

  oBody.querySelectorAll(".farmer-save-status").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tr = btn.closest("tr");
      const raw = tr && tr.getAttribute("data-order-code");
      const orderCode = raw ? decodeURIComponent(raw) : "";
      const sel = tr && tr.querySelector(".farmer-status-select");
      if (!orderCode || !sel) return;
      try {
        await api.updateOrderStatus(orderCode, sel.value);
        const lab = tr.querySelector(".farmer-status-label");
        if (lab) lab.innerHTML = trackBadge(sel.value);
        showToast("Order status updated. The customer will see it right away.", "success");
      } catch (e) {
        showToast(e.message || "Update failed", "error");
      }
    });
  });
}

function renderAdminOrders(oBody, orders) {
  oBody.innerHTML = (Array.isArray(orders) ? orders : [])
    .map(
      (o) => `
    <tr>
      <td><code>${escapeHtml(o.order_code)}</code></td>
      <td>${escapeHtml(o.customer_name || "")}</td>
      <td style="max-width:200px;">${escapeHtml(o.products || "—")}</td>
      <td>${formatINR(o.total || 0)}</td>
      <td>${trackBadge(o.status)}</td>
      <td>${formatDateShort(o.created_at)}</td>
      <td>${trackButton(o.order_code)}</td>
    </tr>`
    )
    .join("") || "<tr><td colspan=\"7\">No orders.</td></tr>";
  bindTrackButtons(oBody);
}

async function loadAdminDashboard() {
  const statsRow = document.getElementById("adminStatsRow");
  const uBody = document.querySelector("#adminUsersTable tbody");
  const oBody = document.querySelector("#adminOrdersTable tbody");
  const promoForm = document.getElementById("adminPromoForm");
  const promoCodeInput = document.getElementById("adminPromoCodeInput");
  const promoDiscountInput = document.getElementById("adminPromoDiscountInput");
  const promoBody = document.querySelector("#adminPromosTable tbody");
  const pBody = document.querySelector("#adminProductsTable tbody");

  setTableLoading(uBody, 5);
  setTableLoading(oBody, 7);
  setTableLoading(promoBody, 6);
  setTableLoading(pBody, 5);

  const [statsResult, usersResult, ordersResult, promosResult, productsResult] = await Promise.allSettled([
    api.getDashboardStats(),
    api.getUsers(),
    api.getOrders(),
    api.getAdminPromoCodes(),
    api.getAdminProducts()
  ]);

  const stats = statsResult.status === "fulfilled" ? statsResult.value : null;
  const users = usersResult.status === "fulfilled" ? usersResult.value : [];
  const orders = ordersResult.status === "fulfilled" ? ordersResult.value : [];
  const promos = promosResult.status === "fulfilled" ? promosResult.value : [];
  const products = productsResult.status === "fulfilled" ? productsResult.value : [];

  if (ordersResult.status === "rejected") {
    showToast(ordersResult.reason?.message || "Failed to fetch orders.", "error");
  }
  if (usersResult.status === "rejected") {
    showToast(usersResult.reason?.message || "Failed to fetch users.", "warning");
  }
  if (promosResult.status === "rejected") {
    showToast(promosResult.reason?.message || "Failed to fetch promo codes.", "warning");
  }
  if (productsResult.status === "rejected") {
    showToast(productsResult.reason?.message || "Failed to fetch products.", "warning");
  }
  if (statsResult.status === "rejected") {
    showToast(statsResult.reason?.message || "Failed to fetch dashboard stats.", "warning");
  }

  if (statsRow && stats) {
    const cards = [
      ["👥", "Users", stats.totalUsers],
      ["📦", "Products", stats.totalProducts],
      ["📋", "Orders", stats.totalOrders],
      ["🌾", "Farmers", stats.registeredFarmers]
    ];
    statsRow.innerHTML = cards
      .map(
        ([icon, label, val]) => `
      <div class="stat-card">
        <div class="stat-icon green">${icon}</div>
        <div>
          <div class="stat-number">${Number(val || 0).toLocaleString("en-IN")}</div>
          <div class="stat-label">${escapeHtml(label)}</div>
        </div>
      </div>`
      )
      .join("");
  } else if (statsRow) {
    statsRow.innerHTML = "";
  }

  if (uBody) {
    uBody.innerHTML = (Array.isArray(users) ? users : [])
      .map(
        (u) => `
      <tr>
        <td>${u.id}</td>
        <td>${escapeHtml(u.name)}</td>
        <td>${escapeHtml(u.phone)}</td>
        <td>${escapeHtml(u.role)}</td>
        <td>${escapeHtml(u.location || "")}</td>
      </tr>`
      )
      .join("") || "<tr><td colspan=\"5\">No users.</td></tr>";
  }

  if (oBody) {
    renderAdminOrders(oBody, orders);
    startOrderPolling(() => api.getOrders(), (fresh) => renderAdminOrders(oBody, fresh));
  }

  if (promoBody) {
    renderAdminPromos(promoBody, promos);

    promoBody.querySelectorAll(".admin-delete-promo").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.getAttribute("data-promo-id"));
        if (!Number.isFinite(id) || id <= 0) return;
        const confirmed = window.confirm("Delete this promo code?");
        if (!confirmed) return;
        btn.disabled = true;
        try {
          await api.deletePromoCode(id);
          showToast("Promo code deleted.", "success");
          await refreshAdminPromosSection(promoBody);
        } catch (err) {
          showToast(err.message || "Could not delete promo code.", "error");
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  if (promoForm) {
    promoForm.onsubmit = async (e) => {
      e.preventDefault();
      const submitBtn = promoForm.querySelector('button[type="submit"]');
      const code = String(promoCodeInput?.value || "").trim().toUpperCase();
      const discountPercent = Number(promoDiscountInput?.value || 0);
      if (!/^[A-Z0-9]{3,20}$/.test(code)) {
        showToast("Promo code must be 3-20 letters/numbers.", "error");
        return;
      }
      if (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 90) {
        showToast("Discount must be an integer between 1 and 90.", "error");
        return;
      }
      try {
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Adding…";
        }
        await api.createPromoCode({ code, discountPercent });
        showToast("Promo code created.", "success");
        promoForm.reset();
        await refreshAdminPromosSection(promoBody);
      } catch (err) {
        showToast(err.message || "Could not create promo code.", "error");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Add promo";
        }
      }
    };
  }

  if (pBody) {
    pBody.innerHTML = (Array.isArray(products) ? products : [])
      .map(
        (p) => `
      <tr>
        <td>${p.id}</td>
        <td>${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.seller || "")}</td>
        <td>${formatINR(p.price)}</td>
        <td>${p.is_active ? "Yes" : "No"}</td>
      </tr>`
      )
      .join("") || "<tr><td colspan=\"5\">No products.</td></tr>";
  }
}
