# Progress Log

## Goal 1: Scaffold and Money Logic

### Summary
- Scaffolded Next.js (App Router, TypeScript, Tailwind CSS) in workspace root.
- Installed `zod`, `swr`, `recharts`, `@supabase/supabase-js`, `lucide-react`, and devDependencies `vitest`, `vite`.
- Created `.gitignore` (ignoring `.env` and `.env*.local` while keeping `!.env.example`), `.env.example`, `DECISIONS.md`, `README.md`, `vitest.config.ts`, and folder structure (`app/api/`, `components/ui/`, `lib/money/`, `supabase/`).
- Implemented pure integer-minor-unit money logic in `lib/money/`:
  - `types.ts`, `parse.ts`, `splits.ts`, `eligibility.ts`, `balances.ts`, `analytics.ts`, `index.ts`.
- Wrote Vitest unit tests in `lib/money/__tests__/money.test.ts` covering `parseAmount`, `formatMinor`, `analytics` helpers, and all SPEC Fixtures A–G.

### Verification Evidence

#### `npm test`
```text
> tripsplit@0.1.0 test
> vitest run

 RUN  v5.1.2 D:/Projects/GDG/Promptwars

stdout | lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture A: sample Rajasthan scenario balances, eligibility, totals, and 3-payment settlement
Fixture A net balances: Aman +4900, Riya -1700, Karan -2900, Neha -300
Fixture A settlement (3 payments): [ 'karan pays aman 2900', 'riya pays aman 1700', 'neha pays aman 300' ]

 ✓ lib/money/__tests__/money.test.ts > parseAmount > accepts integer and 1- or 2-decimal strings 2ms
 ✓ lib/money/__tests__/money.test.ts > parseAmount > rejects non-numeric strings, negatives, and >2 decimals 1ms
 ✓ lib/money/__tests__/money.test.ts > parseAmount > formats minor units back to decimal string without floats 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture A: sample Rajasthan scenario balances, eligibility, totals, and 3-payment settlement 7ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture B: circular debt gives net 0 for everyone and ZERO settlement transactions 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture C: rounding 100.00 split among 3 sums exactly to 100.00 (3334, 3333, 3333) 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture D: early leaver with left_on = Day 3 is eligible on Day 3 and ineligible on Day 4 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture E: payer in own split has net equal to amount minus own share (no double count) 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture F: exact split mismatch is rejected with a clear error 1ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture G: partial split among 2 of 4 people changes only those 2 consumed amounts while payer paid counts 1ms
 ✓ lib/money/__tests__/money.test.ts > analytics helpers > computes categoryBreakdown and dayWiseTrend with 0-filled days 2ms

 Test Files  1 passed (1)
      Tests  11 passed (11)
```

#### `npm run build`
```text
> tripsplit@0.1.0 build
> next build

▲ Next.js 16.5.1 (Turbopack)
✓ Running next.config.ts took 98ms

  Creating an optimized production build ...
✓ Compiled successfully in 4.5s
  Running TypeScript ...
  Finished TypeScript in 4.4s ...
  Collecting page data using 5 workers ...
  Generating static pages using 5 workers (4/4) in 492ms
  Finalizing page optimization ...

Route (app)
┌ ○ /
└ ○ /_not-found

○  (Static)  prerendered as static content
```

---

## Goal 2: Database and API

### Summary
- Implemented server-side Supabase client (`lib/supabase.ts`) and API helpers (`lib/api/auth.ts`, `lib/api/validation.ts`, `lib/api/types.ts`, `lib/api/joinCode.ts`, `lib/api/expenseHelpers.ts`).
- Implemented all 13 API route handlers under `app/api/`:
  - `POST /api/trips`, `POST /api/join`, `GET/PATCH /api/trips/[id]`
  - `POST /api/trips/[id]/close`, `POST /api/trips/[id]/reopen`
  - `PATCH /api/members/[id]`
  - `POST /api/trips/[id]/stops`, `POST /api/trips/[id]/stops/reorder`, `PATCH/DELETE /api/stops/[id]`
  - `POST /api/trips/[id]/expenses`, `PATCH/DELETE /api/expenses/[id]`
  - `GET /api/trips/[id]/summary`, `POST /api/demo`
- Added `GRANT` statements for `service_role` in `supabase/schema.sql`.
- Added API eligibility/override unit tests (`lib/api/__tests__/api-validation.test.ts`).
- Verified against the live Supabase database with `scripts/smoke-test.ts` and `scripts/concurrency-test.ts`.

### Verification Evidence

#### `npx tsx scripts/smoke-test.ts`
```text
◇ injected env (3) from .env.local
Running smoke test against http://localhost:3000...
Created trip 3846c739-3aa4-481e-ace3-cb875192eb27 (joinCode=6G5AGB), Aman=eeb2d7e0-28e3-4338-a334-86ebfb7bb5a9
Joined Riya, Karan (Day 1) and Neha (Day 4)
Added Jaipur and middle stop Ajmer
Ineligible Neha expense rejected (400): Neha is not eligible for an expense on 2026-12-02 (joined on 2026-12-04).
Non-admin override rejected (403): Only the trip admin can override member eligibility.
Admin override succeeded (201), deleting test expense before Fixture A...
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
```

#### `npx tsx scripts/concurrency-test.ts`
```text
◇ injected env (3) from .env.local
Running concurrency test against http://localhost:3000...
Parallel PATCH statuses: [ 200, 409 ]
Stop positions after parallel inserts: [ 0, 1, 2, 3 ]
Concurrency test PASSED.
```

#### `npm test`
```text
 ✓ lib/api/__tests__/api-validation.test.ts > prepareExpenseData (API eligibility & override) > rejects expense dated before member joined_on without override 6ms
 ✓ lib/api/__tests__/api-validation.test.ts > prepareExpenseData (API eligibility & override) > rejects override=true when requested by a non-admin member 1ms
 ✓ lib/api/__tests__/api-validation.test.ts > prepareExpenseData (API eligibility & override) > allows admin override=true and marks ineligible participant with is_override=true 2ms
 ... (all 11 lib/money tests passed)
 Test Files  2 passed (2)
      Tests  14 passed (14)
```

#### `npm run build`
```text
✓ Compiled successfully in 1804ms
  Running TypeScript ...
  Finished TypeScript in 6.0s ...
  ✓ Generating static pages using 11 workers (7/7) in 625ms
```

---

## Goal 3: UI, Summary and Demo

