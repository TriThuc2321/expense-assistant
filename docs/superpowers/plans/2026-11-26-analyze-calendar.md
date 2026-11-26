# Analyze Spending Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a month calendar to `/analyze` (month view) showing each day's total on a heatmap, where tapping a day opens a sheet with that day's transactions.

**Architecture:** The calendar is a client component fed by the `trend()` points the page already loads (day bucket); a pure `buildCalendar()` turns them into grid cells. Tapping a day calls a read-only server action `getDayTransactions` (no `refresh()`), which reuses `listTransactions` with a new optional `type` filter. The day list renders in the existing `ResponsiveSheet` with `TxRow`.

**Tech Stack:** Next.js 16 App Router, React 19, HeroUI v3 (via `ResponsiveSheet`), next-intl, Drizzle/Postgres, Vitest, Zod v4.

**Spec:** `docs/superpowers/specs/2026-11-26-analyze-calendar-design.md`

## Global Constraints

- Month view only; year view unchanged. Existing trend chart unchanged.
- No extra queries or payload on `/analyze` page load; the day list loads only on tap.
- Weeks start Monday. Cell amount uses `formatShortVnd`; zero days show `–` and no shading.
- 4 shading steps relative to the month's max day for the current type: ratio `<0.2` → 1, `<0.45` → 2, `<0.75` → 3, else 4; zero → 0.
- Colors: expense `var(--viz-1)`, income `var(--success-text)` (same as `trend-chart.tsx` `FILL`).
- Daily average divides by elapsed days (current month: days up to today; past month: all days).
- Every new string goes in both `messages/vi.json` and `messages/en.json`.
- Every service function takes `userId` first and scopes by it; read `env()` never `process.env`; pnpm only; Conventional Commits.

## Review Focus

1. **Fast taps on two days:** tapping 21 then 22 before 21's fetch returns must end with the sheet showing 22's list, never 21's. → Task 4 ignores responses whose day ≠ the currently selected day (manual check step).
2. **Month with income but no expenses (type=out):** max is 0; every cell must be level 0 with `–`, no `NaN`/`Infinity`. → Task 3 test `all-zero month`.
3. **Malformed day sent to the action** (`2026-13-45`, `2026-02-30`, `abc`): must return `invalid_input`, not a Postgres error surfaced as `unknown`. → Task 2 tests.
4. **Tapping a row in the sheet:** the edit sheet must open alone, not stacked over the day sheet. → Task 4 closes the day sheet before `openEdit`.
5. **Fetch failure:** sheet shows an error message with a retry button that re-fetches the same day. → Task 4 manual check.

---

### Task 0: Branch and gitignore

- [ ] **Step 1:** `git switch -c feat/analyze-calendar`
- [ ] **Step 2:** Append `.superpowers/` to `.gitignore`.
- [ ] **Step 3: Commit**

```bash
git add .gitignore docs/superpowers/specs/2026-11-26-analyze-calendar-design.md docs/superpowers/plans/2026-11-26-analyze-calendar.md
git commit -m "docs: add analyze calendar design and plan"
```

---

### Task 1: `type` filter on `listTransactions`

**Files:**

- Modify: `src/server/services/transactions.ts` (`TxFilter` ~line 54, `filterConditions` ~line 297)
- Test: `src/server/services/transactions.db.test.ts`

**Interfaces:**

- Produces: `TxFilter` gains `type?: TxType`; `listTransactions(userId, { from, to, type })` returns only that type.

- [ ] **Step 1: Write the failing test** in the existing `describe('transactions')`, using the file's `setup()` and `input()` helpers:

```ts
it('lists one day filtered by type, excluding deleted and other users', async () => {
  const { u, out, inn } = await setup();
  const other = await createTestUser();
  await ensureDefaultCategories(other.id, LOCALE.VI);
  const keep = await createTransaction(
    u.id,
    input(out.id, { date: '2026-11-21' }),
  );
  await createTransaction(
    u.id,
    input(inn.id, { type: 'in', date: '2026-11-21' }),
  );
  await createTransaction(u.id, input(out.id, { date: '2026-11-22' }));
  const gone = await createTransaction(
    u.id,
    input(out.id, { date: '2026-11-21' }),
  );
  await softDeleteTransaction(u.id, gone.id);

  const day = { from: '2026-11-21', to: '2026-11-21' };
  expect(
    (await listTransactions(u.id, { ...day, type: 'out' })).map((t) => t.id),
  ).toEqual([keep.id]);
  expect(await listTransactions(u.id, { ...day, type: 'in' })).toHaveLength(1);
  expect(await listTransactions(u.id, day)).toHaveLength(2);
  expect(await listTransactions(other.id, { ...day, type: 'out' })).toEqual([]);
});
```

