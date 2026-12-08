# TRIPSPLIT SPEC (read fully before every goal)

## ROLE
You are a careful senior full-stack engineer building a hackathon project alone, in one day. Follow this document literally. Do not skip steps. Do not invent features that are not listed. Do not "improve" the architecture. If something is unclear, make the simplest choice, write it in DECISIONS.md, and move on.

## HOW WE WORK
1. Work is given to you as GOALS with explicit DONE conditions. Finish every DONE condition before marking a goal complete.
2. Do not ask the user questions during a goal. Decide, note it in DECISIONS.md, continue.
3. Verify by running real commands (tests, build, scripts). Paste the real output into PROGRESS.md. Never claim success without evidence.
4. If a command fails, read the error, fix the cause, retry. Never delete or weaken a test to make it pass.
5. If you need something only the user can do (creating accounts, keys, deploying), write the exact numbered steps in BLOCKED.md, then keep working on everything that does not depend on it. Do not fake keys or fake output.
6. Never commit secrets. Keys live in .env.local (git-ignored). .env.example holds variable NAMES with empty values.
7. Keep files small and readable. Add short comments only where logic is non-obvious.
8. Commit to git at the end of each goal with the message the goal specifies.

## PROJECT: "TripSplit"
A collaborative group trip planner. A group can plan a multi-stop route, track shared expenses, handle people who join late or leave early, see live balances, and get a fair end-of-trip analysis with a minimal-transaction settlement plan.

Hard rules from the organisers:
- Solo build, one-day event. Submission deadline is 8 Dec 18:00 IST.
- Must be a REAL multi-user app (several people see the same trip data), not a single-user form.
- Database is required for persistence.
- ALL money logic (splits, rounding, balances, settlement) must be deterministic code. No LLM may calculate money. An LLM may only give optional suggestions.
- External APIs (maps, LLM) are optional. If used, they must fail gracefully so the core app keeps working.
- Must be deployed on a public URL, with the code on GitHub.
- A pre-filled demo trip is strongly recommended so evaluators can see the full flow instantly.
- Evaluators may test the edge cases listed in this document on the live site.

## TECH STACK (fixed, do not change)
- Next.js (App Router) with TypeScript.
- Tailwind CSS for styling.
- Supabase (hosted PostgreSQL) as the database. Use ONLY the database, not Supabase Auth.
- Next.js API route handlers (app/api/...) are the only code that talks to Supabase. They use the SERVICE ROLE key from server-side env vars. The browser must never see this key.
- SWR for client data fetching, with automatic polling every 4 seconds so all users see each other's changes.
- Recharts for charts.
- Vitest for unit tests of the pure money logic.
- Deploy: Vercel (frontend + API routes) and Supabase (database).

Environment variables (names go in .env.example):
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- NEXT_PUBLIC_APP_URL (used to build invite links)

## IDENTITY MODEL (keep it simple)
- No passwords. When someone creates or joins a trip they type a display name. The server creates a member row and returns a member id.
- The browser stores {tripId, memberId} in localStorage. Every API request sends the memberId in a header named "x-member-id". The server checks that this member belongs to that trip.
- The creator of the trip is the ADMIN. Everyone else is a MEMBER.
- Only the ADMIN can: edit trip settings, mark a member as left, change a member's join date, close the trip, and override the late-joiner rule on an expense. The server must enforce this, not just the UI.

## MONEY RULES (CRITICAL, READ TWICE)
- Store ALL amounts as INTEGERS in the smallest unit (paise for INR, cents for USD). Never use floats for money anywhere in storage or logic. Convert to a decimal string only when displaying. When the user types an amount like "2400.50", convert it to integer minor units by parsing the string (do not multiply a float).
- The base currency is chosen at trip creation. No currency conversion. One currency per trip.

## PURE LOGIC MODULE (put in lib/money/, no database code, fully unit tested)
Write these as pure functions with clear types:

1. splitEqual(totalMinor, participantIds)
   - base = floor(total / n). remainder = total - base * n.
   - Sort participantIds in a fixed order (alphabetical by id). The first "remainder" people get base + 1, the rest get base.
   - Result: a map memberId -> shareMinor. The shares MUST sum exactly to total. Assert this and throw if not.
   - Worked example (for tests only): total 100000 split among 3 gives 33334, 33333, 33333 (sum 100000).

2. validateExact(totalMinor, sharesMap)
   - Shares must be non-negative integers and sum exactly to total. If not, return a clear error message such as "Shares add up to X but total is Y".

3. getEligibleMembers(members, expenseDate)
   - A member is eligible for an expense if: joined_on <= expenseDate AND (left_on is null OR expenseDate <= left_on).
   - Compare at DATE granularity (YYYY-MM-DD). Record this in DECISIONS.md.
   - Used by the UI to pre-select default participants, and by the server to validate.

