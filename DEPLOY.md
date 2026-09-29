# Deploying Smart Agro Connect on Railway

One Railway web service (Express serves the website **and** the API) + one Railway MySQL service.
No manual SQL import is needed: the app creates its tables on startup.

## 0. What is in this project

```
smart-agro-connect/
├── public/            <- website (HTML, CSS, JS). The ONLY folder served to the internet
├── backend/           <- Express API (never served as files)
├── scripts/           <- health-check.js (npm run check)
├── railway.json       <- build/start/health-check config for Railway
├── package.json
├── .gitignore
└── DEPLOY.md
```

## 1. Test locally first

1. Have MySQL running locally and create an empty database: `CREATE DATABASE smart_agro_connect;`
2. Copy `backend/.env.example` to `backend/.env` and fill in your local values
   (add `ADMIN_PHONE` / `ADMIN_PASSWORD` to get an admin login).
3. From the project root:
   ```
   npm run install:backend
   npm start
   ```
4. Open http://localhost:5000 (not the HTML file directly).

### Quick local dev (recommended)

```
npm run setup        # installs backend dependencies
# edit backend/.env -> set DB_PASSWORD to your local MySQL root password
npm run seed:admin   # creates tables + the local admin user in the database
npm run dev          # starts the server with auto-restart on file changes
```

`backend/.env` is pre-filled with a local admin login (`ADMIN_PHONE` / `ADMIN_PASSWORD`).
It is git-ignored and is for local development only - on Railway use your own strong values.

## 2. Push to GitHub (private repo)

```
git init
git add .
git status        # confirm: no .env, no node_modules, no .sql dumps
git commit -m "Smart Agro Connect"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/smart-agro-connect.git
git push -u origin main
```

## 3. Railway

1. **New Project -> Deploy from GitHub repo** -> pick the repo.
2. **+ New -> Database -> MySQL** (in the same project).
3. Open the **web service -> Variables** and add:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `MYSQL_URL` | `${{MySQL.MYSQL_URL}}` (use "Add Reference" if your MySQL service is named differently) |
| `JWT_SECRET` | output of `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `ADMIN_PHONE` | phone number you want for the admin login |
| `ADMIN_PASSWORD` | a strong password (8+ chars) |

   Do **not** set `PORT`. Do **not** enable MySQL public networking.
   Build/start commands and the `/api/health` health check come from `railway.json`.
4. **Settings -> Networking -> Generate Domain**.
5. Verify:
   - `https://YOUR-DOMAIN/` shows the homepage
   - `https://YOUR-DOMAIN/api/health` -> `{"status":"ok",...}`
   - `https://YOUR-DOMAIN/api/health/db` -> `{"status":"ok","database":"connected"}`
   - Log in on the Admin tab with `ADMIN_PHONE` / `ADMIN_PASSWORD`.
6. After the admin account exists you may remove `ADMIN_PASSWORD` from Variables.

## 4. Functional test (use the live site)

Register a consumer and a farmer -> farmer adds a product -> consumer adds to cart and orders ->
farmer sees the order -> admin dashboard shows users/orders.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Deploy crashes: `JWT_SECRET must be set` | Add `JWT_SECRET` (16+ chars) |
| `[init] Database not ready ... ENOTFOUND` | `MYSQL_URL` reference is wrong/missing, or MySQL service still starting |
| Site loads but login says "Request failed" | Check `/api/health/db` and the deploy logs |
| No admin can log in | `ADMIN_PHONE` + `ADMIN_PASSWORD` must be set *before* the first start with an empty users table (or when no admin exists) |

## Your old data

`backup.sql` and `smart_agro_connect_dump.sql` (about 28 MB each, real user data) were deliberately left out of
this ZIP and are git-ignored. Keep them somewhere private. You do not need them for a fresh deployment.
`backend/database.sql` is kept only as a **local reset script** - it deletes all data, so never run it on Railway.
