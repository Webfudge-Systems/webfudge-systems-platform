# Fudge Invoice (`@webfudge/invoice`)

Invoicing app. Port 3010. Runs on both the internal (`master`) and SaaS (`saas`) platforms.

- Base scaffold only: shell, sign-in, org scoping, roles, theme. No invoice features yet.
- Sign-in is via Accounts (`NEXT_PUBLIC_ACCOUNTS_APP_URL`). Own URL: `NEXT_PUBLIC_INVOICE_APP_URL`.
- Roles (`lib/roles.js`): Owner / Admin / Manager / Member, derived from the organization role (`roleCode`). No separate role store.
- Root `npm run dev` runs all apps; `npm run dev:invoice` runs just this one.
