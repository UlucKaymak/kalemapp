# Kalemlique Auth API (Cloudflare Workers + D1 + Resend)

Passwordless **Email + 6-digit OTP** authentication, globally unique `@username` profiles, and Team Vault email invitations for Kalemlique.

## Local Development

```bash
cd workers/auth-api
npm install
npm run db:migrate:local
npm run dev
```

In local dev (`DEV_MODE: "true"` in `wrangler.jsonc`), 6-digit OTP codes are logged to the Worker console and returned as `devOtp` so you can test the full sign-in flow locally at `http://127.0.0.1:8787` without needing an email provider key.

## Production Deployment (Cloudflare + Resend)

```bash
cd workers/auth-api
npx wrangler d1 create kalemlique-auth
# Paste the returned database_id into wrangler.jsonc and set DEV_MODE to "false"
npm run db:migrate:remote
npx wrangler secret put SESSION_SECRET
npx wrangler secret put RESEND_API_KEY
npm run deploy
```

Then set your deployed Worker URL (`https://kalemlique-auth-api.<subdomain>.workers.dev`) in **Kalemlique → Settings → My Profile → Server URL** (or build with `KALEMLIQUE_AUTH_URL`).
