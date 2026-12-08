# Architecture & Implementation Decisions

## Goal 1: Scaffold and Pure Money Logic

1. **Date granularity for member eligibility (`getEligibleMembers`)**
   - `joined_on` and `left_on` and `expense_date` are compared at `YYYY-MM-DD` string granularity (lexicographical ISO date comparison), matching `SPEC.md`: `joined_on <= expenseDate && (left_on === null || expenseDate <= left_on)`.
   - All dates are validated/assumed to be `YYYY-MM-DD` ISO calendar dates without timezones.

2. **Integer minor units only**
   - All money values (`amountMinor`, `shareMinor`, `paidMinor`, `consumedMinor`, `netMinor`) are JavaScript safe integers representing the smallest currency unit (e.g., paise for INR, cents for USD).
   - `parseAmount` parses strings purely via regex and integer arithmetic (`whole * 100 + fraction`) without floating-point multiplication.
   - All functions validate integer inputs where appropriate (using `Number.isSafeInteger`).

3. **Deterministic tie-breaking in `splitEqual` and `simplifyDebts`**
   - `splitEqual`: sorts `participantIds` in ascending lexicographical order (`a.localeCompare(b)` or standard `<` / `>` code-unit order; we use standard JS `a < b ? -1 : a > b ? 1 : 0` for complete locale independence). The first `remainder` participants receive `base + 1`, the rest receive `base`.
   - `simplifyDebts`: at each iteration, picks the debtor with the largest debt (tie-breaking by smallest `memberId` lexicographically) and the creditor with the largest credit (tie-breaking by smallest `memberId` lexicographically).

4. **Test runner**
   - `npm test` runs `vitest run` (single non-watch run) so CI/verification commands exit cleanly.
   - Installed `vitest` with `--legacy-peer-deps` due to an optional peer dependency range mismatch on `@types/node` while running Node v26.

5. **Folder structure**
   - Placeholder `.gitkeep` files added in `app/api/`, `components/ui/`, and `supabase/` for Goal 1 scaffolding before database and UI goals.

## Goal 2: Database and API

1. **Trip creator `joined_on` date**
   - When a trip is created via `POST /api/trips`, the admin creator's `joined_on` defaults to the trip's `start_date` (while members joining later via `POST /api/join` default to `today` in UTC `YYYY-MM-DD`). This ensures the trip creator is eligible for Day 1 expenses even when planning a future trip.

2. **Consistent API field naming**
   - Request bodies use `snake_case` matching `supabase/schema.sql` (`start_date`, `end_date`, `joined_on`, `left_on`, `mode_to_next`, `expense_date`, `paid_by`, `split_type`, `is_fixed`, `participant_ids`), with `joinCode`, `afterStopId`, `stopId`, `newPosition` matching `SPEC.md` endpoint descriptions.

## Goal 3B: Hardening (SPEC ADDENDUM)

1. **Updated stricter `parseAmount` tests**
   - `parseAmount` in `lib/money/parse.ts` now rejects `"0"`, `"0.00"`, and whitespace-padded strings like `" 100.05 "` or `"  50  "` per the `SPEC ADDENDUM` ("Reject empty, 'abc', negative, zero, ... and values with spaces, commas or exponent notation").
   - Updated the two previously permissive assertions in `lib/money/__tests__/money.test.ts` to assert that `"0"` and `" 100.05 "` throw.

2. **Unknown currency fallback**
   - `CURRENCY_DECIMALS` maps `INR`, `USD`, `EUR`, `GBP` to `2` and `JPY` to `0`; any unlisted currency code defaults to `2` decimals.

3. **Closed trip status code**
   - `requireOpenTrip` now returns HTTP `409` for all mutations on closed trips (expenses, stops, and members).

## Billing Features (Nights Split)

1. **Nights counting rule (`nightsPerMember`)**
   - A stay from `stayFrom` to `stayTo` covers each night date `d` where `stayFrom <= d < stayTo` (check-in night inclusive, check-out day exclusive), computed using pure `YYYY-MM-DD` calendar arithmetic without `Date` objects (maximum 60 nights).
   - A member is counted for night `d` when `joined_on <= d` and (`left_on IS NULL` or `d < left_on`). Notice that on a member's `left_on` day they are assumed to leave that day and do not stay that night (`d < left_on`).
