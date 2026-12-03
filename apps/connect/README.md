# Fudge Connect (`@webfudge/connect`)

WhatsApp shared inbox, campaigns and chatbot. **SaaS only.** Port 3009.

- Every script goes through `scripts/saas-only.js`: without `NEXT_PUBLIC_PLATFORM_MODE=saas` build/dev/start/lint do nothing (exit 0), so `turbo run build` on Internal skips it. Root `npm run dev` also filters it out; use `npm run dev:connect`.
- Sign-in is Fudge Base via Accounts (`NEXT_PUBLIC_ACCOUNTS_APP_URL`); org scoping and trial/plan state come from `SaasAccessGate` (`saasApp="connect"`).
- Roles (`lib/roles.js`, mirrored in backend `utils/connect-roles.js`): Owner (org owner) / Admin / Manager / Agent, derived from the organization role. No separate role store.
- Plans are flat per organization (Pro Rs 1,999 / 3 agents, Business Rs 4,999 / 10 agents + AI) via the additive `plan.flatPriceMonthly` field.
