# Security Policy — Filamentify v2.0

## Threat Model & Built-in Protections

Filamentify is designed for **trusted local-area networks (LAN)** and self-hosted private deployments managing physical 3D printers.

### 1. Timing-Safe Admin Authentication (`apps/server/src/auth.ts`)
- Every `/api/*` endpoint (except `/api/ping`) and static `/uploads/*` file download requires `ADMIN_TOKEN`.
- Token verification hashes both values with SHA-256 and compares fixed-length digests via `crypto.timingSafeEqual`, preventing timing side-channel leaks.
- **Production requirement:** Replace the default `dev-admin-token-change-me` in `.env` with at least 32 bytes of cryptographically random entropy.

### 2. Hardened 3D Model & Media Upload Validation (`apps/server/src/security.ts`)
- **Binary & ASCII STL Verification:** Rejects spoofed files renamed to `.stl`. Binary STLs must satisfy the exact invariant `84 + triangleCount * 50 === buffer.length` (with `triangleCount > 0`); ASCII STLs must begin with `solid` and contain valid facet/endsolid tokens without NUL bytes.
- **3MF OPC Archive Verification:** `.3mf` uploads must match ZIP PK magic bytes (`50 4B 03 04`).
- **Executable / Script Rejection:** Explicitly rejects ELF, PE/MZ, Mach-O, shebang (`#!`), HTML, and script headers before persisting uploads.
- **Path Traversal Guard:** Uploaded filenames are regenerated with UUIDs and resolved inside `UPLOADS_DIR`.

### 3. Printer Credential Hygiene (`apps/server/src/routes/farm.ts`)
- Bambu Lab 8-digit LAN Access Codes and Moonraker/OctoPrint/PrusaLink API keys are persisted only in the local SQLite database and **never returned in cleartext** by `GET /api/printers` or `/api/farm/stream` (always masked as `••••••••` with `hasCredentials: true`).
- Never expose port `3001` or LAN printer MQTT ports directly to the public Internet; place remote access behind a VPN (WireGuard/Tailscale) or reverse proxy with TLS.

### 4. CORS & Rate Limiting
- Strict origin allow-list controlled via `CLIENT_ORIGIN`.
- General API routes enforce sliding-window rate limits while excluding long-lived authenticated SSE telemetry connections (`/api/farm/stream`).

---

## Dependency Hygiene

Both `apps/server` and `apps/client` are audited continuously in CI and via GitHub Dependabot (`npm audit` = **0 vulnerabilities**).

## Reporting a Vulnerability

Please report security issues privately via **GitHub Security Advisories** on `beydah/filamentify` rather than opening a public issue. Include reproduction steps, affected endpoint/file, and impact assessment.