### Summary
- Configured `Inter` font and light design system tokens in `app/layout.tsx` and `app/globals.css`.
- Built reusable UI primitives in `components/ui/`: `Button`, `Input`/`Select`/`Textarea`, `Card`, `Badge`, `Modal`, `Skeleton`/`TripSkeleton`, `EmptyState`, `ToastBanner`.
- Built client helpers in `lib/client/`: `storage.ts` (`localStorage` session), `api.ts` (`apiFetch` with `x-member-id`), `format.ts` (integer-minor-unit currency formatting).
- Built Landing page (`app/page.tsx`) with "Try the demo trip", "Create a trip", and "Join with code", plus dedicated `app/join/page.tsx`.
- Built `app/trip/[id]/page.tsx` and `components/trip/TripWorkspace.tsx` with 4-second SWR polling, mobile bottom tab bar, desktop top tab bar, loading skeletons, empty states, and friendly error/409 toast handling.
- Built all 5 tabs:
  - `RouteTab.tsx` (vertical timeline, travel mode picker chip, up/down reorder buttons, add-stop-after, edit with version check, delete middle stops)
  - `ExpensesTab.tsx` & `ExpenseFormModal.tsx` (date-grouped list, category filters, eligibility greying with reason + admin "Include anyway" override, Equal preview & Exact remaining counter)
  - `BalancesTab.tsx` & `PeopleTab.tsx` (member cards & settlements from API summary; invite code/link copy & admin join/leave date editor)
  - `SummaryTab.tsx` (Admin Close trip with confirmation modal & Reopen trip, Total Cost, Per-Person table, Recharts Category Donut / Day-wise Bar / Paid vs Consumed Grouped Bar charts, Settlement cards, and Share Summary clipboard copy)

### Verification Evidence

#### `npm test`
```text
 Test Files  2 passed (2)
      Tests  14 passed (14)
```

#### `npm run build`
```text
✓ Compiled successfully in 2.9s
  Running TypeScript ...
  Finished TypeScript in 5.7s ...
  ✓ Generating static pages using 11 workers (9/9) in 558ms

Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /api/demo
├ ƒ /api/expenses/[id]
├ ƒ /api/join
├ ƒ /api/members/[id]
├ ƒ /api/stops/[id]
├ ƒ /api/trips
├ ƒ /api/trips/[id]
├ ƒ /api/trips/[id]/close
├ ƒ /api/trips/[id]/expenses
├ ƒ /api/trips/[id]/reopen
├ ƒ /api/trips/[id]/stops
├ ƒ /api/trips/[id]/stops/reorder
├ ƒ /api/trips/[id]/summary
├ ○ /join
└   /trip/[id]
```

#### `POST /api/demo` + `GET /api/trips/[id]/summary`
```text
DEMO: {"tripId":"d059cdc6-7b0b-4232-a238-3bf5feb1122c","memberId":"65b647ec-20c6-44cd-ab51-0a0c413a8709","joinCode":"9CDJBT"}
SUMMARY: {
  "totalCostMinor": 2250000,
  "balances": {
    "65b647ec-20c6-44cd-ab51-0a0c413a8709": { "paidMinor": 1260000, "consumedMinor": 700000, "netMinor": 560000 },
    "3a6fa92a-0deb-4e1a-92d5-a15d2739771f": { "paidMinor": 560000, "consumedMinor": 700000, "netMinor": -140000 },
    "ea21691d-0d80-4912-ba98-98d72f31eeef": { "paidMinor": 270000, "consumedMinor": 700000, "netMinor": -430000 },
    "75ef4824-ae01-453f-bb79-e3fa28f47eae": { "paidMinor": 160000, "consumedMinor": 150000, "netMinor": 10000 }
  },
  "settlements": [
    { "from": "ea21691d-0d80-4912-ba98-98d72f31eeef", "to": "65b647ec-20c6-44cd-ab51-0a0c413a8709", "amountMinor": 430000 },
    { "from": "3a6fa92a-0deb-4e1a-92d5-a15d2739771f", "to": "65b647ec-20c6-44cd-ab51-0a0c413a8709", "amountMinor": 130000 },
    { "from": "3a6fa92a-0deb-4e1a-92d5-a15d2739771f", "to": "75ef4824-ae01-453f-bb79-e3fa28f47eae", "amountMinor": 10000 }
  ],
  "categoryBreakdownMinor": { "stay": 900000, "food": 560000, "transport": 480000, "activities": 150000, "shopping": 160000, "other": 0 },
  "dayWiseTrend": [
    { "date": "2026-12-01", "totalMinor": 1260000 },
    { "date": "2026-12-02", "totalMinor": 240000 },
    { "date": "2026-12-03", "totalMinor": 150000 },
    { "date": "2026-12-04", "totalMinor": 120000 },
    { "date": "2026-12-05", "totalMinor": 160000 },
    { "date": "2026-12-06", "totalMinor": 320000 }
  ]
}
```

#### Browser Verification (375x812 & 1280x800)
- Visited `http://localhost:3000`, clicked "Try the demo trip", and visited all 5 tabs (`Route`, `Expenses` + `Add expense` modal, `Balances`, `People`, `Summary`) at both `375x812` and `1280x800`.
- **Console errors:** 0
- **Failed network requests (>=400):** 0 across 50 tracked requests
- **Layout breaks / horizontal overflow:** None at `375px` or `1280px`; all 3 Recharts charts rendered cleanly with non-zero dimensions.

---

## Goal 3B: Hardening (SPEC ADDENDUM)

### Summary
- Hardened `lib/money/` (`parse.ts`, `splits.ts`, `balances.ts`, `types.ts`) with string-only `parseAmount`, `CURRENCY_DECIMALS` (`INR`/`USD`/`EUR`/`GBP` = 2, `JPY` = 0), stricter `splitEqual` and `validateExact`, and expense-naming invariant errors in `computeBalances`.
- Hardened API routes: HTTP `409` on closed trips (expenses, stops, members), member name trimming/length (`1..40`) and case-insensitive duplicate name rejection per trip, only-admin protection against marking as left, expense date clamping to `[start_date, end_date]`, and `requestId` idempotency on `POST /api/trips/[id]/expenses` backed by `expenses.request_id` (`UNIQUE (trip_id, request_id)`).
- Updated `DECISIONS.md` and `README.md` with the tightened test notes and exact settlement guarantees.
- Added parser, source-scan, eligibility boundary, duplicate-id, empty-list, tie-break, and 500-round seeded random tests in `lib/money/__tests__/money.test.ts`.

### Verification Evidence

