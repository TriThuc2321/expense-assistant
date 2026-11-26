# Analyze: spending calendar

## Intent

On `/analyze` month view, show how much was spent (or earned) on each day of the month as a calendar, and let the user tap a day to see that day's transactions.

## Goals

- Month calendar on `/analyze` month view: each day cell shows its total (short format, e.g. `320k`, `1,3tr`) on a heatmap background whose intensity scales with the amount.
- Tapping a day opens a drawer listing that day's transactions; rows open the existing edit sheet.

## Non-goals

- No calendar in year view (year view keeps only its monthly bar chart).
- No new filter on `/transactions`; the drawer is not URL state (not shareable, back button does not close it).
- No change to the existing trend chart.

## Anti-goals

- Must not slow down `/analyze` loads: no extra per-visit queries or payload for the drawer.

## Approaches considered

1. **Fetch on tap (chosen).** Read-only server function for one day, called when a day is tapped. Only the drawer's data loads; the rest of the page is untouched. Cost: drawer is not in the URL.
2. Day in the URL (`?day=`), rendered server-side. Fits the URL-state pattern, but every tap re-runs all page queries.
3. Preload the whole month's transactions. Instant taps, but every visit ships the full month.

## Design

**Placement.** Month view only. Below the existing two-column grid (category breakdown + trend chart), as its own full-width card. On narrow screens it stacks last: summary → categories → chart → calendar.

**Calendar (`src/features/analyze/spending-calendar.tsx`, client).**

- Data: the `points` the page already gets from `trend()` with the `day` bucket. No new aggregation query.
- Grid: weeks start Monday (T2 … CN / Mon … Sun from i18n). Leading blanks for the first weekday.
- Cell: day number + total for the current `type` (`out` → expense, `in` → income), `formatShortVnd`. Zero days show `–` and no shading.
- Shading: 4 steps relative to the month's max day for that type (`<20%`, `<45%`, `<75%`, `≥75%`). Expense uses the trend chart's expense color (`--viz-1`); income uses its income color (`--success-text`). Text switches to a contrasting color on the two darkest steps.
- Today outlined; days after today (current month) faded and not tappable. Zero days are tappable (drawer shows the empty state).
- Header line: period total and daily average for the type (average over elapsed days in the current month, all days otherwise).
- Legend: `ít … nhiều` / `less … more`.
- Cells are buttons with an accessible label like "21 November, spent 1,250,000 ₫".

**Drawer.**

- HeroUI v3 Drawer (check `.heroui-docs/react/components/(overlays)/drawer.mdx`; bottom on mobile, side on wide screens if the component supports it).
- Title: the day (e.g. "Thứ Bảy, 21/11") and the day total.
- Opens immediately with a spinner/skeleton; fills when the fetch returns. Error → short message with retry.
- List shows only transactions of the current `type` so it matches the cell total. Rows reuse `TxRow`, which opens the existing edit sheet.
- Tapping a row closes the day drawer, then opens the existing edit sheet (no stacked overlays). After an edit or delete, the edit flow's `refresh()` updates the calendar totals; the drawer is already closed, so it never needs to re-fetch.

**Data access.**

- Service: reuse `listTransactions(userId, { from: day, to: day })`; filter by type there or add an optional `type` to `TxFilter` (builder's call; if added, keep it covered by the data-isolation test).
- Action: `getDayTransactions({ day, type })` in `src/features/analyze/actions.ts`, built with `defineAction(..., { refresh: false })`. Zod validates `day` as `YYYY-MM-DD` and `type` as `in | out`.

**i18n.** All new strings in both `messages/vi.json` and `messages/en.json` (calendar title, weekday headers, legend, drawer empty/error, accessible labels).

**Tests.**

- Unit: grid building (leading blanks, month lengths, shading step thresholds, future/today flags) as a pure function next to `compute.ts`.
- DB: the day query returns only that user's transactions, only that day, excluding soft-deleted.

## Left to the builder

- Exact card styling, spacing and the contrasting text color token.
- Drawer placement per breakpoint, within what HeroUI v3 Drawer supports.
