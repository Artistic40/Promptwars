# TripSplit — Final Pre-Release Verification (`FINAL_CHECK.md`)

## A. Verdict

**Conditionally Ready to Deploy** — All core trip, route, expense (equal, exact, itemised, nights), guest rollup, query/flag, and settlement features pass `npm test` (`36/36`), `npm run build`, `tsc --noEmit`, `audit/math-audit.ts` (`2,000` random cases, `0` mismatches), `audit/contrast.ts` (`39/39` light & dark pairs), and full production-mode API/browser verification (`audit/journey.ts` `13/13`, `smoke-test.ts`, `concurrency-test.ts`) with zero leaked secrets.
- **Top Risk 1 (Needs SQL):** `payments`, `trip_updates`, and `trips.pinned_note` (from `002_extras`) do not exist in the live Supabase database (`audit/db-check.ts` failed `13` column checks on `payments` and `trip_updates`); Advances/Refunds API returns `503` and Updates feed / Pinned Note persistence are inactive until the SQL in `BLOCKED.md` is executed.
- **Top Risk 2 (Lint):** `npm run lint` exits non-zero (`11` errors, `2` warnings: `react-hooks/set-state-in-effect` in 5 UI components and `no-explicit-any` in `audit/api-audit.ts`), though `tsc --noEmit` and `next build` pass cleanly.
- **Top Risk 3 (Minor UI):** In browser checks, `Edit stop` action buttons sit below the fold inside the scrollable sheet on `390px`, and reloading a deep tab resets to `Route`.

---

## B. Results Table (Phases B to H)

| Phase | Item | Status | Proof |
|---|---|---|---|
| **B** | Schema tables & columns (`trips`, `members`, `stops`, `expenses`, `expense_shares`, `expense_flags`) | **PASS** | `npx tsx audit/db-check.ts`: all 65 columns passed |
| **B** | Postgres RPCs (`insert_stop_after`, `move_stop`, `delete_stop`) | **PASS** | `npx tsx audit/db-check.ts`: `insert_stop_after -> Ajmer`, `move_stop -> count = 3`, `delete_stop -> count = 2` |
| **B** | `payments` & `trip_updates` tables (`002_extras`) | **needs SQL** | `npx tsx audit/db-check.ts`: `Could not find the table 'public.payments' / 'public.trip_updates' in the schema cache` (`13` column failures; SQL in `BLOCKED.md`) |
| **C** | `npm test` | **PASS** | `4` test files, `36 passed (36)` |
| **C** | `npm run build` & `npx tsc --noEmit` | **PASS** | `tsc --noEmit` exit `0`; `next build` compiled & generated all routes |
| **C** | `npm run lint` | **FAIL** | `13 problems (11 errors, 2 warnings)` (`react-hooks/set-state-in-effect`, `no-explicit-any` in `audit/api-audit.ts`) |
| **C** | `audit/math-audit.ts` | **PASS** | `2,000` random cases, `0` mismatches, `0` settlement failures |
| **C** | `audit/run-all.ts` | **PARTIAL** | `math-audit` ran & passed; `api-audit.ts` & `spec-audit.ts` hardcode port `3000` (`ECONNREFUSED` when only `3100` is running) |
| **C/D** | `scripts/smoke-test.ts` (port `3100`, prod mode) | **PASS** | `Fixture A Settlement: Karan pays Aman 2900, Riya pays Aman 1700, Neha pays Aman 300`; `Idempotency check PASSED` |
| **C/D** | `scripts/concurrency-test.ts` (port `3100`, prod mode) | **PASS** | `Parallel PATCH statuses: [ 200, 409 ]`; `Stop positions after parallel inserts: [ 0, 1, 2, 3 ]` |
| **D** | Stale-data check (POST/PATCH/DELETE -> immediate GET) & `Cache-Control: no-store` | **PASS** | `audit/journey.ts` steps `3a`, `4a`, `4b`, `4c` PASS (`Cache-Control: no-store`, `600000 -> 630000 -> 630000`) |
| **E** | Full Journey (`audit/journey.ts` on port `3100`) | **PASS** | `Journey summary: 13 PASSED, 0 FAILED` (`total=855000`, `catSum=855000`, `daySum=855000`, `allZero=true`) |
| **F** | Browser check (`390x844` & `1280x800`, Light & Dark, empty trip, XSS, reload persistence) | **PASS** | `0` console errors, `0` HTTP 4xx/5xx, `dialogTriggered: false`, screenshots in `docs/screenshots/final/` (`offline` toggle unsupported in browser sandbox) |
| **F** | Contrast audit (`audit/contrast.ts`) | **PASS** | `All 39 light & dark pairs pass!` |
| **G** | Secrets & security scan | **PASS** | `.next_key_hits: 0`; `git log -S "sb_secret"` (`1` doc hit in `REVIEW.md`/`api-audit.ts`, `0` real keys); `git grep -l "eyJ"` (`2` non-secret hits: `REVIEW.md`, `package-lock.json`); `0` client Supabase imports; `0` stack traces in API errors |
| **H** | Deployment readiness (`package.json`, `engines`, env vars, no hardcoded `localhost:3000` in `app/`/`components/`/`lib/`, repo size) | **PASS** | `engines: >=20.0.0`, `verify` script added, `0` hardcoded `localhost`/`3000` in app code, `213` tracked files (`10.12 MiB` pack) |

