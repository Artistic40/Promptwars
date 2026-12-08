# TripSplit — Local Multi-User Production Test Report (`LOCAL_TEST_REPORT.md`)

> **Environment note:** All timings and runs below were measured locally against `next start -p 3100` (`http://localhost:3100`) backed by the live Supabase project in **`ap-northeast-2` (Seoul)** (`aws-0-ap-northeast-2.pooler.supabase.com` — ~4,500–5,000 km from India). These are local numbers with no CDN, no Vercel cold starts, and local loopback HTTP.
> **Cleanup:** Removed `31` test trips (`WHERE name LIKE 'LT-%'`) after testing via `audit/local/cleanup.ts`, and stopped the port `3100` production server.

---

## A. Verdict

**Not Safe to Leave As Deployed Without Fixes (Core Math Strong, 2 Critical Concurrency/UX Races Found).**
Under single-user or calm sequential use, TripSplit's integer math, route RPCs, late-joiner eligibility, and UI themes work reliably, and all 4 extras (`payments`, `advances`, `trip_updates`, `pinned_note`) pass against the live database. However, real multi-user Playwright testing exposed two Critical issues and one High-severity onboarding blocker:
1. **Top Risk 1 (Critical — Transient `500` on `/summary` under concurrent writes):** `POST /api/trips/[id]/expenses` inserts `expenses` and `expense_shares` in two separate non-transactional queries; polling clients reading `/summary` in between hit `sharesSum (0) !== amount_minor` and receive HTTP `500` (`6` errors in S1, `6` in S3, `7` in S5, `1` in 8-context perf).
2. **Top Risk 2 (Critical — `ExpenseFormModal` wipes user input on 4s SWR poll):** `members` is in the form-reset `useEffect` dependency array in `components/trip/ExpenseFormModal.tsx`, causing background 4s SWR polls to clear `#exp-title` and `#exp-amount` mid-typing (`wasWipedDuringClose=true` in S5).
3. **Top Risk 3 (High — `POST /api/join` does not clamp `joined_on` to trip dates + closed-trip payments blocked):** Joining a past/future trip sets `joined_on = today` outside `[start_date, end_date]` (making joiners ineligible on every expense until admin edits dates), and `POST /api/trips/[id]/payments` returns `409` on closed trips instead of allowing settlements after closing.

---

## B. Scenario Results

