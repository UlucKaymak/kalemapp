# Kalemlique Serverless Teamspace Server (Cloudflare Workers + D1 + Durable Objects)

Zero-email **Ed25519 cryptographic ID** authentication, Matrix-style **`!spc_<id>:<host>`** Teamspaces, RBAC member rosters (with profile photos & cursor colors), and SQLite-backed **Durable Object (`TeamspaceRoom`)** real-time Vault sync.

## Live Production Deployment (Cloudflare Free Tier — \$0)

- **Homeserver URL:** `https://kalemlique-auth-api.uluckaymak.workers.dev`
- **Discovery Endpoint:** `GET /.well-known/kalemlique/server`
- **D1 Database:** `kalemlique-auth-db` (`596eaef6-3ac2-4881-b7d3-2ce5e1a15db5`)
- **Durable Object:** `TeamspaceRoom` (`new_sqlite_classes`, WebSocket Hibernation)

## API Endpoints

- `GET /health` & `GET /.well-known/kalemlique/server`
- `POST /v1/auth/challenge` & `POST /v1/auth/verify` (Ed25519 challenge-response, zero email)
- `GET /v1/auth/me`, `PATCH /v1/users/me`, `GET /v1/users/check-username`, `POST /v1/auth/logout`
- `POST /v1/spaces`, `GET /v1/spaces`, `POST /v1/spaces/join`, `GET /v1/spaces/:spaceId`
- `POST /v1/spaces/:spaceId/invites` (shareable `inv_*` code + `kalemlique://join/...` link)
- `POST /v1/spaces/:spaceId/members` (add by `usr_...` User ID) & `PATCH /v1/spaces/:spaceId/members/:userId`
- `GET /v1/spaces/:spaceId/snapshot`, `GET /v1/spaces/:spaceId/changes?since=<rev>`, `POST /v1/spaces/:spaceId/push`, `GET /v1/spaces/:spaceId/ws`

## Re-deploy / Self-Host

```bash
cd workers/auth-api
npm install
npm run typecheck
npx wrangler deploy
```