#### `npm test`
```text
 ✓ lib/api/__tests__/api-validation.test.ts > prepareExpenseData (API eligibility & override) > rejects expense dated before member joined_on without override 3ms
 ✓ lib/api/__tests__/api-validation.test.ts > prepareExpenseData (API eligibility & override) > rejects override=true when requested by a non-admin member 0ms
 ✓ lib/api/__tests__/api-validation.test.ts > prepareExpenseData (API eligibility & override) > allows admin override=true and marks ineligible participant with is_override=true 1ms
 ✓ lib/money/__tests__/money.test.ts > parseAmount > accepts integer, 1- or 2-decimal strings, 0.01, 9-digit max, and JPY 0-decimal integers 4ms
 ✓ lib/money/__tests__/money.test.ts > parseAmount > rejects empty, "abc", zero, negatives, >2 decimals, spaces, commas, exponents, >9 digits, and JPY decimals 2ms
 ✓ lib/money/__tests__/money.test.ts > parseAmount > formats minor units back to decimal string without floats 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture A: sample Rajasthan scenario balances, eligibility, totals, and 3-payment settlement 5ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture B: circular debt gives net 0 for everyone and ZERO settlement transactions 1ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture C: rounding 100.00 split among 3 sums exactly to 100.00 (3334, 3333, 3333) 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture D: early leaver with left_on = Day 3 is eligible on Day 3 and ineligible on Day 4 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture E: payer in own split has net equal to amount minus own share (no double count) 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture F: exact split mismatch is rejected with a clear error 1ms
 ✓ lib/money/__tests__/money.test.ts > SPEC Test Fixtures A-G > Fixture G: partial split among 2 of 4 people changes only those 2 consumed amounts while payer paid counts 1ms
 ✓ lib/money/__tests__/money.test.ts > analytics helpers > computes categoryBreakdown and dayWiseTrend with 0-filled days 2ms
 ✓ lib/money/__tests__/money.test.ts > SPEC ADDENDUM hardening tests > source scan: lib/money contains no parseFloat, toFixed, or un-floored division 3ms
 ✓ lib/money/__tests__/money.test.ts > SPEC ADDENDUM hardening tests > boundary tests: eligibility is inclusive on joined_on and left_on 1ms
 ✓ lib/money/__tests__/money.test.ts > SPEC ADDENDUM hardening tests > duplicate-id and empty-list tests for splitEqual and validateExact 1ms
 ✓ lib/money/__tests__/money.test.ts > SPEC ADDENDUM hardening tests > computeBalances throws clear error naming expense on share mismatch 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC ADDENDUM hardening tests > tie-break test: simplifyDebts picks smaller member id first when amounts are equal 0ms
 ✓ lib/money/__tests__/money.test.ts > SPEC ADDENDUM hardening tests > seeded random test (500 rounds): invariants hold for balances and settlements 83ms

 Test Files  2 passed (2)
      Tests  20 passed (20)
```

#### `npm run build`
```text
✓ Compiled successfully in 2.6s
  Running TypeScript ...
  Finished TypeScript in 6.9s ...
  ✓ Generating static pages using 11 workers (9/9) in 453ms
```

#### `npx tsx scripts/smoke-test.ts` (Fixture A + Duplicate `requestId`)
```text
◇ injected env (3) from .env.local
Running smoke test against http://localhost:3000...
Created trip 8bfe5e96-334f-4cf5-92ce-57e5f4f78245 (joinCode=Z35W6K), Aman=c427d882-3a06-4650-8d0c-958bd778cf51
Joined Riya, Karan (Day 1) and Neha (Day 4)
Added Jaipur and middle stop Ajmer
Ineligible Neha expense rejected (400): Neha is not eligible for an expense on 2026-12-02 (joined on 2026-12-04).
Non-admin override rejected (403): Only the trip admin can override member eligibility.
Admin override succeeded (201), deleting test expense before Fixture A...
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
Idempotency check PASSED: first=201 (5a6c344c-6742-444f-8c84-e9ee728164f0), second=200 (5a6c344c-6742-444f-8c84-e9ee728164f0)
```

---

## Goal 3C: UI Redesign (Dark Editorial Timetable & Ledger)

### Summary
- Replaced theme CSS variables in `app/globals.css`: `--bg: #0F1218`, `--surface: #171C25`, `--border: #252B36`, `--text: #ECE8DF`, `--muted: #A3A9B5`, `--accent: #F2B134`, `--teal: #3FB8AF` (positive/owed to you only), `--red: #E5594F` (negative/debts/destructive only), `--radius: 8px`.
- Configured `Instrument Serif`, `Anonymous Pro` (`tabular-nums` for amounts, codes, dates, durations), and `DM Sans` in `app/layout.tsx`.
- Built reusable token-driven primitives in `components/ui/`: `Avatar`, `AmountText`, `SettlementRow`, `LegPill`, `BottomSheet`, `ConfirmSheet`, `Chip`, `DayHeader`, `OverflowMenu`.
- Updated `GET /api/trips/[id]/summary` with additive server-computed fields (`expenseCount`, `tripDays`, `perDayAverageMinor`, `daySubtotalsMinor`, `topSpender`, `biggestExpense`, `travelHours`) and `POST /api/demo` with stop timestamps & leg durations (`5h`, `2.5h`, `45m`, `6h` = `14h` total).
- Redesigned `TripWorkspace` (2-line header, marigold-pill bottom nav with safe-area padding) and all 5 tabs (`Route`, `Expenses`, `Balances`, `People`, `Summary`).

### Verification Evidence

#### Grep Check
```text
CLEAN: zero forbidden classes or old cream/green hex values
```

#### `npm test`
```text
 Test Files  2 passed (2)
      Tests  20 passed (20)
```

#### `npm run build`
```text
✓ Compiled successfully in 4.2s
  Running TypeScript ...
  Finished TypeScript in 6.7s ...
  ✓ Generating static pages using 11 workers (9/9) in 488ms
```

#### `npx tsx scripts/smoke-test.ts`
```text
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
Idempotency check PASSED: first=201 (d7f31f45-b16b-4f3b-8dd5-5a104d67d8ab), second=200 (d7f31f45-b16b-4f3b-8dd5-5a104d67d8ab)
```

#### Browser Verification (`390x844` & `1280x800`) & `docs/screenshots/`
- Screenshots saved in `docs/screenshots/`:
  - Mobile (`390x844`): `390-landing-create.png`, `390-route.png`, `390-expenses.png`, `390-add-expense.png`, `390-balances.png`, `390-people.png`, `390-summary.png`
  - Desktop (`1280x800`): `1280-landing-create.png`, `1280-route.png`, `1280-expenses.png`, `1280-add-expense.png`, `1280-balances.png`, `1280-people.png`, `1280-summary.png`
- Per-screen checks confirmed across all screens:
  - **Console errors / failed network requests (>=400):** 0
  - **No clipped last card by bottom nav:** Confirmed on Route, Expenses, Balances, People, and Summary at 390px.
  - **Only one Add expense button:** Confirmed 1 marigold FAB on Expenses when Active, 0 on all other tabs and 0 when Closed.
  - **No inline edit/trash icon clusters:** Confirmed (`⋯` OverflowMenu on Route & People; tap-to-open detail sheet on Expenses).
  - **No ISO dates in UI text:** Confirmed 0 `YYYY-MM-DD` matches across all tabs.
  - **Settlement plan interactive only on Balances:** Confirmed full cards on Balances and compact non-interactive list on Summary.
  - **Close trip & Reopen flow:** Confirmed `Close trip` opens confirm sheet (`"No more expenses can be added. Settlements lock."`), closing switches header badge to `Closed` and removes Add expense FAB, and `Reopen` restores `Active` badge and Add expense FAB.

