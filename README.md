# Sophia Weddings Admin Dashboard (`wedding-dash`)

Serverless multi-tenant admin & client dashboard built with **Next.js 16 (App Router)**, **Supabase PostgreSQL**, and **Vercel** to connect and manage multiple wedding RSVP websites (such as `anesu-n-ntando-always-n-forever`).

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/IMPLEMENTATION_PLAN.md`](./docs/IMPLEMENTATION_PLAN.md) | Phased roadmap, dependencies, folder structure, env vars, Vercel deployment checklist |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | System context diagram, RBAC, secure site connection model, Contact Picker fallbacks, WhatsApp strategy, serverless design |
| [`docs/DATABASE.md`](./docs/DATABASE.md) | ER diagram, complete Supabase SQL schema, indexes, RLS policies, encryption format |
| [`docs/API_SPEC.md`](./docs/API_SPEC.md) | Full REST API contract, request/response examples, cron endpoint, and connected RSVP site contract |

## Core Capabilities

### Superadmin
- Connect & manage multiple independent RSVP websites (encrypted per-site admin tokens)
- Monitor **site alive** and **database alive** status (manual & scheduled via `cron-job.org` / Vercel Cron)
- **Close or extend** RSVP deadlines remotely
- Invite & revoke **client access** per site
- Audit log & future modular site editing (date, venue, schedule, dress code, gifts, FAQs)

### Client (Per Assigned Wedding Site)
- **Invite List Builder:** Multi-select phone contacts (Android Contact Picker API) with fallbacks for iPhone/desktop (`.vcf` vCard, `.csv`, manual add), E.164 normalization, and deduplication
- **WhatsApp Dispatch:** Send personalized invitations (with RSVP link & unique `?invite=` code) and follow-up reminders to pending guests via a sequential `wa.me` queue (optional Meta Cloud API in Phase 2)
- **RSVP Tracking:** Sync and inspect **Accepted**, **Declined**, **Pending**, and **Unmatched** responses with dietary notes & song requests
- **Guest, Table & Catering Calculator:** Live **Estimated vs Actual** headcount, tables needed (adjustable seats per table), meal cost per plate, decor/contingency, and venue capacity alerts

## Local Setup

```bash
npm install
npm run dev
```

See [`docs/IMPLEMENTATION_PLAN.md`](./docs/IMPLEMENTATION_PLAN.md) to provision Supabase, configure `.env.local`, and start Phase 0.
