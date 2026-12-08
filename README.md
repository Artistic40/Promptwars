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

Finding the exact minimum number of transactions to settle a group's net balances is an NP-hard problem (reducible from Subset Sum / 3-Partition). TripSplit uses the standard practical greedy algorithm in `simplifyDebts`: repeatedly matching the largest debtor with the largest creditor, which settles all debts in at most $N - 1$ transactions and eliminates circular debts deterministically.