---

## Audit Fixes (Batches 1–4)

### Commits
- **Batch 1 (`cb23a34`):** `Fix: closed-trip guards and currency scaling` — added `requireOpenTrip` (409) to `POST /api/join` and `PATCH /api/trips/[id]`, replaced `/ 100` in `ExpenseFormModal.tsx` with `formatMinor`, replaced `/ 100` in `SummaryTab.tsx` with `10 ** getCurrencyDecimals(trip.currency)`, added INR & JPY round-trip tests.
- **Batch 2 (`c6a1e67`):** `Fix: mobile layout, tap targets, contrast` — sticky Add Expense footer, `pb-24` on Expenses list, top-anchored mobile toast with pointer-events passthrough, `>=44px` mobile tap targets, and `>4.5:1` error banner contrast.
- **Batch 3 (`45dcb7f`):** `Feat: stop times and edit trip` — planned arrival/departure `datetime-local` inputs & card display in `RouteTab.tsx`, admin-only `Edit trip` sheet in `PeopleTab.tsx` with currency lock when expenses exist.

### Verification Evidence (Batch 4)

#### `npx tsx audit/run-all.ts`
- `audit/math-audit.ts`: `Total random cases compared: 2000`, `Mismatches count: 0`, `Settlement invariant failures: 0`.
- `audit/api-audit.ts`: **65 PASSED, 1 FAILED** (F2 `POST /api/join` on closed trip -> `409` and F6 `PATCH /api/trips/[id]` on closed trip -> `409` both **PASS**; only remaining failure is the intentionally un-rate-limited `POST /api/demo` test).
- `audit/spec-audit.ts`: **18/18 passed**.

#### `npm test` & `npm run build`
```text
 Test Files  2 passed (2)
      Tests  20 passed (20)

✓ Compiled successfully in 1670ms
  Finished TypeScript in 15.2s ...
  ✓ Generating static pages using 11 workers (9/9) in 956ms
```

#### `npx tsx scripts/smoke-test.ts`
```text
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
Idempotency check PASSED: first=201 (a1939113-992a-4a81-86a9-5afac9badfb6), second=200 (a1939113-992a-4a81-86a9-5afac9badfb6)
```

#### Browser Verification (`390x844` & `1280x800`) — Fixes F1, F3, F4, F5, F9, F10 Confirmed
- **0 console errors** and **0 failed network requests (`>=400`)** across 50 captured requests.
- **F3 (FAB clearance):** Last expense card `bottom = 424.67px`, FAB `top = 509.33px` (`84.67px` clearance gap, zero overlap).
- **F4 (Toast vs FAB):** Toast at top (`y = 12px`, `bottom = 73.33px`), `436px` above FAB (`top = 509.33px`).
- **F5 (Sticky Save button):** `Cancel` and `Save expense` buttons visible without scrolling (`bottom = 620.67px` on mobile, `747.33px` on 1280x800).
- **F10 (44px mobile tap targets):** Leg pills (`44px`), `+` buttons (`44x44px`), category filter chips (`44px`), split toggles (`44px`), People date-range buttons (`44px`) all `>=44px`.
- **Stop times & Edit trip:** Stop cards show arrival/departure times, edit sheet has `datetime-local` inputs, and Admin `Edit trip` sheet opens with currency disabled and lock notice when expenses exist.

---

## UI Re-Theme: Urbanist & Pastel Tokens

### Summary
- Configured `Urbanist` (400, 500, 700) as the sole font in `app/layout.tsx` and defined all colour and radius CSS variables in `app/globals.css` (`--bg: #F6F5FA`, `--surface: #FFFFFF`, `--border: #E3E5EC`, `--blue: #D8DFE9`, `--green: #CFDECA`, `--yellow: #EFF0A3`, `--ink: #212121`, `--muted: #525866`, `--positive-text: #144D29`, `--negative-text: #A11D16`, `--chart-1..5`, `--radius-card: 24px`, `--radius-inner: 16px`, `--radius-input: 14px`, `--radius-pill: 999px`).
- Re-themed all `components/ui/`, `app/page.tsx`, `app/join/page.tsx`, `TripWorkspace.tsx`, and all 5 tabs (`Route`, `Expenses`, `Balances`, `People`, `Summary`) to read CSS variables only, with SVG hatch/dot/stripe patterns on charts, `2px` `--ink` focus rings, `tabular-nums` right-aligned signed amounts, and minimum `14px` text.

### Verification Evidence

#### Grep Check (`app/` & `components/`)
```text
CLEAN: zero hardcoded hexes, zero gradients, zero shadows, Urbanist font only
```

#### `npx tsx audit/contrast.ts`
```text
| Text Token | Hex | Background | Hex | Ratio | WCAG AA (4.5:1) |
|---|---|---|---|---|---|
| --ink | #212121 | --bg | #F6F5FA | 14.84:1 | PASS |
| --ink | #212121 | --surface | #FFFFFF | 16.10:1 | PASS |
| --ink | #212121 | --blue | #D8DFE9 | 12.00:1 | PASS |
| --ink | #212121 | --green | #CFDECA | 11.47:1 | PASS |
| --ink | #212121 | --yellow | #EFF0A3 | 13.54:1 | PASS |
| --muted | #525866 | --bg | #F6F5FA | 6.57:1 | PASS |
| --muted | #525866 | --surface | #FFFFFF | 7.13:1 | PASS |
| --muted | #525866 | --blue | #D8DFE9 | 5.31:1 | PASS |
| --muted | #525866 | --green | #CFDECA | 5.08:1 | PASS |
| --muted | #525866 | --yellow | #EFF0A3 | 5.99:1 | PASS |
| --positive-text | #144D29 | --bg | #F6F5FA | 9.12:1 | PASS |
| --positive-text | #144D29 | --surface | #FFFFFF | 9.89:1 | PASS |
| --positive-text | #144D29 | --blue | #D8DFE9 | 7.37:1 | PASS |
| --positive-text | #144D29 | --green | #CFDECA | 7.04:1 | PASS |
| --positive-text | #144D29 | --yellow | #EFF0A3 | 8.32:1 | PASS |
| --negative-text | #A11D16 | --bg | #F6F5FA | 7.16:1 | PASS |
| --negative-text | #A11D16 | --surface | #FFFFFF | 7.77:1 | PASS |
| --negative-text | #A11D16 | --blue | #D8DFE9 | 5.79:1 | PASS |
| --negative-text | #A11D16 | --green | #CFDECA | 5.53:1 | PASS |
| --negative-text | #A11D16 | --yellow | #EFF0A3 | 6.54:1 | PASS |

All 20 text/background pairs pass >= 4.5:1!
```

