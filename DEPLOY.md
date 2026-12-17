# Deploying Cadence to Production

Recommended stack:
- **Frontend:** Vercel (`apps/web`)
- **Backend + JobSpy Scraper:** Hostinger VPS (via Docker Compose) or Azure Container Apps
- **Database:** Built-in SQLite WAL on a persistent VPS volume (`/app/data/cadence.db`) or **Neon PostgreSQL** (recommended over MongoDB because Cadence uses Drizzle ORM with relational foreign keys)

---

## 1. Deploy Backend on Hostinger VPS

1. SSH into your Hostinger VPS and install Docker + Docker Compose.
2. Clone the repository:
   ```bash
   git clone https://github.com/adityasinhaa01/cadence-ai.git
   cd cadence-ai
   ```
3. Create `.env`:
   ```bash
   CORS_ORIGIN=https://your-app.vercel.app
   ```
4. Start both the Fastify API (`:3001`) and Python JobSpy bridge (`:8000`):
   ```bash
   docker compose up -d --build
   ```
5. Put **Nginx** or **Caddy** in front of `127.0.0.1:3001` with HTTPS (e.g., `api.yourdomain.com`).

---

## 2. Deploy Frontend on Vercel

1. Import `adityasinhaa01/cadence-ai` in Vercel.
2. Set **Root Directory** to `apps/web` (or keep monorepo root and set Build Command to `pnpm --filter @cadence/shared build && pnpm --filter @cadence/web build`, Output Directory `apps/web/dist`).
   - Easiest monorepo settings in Vercel:
     - **Install Command:** `pnpm install`
     - **Build Command:** `pnpm --filter @cadence/shared build && pnpm --filter @cadence/web build`
     - **Output Directory:** `apps/web/dist`
3. Add Environment Variable in Vercel:
   - `VITE_API_URL=https://api.yourdomain.com`
4. Deploy! `apps/web/vercel.json` handles SPA rewrites automatically.

---

## 3. First Admin Account

- Visit your deployed Vercel URL and sign up — the **first registered user** is automatically assigned the `admin` role and gets access to the **Admin Console** alongside their own personal workspace.
