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

## Billing Features

TripSplit includes four billing and transparency workflows on top of equal and exact splits. All monetary calculations run on the server in integer minor units (`lib/money`) using `BigInt` where division is required:

1. **Itemised Split (`By items`)**
   - Enter individual bill items (up to 30 items, each with name, amount, and the members who shared it) plus an optional extra charge (tax, service charge, tip) or negative discount.
   - Each item is split equally among its own members, and their subtotals are summed per person.
   - The extra or discount is spread across people in proportion to their item subtotals using the largest-remainder method (ties broken deterministically by member ID). Every share is non-negative and the shares always sum exactly to the bill total.

2. **Stays by Nights (`By nights`)**
   - Available for `Stay` expenses with check-in (`stay_from`) and check-out (`stay_to`) dates (up to 60 nights).
   - Nights are counted as `[stay_from, stay_to)` using pure `YYYY-MM-DD` calendar math. A member is counted for a night when `joined_on <= night` and (`left_on IS NULL` or `night < left_on`).
   - People with zero nights are excluded; people with at least one night are included proportionally without needing an admin eligibility override. Editing the expense recomputes shares if member stay dates change later.

3. **Guests (`Add someone without the app`)**
   - Any real member can add a guest covered by a non-guest member. Guests can be included in any split, never log in, and cannot be made admins.
   - In balances and the settlement plan, each guest's net balance is rolled into their covering member (`rollupGuests`), so settlements only happen between real members while still showing how much came from each guest.

4. **Advances and Refunds**
   - Members can record money handed over outside an expense split (`kind: 'advance'`), such as an advance to an organiser or a refund.
   - Advances follow the pending → confirmed flow (or can be recorded already confirmed by an admin) and skip debt/credit caps while still requiring different members, a positive amount, and a `requestId`. Confirmed advances shift balances directly so settlements shrink accordingly. *(Requires the `payments` table from migration `002_extras`.)*

5. **Queries, Paid Via, Large-Expense Limit & Ground Rules**
   - **Paid via:** Optional tag (`Cash`, `UPI`, `Card`, `Other`) saved for reference only; never affects balances.
   - **Queries:** Any member except the payer can open a query (up to 140 characters) on an expense, even on a closed trip; the payer or admin can resolve it. Queries never alter balances.
   - **Large-expense limit:** Admins can set an optional threshold in Trip Settings. Expenses at or above the limit trigger a non-blocking confirmation prompt and show a muted `Large` marker.
   - **Ground rules template:** Trip Settings includes a one-tap template button (up to 300 characters) pre-filled with the trip's currency and large-expense limit.

### Rounding Note

When an amount or extra fee does not divide evenly into integer minor units (e.g. paise), TripSplit distributes leftover 1-unit remainders deterministically to the first people in member ID order (or largest fractional remainders, tie-broken by member ID). Over many expenses, cumulative rounding drift is at most a few minor units (a few paise). Rounding to the nearest ten rupees was deliberately **not** added because doing so would break the exact-sum guarantee (`sum(shares) === amount_minor` and `sum(nets) === 0`).