#### `npm test` & `npm run build`
```text
 Test Files  2 passed (2)
      Tests  20 passed (20)

✓ Compiled successfully in 1915ms
  Running TypeScript ...
  Finished TypeScript in 8.8s ...
  ✓ Generating static pages using 11 workers (9/9) in 452ms
```

#### `npx tsx scripts/smoke-test.ts`
```text
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
Idempotency check PASSED: first=201 (6119aaab-7dab-41d3-a9bb-8ea8824b2514), second=200 (6119aaab-7dab-41d3-a9bb-8ea8824b2514)
```

#### Browser Verification (`390x844` & `1280x800`) & `docs/screenshots/`
- Saved 14 updated screenshots in `docs/screenshots/` (`390-*.png` and `1280-*.png`).
- Confirmed **0 console errors**, **0 failed network requests (`>=400`)**, **0 horizontal overflow**, **0 TripSplit UI text elements `< 14px`**, and **all row/card monetary amounts right-aligned with `tabular-nums`**.


---

## Dark Mode + Journey Fixes (In-Progress Checkpoint)

### Completed & Verified
1. **Part 1 — Dark Mode (Committed: `b4232d3` `UI: dark mode`)**
   - Unified light + `[data-theme="dark"]` CSS variables in `app/globals.css`, `lib/client/theme.ts`, inline `<head>` no-flash script in `app/layout.tsx`, `components/ui/ThemeSwitcher.tsx` (in Landing footer & People tab), and dark-safe component tokens.
   - `npx tsx audit/contrast.ts`: **All 39 light & dark pairs pass!**
2. **Part 2 — Journey Fixes (Implemented, awaiting browser verification & commit)**
   - **2A (Time & Dates):** `APP_TIMEZONE=Asia/Kolkata` in `.env.example`, `lib/time.ts` (`todayInTz`, `todayLocal`, `diffDays`), replaced all `toISOString().slice(0, 10)` occurrences, 60-day max trip validation in `lib/api/validation.ts` & `app/page.tsx`, searchable `components/ui/CurrencyPicker.tsx` defaulting to `INR`, unit tests in `lib/time/__tests__/time.test.ts`.
   - **2B (Expense Form):** `lib/client/expense-ux.ts` (`sanitizeAmountInput`, `formatGroupedAmount`, `suggestCategory`, `isDuplicateExpense`) + unit tests in `lib/client/__tests__/expense-ux.test.ts`, rounding remainder note, duplicate confirmation banner, `"Applies on"` fixed-cost date defaulting to `trip.start_date`, sheet stays open with typed values on 409/error.
   - **2C (Route):** Days + Hours stay inputs, non-blocking arrival/departure warnings, one-time `"Check the travel mode for ..."` hint after insert/delete, `PATCH /api/stops/[id]` keeps `trips.origin`/`destination` synced, 409 keeps sheet open with typed values.
   - **2D (People):** `"Make admin"` & self `"Edit my name"` in `PATCH /api/members/[id]` and `PeopleTab.tsx`, out-of-window expense count warning on date edits, `"Share invite"` via `navigator.share`.
   - **2E (Whole App):** `"My trips"` list in `lib/client/storage.ts` & `app/page.tsx`, visibility-aware SWR polling + `"Offline"` banner + `"Updated just now"`, `sr-only` `"owes"`/`"is owed"` in `AmountText.tsx`, focus trap + Escape in `BottomSheet.tsx`, empty state in `SummaryTab.tsx`, `app/manifest.ts` + `public/icon-192.png` & `public/icon-512.png`.
   - **Checks already passed on Part 2:**
     - Grep for `toISOString().slice(0, 10)`: **0 matches**.
     - Grep for hardcoded hexes in `components/` & `app/`: **0 in components**, only `layout.tsx` head script/meta and `manifest.ts`.
     - `npx tsx audit/contrast.ts`: **39/39 pass**.
     - `npm test`: **4 test files, 27 passed (27)**.
     - `npx tsx audit/math-audit.ts`: **2,000/2,000 random cases, 0 mismatches**.
     - `npm run build`: **Passed** (including `/manifest.webmanifest`).
     - `npx tsx scripts/smoke-test.ts` against `next start`: **Passed** (Fixture A settlement + idempotency check PASSED).

### Browser Verification (`390x844`, Light & Dark) & Final Polish
- **Console / Page errors:** **0** across all screens in Light and Dark themes.
- **Horizontal overflow (`390x844`):** Fixed Summary tab `"Share summary"` wrap/sizing and mobile bottom-nav spacing; **0 horizontal overflow** across Landing, Route, Expenses, Balances, People, and Summary in both Light and Dark themes.
- **Dark mode contrast:** Fixed `--accent` card text/button contrast (`!bg-[var(--surface)] !text-[var(--ink)]` on `"Share summary"`, `tone="accent"` + `whitespace-nowrap` on `AmountText`).
- **Interactive flows verified in browser:**
  - `"Try the demo trip"` -> Rajasthan Trip (`5 stops · 14h travel · 6 days`, `7 expenses · ₹22,500`).
  - Add expense sheet: typing `"Jaipur hotel"` auto-selected `stay` category; typing `"₹ 1,200.50"` showed grouped preview `= 1,200.50 INR` and rounding note; `Escape` closed the sheet cleanly.
  - Appearance switcher (`Light` / `Dark` / `System`) on People tab toggled `data-theme="dark"` and `#06141B` background.
- **Screenshots saved in `docs/screenshots/`:**
  - Light (`390x844`): `390-light-landing.png`, `390-light-route.png`, `390-light-expenses.png`, `390-light-add-expense.png`, `390-light-balances.png`, `390-light-summary.png`
  - Dark (`390x844`): `390-dark-people.png`, `390-dark-route.png`, `390-dark-balances.png`, `390-dark-summary.png`
- **Final post-edit verification:** `audit/contrast.ts` (39/39 pass), `npm test` (4 files, 27/27 pass), `audit/math-audit.ts` (2,000/2,000 pass), `npm run build` (passed).

---

## Billing Features (Parts 1–4)

### Commits
- **Part 1 (`faf10a4`):** `Feat: itemised split`
- **Part 2 (`7f250ed`):** `Feat: nights split, guests, advances`
- **Part 3 (`f2b5a59`):** `Feat: paid via, queries, large-expense limit, rules template`

### Verification Evidence

#### `npm test` (36/36 passed)
- Includes `splitItemised` (Thali 400 + Beer 600 +100/-100, indivisible amounts, single-item member, validation, 200-round seeded random), `nightsPerMember` + `splitByShares` (1–6 Dec with Neha joining 4 Dec -> 5,5,5,2; mid-stay leaver, 0-night exclusion, 60-night max), `rollupGuests` (multi-guest rollup, guest-of-guest rejection, 100-round seeded random), and `applyConfirmedPayments` (advances).

