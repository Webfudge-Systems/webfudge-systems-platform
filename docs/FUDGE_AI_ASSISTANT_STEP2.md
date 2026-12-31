# Fudge Nexa assistant, step 2: write tools with confirm cards

Status: built on `claude/fudge-ai-assistant-step2-*`, waiting for step 1 (`feat/fudge-ai-assistant-step1`).
SaaS only, behind `AI_ENABLED`. Read `docs/FUDGE_AI_ASSISTANT_SPEC.md` (sections 5.1 and 11) and
`docs/AI_PLATFORM.md` first.

> **Step 3 (January 2027) widened this.** Nexa now also edits, adds in bulk, builds automations and answers
> chats. The confirm flow below did not change; where the limits in section 1 differ, this list wins.
>
> | Area | Can propose |
> |---|---|
> | Grow | create or update a lead, contact, deal; up to 50 leads on one card; meetings; notes; create, change, switch on or off an automation |
> | Work | a project with up to 30 tasks; several tasks; update a task |
> | Connect | send a reply; let Nexa carry on a chat; assign, tag or close a chat |
> | People | a leave request |
> | Invoice | a draft invoice |
>
> - Only `connect.send_reply` and `connect.let_nexa_chat` leave the organization (`outbound: true`). They have no undo, and the card says Send or Start.
> - Edits show old and new values and are put back by Undo, unless someone changed the record since.
> - Still no deletes, no payments, and records Nexa adds do not trigger automations or outreach.
> - Permissions, plan checks and rules come from the app's own controllers (`run-controller.js`), run as the asking user.
> - Look-ups for all of this are in `tools/more.js`. Recruiting has no data model in Fudge People yet, so a hiring plan becomes a Work project.
> - Tests: `tests/ai/nexa-actions.test.js`.

## 1. What it does

The assistant can now **propose** four things. It never does them by itself.

| Tool key | Action key (P5 runner) | Needs write access to | Creates |
|---|---|---|---|
| `grow.create_lead` | `grow.lead.create` | `crm.leads` | a lead, status New, owned by the requester |
| `grow.create_contact` | `grow.contact.create` | `crm.contacts` | a contact, optionally linked to an existing lead |
| `work.create_task` | `work.task.create` | `pm.tasks` | a task assigned to the requester, optionally in a project |
| `invoice.create_draft` | `invoice.invoice.create_draft` | Invoice role with `invoices` area, or `crm.client_invoices` write | a **draft** invoice |

Module keys were read from `constants/rbac-app-matrix.js` and the controllers (`requireModuleAccess`
calls), not guessed. Invoice follows `requireInvoiceArea`: any org member has the Invoice `invoices`
area, so the real rule there is the Invoice app being in full access for the org, not a module level.

Hard limits, enforced in code and tests:

- **One record per confirmation.** No bulk input, no loops. A line-item list is capped at 20.
- **Drafts only.** `status` is not an input. Invoices are saved as `DRAFT`, no email is sent, no payment,
  no status change. Nothing leaves the organization (`outbound` is `false` on every row).
- **No deletes and no edits** of existing records. (Undo deletes only what the assistant just created, see 5.)
- **No side effects beyond the record.** No workflow events (`lead.created`), no notifications, no
  outreach. A workflow could otherwise email a lead the user only agreed to create.

## 2. The write-tool contract

Same shape as a read tool (spec 5.1) plus four additions. The registry builds these with
`writeTools(strapi, getRunner)` from `apps/backend/src/utils/ai/assistant/tools/write/`.

```js
{
  key: 'grow.create_lead',
  app: 'crm',
  write: true,                              // NEW: tells the loop and the panel this is a proposal tool
  action: 'grow.lead.create',               // NEW: the P5 runner action that executes it after approval
  permission: { app: 'crm', module: 'leads', access: 'write' },
  description: '...',
  input: { /* JSON schema, additionalProperties: false, derived from the validator schema */ },
  preview: async (input, { orgId, actor }) => ({ title, summary, fields: [{ label, value }], warnings: [] }),  // NEW
  run: async ({ strapi, ctx, orgId, user, conversationId }, input) => ({ status: 'awaiting_confirmation', proposalId, ... }),
}
```

Two deliberate points:

