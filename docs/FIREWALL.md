# Firewall & Perimeter Security Guide

STARTUP_SIMULATOR implements a 4-layer defense-in-depth firewall architecture across the application, Docker network topology, reverse-proxy WAF, and host/cloud perimeter.

## Layer 1 — Docker Network Segmentation
[`docker/docker-compose.yml`](../docker/docker-compose.yml) separates containers into two bridge networks:
- **`internal_net` (`internal: true`)**: Isolated data plane for `mongo`, `redis`, `role-worker`, and `test`. Containers on `internal_net` alone cannot initiate or receive direct external network connections.
- **`edge_net`**: Application edge plane connecting `waf`, `web`, `frontend`, and `backend`.

## Layer 2 — Reverse Proxy & OWASP ModSecurity CRS WAF
[`docker/docker-compose.firewall.yml`](../docker/docker-compose.firewall.yml) adds `startup-simulator-waf` (`owasp/modsecurity-crs:nginx-alpine`) configured via [`docker/waf/default.conf.template`](../docker/waf/default.conf.template):
- Single HTTP ingress on port `8080` (configurable via `WAF_HTTP_PORT`).
- OWASP Core Rule Set (`MODSEC_RULE_ENGINE=On`, `PARANOIA=1`) blocking SQLi/NoSQLi, XSS, path traversal, dotfiles, and scanner probes before requests reach Next.js or FastAPI.
- Edge Nginx `limit_req_zone` rate limits (`15r/m` on `/api/auth/*`, `120r/m` general) and `client_max_body_size 5m`.
- Starts `backend` with `FIREWALL_TRUST_PROXY_HEADERS=true` so real client IPs from `X-Forwarded-For` are rate-limited accurately.

### Start the WAF-Protected Stack
```bash
docker compose -f docker/docker-compose.yml -f docker/docker-compose.firewall.yml --env-file docker/.env up -d
```

To run ModSecurity in audit-only tuning mode before blocking:
```bash
MODSEC_RULE_ENGINE=DetectionOnly docker compose -f docker/docker-compose.yml -f docker/docker-compose.firewall.yml --env-file docker/.env up -d
```

## Layer 3 — FastAPI + Redis Application Firewall
Implemented in [`backend/app/middleware/firewall.py`](../backend/app/middleware/firewall.py) and registered in [`backend/app/main.py`](../backend/app/main.py):
- **Host header allowlist** (`FIREWALL_ALLOWED_HOSTS`): rejects unknown `Host` headers (`400`).
- **Path & query attack-probe guard**: blocks null bytes, path traversal, `<script>`, SQLi probes, and `.env` / `/etc/passwd` probes (`403`).
- **Payload size cap** (`FIREWALL_MAX_BODY_BYTES=2MiB`, `FIREWALL_MAX_UPLOAD_BYTES=5MiB`): fast-fail on `Content-Length` plus streaming guard (`413`).
- **Tiered sliding-window rate limiter** (Redis-backed when `REDIS_URL` is configured, with automatic bounded in-memory fallback):
  - Auth tier (`FIREWALL_AUTH_RPM=20/min`)
  - AI/compute tier (`FIREWALL_AI_RPM=30/min`)
  - Standard API tier (`FIREWALL_API_RPM=240/min`)
  - `/health` and `/api/health` are exempt so container healthchecks are never throttled.
- **Strict CORS allowlists**: explicit HTTP methods and headers (`Authorization`, `Content-Type`, `X-Requested-With`, `Idempotency-Key`, `Accept`).
- **Security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `X-Firewall-Protected`.

## Layer 4 — Outbound Egress (SSRF) & AI Input Hygiene
Implemented in [`backend/app/core/egress_guard.py`](../backend/app/core/egress_guard.py):
- `validate_outbound_url()` enforces HTTPS, rejects embedded credentials, blocks loopback/private/link-local/cloud-metadata IPs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`, `fc00::/7`), and requires hostnames to match `EGRESS_ALLOWED_DOMAINS`.
- `sanitize_untrusted_text()` strips unsafe control characters, enforces length caps, and flags high-confidence prompt-injection patterns.

## Host / Cloud Production Perimeter Checklist
When deploying to a VM or cloud host:
1. **Default-deny inbound** on UFW / Windows Defender Firewall / Cloud Security Group; allow **only** `80/tcp` and `443/tcp` (plus SSH via VPN/bastion if self-hosted).
2. **Never expose** `3000`, `5173`, `8000`, `27017`, or `6379` to `0.0.0.0` in production — terminate TLS at Nginx/Cloudflare and route exclusively through `waf`.
3. Set `DEBUG=false`, strong `SECRET_KEY`, and strong `CREDENTIAL_MASTER_KEY` before starting production containers.
