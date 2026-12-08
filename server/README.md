# Veer Hanuman Express — TBMS Backend

Backend service for the Veer Hanuman Express Transport Broker Management System (TBMS), built with Express.js, Mongoose, and MongoDB Atlas.

---

## 1. Deployment on Render

### Step-by-Step Deployment
1. Log into your [Render Dashboard](https://dashboard.render.com).
2. Click **New +** and select **Web Service**.
3. Connect your GitHub repository: `https://github.com/just-ritesh-coder/vhebroker.git`.
4. Configure service settings:
   - **Name**: `vhe-tbms-backend`
   - **Region**: Singapore or Mumbai (nearest to your users for lowest latency)
   - **Branch**: `main`
   - **Root Directory**: `server`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/v1/health`
5. Click **Create Web Service**.

### Production Environment Variables
Set these in Render under **Environment**:
| Variable | Required | Description | Example / Notes |
|---|---|---|---|
| `NODE_ENV` | Yes | Runtime environment | `production` |
| `PORT` | Yes | HTTP port | `10000` (Render defaults to 10000) |
| `MONGODB_URI` | Yes | Atlas MongoDB connection string | `mongodb+srv://<user>:<password>@cluster.mongodb.net/vhe_tbms?retryWrites=true&w=majority` |
| `JWT_SECRET` | Yes | Secret for signing tokens | Minimum 32 random characters (e.g. generated via `openssl rand -hex 32`) |
| `JWT_EXPIRES_IN`| No | Token expiry duration | `8h` |
| `CORS_ORIGIN` | Yes | Permitted origins | Comma-separated list (e.g. `https://admin.yourdomain.com`). Note: Electron desktop (`Origin: null` from `file://`) is safely accepted by design because auth is Bearer-token gated. |

Proposal email provider configuration is server-side only. Use `EMAIL_PROVIDER=brevo` with `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and optional `BREVO_SENDER_NAME`; SMTP remains available with the existing `SMTP_*` variables. Keep `PROPOSAL_EMAIL_DRY_RUN=true` and `PROPOSAL_SCHEDULER_ENABLED=false` until production email has been explicitly approved and configured.

### MongoDB Atlas Network Access Note
In your [MongoDB Atlas Console](https://cloud.mongodb.com/):
1. Navigate to **Network Access** -> **IP Access List**.
2. Click **Add IP Address**.
3. If using Render without static outbound IPs, allow access from anywhere: `0.0.0.0/0` (secured with strong MongoDB username/password and SCRAM-SHA-256).
4. If on a Render plan with Static Outbound IP addresses, whitelist those specific Render IPs.

---

## 2. Backup & Restore Operations

### Automated Collection Backups
To export `admins`, `brokers`, and `vehicles` into a compressed gzip JSON file:
```bash
npm run backup
```
- Archive files are written to `server/backups/backup-<timestamp>.json.gz`.
- The script automatically maintains the **last 14 backups**, automatically pruning older files.
- **SENSITIVE FILE NOTICE**: Backup archives contain hashed admin credentials (`passwordHash`). They are strictly `.gitignored` and must never be exposed publicly.

### Database Restoration
Restores collections from an archive into an explicitly specified target database:
```bash
node scripts/restore.js <path-to-backup.json.gz> <target_database_name> [--confirm]
```
- **Safety Precaution**: The live production database is never targeted by default. You must explicitly name the target database and confirm the prompt.
- To test restoration in a staging database:
  ```bash
  node scripts/restore.js backups/backup-2026-11-10T06-48-17-002Z.json.gz staging_vhe_tbms
  ```

---

## 3. Security Maintenance & Token Rotation

### Rotating `JWT_SECRET`
If credentials or the signing secret need to be refreshed:
1. Generate a new 64-character secret:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Update `JWT_SECRET` in the Render Environment settings and save.
3. Render will redeploy the service automatically.
4. **Impact**: All active JWT tokens are immediately invalidated. All administrators must log in again with their email and password.

---

## 4. Connecting Desktop & Mobile Clients

The frontend client queries the backend through `src/services/api.js`, which reads the API URL configured via `VITE_API_BASE_URL` at build time.

### Local Development vs Production:
- **Local Dev**: `.env` specifies `VITE_API_BASE_URL=http://localhost:5000/api/v1`.
- **Before Building Production Desktop Installer (`.exe`)**:
  1. Open `.env` (or configure build environment).
  2. Set the Render backend URL:
     ```env
     VITE_API_BASE_URL=https://vhe-tbms-backend.onrender.com/api/v1
     ```
  3. Test building the frontend:
     ```bash
     npm run build
     ```
  4. Proceed with `npm run electron:build` to produce the packaged installer with the live production endpoint baked in.

