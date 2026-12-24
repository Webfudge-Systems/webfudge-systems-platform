# Fudge Ads

Ad management for Webfudge customers: connect an ad account, build campaigns, keep a library of creatives and audiences, read reports, and send form leads to Fudge Grow. Works with **Meta** and **Google Ads** on the same screens.

SaaS only. It runs on port **3011** and is deployed from the `saas` branch only (`vercel.json`). `scripts/saas-only.js` makes `dev`, `build` and `start` do nothing unless `NEXT_PUBLIC_PLATFORM_MODE=saas`, so the Internal build skips it.

## Status: test mode

**Nothing here calls a real ad API or spends money.** Every ad account, Meta or Google, runs through a mock provider and is labelled "Test mode" in the UI. This is deliberate: a real Meta or Google connection needs an app review (Google also needs a developer token), business verification and real credentials that must not live in this repo.

| Area | Real | Mocked |
| --- | --- | --- |
| Screens, forms, validation, roles, plan gating | Real | |
| Data model, multi-organization isolation, subscription gating | Real | |
| Campaign builder: the draft tree, publish checks (budget floor, headline and text length, link format, countries, placements or networks, minimum age) | Real rules, with each platform's own numbers (Meta: 40 and 500 characters, 100 minimum. Google: 30 and 90 characters, 50 minimum, adults only, Search ads need no image) | |
| Connecting an account | | Two sample accounts per platform (Meta `act_TEST_1001`, `act_TEST_2002`; Google `gads_TEST_123-456-7890`, `gads_TEST_234-567-8901`) |
| Campaigns, ad sets, ads, creatives and audiences on first connect | | Sample set, so every screen has something to show |
| Spend, impressions, clicks, results, ROAS, breakdowns | | Deterministic numbers for the last 60 days |
| Publishing, pausing, resuming | State changes in our database only | Nothing is sent to Meta |
| Creative upload | Real: files go through Strapi's `/upload` (S3 when `AWS_S3_BUCKET` is set, local disk otherwise); type and size are checked | Nothing is sent to Meta or Google, so there is no platform asset review. Videos have no thumbnail yet |
| Lead-form leads (Meta instant forms, Google lead forms) | | Sample leads arrive on sync |
| Leads to Grow | Real: they go through the same intake as every other lead source, deduplicated on email or phone | |
| Google Ads | Provider, rules and screens | Accounts, campaigns and numbers come from the mock, like Meta |

`ADS_TRANSPORT` selects the provider transport. The only value that works today is `mock` (the default). Any other value is refused with `PROVIDER_NOT_ENABLED` rather than silently falling back, so a half-configured environment cannot look live.

## What you need to set up for live Meta and Google

Not done, and not possible from this repo alone:

1. A **Meta developer app** with the Marketing API product, and **business verification** for the Webfudge Meta Business portfolio.
2. **App review** for `ads_management`, `ads_read`, `business_management`, `pages_show_list`, `pages_read_engagement` and `leads_retrieval` (Advanced Access, so customers' accounts can connect).
3. A **Facebook Login for Business** redirect to the Ads app, and a place to keep each customer's long-lived token **encrypted** (the Connect credentials key pattern in `apps/backend/src/utils` is the model).
4. A webhook subscription for `leadgen` so leads arrive without polling.
5. A live provider in `apps/backend/src/utils/ads/providers.js` that implements the same methods as the mock (`connect`, `publish`, `setStatus`, `structure`, `insights`, `leads`), then allow it behind `ADS_TRANSPORT=live`.

For **Google Ads** also: a Google Cloud project with the Google Ads API enabled, an OAuth consent screen verified for the `adwords` scope, a **developer token** (applied for in a Google Ads manager account and approved by Google, Basic or Standard access), the same encrypted token storage as above, and a lead form webhook for lead form extensions.

For **uploads**, set `AWS_S3_BUCKET`, `AWS_REGION`, the AWS keys and `CDN_URL` on the backend. Without a bucket the backend now keeps files in `public/uploads` on its own disk, which is fine for development and not for a host with a throwaway filesystem.

Keys and tokens go in the host's environment variables only. Never in the repo, never in a seed file that is committed.

## Screens

| Route | What it is |
| --- | --- |
| `/` | Greeting, spend, results, cost per result and ROAS against the previous period, a spend chart, top campaigns, and a "Get set up" list |
| `/accounts` | Connected ad accounts and an account-first guide: the Meta pages to open and what to create there, then connect |
| `/campaigns` | Table with status tabs, search, objective and account filters; pause, resume, delete drafts |
| `/campaigns/[id]` | Totals, ad sets and ads, publish or pause |
| `/campaigns/new`, `/campaigns/[id]/edit` | Five-step guided form (Basics, Budget, Audience, Ads, Review) with a live ad preview; save a draft at any step; publishing lists every problem at once |
| `/creatives` | Library with type tabs and tag search |
| `/audiences` | Saved audiences and lookalikes (Business plan) |
| `/leads` | Instant-form leads and "Send to Grow" |
| `/reports` | Date range (presets or custom), ad account, breakdown (Business plan), trend chart, table, CSV export |
| `/settings` | Ad accounts, billing and plan, team and roles |

## Roles

Derived from the organization role, in `lib/roles.js` and mirrored in `apps/backend/src/utils/ads/roles.js` (a test fails if they drift).

| Role | Can |
| --- | --- |
| Viewer (anyone else in the workspace) | See campaigns, creatives, audiences, reports and leads |
| Manager | Build and edit campaigns, creatives and audiences; send leads to Grow |
| Admin | Connect and disconnect ad accounts, settings, team |
| Owner | Billing and plan |

## Plans

Ad spend is billed by Meta, never by us. Fudge Ads plans (`saas-catalog.js`): **Pro** (1 ad account, 3 people) and **Business** (5 ad accounts, 10 people, report breakdowns, lookalike audiences). Trials get the Business set. Limits and features live in `saas-plans.js`; the API answers `PLAN_AD_ACCOUNT_LIMIT` and `PLAN_FEATURE_REQUIRED`, which the UI turns into an upgrade prompt.

## Backend

`apps/backend/src/api/ads` (routes, controller), `src/utils/ads` (`service.js`, `providers.js`, `roles.js`). Eight content types: ad account, campaign, ad set, ad, creative, audience, report snapshot, lead. Everything is scoped to the organization and gated by the app subscription (`ads` in `RESOURCE_APPS`, answering `APP_NOT_SUBSCRIBED`).

## Run

```bash
npm run dev:ads                                   # port 3011
NEXT_PUBLIC_PLATFORM_MODE=saas NEXT_PUBLIC_API_URL=http://localhost:1337 npm run build -w @webfudge/ads
npm test -w @webfudge/ads                         # roles, build guard, provider, reports, builder
npm run test:ads --workspace=apps/backend         # API on a real Strapi + throwaway SQLite
```

Environment: `NEXT_PUBLIC_PLATFORM_MODE=saas`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_ADS_APP_URL` (default `http://localhost:3011`), and on the backend `PLATFORM_MODE=saas`. The backend must allow the Ads origin in CORS (`localhost:3011` is already in `config/middlewares.js`; add the production origin to `CORS_ORIGINS`).

## Not done

- The Ads page on the landing site (Invoice has none either).
- Live Meta and Google transports (see above).
- Video thumbnails and a per-file malware scan on uploads. Uploaded files can be referenced by id from any organization, so treat an upload URL as public, as it is on S3.
