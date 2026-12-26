# Exocortex — Production Launch & First-10-Customers Playbook

> **Goal:** Go from working repository to **10 paying solo executive coaches / fractional executives / independent consultants at \$29–\$49/month** in 21 days — before writing another speculative feature.

---

## Phase A · 10-Minute Production Deployment Checklist

### 1. Apply Database Migrations on Live Supabase (REQUIRED BEFORE ANY EXTERNAL USER)
Open **Supabase Dashboard → SQL Editor** and execute in exact order:
1. [`supabase/migrations/028_close_cross_account_access.sql`](supabase/migrations/028_close_cross_account_access.sql) — converts RPCs to `SECURITY INVOKER`, revokes `anon` execute, enables RLS on `entity_state_ledger`.
2. [`supabase/migrations/029_commercial_billing_and_calendar.sql`](supabase/migrations/029_commercial_billing_and_calendar.sql) — creates RLS-locked `user_subscriptions`, `calendar_connections`, and `calendar_events`.

Verify Migration 028 closed anonymous access (must return `401` or `42501`, **NOT** `200 []`):
```bash
curl -i -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/search_entities" \
  -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"p_query":"test","p_user_id":"00000000-0000-0000-0000-000000000000"}'
```

### 2. Configure Vercel Production Environment Variables
Deploy the repo to Vercel (`vercel.json` automatically registers the 15-minute `/api/cron/pre-call-digest` cron and daily `/api/keepalive` cron) and configure:

| Variable | Purpose | Required for Launch? |
| :--- | :--- | :---: |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon key | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin client for webhooks, cron & account deletion | Yes |
| `NEXT_PUBLIC_APP_URL` | Production origin (e.g. `https://exocortex.yourdomain.com`) | Yes |
| `CRON_SECRET` | Long random secret authenticating Vercel Cron routes | Yes |
| `STRIPE_SECRET_KEY` | Stripe live secret key (`sk_live_...`) | Yes (for \$29/mo Pro) |
| `STRIPE_PRO_PRICE_ID` | Stripe recurring Price ID (`price_...`) | Yes (for \$29/mo Pro) |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (`whsec_...`) pointing to `/api/billing/webhook` | Yes (for \$29/mo Pro) |
| `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` | Google Cloud OAuth 2.0 Web Client (`calendar.readonly` + `userinfo.email`, redirect URI `/api/calendar/callback`) | Recommended (Pro) |
| `RESEND_API_KEY` & `EMAIL_FROM` | Automated 15-min pre-call email brief delivery | Recommended (Pro) |
| `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | Optional LLM for enhanced note structuring & `/ask` prose | Optional |
| `BACKUP_OWNER_USER_ID` | Leave **blank** on multi-tenant deployments | Single-owner only |

### 3. Configure Stripe Webhook & Billing Portal
1. In Stripe Dashboard → **Developers → Webhooks**, add endpoint `https://<your-domain>/api/billing/webhook` subscribing to:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`
2. In Stripe Dashboard → **Settings → Billing → Customer portal**, activate the self-serve portal so **Manage / Cancel Subscription** in `/settings` works immediately.

---

## Phase B · 14-Day Customer Validation Sprint (Target: 50 DMs → 10 Live Trials → 5–10 Paid)

### Ideal First Buyer Profile
- **Who:** Solo executive coaches, fractional CFOs/CTOs/CMOs, and independent executive recruiters managing **8–30 recurring client relationships** per month.
- **Why they care:** Their clients refuse recording bots (Otter, Fireflies, Fathom) on sensitive executive or M&A/hiring calls, yet showing up forgetting last call's ARR/burn/promise destroys credibility.

### 50-DM LinkedIn Outreach Script (Plain, Zero Hype)
> Hey [First Name] — quick question since you advise founders 1-on-1.
>
> A lot of executive coaches I talk to won't bring Fireflies/Otter bots onto confidential client calls, so before every session they end up digging through scattered Notion/Apple Notes trying to remember exact numbers and promises from 3 weeks ago.
>
> I built a small zero-bot tool where you dump a 60-second voice note right after hanging up, and 15 minutes before your next call it sends you a 1-page brief: *Last Discussed, Open Promises, What Changed*, with every line linked straight to your original note.
>
> Want a free link to try it on 2 client calls this week and tell me where it breaks?

### 15-Minute Live Zoom Onboarding Checklist
1. Have them open `https://<your-domain>/` (they land directly on the Exocortex welcome page).
2. Let them start in **Local Vault (Zero Account)** OR sign in with magic link.
3. Have them click **`+ New Client`** for 1 real upcoming client and dictate/type one 60-second memory of their last call.
4. **Watch silently** where they hesitate, what phrasing failed to parse, or what button they look for. Write down every friction point — do not explain away flaws.
5. Follow up 5 days later: *"Did you open your brief before your next call with [Client]?"*
6. After 2 real calls, send the Stripe Pro upgrade link inside `/settings` (\$29/month).

---

## Phase C · Honest Week-3 Decision Gate

| Week-3 Outcome | Decision |
| :--- | :--- |
| **≥ 5 strangers pay \$29+/mo AND open `/brief` before ≥ 2 calls/week** | **Scale:** Add Outlook/Microsoft 365 Calendar, mobile PWA push alerts, Notion/HubSpot sync, and raise Pro to \$49–\$79/mo (1,055–1,700 paying users = \$1M ARR). |
| **Users love the problem, hate capture friction** | **Tighten the loop:** Add WhatsApp / iOS Shortcut / forward-by-email note capture directly into client threads. |
| **< 2 of 50 target coaches care enough to try it twice** | **Pivot the wedge cleanly** (e.g., boutique recruiting pipelines, wealth advisors, or patient-prep clinics) before spending another quarter writing code. |
