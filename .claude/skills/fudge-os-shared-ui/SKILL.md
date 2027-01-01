---
name: fudge-os-shared-ui
description: Mandatory for ANY Fudge OS UI work - building a new app, adding or editing a page, component, header, sidebar, table, tab, dropdown, modal, form or KPI card, or any loading state, animation or micro-interaction, in apps/crm (Grow), pm (Work), connect, ads, people, invoice, invest, accounts, vendor or any future app. Forces reuse of the shared @webfudge/ui components, the same app-shell pattern and the same loading and motion style, so a change made once in packages/ui lands in every app. Use it without being asked.
---

# Fudge OS shared UI

Every Fudge OS app (CRM, PM, Connect, Ads, People, Invoice, Invest, Accounts, Vendor and every app still to come) must look, load and move the same. The user should never have to ask for this. Apply it on every UI task, however small.

Pair this with `fudge-minimal-ui` (design tokens and look). This skill is about **how the code is built**: reuse, don't reinvent.

## The rule
1. **Look in `packages/ui` first.** If a shared component does the job, use it. Do not write a local copy, and do not hand-roll with raw `<button>`, `<input>`, `<select>`, `<table>` or one-off cards.
2. **Need something new or different?** Change or extend the shared component in `packages/ui` (props or a variant) so every app gets it. Never fork it inside one app.
3. **Something repeated in 2+ places inside an app** goes in that app's `components/shared.jsx`, built *from* `@webfudge/ui` pieces. If a second app would want it, move it to `packages/ui`.
4. **A change in `packages/ui` affects every app.** Before editing it, check callers (`graphify query`, then grep) and keep existing prop APIs working. Then build at least CRM, PM and the app you are in.
5. **Only intentional per-app differences are allowed**, and each must be a theme or prop, not a copy. Known one: Connect's left sidebar is black (`bg-ink`). Anything else needs the user's say-so.

## Use these (from `@webfudge/ui`)
| Need | Use |
|---|---|
| App frame, sidebar behaviour, top bar | `WorkspaceLayoutContent` / `AppShell` (`sidebarBehavior`) |
| Page header, breadcrumb, bell, profile | `AppPageHeader` (wrap once per app, like `CRMPageHeader`, `ConnectPageHeader`) |
| KPI tiles | `KPICard` (give it `onClick` when it opens something) |
| Cards and sections | `Card`, `FormSectionCard` |
| Lists and data | `Table` (variant `modernEmbedded`), `Pagination`, `FilterBar`, `TableColumnPicker`, `TableSortDropdown` |
| Page tabs: change what the page shows, or split its main list by status | `TabsWithActions` (large, black; `variant="pill"` on detail pages, plus `pillTrack="hug"` for a few tabs; page controls go in `actions`) |
| Small filter or option: narrows or adjusts what is there, beside other controls, in a card or form | `SegmentedControl` (small, black; keep the defaults) |
| Layout switch: same data shown another way | `ViewToggleGroup` in `afterTabs` (icons, orange). Orange is only for this, the home switch, time scale (Month/Week/Day) and main buttons |
| Home switch: swaps the whole dashboard, in the home page header (Personal / Sales / Manager / AI, Dashboard / AI) | `HomeViewSwitcher`, or `HomeModeToggle` for just Dashboard / AI (orange, medium) |
| Buttons | `Button` (variants primary, secondary, outline, ghost, muted, danger; `rounded="pill"`; `as="a"` for links) |
| Fields | `Input`, `Textarea`, `SelectField`/`Select`, `Checkbox` (`Input` wraps in a div: use `containerClassName` for width) |
| Status and labels | `Badge`, `WorkflowStatusBadge`, `ProgressBar`, `Avatar` |
| Dialogs | `Modal` |
| Empty and notices | `EmptyState` (one sentence, one button), `InlineNotice` |
| Detail pages | `EntityDetailLayout`, `EntityActivityPanel`, `EntityFilesPanel` |
| Team chat about records | `ThreadsInbox` (list, chat, details). Used by Grow Threads and Work Inbox; give it the app's record kinds |
| Reports and analytics pages | `useReportRange` + `ReportToolbar` (periods, filters as children, Export to PDF, Excel and CSV), then `ReportKpis` with `changeOf`, `TrendCard`, `FlowFunnel`, `HeatGrid`, `ReportLines`, `ReportTable`, and `ReportSkeleton` while loading. Build one report object (see `packages/ui/components/Reports/exportReport.js`) and give it to both the page and the export, so they never disagree. Examples: Invoice Reports, Grow Analytics, Work Reports |
| Gating | `PlanGate`, `SaasAccessGate`, `AccessDeniedPanel` |

Check `packages/ui/components/index.js` for anything newer before assuming a component is missing.

## Loading and motion (part of every UI change)
The apps should feel alive but calm: things answer a press, arrive in order and never pop in from nothing. The style lives in `packages/config/motion.js` and the shared components, so most of it comes for free. Your job is to not break it and to wire up the few parts below.

