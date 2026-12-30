# Find leads: build plan

Status, 2026-12-29: phases 1 to 3 approved ($10 trial, separate lead credits, 50 a month on Pro). Phases 1 and 2 are built and off by default. Phase 3 (own-team live trial) has not started; phase 4 is not approved. Code paths refer to the `saas` branch.

## What it does

A salesperson in Fudge Grow picks a type of company and a place, and gets a list of matching companies.
They choose which ones are worth a contact lookup, and add the good ones to the CRM as leads.

1. **Search**: industry or keywords, city or state, company size. Shows company, website, phone and city.
   Companies already in the CRM are marked.
2. **Find contact**: for a chosen company, finds one suitable person and a checked work email.
   This is the step that uses a lead credit.
3. **Add to CRM**: creates a normal lead with the source "Found by Fudge", assigned by the usual rules.

Found companies stay in a separate prospect list until someone adds them. The feature sends no messages.

## What the test showed

51 Indian companies. "Usable" means a named, suitable person with a checked way to reach them.

| Group | Usable |
|---|---|
| Funded companies, Maharashtra | 8 of 10 (80%) |
| EV companies | 8 of 15 (53%) |
| Interior designers, Bangalore | 4 of 13 (31%) |
| Interior designers, Pune | 3 of 13 (23%) |
| All | 23 of 51 (45%) |

46 of 51 had a phone number. So there are two modes:

- **Companies**: company search plus person and email. This is the main mode.
- **Local businesses**: Google Maps results with phone numbers. No person or email is promised, and
  adding one to the CRM uses no contact lookup.

## Rules the build must keep

1. **Reject weak matches.** In the test, one provider ignored the company filter and returned strangers for
   5 designers, and one email belonged to a different company. Drop a result when `_treg.ignored_filters`
   contains a filter we rely on, when the email domain is not the company's domain, or when the "person" is
   the company itself. Send `X-Treg-Route-Domain-Match: strict` and `X-Treg-Route-Strict-Filters: 1`,
   and check again in our own code.
2. **No automatic outreach.** Adding a lead through `ingestLead` triggers more than a new record:
   - The AI SDR may message it. Block the new source in code in `utils/grow-sdr/index.js` (`trigger`),
     not only through `skipSources`, because organizations with saved settings would not get a new default.
     This includes manual starts.
   - Workflows on "A lead is created" with no source filter would run. In `utils/workflows/events.js`,
     only match these leads when the workflow names this source explicitly.
   - The first-contact deadline starts, and can reassign the lead. Skip it for this source.
   - WhatsApp marketing already needs opt-in by default. Never record consent for these contacts.
3. **Spending has a hard limit**, per call, per organization and for the whole platform.
4. **Every record shows where it came from**: provider, date, and whether the email was checked.
5. **People can be removed.** A removed person stays blocked for all organizations.

## Design

### Backend (`apps/backend/src`)

| Piece | Purpose |
|---|---|
| `utils/prospecting/provider.js` | The only file that knows Treg. `searchCompanies`, `searchPlaces`, `findPerson`, `findEmail`. Mock mode by default outside production, like `utils/enrichment/linkedin.js`, so another supplier can replace it. |
| `utils/prospecting/quality.js` | Pure functions for rule 1. |
| `utils/prospecting/credits.js` | Lead credits: reserve, confirm, refund. |
| `utils/prospecting/index.js` | Search, find contact, add to CRM, dismiss, remove. |
| `api/crm-prospecting` | Routes and controller, using the same sign-in, organization, role and plan checks as `api/crm-enrichment`. |

New records, each tied to an organization except the last:

- **lead-search**: filters, mode, result count, cost, user.
- **prospect**: company fields, website domain, person, email, email check result, status
  (`found`, `contact_found`, `no_contact`, `added`, `dismissed`), source provider, linked lead.
- **lead-credit-entry**: credits, our cost in USD, status, and a unique reference so a retry is never charged twice.
- **prospect-suppression**: hashed email and phone of removed people, platform-wide.

Prospects that nobody adds are deleted after 90 days by a nightly job.

Routes under `/crm-prospecting`:

| Route | Permission |
|---|---|
| `POST /search` | leads write |
| `GET /prospects`, `GET /credits` | leads read |
| `POST /prospects/:id/contact` | leads write |
| `POST /prospects/add` (up to 25) | leads write |
| `POST /prospects/:id/dismiss` | leads write |
| `POST /prospects/:id/remove-person` | leads write |

Adding to the CRM reuses `ingestLead` with source `PROSPECTING`. Two gaps to close first:

- It matches duplicates by email and phone only. Check website domain before adding, and if the company is
  already a lead, open that lead instead of creating another.
- It does not check the plan's contact limit. Check `contactAllowance` before adding.

A prospect with neither email nor phone cannot be added, because `ingestLead` refuses it.

### Credits

Use a separate **lead credit**, not AI credits. The AI check runs before each call and can go slightly over
when calls overlap, which is fine for AI but not for bought data. Reserve the credit with one conditional
update, as `utils/connect-wallet.js` does.

- One credit is one contact found. No contact found means the credit is returned.
- Searches use no credit but have a daily limit, because we still pay for them.
- Failed lookups are also limited (three times the monthly credits), because some still cost us money.

Proposed monthly allowance:

| Plan | Lead credits | Highest expected lookup cost to us |
|---|---|---|
| Free | 0 | $0 |
| Trial | 10 | $0.57 |
| Pro | 50 | $2.83 |
| Business | 250 | $14.17 |