4. computeBalances(members, expenses with shares)
   - For each member: paid = sum of amounts of expenses they paid. consumed = sum of their share rows. net = paid - consumed.
   - Positive net means the group owes them. Negative means they owe the group.
   - A payer who is also in the split: their own share is included in consumed, so it cancels out inside net automatically. Do NOT treat it as a debt to themselves.
   - The sum of all nets must be exactly 0. Assert it.

5. simplifyDebts(netBalancesMap)
   - Take everyone with net > 0 (creditors) and net < 0 (debtors).
   - Repeat: take the debtor with the largest debt and the creditor with the largest credit. Transfer amount = min(debt, credit). Record "debtor pays creditor amount". Reduce both. Remove anyone who reaches 0.
   - Stop when nobody is left. This uses at most (people - 1) transactions and removes circular debts.
   - Tie-break deterministically (by member id) so results are identical every run.
   - Note in the README that the exact minimum is NP-hard and this greedy method is the standard practical approach.

6. analytics helpers
   - totalTripCost(expenses)
   - perPersonConsumed and perPersonPaid
   - categoryBreakdown(expenses) -> total per category
   - dayWiseTrend(expenses) -> total per expense_date, sorted by date, with days that have no spending filled with 0 between trip start and end.

7. parseAmount(string) -> minor units
   - Accept "2400", "2400.5", "2400.50". Reject "abc", negatives, and more than 2 decimals.

## LATE JOINER / EARLY LEAVER RULES
- Each member has joined_on (date) and left_on (nullable date).
- joined_on defaults to today when someone joins. The ADMIN can edit it (needed so the demo trip can show a Day 4 join).
- The ADMIN can mark a member as left with a date. After that, that member is not eligible for expenses dated after left_on.
- When saving an expense, the server checks every participant. If any participant is NOT eligible for that expense date, reject with a clear error UNLESS the request comes from the ADMIN and has override=true. Overridden participants are stored with is_override=true so the UI can show a small "included by admin" badge.
- Shares are computed and STORED at the time the expense is saved (in expense_shares). Balances are then simple sums.

## DATA MODEL (SQL in supabase/schema.sql, with comments)
- trips: id (uuid), name, origin, destination, start_date, end_date, currency (text), join_code (unique, 6 uppercase letters or digits), status ('open' or 'closed'), created_at.
- members: id (uuid), trip_id, name, role ('admin' or 'member'), joined_on (date), left_on (date nullable), created_at.
- stops: id (uuid), trip_id, position (integer), name, arrive_at (timestamp nullable), depart_at (timestamp nullable), stay_minutes (integer nullable), notes (text nullable), mode_to_next (text nullable: one of car, bus, train, flight, bike, walk), lat and lng (nullable numbers), version (integer default 1).
- expenses: id (uuid), trip_id, title, amount_minor (bigint), category ('stay','food','transport','activities','shopping','other'), expense_date (date), paid_by (member id), split_type ('equal' or 'exact'), is_fixed (boolean, true for pre-booked costs), created_by, created_at, updated_at, version (integer default 1).
- expense_shares: id, expense_id, member_id, share_minor (bigint), is_override (boolean default false).
- Add sensible foreign keys, ON DELETE CASCADE from trips down, and indexes on trip_id.

## ROUTE MODEL
- The origin and destination are the first and last stops. Creating a trip auto-creates these two stops (position 0 and 1).
- The travel mode belongs to the leg that STARTS at a stop, stored as mode_to_next on that stop. The last stop has no mode_to_next.
- INSERT A STOP IN THE MIDDLE: the new stop gets the position right after the chosen stop. All later stops shift by +1. The new stop copies the mode_to_next of the stop before it, and the stop before it keeps its mode_to_next for the new leg. The user can then change either mode. Do this inside one database transaction (write a Postgres function and call it with supabase.rpc) so two people editing at once cannot create duplicate or broken positions.
- REORDER and DELETE: also done with transaction functions that rewrite positions to be 0..n-1 with no gaps. Origin cannot be deleted while it is first, and destination cannot be deleted while it is last (the user can reorder or edit instead).
- EDIT STOP: uses optimistic locking with the version column. The client sends the version it saw. If the version on the server is different, return HTTP 409 with the message "This stop was just changed by someone else. Reloaded the latest." and the UI refreshes. Increment version on every successful update. Do the same for expenses.

## CONCURRENCY RULES
- Never overwrite whole lists from the client. Each action is a small API call (add one expense, move one stop, etc.).
- Use version checks for edits and transaction functions for position changes.

