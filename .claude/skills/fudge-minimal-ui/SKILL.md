---
name: fudge-minimal-ui
description: Webfudge's design language for Fudge OS (CRM, PM, Invoice, Connect, Invest, Accounts, Vendor, Landing app mocks). Use when building, redesigning or reviewing any dashboard, card, chart, list, table, form or app shell. Produces warm, minimal, low-cognitive-load SaaS UI - cream canvas, white cards, one orange accent, hatched-bar charts, avatar lists, arrow-button cards.
---

# Fudge Minimal UI

Minimal means the **user** feels less load, not that the screen has fewer pixels. Design for what users experience:
less cognitive load, clearer choices, better hierarchy, fewer steps, faster understanding.

## Principles (apply in this order)
1. **One job per card.** Title, one sentence of context, one visual. If a card needs two, split it.
2. **One accent.** Brand orange `#F5630F` marks only the thing to look at: the active bar, the selected item, the primary button, a pinned data point. Everything else is neutral or a soft tint. Never two saturated colors on one card.
3. **Hierarchy by size and weight, not by boxes.** Big number, small muted label. No borders inside cards; use whitespace and hairline dividers (`--line`).
4. **Show people, not rows.** Lists lead with an avatar, then name (600), then a muted subtitle. Trailing value goes in a soft pill or right-aligned text.
5. **Charts are quiet.** No gridlines, no axis lines, no legends when a label suffices. Unselected = soft sage bar with a hatched "remaining" cap; selected = solid orange with a dark pinned tooltip. Lines are thin (1.5px) with one pinned marker.
6. **Every card can go deeper.** Top-right circular arrow button (`↗`) is the single affordance for "open this". Cards are not clickable everywhere.
7. **Fewer buttons.** One primary (orange or ink) per view. Secondary = white pill with hairline. Everything else is a text action or lives in a menu.
8. **Whitespace is the divider.** Card padding 20-24px, gap between cards 16px, radius 20px.

## Tokens
```
--canvas:   #F4F2E8   page background (warm cream)
--canvas-2: #EAE7DA   inset panels, pill fills, toggles
--card:     #FFFFFF
--ink:      #15140F   primary text
--ink-2:    #6B6A62   secondary text
--ink-3:    #76746B   tertiary, axis labels (4.7:1 on white; was #A19F94, 2.7:1, too pale to read)
--line:     #EFEDE3   hairline dividers
--accent:   #F5630F   the one accent (brand.primary)
--accent-soft: #FFEADD
--sage:     #E1EFD6   positive / default bar fill
--sage-ink: #3F6B2A
--sky-soft: #E3ECFB   info tint     --sky-ink: #3B5FA8
--sand-soft:#F6ECD3   warning tint  --sand-ink:#8A6416
--rose-soft:#FBE3E0   danger tint   --rose-ink:#A8392E
--hatch:    repeating-linear-gradient(135deg, #CFCDC2 0 1px, transparent 1px 5px)
--radius-card: 20px  --radius-pill: 999px  --radius-ctl: 12px
--shadow-card: 0 1px 2px rgba(21,20,15,.04)   (almost none; cards sit on canvas by contrast)
```
Font: Host Grotesk (already the platform font). Weights 400/500/600 only. Numbers use `font-variant-numeric: tabular-nums` and tracking `-0.02em` at 28px+.

Type scale: 11 (axis) / 12 (meta) / 13 (body-sm, list subtitle) / 14 (body, list title) / 16 (card title) / 28-32 (KPI value).

## Components
- **Shell**: the page area is the cream canvas with white cards. Sidebar and top header are white surfaces (`bg-white`) separated from the page by a 1px hairline (`border-line`: right border on the sidebar, bottom border on the header). Active sidebar item = canvas pill (`bg-canvas`) with ink text and orange icon; top bar = page title left, search/bell/avatar as round buttons right.
- **StatCard**: label 13/ink-2, value 30/600, delta as soft pill (sage up, rose down) + muted "vs last month"; optional `↗`. No icon tile unless it carries meaning.
- **ChartCard**: title 16/600, subtitle 12/ink-3, optional range select pill top right. Chart fills width, 180-220px tall.
- **HatchedBarChart**: bars 28-36px wide, radius 10, track = hatch, fill = sage; active = orange + dark tooltip pill. Y labels as 0/25/50/75/100% only.
- **PinnedLineChart**: faint vertical hairlines behind (the "barcode" texture), thin orange line, one orange pill label at the peak.
- **TrendCard**: big number, change pill, then the period as a 2px orange line with a soft fill and the period before as a grey dashed line. Crosshair and white tooltip on hover. Leave the earlier period out when it was zero.
- **FlowFunnel**: how much reaches each next step, as three layered orange bands that narrow. White value pills inside, step names and % of the step before underneath. 3 to 5 steps.
- **HeatGrid**: one dot per day, Monday to Sunday down, weeks across, grey to orange. For rhythm (when leads arrive, when work gets done), not for exact values.
- **AvatarList**: row height 56, avatar 36 round, divider hairline, trailing pill (`--sage` background for dates, status tint for state).
- **StatusList**: round tinted icon (blue=done, green=ok, sand=scheduled), title + muted status, amount right-aligned in 15/500; ends with a mini area chart (soft fill + hatched forecast).
- **Table**: no vertical lines, header 12/ink-3 normal case, row 56, avatar in first cell, status pill, hover = canvas tint. Selected row = white card on canvas.
- **Pill / Badge**: tinted background, matching ink text, no border, radius full, 12/500, padding 4x10.
- **Button**: primary = ink or accent fill, radius full, 14/500, height 40. Secondary = white + hairline. Ghost = text only. Icon button = 36 round white.
- **Inputs**: white, radius 12, hairline border `--line`, focus = 2px accent ring at 25% alpha. Labels above, 12/ink-2.

## Do / Don't
- Do use real avatars or initial avatars. Don't use stock-icon tiles for every row.
- Do round numbers and use compact formats (1.2k, 28.4L). Don't show 6 digits when 3 will do.
- Do tint, don't outline. Don't stack border + shadow + fill.
- Don't use gradients, glows, purple, or more than one saturated hue per card.
- Don't add a chart when a number answers the question.
- Empty state: one sentence + one button. Nothing else.

## Implementation (Fudge OS stack)
React + Tailwind in `packages/ui/components/*`. Map tokens into `packages/config/src/brand/colors.js` and the Tailwind preset (`canvas`, `ink`, `sage`, etc.) before porting any component. Keep existing prop APIs (`KPICard`, `Card`, `Badge`, `Table`, `DashboardCharts/*`) so app code does not change; swap internals only. Prototype in `design-lab/` first, get sign-off, then port one component at a time.

## Review checklist
- [ ] Is there exactly one orange thing per card?
- [ ] Can a new user say what the card is for in 2 seconds?
- [ ] Any border that whitespace could replace? Remove it.
- [ ] Any control that could be a menu item? Move it.
- [ ] Contrast of ink-3 text is decorative only (axis, meta), never the sole carrier of meaning.
