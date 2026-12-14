# Kalemlique Auth API (Cloudflare Workers + D1 + Cloudflare Email Sending)

Passwordless **Email + 6-digit OTP** authentication, globally unique `@username` directory, and server-side Team Vault invites for Kalemlique.

## Production Deployment

- **Worker URL:** `https://kalemlique-auth-api.uluckaymak.workers.dev`
- **D1 Database:** `kalemlique-auth-db` (`596eaef6-3ac2-4881-b7d3-2ce5e1a15db5`)
- **Email Sending:** Native Cloudflare Email Sending (`send_email` binding `EMAIL`) via `mail.uluckaymak.com` (`Kalemlique <noreply@mail.uluckaymak.com>`).
  - Note: While the Cloudflare account is on the Free Email Sending tier (`recipient_mode: "verified_only"`), emails deliver to verified destination addresses (`cf email-routing addresses list` / `cf email-routing addresses create --email ...`). Upgrading to Workers Paid enables sending to any external recipient.
  - Optionally set `RESEND_API_KEY` as a Worker secret to use Resend as a fallback provider.

## Re-deploy / Manage

```bash
cd workers/auth-api
npm install
npm run typecheck
npx wrangler deploy
```

## Local Development

```bash
cd workers/auth-api
npm run db:migrate:local
npx wrangler dev --var DEV_MODE:true
```
