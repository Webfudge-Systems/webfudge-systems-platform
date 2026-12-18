# Fudge Invoice (`@webfudge/invoice`)

Invoicing app. Port 3010. Runs on both platforms: Internal (`master`) and SaaS (`saas`), same code.

**What's in it**
- Dashboard, Invoices (create, edit, send, duplicate, print / PDF, cancel), Recurring schedules, Customers, Items, Payments (ledger), Reports, Settings (business profile, numbering, tax and due-date defaults).
- GST fields (GSTIN, HSN/SAC, per-line tax), INR by default, any currency per invoice.
- Invoices share the existing `invoice` collection with Grow, so both apps show the same invoices.

**Platform differences**
- Internal: Accounts sign-in, no plan gate (the SaaS access gate only turns on when `NEXT_PUBLIC_PLATFORM_MODE=saas`).
- SaaS: also behind the `SaasAccessGate` (`saasApp="invoice"`), with a Free plan in the catalogue.

**Auth and roles**
- Sign-in is via Accounts (`NEXT_PUBLIC_ACCOUNTS_APP_URL`). Own URL: `NEXT_PUBLIC_INVOICE_APP_URL`.
- Roles (`lib/roles.js`, mirrored in backend `utils/invoice-roles.js`): Owner / Admin / Manager / Member, derived from the organization role. Members: invoices, customers, items. Managers add payments and reports. Admins add settings.

**Email and recurring**
- Sending uses Resend when `RESEND_API_KEY` is set on the API; otherwise it is logged only (mock) and the invoice is marked Sent.
- Recurring schedules create invoices when `POST /api/invoice-recurrings/run-due` is called (the Run due now button). There is no automatic scheduler yet.

`npm run dev:invoice` runs just this app.