#### `npm run build`
- Passed with zero TypeScript errors (`next build` + `/api/expenses/[id]/flag`, `/api/trips/[id]/guests`, `/api/trips/[id]/payments`, `/api/payments/[id]`).

#### `npx tsx scripts/smoke-test.ts`
```text
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
Idempotency check PASSED: first=201 (15b5b443-02b8-4973-b4b3-69deacf5009d), second=200 (15b5b443-02b8-4973-b4b3-69deacf5009d)
```

#### `npx tsx scripts/verify-billing.ts`
```text
Itemised bill: 110000 shares: c14879e4=14668, d62bd408=80666, f5b54391=14666
Nights split (1700 across Aman 5, Riya 5, Aarav 5, Neha 2): Neha share = 20000 is_override = false
Summary guestRollups for Riya: [{"guestId":"c14879e4-44b9-4cf7-97c3-866d28f42fce","guestName":"Aarav","netMinor":-64668}]
Summary rolledNets: {"d62bd408-82ab-447e-b82f-6eab07e15f8c":149334,"f5b54391-89cb-4951-9021-e34780cd0bac":-129334,"951d01da-36d0-486f-9924-078c41a76f21":-20000} sum = 0
Advance API status 503 (payments table absent in DB); verified via applyConfirmedPayments -> nets: {"d62bd408-82ab-447e-b82f-6eab07e15f8c":99334,"f5b54391-89cb-4951-9021-e34780cd0bac":-79334,"951d01da-36d0-486f-9924-078c41a76f21":-20000} sum = 0
```

#### Browser Verification (`390x844`, Light & Dark)
- Verified **0 console errors**, **0 failed requests**, **0 clipping**, and **Save buttons visible** across all flows.
- Screenshots saved in `docs/screenshots/`:
  - Light: `390-light-billing-items.png`, `390-light-billing-nights.png`, `390-light-billing-query.png`, `390-light-billing-guest.png`, `390-light-billing-rules.png`
  - Dark: `390-dark-billing-items.png`, `390-dark-billing-guest.png`, `390-dark-billing-balances-guest.png`, `390-dark-billing-advances.png`

---

## Live Database Sync & Verification (`DB: apply missing tables and grants`)

### `npx tsx audit/db-sync.ts` & `npx tsx audit/db-check.ts`
- `audit/db-sync.ts`: Connected via SSL (`DATABASE_URL`), refreshed `service_role` grants + default privileges, ran `NOTIFY pgrst, 'reload schema'`, and waited 10s.
- `audit/db-check.ts`: **Failures: 0** — all columns of `trips` (including `pinned_note`, `large_expense_minor`), `members` (including `is_guest`, `covered_by`), `stops`, `expenses`, `expense_shares`, `expense_flags`, `payments`, `trip_updates`, and all 3 stop RPCs (`insert_stop_after`, `move_stop`, `delete_stop`) passed.

### Live API Verification (`npx tsx audit/db-api-verify.ts`)
```text
1. Pinned note PATCH status: 200 | GET pinned_note: "Ground rules: log expenses same day."
2a. Payment pending created: 0da30a06-e5cf-43db-9220-61b2a143cc02 status= pending
2b. Payment confirmed: 0da30a06-e5cf-43db-9220-61b2a143cc02 status= confirmed
3. Advance recorded: b04a96be-042a-4b3c-af1d-c2321732ebb7 kind= advance status= confirmed amount_minor= 100000
4. Activity entry in trip_updates: [{"kind":"expense_flag","message":"Riya queried \"Cab\""}]
```

### `npx tsx scripts/smoke-test.ts`
```text
Fixture A Settlement:
  Karan pays Aman 2900
  Riya pays Aman 1700
  Neha pays Aman 300
Idempotency check PASSED: first=201 (4e09c612-d884-4dbb-8561-5e99e949b245), second=200 (4e09c612-d884-4dbb-8561-5e99e949b245)
```

---

## Post-Local-Test Fixes (`B1`–`B10`)

### Step 1 (`B2`): `ExpenseFormModal` reset `useEffect` deps
- Final deps array in `components/trip/ExpenseFormModal.tsx`: `}, [open, editingExpense?.id]);`
- `npx tsx audit/local/check-b2.ts`:
  ```text
  B2 check: pollsObserved=2, title="Poll Survival Dinner", amount="1234.50"
  PASS: Typed #exp-title and #exp-amount survived 10.5s of 4s SWR polling.
  ```

### Step 2 (`B1 + B5`): Atomic `create_expense_with_shares` & `update_expense_with_shares` RPCs
- Created `supabase/migrations/20261208182500_create_expense_rpc.sql` and wired `POST /api/trips/[id]/expenses` and `PATCH /api/expenses/[id]` to `supabase.rpc(...)`.
- Applied migration and verified `pg_proc`:
  ```text
  Migration 20261208182500_create_expense_rpc.sql applied successfully.
  pg_proc: [{"proname":"create_expense_with_shares"},{"proname":"update_expense_with_shares"}]
  ```

### Step 3 (`B3`): Clamp `joined_on` in `POST /api/join`
- Updated `app/api/join/route.ts` to use `clampIsoDate(todayIsoDate(), trip.start_date, trip.end_date)`.
- `npm test` (`lib/time/__tests__/time.test.ts`):
  ```text
  ✓ lib/time/__tests__/time.test.ts > time helpers > clampIsoDate clamps join date for past, future, and in-window trips
  (37 passed / 37 total)
  ```

## Step 4: B4 — Allow Payments and Advances on Closed Trips
- Removed `requireOpenTrip` from `app/api/trips/[id]/payments/route.ts` and `app/api/payments/[id]/route.ts`, while keeping `requireOpenTrip` on expense mutations.
- Removed `isClosed` guards on payment/advance creation and confirmation buttons in `components/trip/BalancesTab.tsx`.
- Added `lib/api/__tests__/closed-trip-payments.test.ts`:
  - `POST /api/trips/[id]/payments returns 201 on a closed trip` — PASS (27ms)
  - `POST /api/trips/[id]/expenses still returns 409 on a closed trip` — PASS (3ms)
  - Full suite: `5 passed (5)`, `39 passed (39)`.

## Step 5: B7 — Preserve Closed-Trip Message on HTTP 409 in ExpenseFormModal
- Added `formatConflictErrorMessage(message)` in `lib/client/expense-ux.ts`: returns `message` when it includes `'closed'` (case-insensitive), otherwise `'Someone else changed this. Your changes are still here.'`.
- Updated `components/trip/ExpenseFormModal.tsx` 409 catch block to use `formatConflictErrorMessage(err.message)`.
- Added Vitest unit test in `lib/client/__tests__/expense-ux.test.ts`:
  - `formatConflictErrorMessage preserves closed-trip 409 messages and rewrites version conflicts` — PASS (1ms)
  - Full suite: `5 passed (5)`, `40 passed (40)`.

