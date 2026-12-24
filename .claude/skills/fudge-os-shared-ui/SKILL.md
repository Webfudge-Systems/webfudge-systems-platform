---
name: fudge-os-shared-ui
description: Mandatory for ANY Fudge OS UI work - building a new app, adding or editing a page, component, header, sidebar, table, tab, dropdown, modal, form or KPI card in apps/crm, pm, connect, invoice, invest, accounts, vendor or any future app. Forces reuse of the shared @webfudge/ui components and the same app-shell pattern, so a change made once in packages/ui lands in every app. Use it without being asked.
---

# Fudge OS shared UI

Every Fudge OS app (CRM, PM, Connect, Invoice, Invest, Accounts, Vendor and every app still to come) must look and behave the same. The user should never have to ask for this. Apply it on every UI task, however small.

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
| Tabs and view switches | `TabsWithActions` (variant `pill`), `Tabs`, `SegmentedControl`, `ViewToggleGroup` |
| Buttons | `Button` (variants primary, secondary, outline, ghost, muted, danger; `rounded="pill"`; `as="a"` for links) |
| Fields | `Input`, `Textarea`, `SelectField`/`Select`, `Checkbox` (`Input` wraps in a div: use `containerClassName` for width) |
| Status and labels | `Badge`, `WorkflowStatusBadge`, `ProgressBar`, `Avatar` |
| Dialogs | `Modal` |
| Empty and notices | `EmptyState` (one sentence, one button), `InlineNotice` |
| Detail pages | `EntityDetailLayout`, `EntityActivityPanel`, `EntityFilesPanel` |
| Gating | `PlanGate`, `SaasAccessGate`, `AccessDeniedPanel` |

Check `packages/ui/components/index.js` for anything newer before assuming a component is missing.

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
- Empty state: one sentence plus one button. Loading and error states handled.
- Content stretches to the full width of the content area (no `max-w-*` that leaves a blank column).
- Works signed out of the app's plan (`PlanGate`) and for each role (no dead buttons).

## Before you say it's done
1. `grep` the new code for raw `<button`, `<input`, `<select`, `<table`, `dark:`, and `#` hex colours; each hit needs a reason.
2. Build the app: `NEXT_PUBLIC_PLATFORM_MODE=saas NEXT_PUBLIC_API_URL=http://localhost:1337 npm run build -w @webfudge/<app>` (without those env vars the build silently skips).
3. Look at it in the browser at 1440px wide and compare against CRM or PM. If it looks different, fix the code, not the expectation.
4. If you changed `packages/ui`, say which other apps are affected and that you checked them.

## When in doubt
Ask "would this change have to be made again in another app?" If yes, it belongs in `packages/ui`.