## API ENDPOINTS (all under app/api, validate every input with zod, return JSON with clear error messages and correct status codes)
- POST /api/trips (create trip + admin member + origin/destination stops, returns tripId, memberId, joinCode)
- POST /api/join (body: joinCode, name; creates member with joined_on = today; returns tripId, memberId)
- GET /api/trips/[id] (returns trip, members, stops ordered by position, expenses with shares)
- PATCH /api/trips/[id] (admin only: edit name, dates, currency; currency locked after the first expense is added)
- POST /api/trips/[id]/close (admin only: sets status closed. After closing, adding or editing expenses and stops is rejected.)
- POST /api/trips/[id]/reopen (admin only)
- PATCH /api/members/[id] (admin only: set left_on, set joined_on)
- POST /api/trips/[id]/stops (add stop after a given stop id)
- PATCH /api/stops/[id] (edit fields, change mode_to_next, with version check)
- DELETE /api/stops/[id]
- POST /api/trips/[id]/stops/reorder (move one stop to a new position)
- POST /api/trips/[id]/expenses (create, with split logic and eligibility validation)
- PATCH /api/expenses/[id] and DELETE /api/expenses/[id] (recompute shares on edit, version check)
- GET /api/trips/[id]/summary (returns balances, settlement plan, and analytics, all computed by the pure functions)
- POST /api/demo (creates the pre-filled demo trip and returns its ids and join code)

## SCREENS (mobile-first, one consistent design system)
Design system: one primary colour, one accent, neutral greys, one font (Inter via next/font), rounded cards, 4px spacing scale. Use the same button, input, card, badge and modal components everywhere, in components/ui/.

1. Landing page: "Create a trip" form, "Join with code" input, and a "Try the demo trip" button.
2. Create trip form: name, origin, destination, start date, end date, currency, your name.
3. Trip page with bottom tab bar on mobile (top tabs on desktop):
   - Route tab: vertical timeline of stops. Between each pair of stops show the travel mode as an icon chip that opens a small mode picker (car/cab, bus, train, flight, bike, walk). Each stop card shows name, arrival and departure, stay duration and notes. Buttons: edit, delete, "add stop after this", and move up/down for reordering (simple up/down buttons, NOT drag and drop).
   - Expenses tab: list grouped by date, an "Add expense" floating button, and filter by category.
   - Balances tab: card per member showing paid, consumed, and net with green (is owed) or red (owes). Below it a list "Who should pay whom right now" using simplifyDebts.
   - People tab: member list with role and joined/left dates, invite section (copy link and copy code buttons), admin controls (mark as left, edit join date).
   - Summary tab: always visible but fully "final" only when the trip is closed. Includes the Admin's "Close trip" button with a confirmation modal.
4. Add expense form (fast, few taps): title, amount, category chips, date (default today, clamped to trip dates), paid-by dropdown (default me), split type toggle (Equal / Exact), participant checkboxes with eligible people PRE-SELECTED and ineligible people shown greyed out with the reason (for example "Joined on Day 4"). Admin sees an extra "Include anyway" toggle on greyed-out people. A checkbox "This is a pre-booked fixed cost" sets is_fixed. For Exact, one amount input per selected person and a live "remaining" counter that must hit 0 before saving. Show per-person share preview for Equal.
5. End-of-trip summary (when closed): total cost; per-person table (paid vs consumed vs net); pie or donut chart for categories; line or bar chart for day-wise spending; "Paid vs Consumed" grouped bar chart; settlement plan as clear cards like "Karan pays Aman ₹2,900"; a "Share summary" button that copies a text version to the clipboard.

Every screen needs: a loading skeleton, an empty state with a helpful message, and a friendly error message (toast or inline). No raw error dumps.

## DEMO TRIP (used by POST /api/demo)
Trip "Rajasthan Trip", 6 days. Route: Delhi, Jaipur, Ajmer (inserted between Jaipur and Pushkar using the real insert-stop function), Pushkar, Udaipur. Modes: Delhi to Jaipur train, Jaipur to Ajmer cab, Ajmer to Pushkar cab, Pushkar to Udaipur bus. Members: Aman (admin), Riya, Karan (joined Day 1), Neha (joined Day 4). Expenses: the 3 from Fixture A plus 4 more varied ones across the days (food, transport, activities, shopping) so the charts look good. One click lands the viewer on the trip as Aman.

## TEST FIXTURES (tests MUST include these; they are test examples, not business data)
Fixture A, the sample scenario from the problem statement:
- Members: Aman, Riya, Karan (joined Day 1), Neha (joined Day 4).
- Expense 1: Jaipur hotel, 9000 INR, paid by Aman, fixed cost, split equally among Aman, Riya, Karan, dated Day 1.
- Expense 2: Dinner, 2400 INR, paid by Riya, equal among Aman, Riya, Karan, dated Day 2.
- Expense 3: Scooter rental, 1200 INR, paid by Karan, equal among all four, dated Day 4.
- Expected net balances: Aman +4900, Riya -1700, Karan -2900, Neha -300 (in rupees). Sum is 0.
- Expected settlement (3 payments): Riya pays Aman 1700, Karan pays Aman 2900, Neha pays Aman 300.
- Expected totals: total cost 12600; consumed per person Aman 4100, Riya 4100, Karan 4100, Neha 300.
- Neha must NOT be eligible for Expenses 1 and 2 unless the admin override is used.

