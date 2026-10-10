// Same-origin when served by Express (local http://localhost:5000 or Railway).
// Only falls back to localhost:5000 when the page is opened directly as file://.
const API_BASE_URL =
  window.SAC_API_BASE_URL ||
  (window.location.protocol === "file:" ? "http://localhost:5000" : "");

async function apiRequest(path, options = {}) {
  const token = localStorage.getItem("sac_token");
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (_networkError) {
    const err = new Error("Can't reach the server. Check your internet connection and try again.");
    err.network = true;
    throw err;
  }

  let data = {};
  try {
    data = await response.json();
  } catch (_error) {
    data = {};
  }

  if (!response.ok) {
    let message = data.message;
    if (response.status === 413) {
      message = "The data you sent is too large. If you added an image, try a smaller one (under 2 MB).";
    } else if (response.status === 429) {
      message = "Too many attempts. Please wait a minute and try again.";
    } else if (response.status >= 500) {
      message = "Something went wrong on our side. Please try again in a moment.";
    } else if (!message) {
      message = "Request failed. Please check your details and try again.";
    }
    const err = new Error(message);
    err.status = response.status;
    // Keep the server's raw message so session checks elsewhere keep working.
    err.serverMessage = data.message || "";
    err.sessionExpired =
      response.status === 401 &&
      /invalid or expired token|missing auth token/i.test(data.message || "");
    throw err;
  }

  return data;
}

/**
 * Show a friendly toast for any API error. If the login session expired,
 * clear it and send the user to the login page (then back to where they were).
 */
function handleApiError(error, fallback) {
  if (error && error.sessionExpired) {
    localStorage.removeItem("sac_token");
    sessionStorage.removeItem("sac_user");
    localStorage.removeItem("sac_user_cache");
    if (typeof showToast === "function") {
      showToast("Your session has expired. Please log in again.", "warning", 4000);
    }
    const here = window.location.pathname.split("/").pop() || "dashboard.html";
    setTimeout(() => {
      window.location.href = "login.html?next=" + encodeURIComponent(here);
    }, 1200);
    return;
  }
  if (typeof showToast === "function") {
    showToast((error && error.message) || fallback || "Something went wrong.", "error", 4500);
  }
}

const api = {
  register(payload) {
    return apiRequest("/register", { method: "POST", body: JSON.stringify(payload) });
  },
  login(payload) {
    return apiRequest("/login", { method: "POST", body: JSON.stringify(payload) });
  },
  getAuthUser() {
    return apiRequest("/auth/user");
  },
  logoutServer() {
    return apiRequest("/logout", { method: "POST" });
  },
  getUsers() {
    return apiRequest("/users");
  },
  updateUser(id, payload) {
    return apiRequest(`/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
  },
  deleteUser(id) {
    return apiRequest(`/users/${id}`, { method: "DELETE" });
  },
  getProducts() {
    return apiRequest("/products");
  },
  getAdminProducts() {
    return apiRequest("/products/admin");
  },
  getMyProducts() {
    return apiRequest("/products/mine");
  },
  createProduct(payload) {
    return apiRequest("/products", { method: "POST", body: JSON.stringify(payload) });
  },
  updateProduct(id, payload) {
    return apiRequest(`/products/${id}`, { method: "PUT", body: JSON.stringify(payload) });
  },
  deleteProduct(id) {
    return apiRequest(`/products/${id}`, { method: "DELETE" });
  },
  getOrders() {
    return apiRequest("/orders");
  },
  getPromoCodes() {
    return apiRequest("/promos");
  },
  validatePromoCode(code) {
    return apiRequest(`/promos/validate?code=${encodeURIComponent(String(code || ""))}`);
  },
  getAdminPromoCodes() {
    return apiRequest("/promos/admin");
  },
  createPromoCode(payload) {
    return apiRequest("/promos", { method: "POST", body: JSON.stringify(payload) });
  },
  deletePromoCode(id) {
    return apiRequest(`/promos/${id}`, { method: "DELETE" });
  },
  createOrder(payload) {
    return apiRequest("/orders", { method: "POST", body: JSON.stringify(payload) });
  },
  updateOrderStatus(orderCode, status) {
    return apiRequest(`/orders/${encodeURIComponent(orderCode)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
  },
  getOrderTracking(orderCode) {
    return apiRequest(`/orders/${encodeURIComponent(orderCode)}/tracking`);
  },
  payOrder(orderCode, details) {
    return apiRequest(`/payments/${encodeURIComponent(orderCode)}/pay`, {
      method: "POST",
      body: JSON.stringify(details || {})
    });
  },
  cancelPayment(orderCode) {
    return apiRequest(`/payments/${encodeURIComponent(orderCode)}/cancel`, { method: "POST" });
  },
  deleteOrder(orderCode) {
    return apiRequest(`/orders/${encodeURIComponent(orderCode)}`, { method: "DELETE" });
  },
  getDashboardStats() {
    return apiRequest("/stats/overview");
  }
};