## Step 6: B8 — Strip Whitespace in Join Code Inputs
- Added `normalizeJoinCode(raw)` in `lib/client/expense-ux.ts` (`raw.replace(/\s+/g, '').toUpperCase().slice(0, 6)`).
- Updated `#invite-code` in `app/join/page.tsx` and `#join-code` in `app/page.tsx` to use `normalizeJoinCode` (and removed `maxLength={6}` on the DOM input so pasted padded codes like `" M4DA5E "` are not truncated before `onChange` strips whitespace).
- Added Vitest unit test in `lib/client/__tests__/expense-ux.test.ts`:
  - `normalizeJoinCode strips surrounding/internal whitespace, uppercases, and caps at 6 chars` (`" M4DA5E "` -> `"M4DA5E"`) — PASS (1ms)
  - Full suite: `5 passed (5)`, `41 passed (41)`.

## Step 7: B6 — Batch Demo Trip Inserts
- Updated `app/api/demo/route.ts` to batch all 5 stops (`Delhi`, `Jaipur`, `Ajmer`, `Pushkar`, `Udaipur`) into a single `stops` insert and execute all 7 `create_expense_with_shares` RPCs in parallel with `stops` via `Promise.all` (reducing sequential DB roundtrips from 22 to 3).
- Added `lib/api/__tests__/demo-route.test.ts` verifying 5 ordered stops, 7 `create_expense_with_shares` calls, net sum `0`, and valid debt simplification (`6 passed (6)`, `42 passed (42)`).
- Timed 3 runs of `POST /api/demo` against local `next start -p 3100` (and cleaned up the 3 demo trips):
  - Run 1 (cold connection): `status=201`, `4421ms`
  - Run 2: `status=201`, `2037ms`
  - Run 3: `status=201`, `2997ms`
  - Median `2997ms` (< 4s target).

## Step 8: B9 — Persist Active Tab in URL Hash
- Updated `components/trip/TripWorkspace.tsx` with `parseTabFromHash` and `selectTab(tab)` using `window.history.replaceState(null, '', '#<tab>')`, initial hash read on mount, and a `hashchange` listener across both desktop and mobile tab bars (`#route`, `#expenses`, `#balances`, `#people`, `#summary`).
- Verified with Playwright against `next start -p 3100` (fresh trip `LT-B9-*`, clicked `Balances`, reloaded page):
  - `hashAfterReload: "#balances"`
  - Rendered `"Your net balance (Aman) ... Settlement plan Fewest transfers to settle everyone"`.

## Step 9: B10 — Pinned Note Banner and `NEXT_PUBLIC_APP_URL` Invite Links
- Updated `components/trip/TripWorkspace.tsx` to render `trip.pinned_note` as a compact, component-state dismissible banner (`data-testid="pinned-note-banner"`).
- Updated `components/trip/PeopleTab.tsx` (`shareInvite` and `copyLink`) to use `getInviteOrigin()` returning `process.env.NEXT_PUBLIC_APP_URL || window.location.origin`.
- Verified via Playwright against `next start -p 3100` on fresh trip `LT-B10-*` with `pinned_note: "Meet at Gate 3 at 06:00 AM sharp"`:
  - `{"hasNote":true,"countAfterDismiss":0}`.

## Step 10: Final Verification Gate
- `npm run lint`: 0 lint errors introduced in any files touched during Steps 1–9 (only pre-existing `react-hooks/set-state-in-effect` and `audit/` warnings/errors remain in untouched sections).
- `npx tsc --noEmit`: exit code 0.
- `npm test`: `6 passed (6)`, `42 passed (42)` (including Fixture A `Aman +4900, Riya -1700, Karan -2900, Neha -300`).
- `npm run build`: exit code 0.
- Local multi-user verification against `next start -p 3000` (`audit/local/scenario-1.ts`, `scenario-3.ts`, `scenario-5.ts`):
  - **Scenario 1**: 7/7 PASS, `ERRORS_OBSERVED (0): []`, `non200/201=0`, `shareMismatches=0`, `netBalanceSum=0`, `riyaDefaultJoined=2026-12-06`.
  - **Scenario 3**: 6/6 PASS, `httpErrors: []`, `consoleErrors: []`, `pageErrors: []`, `raceDay5Status=400`, `FixtureA nets Aman=490000, Riya=-170000, Karan=-290000, Neha=-30000`.
  - **Scenario 5**: 7/7 PASS, `http5xx: []`, `consoleErrors: []`, `pageErrors: []`, `halfSaved=0`, `wasWipedDuringClose=false`, `explainsClosed=true` (`"Trip is closed. Reopen the trip to make changes."`), `closedPaymentPostStatus=201`, `advanceBtnVisibleWhileClosed=true`, `wipedBySwrDuringFill=false`.
- `audit/local/cleanup.ts`: `Deleted LT- trips count: 3`.

## Follow-up Step 1: DROPDOWN CLIPPED — Portal `OverflowMenu`
- Updated `components/ui/OverflowMenu.tsx` to portal `role="menu"` into `document.body` with `position: fixed`, `zIndex: 1000`, `getBoundingClientRect()` positioning, automatic flip-upward when space below < menu height, and close listeners for outside `mousedown`, `Escape`, `scroll` (capture), and `resize`.
- All `OverflowMenu` usages in the codebase:
  - `components/trip/PeopleTab.tsx` (member row actions)
  - `components/trip/RouteTab.tsx` (stop row actions)
- Playwright verification on the LAST member row (`#people`):
  - `390x844`: `{"viewport":"390x844","inViewport":true,"box":{"x":185,"y":681,"width":172,"height":146},"portalCheck":{"isDirectChildOfBody":true,"position":"fixed","zIndex":"1000"},"menuItemCount":3,"allClickable":true,"closedOnEsc":true}`
  - `1280x800`: `{"viewport":"1280x800","inViewport":true,"box":{"x":883,"y":601,"width":172,"height":146},"portalCheck":{"isDirectChildOfBody":true,"position":"fixed","zIndex":"1000"},"menuItemCount":3,"allClickable":true,"closedOnEsc":true}`

## Follow-up Step 2: SCHEMA — `member_journey`
- Created `supabase/migrations/20261208190000_member_journey.sql` adding nullable `board_stop_id` and `alight_stop_id` (`uuid NULL REFERENCES stops(id) ON DELETE SET NULL`) to `members`.
- Applied against live Supabase via `DATABASE_URL`:
  - `Migration applied: 20261208190000_member_journey.sql`
  - `information_schema.columns`:
    - `{"table_name":"members","column_name":"alight_stop_id","data_type":"uuid","is_nullable":"YES"}`
    - `{"table_name":"members","column_name":"board_stop_id","data_type":"uuid","is_nullable":"YES"}`