Basis: $0.002 for a person plus at most $0.0235 for a checked email, divided by the 45% success rate, is about
$0.057 per contact found. Searches are extra: companies cost from $0.000365 per row, and a Maps search
$0.00028 to $0.015. Company search can route to much dearer providers (up to $0.60 a hit), so every call
sends a maximum price. The test itself cost $0.0075 per usable lead, but some of its calls were free, so do
not price from that.

Tag each call with an internal organization number through `X-Treg-Meta`, never a customer's name.
Compare Treg's `usage/by-tag` with our entries monthly.

### CRM screens (`apps/crm`)

- **Find leads** in the Sales sidebar group, at `/sales/find-leads`.
- One page: filters on top, results table below, credits left in the header. Built from the existing
  `packages/ui` parts (`AppPageHeader`, `FilterBar`, `SegmentedControl`, `Table`, `EmptyState`, `PlanGate`).
- Row actions: Find contact, Add to CRM, Dismiss. Select several rows to add them together.
- Plain states for "No contact found, credit returned", "Email could not be confirmed" and "Already in your CRM".
- Add the label "Found by Fudge" to `lib/leadSources.js`.

## Phases

**1. Backend, with mock data.** Provider, quality rules, credits, records, routes, and the outreach blocks.
Done when the tests below pass without any Treg call.

**2. CRM page.** Done when search, find contact and add work in the browser on mock data.

**3. Our own team only.** Turn on live data for the Webfudge organization alone, with a $10 total limit.
Run 100 real lookups. Continue only if at least 40% are usable, no wrong-company person gets through, and
fewer than 5% of emails sent by hand bounce.

**4. Customers.** Only after the checks in the next section are cleared. Plan gate, allowances, help text,
removal request process, then release.

Phases 1 and 2 go to `saas` as one pull request, switched off by default. Since 2026-12-30
setting `TREG_TOKEN` switches it on for every organization, and the plan decides who can use it.

### Tests (`apps/backend/tests/prospecting`)

- Results with ignored filters, another domain, or a company as the person are rejected.
- Two lookups at once cannot spend the last credit twice. A retry is charged once. A miss returns the credit.
- One organization cannot read or add another's prospects.
- Adding a lead starts no SDR run, no unfiltered workflow and no first-contact deadline.
- Adding a company that is already a lead creates no duplicate.
- A removed person does not come back in a later search.
- Provider down, slow or over the price limit gives a clear message and no charge.

## To clear before customers get it

These need a person to confirm, and could change the design:

1. **Data providers' terms.** Treg allows use inside a product with its own billing, but says some providers
   restrict reselling, redistributing or storing their data. List the providers we would route to, check each
   one, and allow only those. Google Maps results need particular attention, because we would store them.
2. **Indian privacy law (DPDP).** Ask a lawyer whether we and our customers may hold and use these contact
   details, what notice is needed, and whether 90 days is acceptable.
3. **Calling and messaging rules.** Ask the same lawyer about cold calls and Do Not Disturb.
4. **Treg itself.** It is in early access with no uptime promise, and hosts in the USA. The single provider
   file limits how much we would have to change to leave it.

## Search filters

"More filters" on company searches: funding, founding years, words to also match and words to leave out. Rules are in
`utils/prospecting/filters.js`.

- Any of these filters sends the search to Dropleads, called through Treg with the same token, because the routed
  company search has no such filters. A plain search keeps the cheaper source.
- Dropleads costs $0.0018 a company, so these searches return 15 at a time ($0.027, under the $0.03 limit per search).
  They count as one search, like any other. They stop after 45 seconds.
- Extra words widen a search: the source returns companies matching any of the words. It matches exact tags and one
  spelling per city, so we also send common word forms ("interior designers" and "interior design") and city names
  ("Bangalore" and "Bengaluru").
- "Funded" means the source lists money raised at any time, including loans, in US dollars. It does not mean recently
  funded. Funding, year, city and left-out words are checked again in `quality.js`.
- Possible next step: "funded recently" from CompanyEnrich, about $0.10 for 10 companies, so it would need to cost
  lead credits.

## Buying extra credits

Organization admins on a paid plan can buy packs from the Find leads page. Packs and prices (before GST) are in
`utils/prospecting/packs.js`: 50 credits for Rs 499 and 200 for Rs 1,499.

- Bought credits do not expire and are used after the monthly ones. Each also brings 2 searches and up to 10 lookups.
  They need an active paid plan to be used.
- A purchase is a `billing-payment` row (kind `lead_credits`), so the GST invoice, `POST /billing/verify` and the
  Razorpay webhook are the ones plans use. Credits are added in the same transaction that marks the row paid, once.
- Packs are hidden when Razorpay is not set up, on Free and trial plans, and when the platform spending limit
  (`PROSPECTING_TOTAL_LIMIT_USD`) has less than $0.02 left per credit sold. Raise the limit as sales grow, and keep
  the Treg balance topped up: the code cannot see that balance.
- Refunds are manual: refund in Razorpay, then lower `bought` on the organization's `org:<id>:bought` meter row.

## Not in this version

Automatic emails or WhatsApp to found leads, scheduled searches, personal mobile numbers, LinkedIn scraping,
and AI ranking of prospects.

## Decisions needed

1. Approve phases 1 to 3, with a $10 limit for the live trial. This is new spending beyond the $1 test credit.
2. Confirm the plan allowances, or keep the feature for Business only. This can wait until phase 4.
3. Choose who checks the provider terms and speaks to the lawyer. This can run alongside phases 1 to 3.
