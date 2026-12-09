---
name: push-to-production
description: Deploys the CMS application to the remote production server (192.168.8.60 / Huderma-server) via SSH when the user says "push to the production" or "deploy to production".
---

# Push to Production Workflow (`192.168.8.60`)

Whenever the user says **"push to the production"** (for either schema or code):

1. **NEVER stop the database:** `MSSQL$SQLEXPRESS03` and `ClinicDB` MUST NOT be stopped under any circumstances.
2. **NEVER touch database data:** Do NOT modify, insert, update, delete, truncate, or seed any data in the database unless the user explicitly instructs so AND only after issuing **two separate confirmation warning messages** and receiving explicit confirmation for each. Only non-destructive **schema changes** may be pushed.
2. **Ensure local changes are pushed to `origin/main` first** (if there are local commits/changes in `c:\Users\ASUS\source\repos\CMS` intended for production, confirm or push to `origin/main` before pulling on production).
3. **Connect to `192.168.8.60` via SSH** (`huderma-server\huderma`, Tailscale VPN).
4. **Stop application services** (never touching `MSSQL$SQLEXPRESS03`):
   - `W3SVC` (IIS / `iisreset /stop`)
   - `CMSServiceManager`
   - `Memurai` (if installed/running)
   - `CMSApi`
5. **Run the exact build & publish commands on `192.168.8.60`:**
   ```powershell
   cd C:\CMS
   git reset --hard HEAD
   git clean -fd
   git pull origin main
   New-Item -ItemType Directory -Force -Path "C:\CMS\src\CMS.API\wwwroot\uploads\receipts"
   dotnet publish src/CMS.API/CMS.API.csproj -c Release -o C:\CMS\publish\api
   New-Item -ItemType Directory -Force -Path "C:\CMS\publish\api\wwwroot\uploads\receipts"
   dotnet publish src/CMS.ServiceManager/CMS.ServiceManager.csproj -c Release -o C:\CMS\publish\service-manager
   dotnet publish src/CMS.API/CMS.API.csproj -c Release -o C:\inetpub\wwwroot\cms-api
   cd frontend/cms-web
   npm run build
   cd ..
   cd ..
   ```
6. **Start the services** that were stopped:
   - `Memurai` (if present)
   - `CMSApi`
   - `CMSServiceManager`
   - `W3SVC` (IIS / `iisreset /start`)
7. **Verify** all services are `Running` and confirm health.
