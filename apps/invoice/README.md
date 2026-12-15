# Fudge Invoice (`@webfudge/invoice`)

Free invoicing app, the FudgeOS wedge (P1). **SaaS only.** Port 3010.

- Base scaffold only: shell, sign-in, org scoping, roles, plan gate, theme. No invoice features yet.
- Every script goes through `scripts/saas-only.js`: without `NEXT_PUBLIC_PLATFORM_MODE=saas` build/dev/start/lint do nothing (exit 0), so `turbo run build` on Internal skips it. Root `npm run dev` also filters it out; use `npm run dev:invoice`.
- Sign-in is Fudge Base via Accounts (`NEXT_PUBLIC_ACCOUNTS_APP_URL`); org scoping and plan state come from `SaasAccessGate` (`saasApp="invoice"`).
- Roles (`lib/roles.js`, mirrored in backend `utils/invoice-roles.js`): Owner / Admin / Manager / Member, derived from the organization role. No separate role store.
- Plans: a Free plan only for now (see `apps/backend/src/utils/saas-catalog.js`).
