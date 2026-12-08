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

