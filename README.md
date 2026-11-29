# SaDecBloom — Founder Admin OS & Mobile Field PWA (SC02-A Local Build)

Internal operating system for SaDecBloom B2B field discovery governance, evidence verification, budget control, and sanitized Orca engineering task handoff.

## Execution Boundary
- **ADMIN_LOCAL_BUILD:** `AUTHORIZED` (synthetic data only)
- **ADMIN_REAL_FIELD_DATA:** `HOLD_PENDING_APPLICABLE_CLEARANCE`
- **SELLER_MVP_BUILD / PRODUCTION:** `HOLD`

## One-Command Startup & Shutdown
```bash
pnpm install
pnpm build
pnpm start    # Starts API (http://127.0.0.1:4101) + Admin/Field PWA (http://127.0.0.1:4100)
pnpm stop     # Stops tracked local processes cleanly
```

## URLs
- **Founder Admin OS:** `http://127.0.0.1:4100/admin/overview`
- **Mobile Field PWA:** `http://127.0.0.1:4100/field/today`
- **API Health / Version:** `http://127.0.0.1:4101/api/health`, `http://127.0.0.1:4101/api/version`

## Verification & Operations
```bash
pnpm typecheck          # Strict TypeScript check (0 :any)
pnpm test               # E2E-01..29 + 15 security threat negative tests + backup/restore
pnpm db:backup          # Local SQLite backup to data/backups/
pnpm db:restore <file>  # Restore local SQLite from backup
```