Fixture B, circular debt: A owes B 100, B owes C 100, C owes A 100 gives net 0 for everyone and ZERO settlement transactions.

Fixture C, rounding: 100.00 split among 3 gives shares that sum exactly to 100.00 (in minor units 10000 split among 3 gives 3334, 3333, 3333).

Fixture D, early leaver: a member with left_on = Day 3 is not eligible for an expense dated Day 4, but is eligible for one dated Day 3.

Fixture E, payer in own split: payer's net equals amount minus own share, never double counted.

Fixture F, exact split mismatch: shares summing to a different total must be rejected with a clear error.

Fixture G, partial split: an expense split among only 2 of 4 people changes only those 2 people's consumed amounts (the payer's paid amount still counts).

## DEFINITION OF DONE FOR THE WHOLE PROJECT
- npm test passes, npm run build passes, and no TypeScript errors.
- Live URL works for create, join, route editing, expenses, balances, close, and final summary.
- Demo trip loads in one click.
- README is complete. .env.example exists. No secrets in the repo.

## SPEC ADDENDUM: HARDENING RULES (these override anything weaker above)

### Money and parsing
- parseAmount works on the STRING only (regex plus integer arithmetic). Never call parseFloat, Number() or multiply a decimal. Reject empty, "abc", negative, zero, more than the currency's decimals, more than 9 digits before the decimal point, and values with spaces, commas or exponent notation ("1e3").
- Currency decimals map: INR, USD, EUR, GBP use 2; JPY uses 0. Parsing and display use this map.
- All calculations use integers only. Add a unit test that scans lib/money source files and fails if it finds parseFloat, toFixed or a division result that is not passed through Math.floor.

### splitEqual
- Reject an empty participant list. Reject duplicate participant ids. Reject a total of 0 or less. Result shares must sum exactly to total (assert).

### Exact split
- Reject duplicate participant ids, negative shares, non-integer shares, and shares for people not in the participant list. A share of 0 is allowed only if that person is explicitly in the list. The shares must sum EXACTLY to the total, with a clear error message "Shares add up to X but total is Y".

### Eligibility
- Dates are plain "YYYY-MM-DD" strings. Do not use the Date object for comparisons anywhere. Both joined_on and left_on are INCLUSIVE.
- Tests must cover: expense exactly on joined_on (eligible), the day before joined_on (not eligible), exactly on left_on (eligible), the day after left_on (not eligible), and a member with no left_on.

### Balances
- computeBalances must validate that EVERY expense's shares sum exactly to its amount, and throw a clear error naming the expense if not. Nets must sum to 0 (assert).

### Settlement
- simplifyDebts guarantees: (1) after applying all payments every member's net becomes exactly 0; (2) at most (number of people with non-zero balance - 1) payments; (3) same input always gives the same output; (4) no one both pays and receives. It does NOT guarantee the global minimum number of payments (that problem is NP-hard). State exactly this in the README.
- Tie-break: when amounts are equal, pick the member with the smaller id first.

### API rules
- The payer must be a member of the trip. The amount must be greater than 0.
- Expense date must be within the trip's start_date and end_date (inclusive), else a clear 400.
- Creating an expense accepts a client-generated requestId. If the same requestId is seen again for the same trip, return the original expense and do not create a second one (add a unique request_id column to expenses and re-run SQL if needed).
- The only admin cannot be marked as left. A member cannot be marked left before their joined_on.
- Join code lookup is case-insensitive and trims spaces. Code generation retries on collision.
- Names: trim, 1 to 40 characters, and reject a duplicate name inside the same trip (case-insensitive).
- Closed trips reject all changes to expenses, stops and members with a clear 409.
- Editing an expense recomputes its shares and re-validates eligibility.

### Tests that MUST exist
- Parser tests: "2400", "2400.5", "2400.50", "0.01", "0", "-5", "abc", "", "1e3", "1,000", "12.345", "  50  ", very large values, JPY with a decimal.
- Boundary tests for eligibility (listed above), duplicate-id tests, empty-list tests, tie-break tests, exact-split mismatch tests.
- A seeded random test (fixed seed, 500 rounds): random members, random expenses and splits, then assert that nets sum to 0, every expense's shares sum to its amount, applying the settlement brings every net to exactly 0, and the payment count is at most (people - 1).