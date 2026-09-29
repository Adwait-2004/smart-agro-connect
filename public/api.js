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

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });

  let data = {};
  try {
    data = await response.json();
  } catch (_error) {
    data = {};
  }

  if (!response.ok) {
    throw new Error(data.message || "Request failed");
  }

  return data;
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
  deleteOrder(orderCode) {
    return apiRequest(`/orders/${encodeURIComponent(orderCode)}`, { method: "DELETE" });
  },
  getDashboardStats() {
    return apiRequest("/stats/overview");
  }
};