### Scenario 1: "Four friends plan Rajasthan at the same time" (`audit/local/scenario-1.ts`)
| Step | Status | Proof |
|---|---|---|
| 1. Create `LT-Rajasthan` & inspect invite link | **PASS** | Created `LT-Rajasthan-1796733306162` (`joinCode=2RY5AE`); copied `http://localhost:3100/join?code=2RY5AE` (`window.location.origin`, works on same machine, not another physical device when `localhost`). |
| 2. Riya (390px) & Karan (1280px) join, 1st expense, Neha late join Day 4 | **PASS** *(bug #2 workaround)* | Joined via UI; admin updated Riya/Karan from default `2026-12-08` to `2026-12-01` and Neha to `2026-12-04`. |
| 3. Four contexts open on Route, Expenses, Balances, People | **PASS** | All 4 tabs active simultaneously. |
| 4. Sync latency (10 expenses + 10 stop edits) & return to tab | **PASS** | Expenses->DOM `p50=1272ms` (Expenses) / `3191ms` (Balances), Stop->Route `p50=2372ms`, focus return `1705ms` (6 transient `/summary` 500s observed during active writes). |
| 5. Simultaneous writes (20 expenses + 1 duplicate `requestId`) | **PASS** | 21 concurrent `POST`s -> `newExpenses=20`, `dupRequestIdRows=1`, `shareMismatches=0`, `netBalanceSum=0`, identical state hash `c1113e1147c1` across all 4 contexts. |
| 6. Simultaneous 3 middle stop inserts | **PASS** | 3 concurrent inserts -> contiguous positions `0..4` (`Delhi -> Ajmer -> Jaipur -> Pushkar -> Udaipur`), all 4 contexts converged. |
| 7. Side-by-side end-of-scenario screenshots | **PASS** | `docs/screenshots/local/s1-aman.png`, `s1-riya.png`, `s1-karan.png`, `s1-neha.png`. |

**Side-by-side Scenario 1 Screenshots:**
| Aman (Route, 390px) | Riya (Expenses, 390px) | Karan (Balances, 1280px) | Neha (People, 390px) |
|---|---|---|---|
| ![Aman](docs/screenshots/local/s1-aman.png) | ![Riya](docs/screenshots/local/s1-riya.png) | ![Karan](docs/screenshots/local/s1-karan.png) | ![Neha](docs/screenshots/local/s1-neha.png) |

### Scenario 2: "The invite link goes around WhatsApp" (`audit/local/scenario-2.ts`)
| Step | Status | Proof |
|---|---|---|
| 1. Create `LT-Invite` & copy invite link | **PASS** | `/join?code=M4DA5E` prefilled `#invite-code`. |
| 2a/b/d. Wrong code, lowercase code, closed trip code | **PASS** | `"XXXXXX"` -> `404`; `"m4da5e"` -> `201`; closed trip -> `409` (`"Trip is closed. Reopen the trip to make changes."`). |
| 2c. Join with spaces (`" M4DA5E "`) in UI | **FAIL** | `#invite-code` `maxLength={6}` truncated `" M4DA5E "` to `" M4DA5"` before Zod trim -> HTTP `400`. |
| 3. Reopen link twice / duplicate display name | **PASS** | Same name returns `409` (`"A member with that name already exists in this trip."`); `riyaMemberCount=1`. |
| 4. Cleared storage & non-member direct `/trip/<id>` | **PASS** | Cleared storage shows `"Join this trip to view it"` (`docs/screenshots/local/s2-no-storage.png`); non-member gets `403` (`"Member does not belong to this trip."`). |
| 5. Reload on all 5 tabs & unknown trip id | **PASS** | Stays logged in on all 5 reloads (resets active tab to `Route`); unknown UUID shows friendly `"Trip not found."` (`404`). |
| 6. Switch between two trips on landing `"My trips"` | **PASS** | Listed both trips and switched cleanly (`docs/screenshots/local/s2-my-trips.png`). |

### Scenario 3: "Neha joins mid-trip while the money is flowing" (`audit/local/scenario-3.ts`)
| Step | Status | Proof |
|---|---|---|
| 1–2. Create `LT-Latejoin` & Fixture A expenses | **PASS** | Hotel `9000` (fixed, Day 1), Dinner `2400` (Day 2), Scooter `1200` (Day 4). |
| 3. Neha joins `2026-12-04`, eligibility & override, Fixture A nets | **PASS** | Day 1/2 excluded Neha; Day 2 without override -> `400`; non-admin override -> `403`; admin override -> `201`; Fixture A nets `+490000, -170000, -290000, -30000`. |
| 4. Concurrent Karan Day 5 expense vs `left_on=2026-12-03` | **FAIL** | TOCTOU race: `POST /expenses` (`201`) read `members` before `PATCH /members` (`200`) committed, leaving Day 5 expense with Karan included (`is_override=false`) while `karan.left_on = 2026-12-03` (`6` transient `/summary` 500s also occurred). |
| 5. Change Neha `joined_on` back & forth in UI | **PASS** | Warning `"3 existing expenses include Neha outside these dates. They will not change; edit them if needed."` shown (`docs/screenshots/local/s3-date-warning.png`); stored expenses unchanged. |
| 6. Rounding under load (`100.00 / 5` and `10.00 / 3`) | **PASS** | Shares `[2000,2000,2000,2000,2000]` and `[333,333,334]`; `finalRolledSum=0`. |

### Scenario 4: "Two organisers fight over the route" (`audit/local/scenario-4.ts`)
| Step | Status | Proof |
|---|---|---|
| 1–2. Create `LT-Route` (4 contexts on Route) & add Jaipur, Ajmer | **PASS** | `stops=["Delhi","Jaipur","Ajmer","Udaipur"]`, `positions=[0,1,2,3]`. |
| 3. 3 rounds simultaneous mutations + UI 409 conflict | **PASS** | Conflict UI preserved `"Riya Unsaved Stop Name"` & notes with `"Someone else changed this. Your changes are still here."` and refreshed card underneath (`docs/screenshots/local/s4-409-conflict.png`). |
| 4. Positions `0..n-1`, origin/dest protection, header, <=8s convergence | **PASS** | `DELETE` origin/dest -> `400`; all 4 contexts converged in `34ms` (`docs/screenshots/local/s4-route-converged.png`). |
| 5. Stop times warning & reload persistence | **PASS** | `"Departure is earlier than arrival on this stop."` shown; valid `arrive_at`/`depart_at` survived reload. |

### Scenario 5: "Trip ends: close while people are still adding" (`audit/local/scenario-5.ts`)
| Step | Status | Proof |
|---|---|---|
| 1. Close trip during concurrent expense writes | **FAIL** | Server returned `409` (`"Trip is closed..."`), but `ExpenseFormModal` displayed `"Someone else changed this. Your changes are still here."` (`explainsClosed=false`) and SWR poll wiped modal fields (`wasWipedDuringClose=true`). |
| 2. Closed protections, queries, payments, settle plan | **FAIL** | Expense/stop/trip edits -> `409`, Query -> `201` (`"Query posted."`); **however** `POST /payments` returned `409` on closed trip & `BalancesTab` hid `"Record advance or refund"`. After temporary reopen: concurrent confirm/reject resolved cleanly, confirming all 3 transfers emptied plan (`maxAbsNet=0`). |
| 3. Summary totals, charts, copy, independent settle | **PASS** | `total=expSum=catSum=daySum=1408000`; Recharts + category SVGs rendered; `Share summary` copied (`docs/screenshots/local/s5-summary.png`). |
| 4. Reopen & add expense -> all 4 screens update | **PASS** | Added `Farewell Chai` (`800`); all 4 Balances updated. |
| 5. Slow 3G, 20s Offline banner & double-tap Save | **PASS** | Slow 3G add `5529ms`, reload `4263ms`; Offline banner `"Offline · Showing last synced data"` shown (`docs/screenshots/local/s5-offline.png`), kept typed values on failed save, retry created `1` expense; double-tap Save created `1` expense (`7` transient `/summary` 500s during bursts). |

---

## C. Timing Tables (Local Numbers)

*(Local `next start -p 3100` against remote Supabase `ap-northeast-2` Seoul; no CDN or Vercel cold starts.)*

### 1. Sync & Scenario API Latencies
| Metric | Count | p50 (ms) | p95 (ms) | max (ms) |
|---|---:|---:|---:|---:|
| S1 Expense -> Riya Expenses DOM (4s SWR poll) | 10 | 1272 | 5219 | 5219 |
| S1 Expense -> Karan Balances DOM (4s SWR poll) | 10 | 3191 | 6074 | 6074 |
| S1 Stop edit -> Aman Route DOM (4s SWR poll) | 10 | 2372 | 4159 | 4159 |
| S1 Tab focus return (`bringToFront` + `visibilitychange`) | 1 | — | — | 1705 |
| S2 UI actions & reloads | 16 | 1517 | 2740 | 2740 |
| S3 API actions | 38 | 2138 | 6146 | 6151 |
| S4 Route concurrent API actions | 33 | 1334 | 2343 | 2559 |
| S5 Closing/payment API actions | 41 | 2367 | 4383 | 5584 |

### 2. Cold vs Warm, Fast 4G, Slow 3G, and 8-Context Polling (`perf-baseline.ts`)
| Check | Cold / First Call | Warm / Measured |
|---|---|---|
| `GET /api/trips/[id]` (TTFB / Total) | `1018ms` / `1029ms` | `872ms` / `873ms` (median of 5) |
| `GET /api/trips/[id]/summary` (TTFB / Total) | `1233ms` / `1235ms` | `1380ms` / `1383ms` (median of 5) |
| UI Balances visible (`390x844`) | `2831ms` | `2769ms` (median of 5) |
| Fast 4G Landing `/` (`load` / `dataVisible` / `LCP`) | — | `1613ms` / `1682ms` / `596ms` |
| Fast 4G Trip `/trip/[id]` (`load` / `dataVisible` / `LCP`) | — | `2163ms` / `4108ms` / `4112ms` |
| Slow 3G (`50KB/s`, `400ms` RTT) Add / Reload / Summary tab | — | `5529ms` / `4263ms` / `453ms` |
| 8 contexts polling 40s (`146` reqs, `0` 429s) | — | `p50=2002ms`, `p95=3002ms`, `max=3214ms` |
| Hidden tab (30s `visibilityState='hidden'`) | — | `0` polling requests (then `3` within 5s on visible) |
| `POST /api/demo` Baseline (`s0-demo-balances.png`) | `6238ms` API / `7839ms` UI | **FAIL (> 5s target)** due to ~20 sequential Supabase calls to Seoul |

---

## D. Bugs Found (Sorted by Severity)

| ID | Severity | Reproduction & Evidence | Suggested One-Line Fix |
|---|---|---|---|
| **B1** | **Critical** | **Transient `500` on `GET /api/trips/[id]/summary` during concurrent expense writes.** `POST /expenses` inserts `expenses` (`app/api/trips/[id]/expenses/route.ts:73–93`) then `expense_shares` (`:122–125`) without a DB transaction; `GET /summary` landing in between reads `shares = []` and throws in `computeBalances`. Evidence: `20` total HTTP 500s across S1 (`3`), S3 (`6`), S5 (`7`), and Perf (`1` prior run). | Wrap `expenses` + `expense_shares` insertion inside a single PostgreSQL RPC function. |
| **B2** | **Critical** | **Open `ExpenseFormModal` wipes typed fields on 4s SWR poll.** Having `members` in the reset `useEffect` deps (`components/trip/ExpenseFormModal.tsx:183`) resets `title` and `amountStr` whenever background SWR polling refreshes `tripData`. Evidence: `wasWipedDuringClose=true` in S5 Step 1 and earlier Slow 3G run. | Key the form initialization `useEffect` only on `[open, editingExpense?.id]`. |
| **B3** | **High** | **`POST /api/join` sets `joined_on = todayIsoDate()` without clamping to `[trip.start_date, trip.end_date]`.** Joining a past/future trip sets `joined_on` outside the trip window (`app/api/join/route.ts:62`), causing all expenses to return `400` until an admin edits dates. Evidence: S1 Step 2 (`riya.joined_on = 2026-12-08 > 2026-12-06`). | Clamp `todayIsoDate()` to `[trip.start_date, trip.end_date]` in `POST /api/join`. |
| **B4** | **High** | **Payments/settlements blocked with `409` on closed trips.** `app/api/trips/[id]/payments/route.ts:60`, `app/api/payments/[id]/route.ts:43` call `requireOpenTrip`, and `BalancesTab.tsx:314,345` hides advance/confirm controls when closed. Evidence: S5 Step 2 (`POST /payments -> 409`). | Remove `requireOpenTrip` from payment routes and allow payment actions on closed trips in `BalancesTab.tsx`. |
| **B5** | **High** | **TOCTOU race between `PATCH /members/[id]` (`left_on`) and `POST /expenses`.** Concurrent `Promise.all` lets `POST /expenses` read old `joined_on`/`left_on` before `PATCH` commits, persisting an expense that includes a left member (`is_override=false`). Evidence: S3 Step 4 (`Karan Day 5 concurrent lunch` persisted while `karan.left_on = 2026-12-03`). | Re-validate member eligibility inside the atomic expense-insert Postgres RPC with `FOR UPDATE` on `members`. |
| **B6** | **High** | **`POST /api/demo` takes `6.2s–14.2s` (> 5s).** Sequential awaited inserts to `ap-northeast-2` (`~20` round-trips in `app/api/demo/route.ts`). Evidence: `perf-baseline.ts` (`6238ms` API / `7839ms` UI). | Batch stop/member/expense inserts or move demo creation into one Postgres RPC. |
| **B7** | **Medium** | **`ExpenseFormModal` shows wrong `409` message on closed trip.** Hardcodes `"Someone else changed this. Your changes are still here."` (`components/trip/ExpenseFormModal.tsx:492`) even when `err.message` is `"Trip is closed. Reopen the trip to make changes."`. Evidence: S5 Step 1 (`explainsClosed=false`). | Display `err.message` when `err.status === 409` if it mentions `"closed"`. |
| **B8** | **Medium** | **Join-code inputs truncate whitespace-padded codes.** `#invite-code` (`app/join/page.tsx`) and `#join-code` (`app/page.tsx`) set `maxLength={6}` without stripping spaces on `onChange`, turning `" M4DA5E "` into `" M4DA5"` (`400`). Evidence: S2 Step 2c. | Strip whitespace (`e.target.value.replace(/\s+/g, '').toUpperCase().slice(0, 6)`) in `onChange`. |
| **B9** | **Medium** | **Reloading on a deep tab resets to `Route`.** `activeTab` in `TripWorkspace.tsx` is React state only. Evidence: S2 Step 5 (`returnedToSameTab=false`), Perf Step 2. | Sync `activeTab` with a `?tab=` URL search param via `router.replace`. |
| **B10** | **Low** | **`pinned_note` is only visible in Edit trip modal**, and invite link uses `window.location.origin` (`localhost` in local dev). Evidence: S1 Step 1, Perf Step 5c. | Render `trip.pinned_note` as a dismissible/compact banner in `TripWorkspace.tsx` and prefer `NEXT_PUBLIC_APP_URL` when set. |

---

## E. Behaved Well

- **Deterministic Integer Money & Rounding:** `0` share mismatches across 20 concurrent writes in S1, exact `5`-way `100.00` & `3`-way `10.00` rounding under load in S3, and independent settlement check zeroed all balances (`allZero=true`).
- **Route Concurrency RPCs & 409 UX:** Parallel stop inserts always produced contiguous `0..n-1` positions; Edit Stop 409 preserved unsaved user text while refreshing the underlying card; origin/destination deletion was consistently blocked.
- **`requestId` Idempotency & Double-Tap Protection:** Duplicate `requestId` submissions and rapid UI double-taps created exactly `1` expense.
- **Security, Headers & Escaping:** `Cache-Control: no-store` present on `/api/trips/[id]` and `/summary`; `0` stack traces or secrets in API errors; `<script>` and quote payloads escaped cleanly in DOM; `0` requests during 30s hidden-tab pause.
- **Offline Banner & Retry:** Offline banner appeared immediately, failed offline saves preserved typed values, and online retry created a single expense.

---

## F. Rerun Everything With One Command

With the production server running (`npm start -- -p 3100`), run:
```bash
npm run local-test
```
(Runs `audit/local/perf-baseline.ts` and `audit/local/scenario-1.ts` through `scenario-5.ts` via `audit/local/run-all.ts`.)
