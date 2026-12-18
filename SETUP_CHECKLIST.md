# RODROW Deployment & Integration Checklist

## 1. Firebase Authentication & Hosting
1. Open **Firebase Console → Authentication → Sign-in method**:
   - Enable **Email/Password** (leave Email link passwordless optional).
   - Enable **Google** (set support email).
   - Optional: Enable **Phone** if using SMS OTP.
2. Under **Authentication → Settings → Authorized domains**:
   - Add your static GitHub domain (e.g. `username.github.io` or custom domain).
3. Under **Authentication → Templates**:
   - Customize **Email address verification**, **Password reset**, and **Email address change** templates.

## 2. Cloudflare Worker (`worker.js`) for Brevo Transactional Emails
1. Deploy `worker.js` using Wrangler:
   ```bash
   npx wrangler deploy worker.js --name rodrow-email-worker --compatibility-date 2026-01-01
   ```
2. Set Worker secret & variables (never store `BREVO_API_KEY` in frontend code):
   ```bash
   npx wrangler secret put BREVO_API_KEY
   ```
   Configure non-secret Worker vars in Cloudflare Dashboard (or `wrangler.toml`):
   - `SENDER_EMAIL`: `orders@yourdomain.com` (must match your verified Brevo sender domain)
   - `SENDER_NAME`: `RODROW`
   - `ALLOWED_ORIGINS`: `https://username.github.io,https://yourdomain.com`
3. Paste your Worker URL (e.g. `https://rodrow-email-worker.your-subdomain.workers.dev/send-email`) into **Admin Panel → Settings → Brevo Transactional Email Worker URL**.

## 3. Brevo Custom Domain DNS Records
In **Brevo → Senders, Domains & Dedicated IPs → Domains → Add a domain**:
- Add the **DKIM** TXT record provided by Brevo.
- Add or update your **SPF** TXT record (`include:spf.brevo.com`).
- Add the **DMARC** TXT record (`_dmarc.yourdomain.com`).
- Add a matching verified Sender email (`orders@yourdomain.com`) once DNS shows **Authenticated**.