---

## C. Fixes Made in This Goal & Known Problems Left

### Fixes Made (`481fd68`)
- `Fix: disable API fetch caching and dark Close trip button` — Added `global.fetch(..., { cache: 'no-store' })` in `lib/supabase.ts`, `Cache-Control: no-store` headers on `GET /api/trips/[id]` and `GET /api/trips/[id]/summary`, `!bg-[var(--surface)]` on `Close trip` / `Reopen` in `components/trip/SummaryTab.tsx`, `engines` + `verify` script in `package.json`, `audit/db-check.ts`, `audit/journey.ts`, and `BLOCKED.md`.

### Known Problems Left
1. **Needs SQL (`002_extras`):** `payments`, `trip_updates`, and `trips.pinned_note` are missing in the live Supabase DB (exact SQL in `BLOCKED.md`).
2. **ESLint errors (`npm run lint`):** `11` errors (`react-hooks/set-state-in-effect` in `app/page.tsx`, `ExpenseFormModal.tsx`, `SummaryTab.tsx`, `TripWorkspace.tsx`, `ThemeSwitcher.tsx`; `no-explicit-any` in `audit/api-audit.ts`).
3. **Minor UI / UX items:** `Edit stop` modal footer buttons sit below the fold on `390px`; reloading `/trip/[id]` resets the active tab to `Route`; `offline` banner could not be triggered in the sandboxed browser (`setOffline` unsupported); `audit/api-audit.ts` & `audit/spec-audit.ts` hardcode port `3000`.
4. **Precision edge (`REVIEW.md` F7):** Summing safe-integer expenses above `Number.MAX_SAFE_INTEGER` in `computeBalances` triggers an invariant error (`5e15 + 1` + `5e15 + 2`).

---

## D. Feature Inventory (Phase A)

### Core
- **Create trip & join with code (case-insensitive):** `BUILT AND WORKING` — `app/api/trips/route.ts`, `app/api/join/route.ts`, `app/page.tsx` (Proof: `audit/journey.ts` steps 1–2, `docs/screenshots/final/step_4_shot_1_landing_light_390.png`).
- **Route stops (insert, reorder, delete, travel mode, arrival/departure/stay, optimistic 409):** `BUILT AND WORKING` — `app/api/trips/[id]/stops/**`, `app/api/stops/[id]/route.ts`, `components/trip/RouteTab.tsx` (Proof: `scripts/concurrency-test.ts`, `audit/journey.ts` steps 3b & 8, `docs/screenshots/final/step_10_shot_1_route_light_390.png`).
- **Expenses (equal, exact, fixed cost, eligibility, admin override, edit/delete, idempotency):** `BUILT AND WORKING` — `lib/api/expenseHelpers.ts`, `app/api/trips/[id]/expenses/route.ts`, `components/trip/ExpenseFormModal.tsx` (Proof: `scripts/smoke-test.ts`, `lib/money/__tests__/money.test.ts`).
- **Live balances & debt simplification (`computeBalances`, `simplifyDebts`, 4s SWR polling):** `BUILT AND WORKING` — `lib/money/balances.ts`, `app/api/trips/[id]/summary/route.ts`, `components/trip/BalancesTab.tsx` (Proof: `audit/math-audit.ts` 2,000 cases, `docs/screenshots/final/step_12_shot_2_balances_light_390.png`).
- **Close/Reopen trip (409 guards) & Summary (charts, settlement, copy/share):** `BUILT AND WORKING` — `app/api/trips/[id]/close/route.ts`, `reopen/route.ts`, `components/trip/SummaryTab.tsx` (Proof: `audit/journey.ts` step 9, `docs/screenshots/final/step_12_shot_4_summary_light_390.png`).
- **Demo trip (`POST /api/demo`):** `BUILT AND WORKING` — `app/api/demo/route.ts` (Proof: Phase F browser demo flow).

