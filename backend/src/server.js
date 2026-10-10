const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

const { getJwtSecret, isProduction } = require("./config");
const { initDb } = require("./initDb");
const { syncOrderProgress } = require("./tracking");

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const productRoutes = require("./routes/products");
const orderRoutes = require("./routes/orders");
const promoRoutes = require("./routes/promos");
const healthRoutes = require("./routes/health");
const statsRoutes = require("./routes/stats");
const paymentRoutes = require("./routes/payments");
const { requireAuth } = require("./middleware/auth");

// Fail fast on a missing/weak JWT secret in production.
getJwtSecret();

const app = express();
const port = Number(process.env.PORT || 5000);

// Railway terminates HTTPS in front of the app.
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  cors({
    // Frontend is served from the same origin in production, so CORS is only
    // needed for local file:// use. Set CORS_ORIGIN to lock it down if desired.
    origin: process.env.CORS_ORIGIN || "*"
  })
);
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT || "15mb" }));
app.use(express.urlencoded({ extended: true, limit: process.env.JSON_BODY_LIMIT || "15mb" }));

// Health check first so it never depends on anything else.
app.use("/api/health", healthRoutes);

// Spec-style paths (no /api prefix)
app.use("/products", productRoutes);
app.use("/orders", orderRoutes);
app.use("/promos", promoRoutes);
app.use("/users", userRoutes);
app.use("/stats", statsRoutes);
app.use("/payments", paymentRoutes);

app.post("/login", (req, res, next) => authRoutes(req, res, next));
app.post("/register", (req, res, next) => authRoutes(req, res, next));
app.get("/auth/user", requireAuth, authRoutes.currentUserHandler);
app.post("/logout", requireAuth, (req, res, next) => authRoutes(req, res, next));

// Legacy /api/* (kept for older clients)
app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/promos", promoRoutes);
app.use("/api/users", userRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/payments", paymentRoutes);

// Serve ONLY the public/ folder (HTML, CSS, JS). Backend code, SQL dumps and
// .env live outside it and can never be requested by URL.
const publicDir = path.join(__dirname, "..", "..", "public");
app.use(express.static(publicDir, { dotfiles: "deny" }));

app.use((_req, res) => {
  res.status(404).json({ message: "Endpoint not found" });
});

// Start listening immediately so the platform health check passes while the
// database is still coming up; schema setup retries in the background.
app.listen(port, () => {
  console.log(
    `Smart Agro Connect listening on port ${port} (${isProduction ? "production" : "development"})`
  );
  initDb()
    .then(() => {
      // Simulated tracking: move orders to their next phase once it is due.
      const tick = () =>
        paymentRoutes
          .expireUnpaidOrders()
          .catch((e) => console.error("[expire unpaid]", e.message))
          .then(() => syncOrderProgress())
          .catch((e) => console.error("[tracking sync]", e.message));
      tick();
      setInterval(tick, 60 * 1000).unref();
    })
    .catch((error) => {
      console.error("[fatal] Database initialisation failed:", error.message);
      process.exit(1);
    });
});