(Check `softDeleteTransaction`'s actual signature in the service and adapt the call.)

- [ ] **Step 2:** `pnpm vitest run --project db src/server/services/transactions.db.test.ts -t "filtered by type"` → FAIL: the `type` key does not compile, or the `out` list also contains the income row.
- [ ] **Step 3:** Add `type?: TxType` to `TxFilter`; in `filterConditions` push `eq(transactions.type, filter.type)` when set.
- [ ] **Step 4:** Re-run → PASS. Also `pnpm vitest run --project db src/server/services/data-isolation.db.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(transactions): filter list by type`

---

### Task 2: `getDayTransactions` action

**Files:**

- Create: `src/features/analyze/actions.ts`
- Test: `src/features/analyze/actions.test.ts`

**Interfaces:**

- Consumes: `listTransactions(userId, { from, to, type })` (Task 1).
- Produces: `getDayTransactions(input: { day: string; type: 'in' | 'out' }): Promise<ActionResult<TxView[]>>`

- [ ] **Step 1: Write the failing tests.** Mock like `src/features/tx-sheet/actions.test.ts` (`next/cache` with `refresh: vi.fn()`, `next/navigation`, `@/server/auth/session` returning user `u1`, `@/server/services/transactions` with `listTransactions: vi.fn()`).

```ts
it('lists the day for the session user without refreshing', async () => {
  vi.mocked(listTransactions).mockResolvedValue([]);
  expect(await getDayTransactions({ day: '2026-11-21', type: 'out' })).toEqual({
    ok: true,
    data: [],
  });
  expect(listTransactions).toHaveBeenCalledWith('u1', {
    from: '2026-11-21',
    to: '2026-11-21',
    type: 'out',
  });
  expect(refresh).not.toHaveBeenCalled();
});

it.each(['2026-13-45', '2026-02-30', 'abc', ''])(
  'rejects day %s',
  async (day) => {
    expect(await getDayTransactions({ day, type: 'out' })).toEqual({
      ok: false,
      error: 'invalid_input',
    });
    expect(listTransactions).not.toHaveBeenCalled();
  },
);

it('rejects an unknown type', async () => {
  expect(
    await getDayTransactions({ day: '2026-11-21', type: 'x' as 'out' }),
  ).toEqual({ ok: false, error: 'invalid_input' });
});
```

- [ ] **Step 2:** `pnpm vitest run src/features/analyze/actions.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement with `'use server'` and `defineAction(schema, handler, { refresh: false })`. Schema: `z.object({ day: z.iso.date(), type: z.enum(['out', 'in']) })`. If `z.iso.date()` accepts `2026-02-30`, add a `.refine` that round-trips through `Date.UTC` and compares.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: Commit** `feat(analyze): add day transactions action`

---

### Task 3: `buildCalendar` grid logic

**Files:**

- Create: `src/features/analyze/calendar.ts`
- Test: `src/features/analyze/calendar.test.ts`

**Interfaces:**

- Consumes: `TrendPoint` from `@/lib/buckets`, `TxType` from `@/lib/types`.
- Produces:

```ts
export type HeatLevel = 0 | 1 | 2 | 3 | 4;
export type CalendarCell = {
  date: string;
  day: number;
  amount: number;
  level: HeatLevel;
  isToday: boolean;
  isFuture: boolean;
};
export type CalendarGrid = {
  leading: number;
  cells: CalendarCell[];
  total: number;
  average: number;
};
export function buildCalendar(
  points: TrendPoint[],
  type: TxType,
  today: string,
): CalendarGrid;
```

`points` is the full month in date order (as `trend()` returns for the day bucket). `leading` = Monday-based weekday of the 1st (`(getUTCDay() + 6) % 7`). `average = elapsed ? Math.round(total / elapsed) : 0`, where elapsed = non-future cells.

- [ ] **Step 1: Write the failing tests** (helper `month(ym, amounts)` builds points with `expense` = amounts[i] and `income` = 0):

- `leading`: Nov 2026 → `6` (1st is Sunday); Feb 2027 → `0` (1st is Monday); Feb 2027 has 28 cells.
- levels with max 1000: amounts `[0, 100, 199, 200, 449, 450, 749, 750, 1000]` → levels `[0, 1, 1, 2, 2, 3, 3, 4, 4]`.
- type: with `income` set and `expense` 0, `type: 'in'` reads income and `type: 'out'` gives all level 0.
- `all-zero month`: every `level === 0`, `total === 0`, `average === 0`, no NaN.
- current month (today `2026-11-26`): cell 26 `isToday`, cells 27–30 `isFuture`, `average === Math.round(total / 26)`.
- past month (today `2026-11-26`, points for Oct 2026): no `isToday`/`isFuture`, `average === Math.round(total / 31)`.

- [ ] **Step 2:** `pnpm vitest run src/features/analyze/calendar.test.ts` → FAIL.
- [ ] **Step 3:** Implement `buildCalendar`.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5: Commit** `feat(analyze): build calendar grid`

---

### Task 4: Calendar UI, day sheet, page wiring, i18n

**Files:**

- Create: `src/features/analyze/spending-calendar.tsx` (client)
- Create: `src/features/analyze/day-sheet.tsx` (client)
- Modify: `src/features/transactions/tx-row.tsx` (optional `onOpen?: () => void`, called before `openEdit`)
- Modify: `src/app/(main)/analyze/page.tsx`
- Modify: `messages/vi.json`, `messages/en.json` (`analyze` namespace)

**Interfaces:**

- Consumes: `buildCalendar` (Task 3), `getDayTransactions` (Task 2), `ResponsiveSheet` (`src/components/ui/responsive-sheet.tsx`), `TxRow`, `formatShortVnd`/`formatVnd`/`dateLabel` from `@/lib/format`.
- Produces: `SpendingCalendar({ points, type, today }: { points: TrendPoint[]; type: TxType; today: string })`; `DaySheet({ day, type, total, today, onClose }: { day: string | null; type: TxType; total: number; today: string; onClose: () => void })`.

- [ ] **Step 1: i18n.** Add to `analyze` in both files:

| key                         | vi                                     | en                                            |
| --------------------------- | -------------------------------------- | --------------------------------------------- |
| `calendarExpense`           | Chi theo ngày                          | Daily spending                                |
| `calendarIncome`            | Thu theo ngày                          | Daily income                                  |
| `calendarTotalOut`          | Tổng chi: {amount}                     | Total spent: {amount}                         |
| `calendarTotalIn`           | Tổng thu: {amount}                     | Total earned: {amount}                        |
| `calendarAverage`           | TB/ngày: {amount}                      | Avg/day: {amount}                             |
| `weekdays`                  | `["T2","T3","T4","T5","T6","T7","CN"]` | `["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]` |
| `legendLess` / `legendMore` | ít / nhiều                             | less / more                                   |
| `dayCellOut`                | {date}, chi {amount}                   | {date}, spent {amount}                        |
| `dayCellIn`                 | {date}, thu {amount}                   | {date}, earned {amount}                       |
| `dayEmptyOut`               | Không có khoản chi trong ngày này      | No expenses on this day                       |
| `dayEmptyIn`                | Không có khoản thu trong ngày này      | No income on this day                         |
| `dayError`                  | Không tải được giao dịch               | Couldn't load transactions                    |
| `retry`                     | Thử lại                                | Try again                                     |

Read `weekdays` with `t.raw('weekdays') as string[]`.

- [ ] **Step 2: `SpendingCalendar`.** Card styled like `TrendChart`'s `<section>`. Header: title by type, then total and average (`formatShortVnd`). 7-column grid: weekday headers, `leading` blank cells, then a `<button>` per cell showing day number and `formatShortVnd(amount)` or `–`. Background per level via `color-mix(in oklch, <FILL[type]> N%, transparent)` with N = 0/15/35/60/90; levels 3–4 use a contrasting text color. Today gets an outline; future cells are faded and `disabled`. `aria-label` = `dayCellOut|In` with `date` from `useFormatter().dateTime` (`{ day: 'numeric', month: 'long', timeZone: 'UTC' }`) and `formatVnd(amount)`. Legend row under the grid. Holds `selected: string | null` state and renders `<DaySheet>` with the selected cell's amount as `total`.
- [ ] **Step 3: `DaySheet`.** `ResponsiveSheet` open while `day !== null`; title `` `${dateLabel(day, today, locale)} · ${formatVnd(total)}` ``. On `day` change, call `getDayTransactions({ day, type })`; ignore the result if `day` changed meanwhile (Review Focus 1). States: loading → HeroUI `Spinner`; error → `dayError` + `retry` button that re-runs the fetch; empty → `dayEmptyOut|In`; list → `TxRow` per tx with `onOpen={onClose}` (Review Focus 4).
- [ ] **Step 4: `TxRow`.** Add `onOpen?: () => void`; click handler calls `onOpen?.()` then `openEdit(tx.id)`. Existing callers are unchanged.
- [ ] **Step 5: Page.** In `page.tsx`, after the two-column grid, when `view === 'month'` render `<SpendingCalendar points={points} type={params.type} today={today} />`.
- [ ] **Step 6: Verify.** `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test:unit` → all pass.
- [ ] **Step 7: Manual check in the app** (`pnpm dev`, `/analyze`): leading blanks and shading look right for Nov 2026; income toggle switches colors and amounts; year view shows no calendar; tap a day → spinner then list; tap two days quickly → the last one wins; tap a row → day sheet closes and edit sheet opens; save an edit → calendar totals update; future days not tappable; with the network offline, the error and retry show; check at phone width and wide; check `en` locale.
- [ ] **Step 8: Commit** `feat(analyze): add spending calendar with day sheet`