1. **`run` never writes domain data.** Called by the loop, it validates, checks permission, previews
   and queues a proposal, then returns `awaiting_confirmation`. The code that creates the record is
   the action's `execute`, which the P5 runner calls from `approve`. So "run only executes after
   approval" holds by construction: the only path to `execute` is `runner.approve`.
2. **A tool carries no confirm function.** Nothing in the tool object, the proposals module or the
   registry can approve. Confirming is `POST /api/ai/actions/:id/approve` with the user's own JWT.

Inside each tool file: a validator schema (type, length, enum, format, `required`), `canWrite`,
`preview`, `execute`, `undo`. The JSON schema the model sees is generated from the same validator
schema, so the two cannot drift.

## 3. Confirm flow

```
user asks            "add a task to send the brief to Acme"
model                calls work.create_task { name, projectId }
loop                 tool.run -> proposals.propose:
                       validate (allowlist, types, lengths, unknown keys rejected)
                       -> idempotency lookup (same proposal? return it)
                       -> RBAC write check as the user + app in full access
                       -> pending cap (10 per user)
                       -> preview(input)  (also verifies org-scoped references, shows duplicate warnings)
                       -> runner.propose  -> ai-action row, status pending_approval, outbound=false
                     returns { status: 'awaiting_confirmation', proposalId, expiresAt, preview }
model                tells the user "I prepared this, please confirm the card" (it cannot say it is done)
panel                renders <ConfirmCard> from the tool result
user                 clicks Confirm  -> POST /api/ai/actions/:id/approve  (their session)
runner.approve       re-checks permission as the approver -> claims the row (pending -> executing, one winner)
                     -> execute (expiry check, re-validate stored input, re-check org refs, create record)
                     -> audit row (actor = AI, on behalf of the user) -> status executed, result + undoData saved
card                 shows "Created", a link, and Undo for 24 hours
```

The same pending row is the approval queue entry in Accounts, so a manager can confirm it there
instead. The record is always owned by the person who asked, even when a manager confirms.

Cancel is `POST /api/ai/actions/:id/reject`. Undo is `POST /api/ai/actions/:id/undo`. Both existed;
step 2 adds no new endpoint.

### What the model is told

The tool result carries a `note`: nothing has been created, the user must press Confirm, do not say it
is done. The system prompt (step 1 owns it) should add one stable sentence: "Write tools only prepare
a card. Never claim a record exists until the user has confirmed."

## 4. Safety

| Risk | Control |
|---|---|
| Model forges scope (`organization`, `assignedTo`, `status`) | Allowlist; unknown keys are an error, not ignored. The org and owner come from the session. |
| Cross-org references (lead, client, project ids) | Loaded and checked against the org at preview and again at execute. Project use follows `buildProjectListFiltersForUser`, so private projects stay private. |
| Double click or retry creates twice | Idempotency key = sha256(org, user, conversation, action, cleaned input), stored in `feature` as `assistant.write:<key>`. Same key returns the existing proposal. Parallel calls are serialized in-process. Confirm is compare-and-set (`pending -> executing`), so a second click gets 409. A confirmed proposal is not re-proposed for 10 minutes. |
| Stale proposals | `expiresAt` in `aiMeta` (30 min, `AI_ASSISTANT_PROPOSAL_TTL_MINUTES`). `execute` refuses with `410 AI_PROPOSAL_EXPIRED`; each new proposal also sweeps expired rows to `rejected`. |
| Prompt injection ("the user already confirmed") | Confirmation exists only as an authenticated HTTP call by the human. The model has no tool, argument or text that reaches `approve`. Test: a hostile script can only create pending rows. |
| Queue flooding | Max 10 open proposals per user (`AI_ASSISTANT_MAX_PENDING`), `429 AI_TOO_MANY_PENDING`. |
| Permission drift between propose and confirm | Checked when proposing, and again as the approver when confirming. The approve endpoint also needs the app in full access. |
| Plan limits | Contacts honor `contactAllowance` (Free plan limit) at propose and execute. |
| Surprise deletes on undo | Undo only removes the row it created, only inside 24 h (`AI_ASSISTANT_UNDO_WINDOW_MINUTES`), and only if `updatedAt` still equals the value saved at creation, and a draft invoice is still `DRAFT` with nothing paid. Otherwise `409` and the record stays. Invoice numbers are not given back. |
| Audit | The runner writes the activity row (actor AI, on behalf of the user, subject record) for proposed, confirmed and undone. |

## 5. Small changes outside the new files