**What you get for free:** pressed buttons, sliding tab and segment highlights, menus and dialogs that open softly, table rows and KPI cards arriving in order, numbers settling, the thin progress line between pages, reduced-motion support.

**What you must do on every page, unasked:**
| Moment | Do this |
|---|---|
| Page or list is loading | Show the outline of what is coming: `TableSkeleton` (list), `DetailSkeleton` (record), `FormSkeleton` (form, settings), `ListSkeleton` (widget, panel), `ChartSkeleton`, `BoardSkeleton`, `KPICardsRowSkeleton`, `PageSkeleton`. Pass `card` unless it already sits in a white card |
| Only part of the page waits | Keep the header, filters and form on screen; put the outline just where the data goes |
| A search or filter reloads a list | Swap the rows for `TableSkeleton`, so the new rows arrive in order |
| The page refreshes itself in the background (timer, window focus) | Change nothing on screen until the new data is there; no outline, no spinner |
| Result count is not known yet | `<TableResultsCount loading />`, never "0 results" |
| A button saves, sends, searches, deletes | `<Button loading={saving}>Save</Button>`. Keep the label the same; no "Saving…" text |
| One row or cell is waiting | `<Spinner />` beside short text, or `Skeleton` for the value |
| Access or plan is still being checked | The page's own outline, never a blank area or "Access denied" |

**Page reveal:** blocks directly under the page root (`<div className="space-y-6 p-4 md:p-6">`) arrive one after another, and a `.grid` block deals out its cards. So put sections directly under the root; do not wrap the whole page in one extra div, and do not add your own entrance animation.

**Custom markup** uses the ready classes: `fudge-press` (links that act like buttons), `fudge-pop` (menus, with an `origin-*` class), `fudge-fade`, `fudge-panel` (side panel), `fudge-rows` (list; set `--i` on each row).

**Limits:** under 300ms, ease-out, only `opacity`, `transform`, `scale` or `filter`. No bounce, no looping decoration, nothing on keyboard shortcuts. A new kind of motion goes into `packages/config/motion.js`, not into one app.

**Never:** "Loading…" text as a page state, a centred spinner for a page or list, `animate-pulse` / `animate-spin` / `transition-all`, a second animation library, a local skeleton.

If the checkout does not have these parts yet (`packages/config/motion.js` is missing, for example on `master`), use the closest shared component it does have and say so; do not write a local copy.

## Starting a new app
Copy the CRM/Connect pattern, don't invent one:
- `app/layout.js` with full metadata (title template, icons, manifest, theme colour, `robots`), and the CRM favicon set (`public/favicon/*`, `app/favicon.ico`).
- `components/LayoutContent.jsx` using `WorkspaceLayoutContent`.
- `components/<App>PageHeader.jsx` wrapping `AppPageHeader` plus the app's `lib/notificationService`.
- `components/<App>Sidebar.jsx` with the same grouping rules: few top-level rows, groups open a right-hand panel, Webfudge logo, org switcher, profile menu.
- `components/shared.jsx` with `Page`, `KpiRow`, `Notice`, `DataTable`, `StatusBadge` built from shared parts (copy from `apps/connect/components/shared.jsx`).
- Tailwind: use the shared preset and tokens only (`canvas`, `ink`, `accent`, `sage`, `sand`, `rose`, `sky`, `rounded-card`, `shadow-card`). No hard-coded hex values, no `dark:` classes (dark mode is not part of Fudge OS).
- Logos and icons: the Webfudge logo and CRM favicon set everywhere (login, sidebar, favicon, manifest).

## Page checklist (every page)
- Wrapped in the app's `Page` (header, breadcrumb, subtitle, actions on the right).
- One primary button per view; everything else secondary or ghost.
- KPI cards only where there are real numbers worth a glance, not on every page.
- Lists use `Table`, tabs use `TabsWithActions`, scope switches use `SegmentedControl`.
- Forms: shared fields in `Card`s, labels above, one sentence of help.
- Empty state: one sentence plus one button. Error state handled.
- Loading: outline that matches the page, `Button loading` on every action, no "Loading…" text (see Loading and motion).
- Click to the page from the sidebar: sections arrive in order, with no blank gap and no jump when the data lands.
- Content stretches to the full width of the content area (no `max-w-*` that leaves a blank column).
- Works signed out of the app's plan (`PlanGate`) and for each role (no dead buttons).

## Before you say it's done
1. `grep` the new code for raw `<button`, `<input`, `<select`, `<table`, `dark:`, `#` hex colours, `Loading`, `ing…`, `LoadingSpinner`, `animate-` and `transition-all`; each hit needs a reason.
2. Build the app: `NEXT_PUBLIC_PLATFORM_MODE=saas NEXT_PUBLIC_API_URL=http://localhost:1337 npm run build -w @webfudge/<app>` (without those env vars the build silently skips).
3. Look at it in the browser at 1440px wide and compare against CRM or PM. If it looks different, fix the code, not the expectation.
4. If you changed `packages/ui`, say which other apps are affected and that you checked them.

## When in doubt
Ask "would this change have to be made again in another app?" If yes, it belongs in `packages/ui`.
