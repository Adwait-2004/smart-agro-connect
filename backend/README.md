> **Deployment note:** the website now lives in `../public` and is served by Express. See `../DEPLOY.md`. Tables are created automatically on startup; `database.sql` is a local reset script only (it deletes data).

# Smart Agro Connect Backend

Node.js + Express + MySQL backend for the Smart Agro Connect frontend (HTML/CSS/JS).

This README matches the code in this `backend/` folder and how the frontend (`api.js`, `main.js`, `dashboard.html`) talks to it.

---

## 1) Tech stack

- **Runtime**: Node.js
- **Framework**: Express
- **Database**: MySQL (`mysql2/promise` pool)
- **Auth**: JWT (`jsonwebtoken`)
- **Password hashing**: `bcryptjs`
- **CORS**: `cors` (currently `origin: "*"`)
- **Env loading**: `dotenv`

---

## 2) Folder structure

```text
backend/
  README.md
  package.json
  database.sql
  .env
  src/
    server.js
    db.js
    middleware/
      auth.js
    routes/
      health.js
      auth.js
      users.js
      products.js
      orders.js
      stats.js
```

### What each file does

| File | Role |
|------|------|
| `src/server.js` | Express app, CORS, JSON body limit (`JSON_BODY_LIMIT`, default `15mb`), **dual URL mounts** (root paths + `/api/*` legacy), 404 handler, listens on `PORT` (default `5000`). |
| `src/db.js` | MySQL pool from `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. |
| `src/middleware/auth.js` | `requireAuth` — `Authorization: Bearer <token>`; `requireRole(['role', ...])` — returns `403` if `req.user.role` is not allowed. |
| `src/routes/health.js` | `GET /` when mounted — used only under **`/api/health`**. |
| `src/routes/auth.js` | `POST /register`, `POST /login`, `GET /user` (mounted as `/api/auth/user`), `POST /logout` (mounted as `/api/auth/logout`). Exports `currentUserHandler` for **`GET /auth/user`** at server root. **User CRUD is not here** — see `users.js`. |
| `src/routes/users.js` | Admin-only: `GET /`, `PATCH /:id`, `DELETE /:id` — mounted at **`/users`** and **`/api/users`**. |
| `src/routes/products.js` | Public listing, farmer “mine”, admin all, CRUD with soft delete. |
| `src/routes/orders.js` | Role-aware list (consumer / farmer / admin), create, **status update**, delete. |
| `src/routes/stats.js` | Aggregate counts for dashboards (`/stats/overview`). |
| `database.sql` | Schema, safe `products.image` migration, **`orders.status`** migration, reseed cleanup, admin seed. |

---

## 3) Base URLs (important)

The server exposes the **same route handlers** at two prefixes:

| Style | Example base | Typical use |
|-------|----------------|-------------|
| **Primary (spec)** | `http://localhost:5000` | Current frontend `api.js` |
| **Legacy** | `http://localhost:5000/api` | Older clients or tools |

Examples:

- Register: `POST http://localhost:5000/register` **or** `POST http://localhost:5000/api/auth/register`
- Current user: `GET http://localhost:5000/auth/user` **or** `GET http://localhost:5000/api/auth/user`
- Products: `GET http://localhost:5000/products` **or** `GET http://localhost:5000/api/products`

Root-only aliases wired in `server.js`: **`POST /login`**, **`POST /register`**, **`GET /auth/user`**, **`POST /logout`** (these forward or attach handlers so paths match the product spec without duplicating handler logic).

---

## 4) Setup

### Prerequisites

- Node.js 18+
- MySQL 8+ (script avoids `ADD COLUMN IF NOT EXISTS` for broader MySQL support)

### Install

```bash
cd backend
npm install
```

### Environment (`.env`)

```env
PORT=5000
DB_HOST=localhost
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=smart_agro_connect
JWT_SECRET=your_strong_secret
JSON_BODY_LIMIT=15mb
```

### Database

```bash
mysql -u <user> -p < database.sql
```

Re-running `database.sql` reapplies migrations (e.g. `orders.status`, `products.image`) and reseeds per script rules.

### Start

```bash
npm run start
# or
npm run dev
```

Server listens on **`http://localhost:<PORT>`** (default **5000**).

---

## 5) Data model (MySQL)

### `users`

`id`, `name`, `phone` (unique), `location`, `password_hash`, `role` (`consumer` \| `farmer` \| `admin`), `created_at`

### `products`

`id`, `seller_id`, `name`, `category`, `price`, `qty`, `unit`, `emoji`, `image` (LONGTEXT / base64), `description`, `is_active`, `created_at`

### `orders`

`id`, `order_code` (unique), `user_id`, customer/delivery fields, `payment_method`, `subtotal`, `delivery_charge`, `total`, **`status`** (`pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`; default `pending`), `created_at`

### `order_items`

`id`, `order_id`, `product_id`, `product_name`, `price`, `qty`, `unit`, `emoji`

**Notes**

- Images are stored as **base64** in `products.image`; large JSON needs the raised body limit.
- Product “delete” sets `is_active = 0`.
- Reseed script clears demo data and keeps one seeded admin (see `database.sql`).

---

## 6) API reference

Unless noted, send JSON and **`Authorization: Bearer <token>`** for protected routes.

### Health

| Method | Path (primary) | Path (legacy) |
|--------|------------------|-----------------|
| GET | — | **`/api/health`** → `{ status, message }` |

There is **no** root `/health` in the current `server.js`.

---

### Auth