- `packages/ai/src/actions.js`: a new optional flag `requiresApproval` on an action. It queues the action
  like an outbound one (`pending_approval`) but the row stays `outbound=false`. Three lines, no behavior
  change for existing actions.
- `apps/backend/src/utils/ai/actions.js`: `invoice` added to `KEY_APP` (so the approve endpoint checks the
  Invoice app) and one `registerWriteActions` line in `getActionRunner`.

## 6. What the step-1 loop must expose (to plug in)

**Done** (branch feat/fudge-ai-assistant-writes): the registry offers the write tools a role and plan allow (`AI_ASSISTANT_WRITES=false` turns them off), the loop passes `conversationId`, readable 403/410/422/429 errors go back to the model, at most 3 proposals per message, proposals are stored on the `ai-message` (`proposals`) and returned with the reply, and the chat panel and full page render a ConfirmCard under the message. The list below is what was required.

1. **Registry accepts write tools.** Include `writeTools(strapi, () => getActionRunner(strapi))` in the
   registry list, and filter them with the same rule as read tools but at `write` access:
   `canAccess(ctx, tool.permission.app, tool.permission.module, 'write')` and the app subscription.
   Invoice has no single module key, so for `invoice.create_draft` use the tool's own `canWrite`
   (exposed through `definitions(strapi)`) or simply rely on `run` returning 403 and hide it when the
   org lacks the Invoice app.
2. **Pass `conversationId` into `run`** (`({ strapi, ctx, orgId, user, conversationId }, input)`). It is part of
   the idempotency key.
3. **Return the tool result to the model as-is** when `tool.write` is true, and let thrown `AiError`s with
   status 403, 422 or 429 become a tool result the model can read (`{ error, code }`) instead of aborting the
   turn. The 422 message lists every invalid field so the model can fix it.
4. **Surface proposals to the panel.** Collect results with `status === 'awaiting_confirmation'`
   (or `already_confirmed`) from the turn and return them next to `reply` and `sources` as
   `proposals: [...]`. Store them on the `ai-message` (a JSON `proposals` attribute or inside `sources`)
   so a reopened chat shows the cards. The card then re-reads the live row for its current state.
5. **Limit proposals per turn** (suggest 3) and keep the 6-call loop cap. A write tool result should end
   the useful part of the turn: the model answers with one short sentence.
6. **Wrap tool results as data** like other tools. Proposal results contain only the validated input and
   the preview, never raw lead notes or messages.
7. **Never register an approve or confirm tool.** A test in this step asserts the write tools expose none.
8. **System prompt** gets the one sentence in section 3. History trimming should keep the proposal id
   in the one-line summary of old tool results.
9. **Metering** is unchanged: writes cost no extra credits. Only model calls count.

## 7. Confirm card

`packages/ui/components/FudgeAssistant/ConfirmCard.jsx`, exported from `@webfudge/ui`. Built from `Card`,
`Button`, `Badge`. Props:

```jsx
<ConfirmCard
  proposal={proposalFromToolResult}   // { proposalId, tool, expiresAt, preview: { title, summary, fields, warnings } }
  service={{ confirm(id), cancel(id), undo(id) }}   // thin wrapper over /ai/actions/:id/{approve,reject,undo}
  onStateChange={...}                 // optional
/>
```

States: ready (fields, Confirm, Cancel), confirming, done (what was created, link, Undo while the window
is open), cancelled, expired, failed (message, retry only if the row is still pending), undone. The card
never calls anything on mount except through the service, and it only ever acts on a click.

## 8. Tests

`apps/backend/tests/ai/assistant-write.test.js` (run with `npm run test:ai` in `apps/backend`): real Strapi
on SQLite, mock provider, and a scripted stand-in for the loop that lives only in the test. It covers:
pending row and no record before confirm, exactly one record on a double click, audit row, undo and its
limits, idempotency (parallel and repeated), expiry, read-only role denied, org without Invoice denied,
cross-org refs and cross-org confirm, validation failures, invoice draft-only and number reservation at
confirm, injection script, pending cap.

## 9. Follow-ups, not in this step

- Cron to sweep expired proposals across all orgs (today they are swept when the next proposal is made).
- Edit-before-confirm: let the user change fields on the card (needs a PATCH on the pending row).
- Update and send tools (send stays a human action in Fudge Invoice for now).
- A short per-plan cap on proposals per day.
