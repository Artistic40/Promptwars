# TripSplit

A collaborative group trip planner for multi-stop routes, shared expenses, late-joiner/early-leaver eligibility, live balances, and minimal-transaction settlement.

## Tech Stack
- **Framework:** Next.js (App Router) + TypeScript
- **Styling:** Tailwind CSS
- **Database:** Supabase (PostgreSQL, accessed via server-side API routes)
- **Data Fetching:** SWR (4s polling)
- **Charts:** Recharts
- **Testing:** Vitest

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in your values:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL`

3. Run unit tests:
   ```bash
   npm test
   ```

4. Run development server:
   ```bash
   npm run dev
   ```

## Settlement Algorithm Note

Finding the exact minimum number of transactions to settle a group's net balances is an NP-hard problem. TripSplit uses the standard practical greedy algorithm in `simplifyDebts`: repeatedly matching the largest debtor with the largest creditor (tie-breaking by smallest member id).

`simplifyDebts` guarantees:
1. After applying all payments, every member's net balance becomes exactly 0.
2. At most `(number of people with non-zero balance - 1)` payments are produced.
3. The same input always produces the exact same output (deterministic tie-breaking).
4. No member both pays and receives in the settlement plan.

It does **not** guarantee the global minimum number of payments (since that problem is NP-hard).