| Method | Primary URL | Legacy URL | Auth | Description |
|--------|-------------|------------|------|----------------|
| POST | `/register` | `/api/auth/register` | No | Register; body: `name`, `phone`, `location`, `password`, optional `role` (`consumer` \| `farmer` \| `admin`). Returns `token` + `user`. |
| POST | `/login` | `/api/auth/login` | No | Login; body: `phone`, `password`, optional `role` (must match account if sent). Returns `token` + `user`. |
| GET | `/auth/user` | `/api/auth/user` | Yes | Returns `{ id, name, phone, location, role }` from DB. |
| POST | `/logout` | `/api/auth/logout` | Yes | Stateless JWT: returns `{ ok: true }`; client clears token. |

---

### Users (admin)

Mounted at **`/users`** and **`/api/users`**.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/users` or `/api/users` | Admin | List users. |
| PATCH | `/users/:id` | Admin | Partial update `name`, `location`, `role`. |
| DELETE | `/users/:id` | Admin | Delete user (cannot delete self). |

---

### Products

Mounted at **`/products`** and **`/api/products`**.

| Method | Path suffix | Auth | Description |
|--------|-------------|------|---------------|
| GET | `/` | No | Active products only (joins seller name). |
| GET | `/admin` | Admin | All products including inactive. |
| GET | `/mine` | Farmer / Admin | Logged-in seller’s active products. |
| POST | `/` | Farmer / Admin | Create product. |
| PUT | `/:id` | Owner farmer / Admin | Update product. |
| DELETE | `/:id` | Owner farmer / Admin | Soft delete (`is_active = 0`). |

---

### Orders

Mounted at **`/orders`** and **`/api/orders`**.

| Method | Path | Auth | Description |
|--------|------|------|---------------|
| GET | `/orders` | Yes | **Consumer**: own orders. **Farmer**: orders that include at least one line item tied to their `product_id`. **Admin**: all orders. Includes `products` (aggregated names) and `status`. |
| POST | `/orders` | Yes | Create order + line items in a transaction; sets `status` to `pending`. |
| PATCH | `/orders/:orderCode/status` | Farmer / Admin | Body: `{ "status": "<one of allowed>" }`. Farmer only if order includes their products; admin any. |
| DELETE | `/orders/:orderCode` | Yes | Owner or admin. |

Allowed `status` values: `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`.

---

### Stats

Mounted at **`/stats`** and **`/api/stats`**.

| Method | Path | Auth | Description |
|--------|------|------|---------------|
| GET | `/stats/overview` | No | Totals: users, farmers, consumers, active products, orders, `updatedAt`. |

---

## 7) Authentication flow

1. Client calls **`POST /login`** or **`POST /register`** (or `/api/auth/...`).
2. Server returns **JWT** (`7d` expiry) and **user** object.
3. Frontend stores **`localStorage.sac_token`** and **`sessionStorage.sac_user`** (see parent folder `main.js` / `validation.js`).
4. Protected calls send **`Authorization: Bearer <token>`**.
5. **`requireAuth`** verifies JWT and sets **`req.user`** (`id`, `name`, `role`, `phone` from payload).
6. **`requireRole`** enforces role on specific routes.
7. **`GET /auth/user`** refreshes the profile from MySQL (useful if role/data changed server-side).

---

## 8) Frontend integration (parent folder)

The static frontend uses **`api.js`** with:

```js
const API_BASE_URL = window.SAC_API_BASE_URL || "http://localhost:5000";
```

So paths are **primary** (no `/api` prefix): `/login`, `/register`, `/auth/user`, `/logout`, `/users`, `/products`, `/orders`, `/stats/overview`, etc.

Other client storage:

- **`localStorage.sac_cart`** — cart JSON (client-side).

UI behavior (not in this repo’s `backend/` but relevant):

- **`main.js`**: `syncAuthSession()` calls **`GET /auth/user`** when a token exists; **`renderNavbarAuthLinks()`** switches nav for guest vs logged-in; **`logoutUser()`** calls **`POST /logout`** then clears storage.
- **`dashboard.html`**: Role-based dashboard; redirects to **`login.html?next=dashboard.html`** if unauthenticated.
- **`validation.js`**: After login/register, redirects to **`dashboard.html`** (with safe `?next=` handling).

Override API host in the browser if needed:

```html
<script>window.SAC_API_BASE_URL = "http://127.0.0.1:5000";</script>
<script src="api.js"></script>
```

---

## 9) Behavior notes

- **Body size**: JSON limit avoids `PayloadTooLargeError` when uploading base64 images on products.
- **CORS**: `*` — tighten for production if you serve the UI from a fixed origin.
- **JWT**: Logout does not server-revoke tokens; invalid/expired tokens yield **401** on protected routes.
- **Orders list**: Farmer visibility is driven by **`order_items.product_id` → `products.seller_id`**.
- **Reseed / Safe updates**: `database.sql` uses key-based `DELETE` patterns compatible with MySQL Workbench safe-updates mode.

---

## 10) Troubleshooting

| Symptom | What to check |
|---------|----------------|
| **401 Missing auth token** | Send `Authorization: Bearer <token>`. |
| **401 Invalid or expired token** | Re-login; check `JWT_SECRET` matches the token issuer. |
| **403 Insufficient permissions** | User `role` vs route `requireRole`. |
| **Unknown column `status` on orders** | Re-run `database.sql` status migration block or `ALTER` manually. |
| **PayloadTooLargeError** | Lower image size or raise `JSON_BODY_LIMIT`. |
| **Cannot connect to DB** | `.env` credentials, MySQL running, database created. |
| **404 Endpoint not found** | Path typo; remember **health** is only under **`/api/health`**. |

---

## 11) npm scripts

From `backend/`:

```bash
npm run start
npm run dev
```

Both currently run `node src/server.js` (see `package.json`). You can change `dev` to use `nodemon` or similar if you want auto-restart during development.