## Follow-up Step 3: API + TYPES — Member Journey Validation
- Added `board_stop_id` and `alight_stop_id` to `MemberRow` (`lib/api/types.ts`), `joinTripSchema` & `patchMemberSchema` (`lib/api/validation.ts`), `PATCH /api/members/[id]` (`app/api/members/[id]/route.ts`), and `POST /api/join` (`app/api/join/route.ts`).
- Added shared server-side validation `validateMemberJourneyStops` in `lib/api/journey.ts` ensuring both stops belong to the trip and `boardPos <= alightPos` (returning HTTP 400 otherwise). Display-only; no changes to `lib/money` or eligibility/shares.
- Added `lib/api/__tests__/member-journey.test.ts`:
  - `PATCH /api/members/[id] accepts valid in-order stops` — PASS (22ms)
  - `PATCH /api/members/[id] rejects a stop from another trip with 400` — PASS (4ms)
  - `PATCH /api/members/[id] rejects reversed stop order (board > alight) with 400` — PASS (3ms)
  - `POST /api/join accepts valid stops and rejects reversed stops with 400` — PASS (51ms)
  - Full suite: `7 passed (7)`, `46 passed (46)`, including Fixture A (`Aman +4900, Riya -1700, Karan -2900, Neha -300`).

## Follow-up Step 4: UI + SUMMARY — Member Journey Selects, Row Line, and Summary Section
- Created `lib/client/journey.ts` (`formatMemberJourney`, `buildShareableSummaryText`) with the `"Journey"` section placed after `Members:` and before `Settlement:` (omitted when the route has no stops).
- Added `"Boarded at"` and `"Got off at"` selects to:
  - `components/trip/PeopleTab.tsx` member edit sheet (defaulting to first/last route stops) + member row journey subtitle (`BoardStop → AlightStop`), with `stops` passed from `components/trip/TripWorkspace.tsx`.
  - `app/join/page.tsx` join form backed by `GET /api/join?code=...` (`app/api/join/route.ts`).
- Added `Journey` card and updated `handleShareSummary` in `components/trip/SummaryTab.tsx`.
- Vitest (`lib/client/__tests__/journey-summary.test.ts`):
  - `includes Journey section after Members and before Settlement for 2-member trip (default + custom)` — PASS (61ms)
  - `omits Journey section when route has no stops` — PASS (2ms)
  - Full suite: `8 passed (8)`, `48 passed (48)`.
- Playwright (`verify-journey.ts` on `next start -p 3000`, changing Riya `"Boarded at"` to `Jaipur`):
  - `{"peopleHasJourney":true,"summaryCardHasJourney":true,"hasJourneySection":true}` (Riya row updated to `Jaipur → Udaipur`, Summary Journey card & clipboard text updated to `- Riya: Jaipur → Udaipur`).

## Follow-up Step 5: GATE & PUSH
- `npx eslint` on all touched files (`OverflowMenu.tsx`, `types.ts`, `validation.ts`, `journey.ts`, `members/[id]/route.ts`, `join/route.ts`, `member-journey.test.ts`, `lib/client/journey.ts`, `journey-summary.test.ts`, `PeopleTab.tsx`, `app/join/page.tsx`): exit code 0.
- `npx tsc --noEmit`: exit code 0.
- `npm test`: `8 passed (8)`, `48 passed (48)` (Fixture A `Aman +4900, Riya -1700, Karan -2900, Neha -300` passing).
- `npm run build`: exit code 0.

## Live Vercel Verification (`https://promptwars-nine-beta.vercel.app`)
1. **REACHABLE**: PASS — HTTP 200, no Vercel login/protection, title `TripSplit — Collaborative Group Trip Planner`.
2. **DEMO (`390x844`)**: PASS — Demo click -> interactive `4033ms` (< 5s), `netSum: 0`, `settlementCount: 3`.
3. **FIXTURE A**: PASS — `Aman: 490000`, `Riya: -170000`, `Karan: -290000`, `Neha: -30000`; settlements `Karan->Aman 290000`, `Riya->Aman 170000`, `Neha->Aman 30000`.
4. **TWO USERS AT ONCE**: PASS — Aman `#exp-title` & `#exp-amount` preserved over 10s; Riya added 5 expenses; `summary5xxCount: 0`; Aman saw all 5 within 10s.
5. **MENU (`390x844`)**: PASS — Last member row `OverflowMenu` fully inside viewport (`x:185, y:639.75, width:172, height:146`), 3 items clickable.
6. **JOURNEY**: PASS — Changed Riya `"Boarded at"` to `Muzaffarpur`; row updated to `Muzaffarpur → Patna`; summary included `Journey:` section (`- Aman: Darbhanga → Patna`, `- Riya: Muzaffarpur → Patna`, `- Karan: Darbhanga → Patna`).
7. **CLOSE + PAY**: PASS — `closeStatus: 200`, `payCreateStatus: 201`, `payConfirmStatus: 200`, `expOnClosedStatus: 409` (`"Trip is closed. Reopen the trip to make changes."`).
8. **TAB PERSISTENCE**: PASS — Reloaded on `#balances` with `hashAfterReload: "#balances"` and `balancesActive: true`.
9. **EXTRAS CHECK**: 9/12 PASS (`payments`, `advances`, `pinnedNoteBanner`, `itemisedSplit`, `nightsSplit`, `guests`, `queries`, `multiCurrency`, `darkModeToggle`), 3/12 FAIL (`polls`, `checklist`, `updatesFeed` — HTTP 404, not built).
10. **JOIN LINKS**: PASS — Padded `" R68WUK "` normalized to `"R68WUK"`; `Meera` joined with `joined_on: "2026-12-06"` inside `["2026-12-01","2026-12-06"]`.
11. **CLEANUP**: PASS — Deleted `13` created trip IDs from `audit/live/created-trips.json`; `remainingTargetTripsCount: 0`.

## README Update Verification
- Derived GitHub URL from `git remote get-url origin`: `https://github.com/Artistic40/Promptwars`
- `git diff --stat`:
  - `PROGRESS.md | 13 +++++++++++++` (live test evidence)
  - `README.md | 31 +++++++++++++++++++++----------`
- Search for `poll|checklist|updates feed` in `README.md`:
  - `README.md:10:- Live balances (polls every 4s) and minimal-transaction settlement`
- First 8 lines of `README.md`:
  ```markdown
  # TripSplit
  Collaborative group-trip planner: shared route, live expense balances, and minimal-transaction settlement.
  **Live demo:** https://promptwars-nine-beta.vercel.app
  **GitHub:** https://github.com/Artistic40/Promptwars

  ## Features
  - Shared trip route with stops, and per-member "boarded at / got off at" journeys
  - Expenses with equal, itemised and nights-based splits, plus guests
  ```
- `git ls-files | findstr /i ".env"`:
  - `.env.example` (`.env.local` is not tracked).
