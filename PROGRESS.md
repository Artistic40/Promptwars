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
