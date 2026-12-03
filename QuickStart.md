# Divvy Quick Start

## Try the hosted app

Open [Divvy on Railway](https://divvyserver-production.up.railway.app/). The API health check is at `/api/health`.

## Run locally (Windows PowerShell)

Prerequisites: Node.js 22.12+ and npm.

1. Install dependencies from the repository root:

   ```powershell
   npm install
   ```

2. In a terminal, start the local PostgreSQL database. It initializes `server/.pgdata` on first run and keeps running in that terminal:

   ```powershell
   npm run db:local
   ```

3. In a second terminal, point the app to that database and start the API and web client:

   ```powershell
   $env:DATABASE_URL = 'postgres://postgres:postgres@localhost:54329/divvy'
   npm run dev
   ```

   Migrations run automatically when the API starts. Open <http://localhost:5173/>.

If port `54329` is already in use, start PostgreSQL on another port and use the same port in `DATABASE_URL`:

```powershell
$env:LOCAL_PG_PORT = '54330'
npm run db:local
```

In the app terminal, set `DATABASE_URL` to `postgres://postgres:postgres@localhost:54330/divvy`.

If Vite cannot bind to port `5173`, run the API and client separately. For example, use port `4173`:

```powershell
# API terminal
$env:DATABASE_URL = 'postgres://postgres:postgres@localhost:54330/divvy'
$env:CLIENT_ORIGIN = 'http://127.0.0.1:4173'
npm run dev -w server
```

```powershell
# Client terminal
npm run dev -w client -- --host 127.0.0.1 --port 4173
```

Then open <http://127.0.0.1:4173/>.

## Tests and production build

From the repository root:

```powershell
npm test
npm run build
```