### Extras
- **Itemised split (`By items`):** `BUILT AND WORKING` — `lib/money/splits.ts` (`splitItemised`), `components/trip/ExpenseFormModal.tsx` (Proof: `npm test`, `scripts/verify-billing.ts`, `docs/screenshots/final/step_16_shot_3_add_expense_by_items_390.png`).
- **Stays by nights (`By nights` + `splitByShares`):** `BUILT AND WORKING` — `lib/money/eligibility.ts` (`nightsPerMember`), `lib/money/splits.ts` (`splitByShares`) (Proof: `npm test`, `scripts/verify-billing.ts`, `docs/screenshots/final/step_16_shot_4_add_expense_by_nights_390.png`).
- **Guests (`is_guest`, `covered_by`, `rollupGuests`):** `BUILT AND WORKING` — `app/api/trips/[id]/guests/route.ts`, `lib/money/balances.ts` (Proof: `npm test`, `scripts/verify-billing.ts`, `audit/journey.ts` step 7).
- **Paid via (`payment_method`):** `BUILT AND WORKING` — `components/trip/ExpenseFormModal.tsx`, `ExpensesTab.tsx` (Proof: `scripts/verify-billing.ts`, `audit/journey.ts` step 7).
- **Expense queries (`expense_flags`):** `BUILT AND WORKING` — `app/api/expenses/[id]/flag/route.ts`, `components/trip/ExpensesTab.tsx` (Proof: Phase F browser query test, `docs/screenshots/final/step_24_shot_1_expense_query_marker_390.png`).
- **Large-expense limit (`large_expense_minor`):** `BUILT AND WORKING` — `app/api/trips/[id]/route.ts`, `ExpenseFormModal.tsx`, `ExpensesTab.tsx` (Proof: `audit/db-check.ts`, `PeopleTab.tsx` Edit trip).
- **Dark mode (Light/Dark/System + no-flash script) & PWA manifest:** `BUILT AND WORKING` — `app/globals.css`, `lib/client/theme.ts`, `app/manifest.ts` (Proof: `audit/contrast.ts` 39/39, `docs/screenshots/final/step_43_shot_1_dark_summary_390.png`).
- **Advances & refunds (`payments` table):** `PARTLY BUILT` (needs SQL) — `app/api/trips/[id]/payments/route.ts`, `lib/money/balances.ts` (`applyConfirmedPayments` passes unit tests; API returns `503` until `payments` table SQL in `BLOCKED.md` is run).
- **Pinned note & Rules template:** `PARTLY BUILT` (needs SQL) — Template UI works in `PeopleTab.tsx` (`docs/screenshots/final/step_30_shot_1_edit_trip_rules_390.png`), DB persistence requires `trips.pinned_note` SQL in `BLOCKED.md`.
- **Updates feed (`trip_updates`):** `PARTLY BUILT` (needs SQL) — Write hooks exist in `expenses` and `flag` routes; `trip_updates` table missing in DB (`BLOCKED.md`).
- **Polls, Checklist, Budget, Live FX rates:** `NOT BUILT` — No poll/checklist/budget/FX rate tables or routes exist in the codebase (multi-currency formatting and per-currency decimals for `INR`, `USD`, `EUR`, `GBP`, `JPY`, etc. work via `lib/money/parse.ts` and `CurrencyPicker.tsx`).

---

## E. Vercel Environment Variables & Deploy Steps

### Required Environment Variables
- `SUPABASE_URL`: Supabase project URL (server-side only).
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key (server-side only; never expose as `NEXT_PUBLIC_*`).
- `NEXT_PUBLIC_APP_URL`: Deployed public origin URL (e.g. `https://tripsplit.vercel.app`) used by scripts/metadata.
- `APP_TIMEZONE`: Default calendar timezone for server-side dates (set to `Asia/Kolkata`).

### Deploy Steps
1. Run `supabase/schema.sql` (plus the missing `002_extras` SQL in `BLOCKED.md` if enabling `payments`, `trip_updates`, and `pinned_note`) in the Supabase SQL Editor.
2. Connect the GitHub repository to Vercel (Node `>=20`, Framework Preset: `Next.js`).
3. Set the four environment variables above in Vercel Project Settings -> Environment Variables.
4. Deploy (`npm run build` / `npm start`).

---

## F. Rerun Everything With One Command & README Gap List

### One-Command Verification
```bash
npm run verify
```
(`npm test && npm run build && npx tsx audit/math-audit.ts && npx tsx audit/contrast.ts`; against a running server on `http://localhost:3100`, run `BASE_URL=http://localhost:3100 npx tsx audit/journey.ts && NEXT_PUBLIC_APP_URL=http://localhost:3100 npx tsx scripts/smoke-test.ts && NEXT_PUBLIC_APP_URL=http://localhost:3100 npx tsx scripts/concurrency-test.ts`.)

### README.md Gap List (Phase H)
1. **Missing `APP_TIMEZONE` in Setup env vars:** `README.md` lists `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_APP_URL` but omits `APP_TIMEZONE=Asia/Kolkata`.
2. **Missing Screenshots section:** `README.md` has no embedded screenshots or links to `docs/screenshots/`.
3. **Advances / Queries / Pinned Note caveat:** `README.md` mentions Advances/Refunds and Ground Rules Template without noting that `payments`, `trip_updates`, and `trips.pinned_note` require the `002_extras` SQL in `BLOCKED.md` on the current database.
4. **Late-joiner / Early-leaver summary:** `README.md` documents Billing Features and Settlement guarantees, but lacks a dedicated Core section explaining inclusive `joined_on`/`left_on` eligibility and admin overrides.
