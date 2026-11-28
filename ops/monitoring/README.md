# Monitoring: Prometheus + Grafana

Metrics from the backend, a ready-made Grafana dashboard, and three alert rules, all started with Docker Compose.

## How it fits together

- The backend serves metrics at `/actuator/prometheus` on its **management port** (`MANAGEMENT_PORT`, default
  `9091`), never on the public port. The endpoint also requires `Authorization: Bearer $METRICS_TOKEN`.
- Prometheus scrapes it every 15 s and keeps 15 days of data.
- Grafana starts with the Prometheus datasource, the **Azura** dashboard and the alert rules already loaded.

## Run it locally

1. Give the backend a scrape token. In `ai/.env`:
   ```
   METRICS_TOKEN=<openssl rand -hex 32>
   ```
2. Configure the stack:
   ```
   cd ops/monitoring
   cp .env.example .env   # same METRICS_TOKEN, plus a GRAFANA_ADMIN_PASSWORD
   docker compose up -d
   ```
3. Open http://localhost:3000 and sign in as `admin` with your password. The Azura dashboard is the home page.
   Prometheus itself is on http://localhost:9090 (Status > Targets should show `azura-backend` as UP).

`docker compose --profile db up -d` also starts a Postgres with pgvector on port 5432, which turns on long-term memory.

### Linux: target DOWN with "context deadline exceeded"

Containers reach your machine through `host.docker.internal`. A host firewall (for example `ufw`) usually blocks
that. Either allow Docker's networks to reach the management port:
```
sudo ufw allow from 172.16.0.0/12 to any port 9091 proto tcp
```
or run Prometheus and Grafana on the host network for local use only (create `docker-compose.override.yml`):
```yaml
services:
  prometheus:
    network_mode: host
    ports: !reset []
    extra_hosts: !reset []
    environment:
      METRICS_TARGET: localhost:9091
  grafana:
    network_mode: host
    ports: !reset []
    extra_hosts: ["prometheus:127.0.0.1"]
```

## What the dashboard shows

| Row | Panels |
| --- | --- |
| Overview | AI error rate, AI p95, users online, long-term memory on/off, refresh-token reuse in the last 24 h |
| AI replies | replies/min by outcome, p50/p95 duration, tokens/min (cost), pool usage, requests turned away |
| Long-term memory | recall and embedding time, memories added per prompt, embedding backlog |
| Sessions and realtime | refresh-token outcomes, STOMP sessions, online users |
| HTTP API | requests/s by status, slowest endpoints, 5xx |
| JVM and database | heap, other JVM memory, GC, database connection pool |

The ONNX embedding model uses native memory, which JVM metrics don't include; watch the container's memory
on Railway too.

## Alerts

Under Alerting > Alert rules, in the "Azura" folder:

- **AI replies failing**: more than 20% of replies failed over 10 minutes, sustained for 5 minutes.
- **AI queue nearly full**: the AI request queue is over 80% full for 2 minutes.
- **Refresh token reuse detected**: fires immediately. A replayed refresh token usually means a stolen cookie.

They notify Grafana's default contact point. Add email, Slack or Discord under Alerting > Contact points.

## Custom metrics

| Metric | Type | Labels |
| --- | --- | --- |
| `ai_reply_duration_seconds` | histogram | `outcome` (success, error), `streaming` |
| `ai_tokens_total` | counter | `type` (prompt, completion) |
| `ai_requests_rejected_total` | counter | `reason` (rate_limited, busy) |
| `ai_executor_active`, `ai_executor_queued`, `ai_executor_capacity` | gauge | |
| `ratelimit_rejected_total` | counter | `kind` (ai, auth, refresh) |
| `auth_refresh_total` | counter | `outcome` (issued, rotated, grace, reused, expired, revoked, unknown, missing, user_gone, logout, logout_all) |
| `rag_retrieval_duration_seconds`, `rag_embedding_duration_seconds` | histogram | |
| `rag_retrieval_hits` | summary | |
| `rag_embedding_backlog`, `rag_embedding_queue`, `rag_ready` | gauge | |
| `ws_sessions`, `presence_online` | gauge | |

Every metric carries `application="azura"` and `env` (from `APP_ENV`). No user or room ids are used as labels, so
the number of series stays small.

## Production (Railway)

Nothing here is deployed automatically. To monitor the live app:

1. Set `METRICS_TOKEN` and `APP_ENV=production` on the backend service. Leave `MANAGEMENT_PORT` at 9091 and don't
   expose it publicly: Railway only routes the public domain to `PORT`.
2. Add two services from Docker images, `prom/prometheus:v3.1.0` and `grafana/grafana:11.4.0`, with this folder's
   config. Point `METRICS_TARGET` at the backend's private address, `<backend-service>.railway.internal:9091`.
3. Attach a volume to each, for `/prometheus` and `/var/lib/grafana`, so data survives redeploys.
4. Give only Grafana a public domain, and use a strong `GRAFANA_ADMIN_PASSWORD`.

Railway health checks can use `/livez` or `/readyz` on the public port; `/actuator/health` moved to the management port.
