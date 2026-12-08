# TripSplit — Adversarial Audit Review

**Single command to rerun all automated audit scripts** (with `npm run dev` running at `http://localhost:3000`):
```bash
npx tsx audit/run-all.ts
```
UI & UX audit screenshots are stored in `audit/screens/`.

---

## A. Verdict

1. **Submission readiness:** **Nearly ready (Conditionally Ready)** — core money math (`0` mismatches across `2,000` seeded random cases), concurrency locking (`409` + gap-free RPCs), idempotency, and demo flow all work end-to-end.
2. **Top Risk 1 (High / Rules):** Closed trips still allow new members to join via `POST /api/join` (HTTP `201`) and trip metadata edits via `PATCH /api/trips/[id]` (HTTP `200`) instead of rejecting with `409`.
3. **Top Risk 2 (High / Math & Spec):** Editing a `JPY` (0-decimal) expense in `ExpenseFormModal.tsx` divides `amount_minor` and `share_minor` by `100`, corrupting amounts by 100x on save.
4. **Top Risk 3 (High / UI):** On `390px` mobile, the `+ Add expense` FAB overlaps the last expense card, toast banners occlude the FAB (`ELEMENT_OCCLUDED`), and the `Add expense` modal pushes `Save expense` below the fold.
5. **Bottom line:** Fixing the 2 closed-trip API guards, the `/ 100` currency scaling, and the 3 mobile sheet/FAB layout issues (~90 minutes total) makes the app submission-grade.

---

## B. Findings Table

*(Merged across Math, Rules/API, Spec, and UI/UX auditors; sorted by Severity then evaluator visibility. Low findings capped at 10.)*

| ID | Area | Severity | Proof | Suggested fix | Effort | Confidence |
|---|---|---|---|---|---|---|
| F1 | math / spec | High | `components/trip/ExpenseFormModal.tsx:78,91`: `setAmountStr((Number(editingExpense.amount_minor) / 100).toString())` and `exactMap[s.member_id] = (Number(s.share_minor) / 100).toString()`; `lib/money/parse.ts:6` defines `JPY: 0` decimals. | Format pre-filled edit amounts using `formatMinor(..., trip.currency)` from `lib/money/parse.ts` instead of dividing by `100`. | 10 min | high |
| F2 | rules / api | High | `app/api/join/route.ts:16-72` omits `requireOpenTrip(trip)`; `npx tsx audit/api-audit.ts` returned `[FAIL] [4] POST /api/join on closed trip -> should be 409 \| HTTP 201`. | Call `requireOpenTrip(trip)` immediately after fetching the trip in `POST /api/join` so closed trips return HTTP 409. | 5 min | high |
| F3 | ui | High | `audit/screens/step_10_shot_3_demo_expenses_390_bottom.png`: at `390x844`, fixed `+ Add expense` FAB (`y=509..557`) overlaps last card `"Jaipur hotel"` (`y=450..520`) by `11.3px`, covering split avatars. | Increase bottom padding on the Expenses list container on mobile so the last card scrolls completely above the FAB and bottom nav. | 5 min | high |
| F4 | ui | High | `audit/screens/step_74_shot_1_toast_occludes_fab_390.png`: at `390x844`, `"Stop added."` toast spans the bottom above the nav and directly occludes the `+ Add expense` FAB (`ELEMENT_OCCLUDED`). | Anchor toast banners at the top of the viewport on mobile or position them above the FAB with pointer-events passthrough on the wrapper. | 10 min | high |
| F5 | ui | High | `audit/screens/step_21_shot_5_demo_add_expense_1280.png` & `step_10_shot_5_demo_add_expense_390_full.png`: `Cancel` and `Save expense` are pushed offscreen (`y=1005px` on 390px, clipped on 1280x800). | Make the modal action footer sticky at the bottom of `BottomSheet` and tighten vertical spacing inside the expense form. | 15 min | high |
| F6 | rules / api | Medium | `app/api/trips/[id]/route.ts:59-129` omits `requireOpenTrip(auth.ctx.trip)`; `npx tsx audit/api-audit.ts` returned `[FAIL] [4] PATCH /api/trips/[id] on closed trip -> should be 409 \| HTTP 200`. | Call `requireOpenTrip(auth.ctx.trip)` at the start of `PATCH /api/trips/[id]` so closed trips reject metadata and currency edits with 409. | 5 min | high |
| F7 | math | Medium | `lib/money/balances.ts:38,53,72`: `npx tsx audit/math-audit.ts` failed with `[PRECISION FAILURE] Net balances invariant violated: sum is 1, expected 0.` when two safe-integer expenses summed above `Number.MAX_SAFE_INTEGER`. | Accumulate `paidMinor`, `consumedMinor`, and `netMinor` using `BigInt` internally and assert `Number.isSafeInteger` before returning. | 20 min | high |
| F8 | math | Medium | `lib/money/splits.ts:25,40`: `npx tsx audit/math-audit.ts` over 1,500 splits of `100 / 3` among `[alice, bob, charlie]` gave `alice` `+1000` paisa bias (`51000`), `bob` `-500` (`49500`), `charlie` `-500` (`49500`). | Rotate the remainder starting index deterministically using an expense-specific seed instead of always starting at alphabetical index 0 (update SPEC/tests if changed). | 30 min | high |
| F9 | math / spec | Medium | `components/trip/SummaryTab.tsx:99,107-108`: `amount: d.totalMinor / 100`, `Paid: ... / 100`, `Share: ... / 100` mis-scale 0-decimal currencies (`JPY`) in Recharts charts by 100x. | Scale chart minor units by `10 ** getCurrencyDecimals(trip.currency)` instead of hardcoding `/ 100`. | 10 min | high |
| F10 | ui | Medium | Measured via `getBoundingClientRect()` at `390x844`: People date triggers are `45.9x16px`, Route leg pills and `+` buttons are `36px`, filter/category pills are `36px`, split toggles are `38px`. | Increase interactive tap targets on mobile to at least `44px` height, especially People date-range buttons and Route `+` / leg controls. | 25 min | high |
| F11 | spec | Medium | `app/api/trips/[id]/route.ts:59-129` implements `PATCH` (with currency lock), but `git grep -n "/api/trips" components/ app/` shows zero `PATCH` calls in the UI. | Add an admin-only "Edit trip" sheet in `TripWorkspace` or `PeopleTab` wired to `PATCH /api/trips/[id]`, locking currency when expenses exist. | 20 min | high |
| F12 | spec | Medium | `SPEC.md:142` requires stop arrival/departure display and editing; `components/trip/RouteTab.tsx:352-367,444-516` omits `arrive_at`, `depart_at`, `lat`, and `lng` from cards and forms. | Display formatted `arrive_at`/`depart_at` on stop cards and add optional arrival/departure inputs to the Add and Edit stop sheets. | 25 min | high |
| F13 | api | Medium | `app/api/demo/route.ts:8-292`: `npx tsx audit/api-audit.ts` returned `[FAIL] [12] POST /api/demo rate-limited ... statuses=[201,201,201]` (unthrottled DB writes). | Add lightweight per-IP rate limiting or reuse a recent demo trip within a short cooldown window to prevent database spam. | 25 min | high |
| F14 | ui | Medium | `audit/screens/step_21_shot_1_demo_summary_charts_390.png` & `step_60_shot_1_empty_summary_charts_390.png`: Day-wise bar (`12600`) exceeds top tick (`10500`), and empty trips render `0–4` axis grids. | Add top domain headroom on the Y-axis and render a clean empty-state message when `expenseCount === 0`. | 15 min | high |
| F15 | ui | Medium | `audit/screens/step_15_shot_1_demo_balances_390_top.png`, `step_15_shot_3_demo_people_390_top.png`, `step_15_shot_5_demo_summary_390_top.png`: `"Paid ... · Share ..."` wraps mid-label, badges stack awkwardly, `"Share summary"` wraps to 2 lines. | Keep `"Share ₹..."` paired with `whitespace-nowrap`, wrap `Admin`/`You` badges cleanly, and stack the Summary settlement header on narrow screens. | 15 min | high |
| F16 | ui | Medium | `audit/screens/step_88_shot_1_invalid_join_code_390.png`: `--red` (`#E5594F`) text on `15%` `--red` tinted surface (`#36252B`) measures `4.03:1` contrast (below WCAG AA `4.5:1`). | Lighten error banner text on tinted red backgrounds (or use `#ECE8DF` text with a `#E5594F` left border) to exceed `4.5:1` contrast. | 5 min | high |
| F17 | ui | Medium | `audit/screens/step_10_shot_1_demo_expenses_390_top.png`: horizontal category filter row clips `"Transport (2)"` / `"Activities"` at `390px`, and 5/7 expense titles truncate to 1 line. | Allow `line-clamp-2` on expense titles/stop notes on mobile and refine horizontal filter chip spacing/fade cues. | 10 min | high |
| F18 | math | Low | `app/api/trips/[id]/summary/route.ts:69,75,130` & `ExpensesTab.tsx:212,281,313`: `Number(exp.amount_minor)` coerces DB `bigint` without checking `Number.isSafeInteger`. | Assert `Number.isSafeInteger` after coercing DB `bigint` columns in `summary/route.ts` so extreme values fail loudly. | 15 min | high |
| F19 | spec | Low | `SPEC.md:148` asks for a pie or donut chart for categories; `components/trip/SummaryTab.tsx:377-407` uses a custom horizontal stacked bar. | Render a Recharts `PieChart` donut alongside or in place of the stacked bar if strict spec alignment is desired. | 15 min | high |
| F20 | spec | Low | `SPEC.md:137` specifies `Inter`; `app/layout.tsx:3-24` loads `DM_Sans`, `Instrument_Serif`, and `Anonymous_Pro` per the Goal 3C redesign brief. | Record the intentional Goal 3C 3-font typography override in `DECISIONS.md` (no code change needed). | 2 min | high |
| F21 | ui | Low | `audit/screens/step_54_shot_1_empty_expenses_390.png`: empty state says `"Tap + to record..."` while FAB says `"+ Add expense"`, and new trips show `"1 day"` until stops have dates. | Align empty state copy with `"+ Add expense"` and compute initial Route day count from `trip.start_date` to `trip.end_date`. | 10 min | high |

---

## C. What to ADD (Ranked by Value per Hour)

1. **Close-trip guards on `POST /api/join` & `PATCH /api/trips/[id]`** — Effort: `10 min` | Risk: `Very Low` | Safe before 18:00: **Yes**. Closes two direct `409` spec gaps evaluators can hit via API or stale tabs.
2. **Mobile FAB/Toast/Modal footer fixes (`ExpensesTab`, `Toast`, `BottomSheet`)** — Effort: `30 min` | Risk: `Low` | Safe before 18:00: **Yes**. Eliminates the 3 most visible mobile UX issues (`ELEMENT_OCCLUDED`, overlapped last card, offscreen `Save expense` button).
3. **Edit Trip Settings UI (`PATCH /api/trips/[id]`)** — Effort: `20 min` | Risk: `Low` | Safe before 18:00: **Yes**. Surfaces an already-built & tested API feature (including the currency-lock demo) in the UI.
4. **Stop `arrive_at` / `depart_at` inputs & display on `RouteTab`** — Effort: `25 min` | Risk: `Low` | Safe before 18:00: **Yes**. Lets users actually set travel leg durations (`LegPill`) on custom trips, not just the demo trip.
5. **Admin-only `formatMinor` fix for `JPY` in `ExpenseFormModal` & `SummaryTab`** — Effort: `15 min` | Risk: `Very Low` | Safe before 18:00: **Yes**. Prevents 100x corruption if an evaluator tests `JPY`.

---

## D. What to REMOVE or Simplify

1. **Redundant `DayHeader` sticky offset guesswork (`top-[68px] sm:top-[116px]`):** On `Route` and `Expenses`, multiple sticky bars stack under the sticky header; keeping only the top header sticky and letting day headers flow naturally avoids overlap/jank on short mobile viewports.
2. **Inline `16px` date-range text button on `PeopleTab`:** Removing the tiny inline date-range button and relying solely on the `44px` `⋯` `OverflowMenu` (`Edit dates` / `Mark as left`) eliminates the smallest (`16px`) tap target in the app.
3. **Empty bar-chart grids when `expenseCount === 0`:** Showing `"No spending data yet."` instead of empty `0–4` Y-axis grids in `SummaryTab` removes visual noise on newly created trips.

---

## E. Spec Compliance & Nine Edge Cases

### Spec Checklist
- **Trip:** Create trip (`Pass`), Join with code (`Pass`), Edit trip settings + currency lock (`Partial` — API passes, no UI), Close/reopen (`Pass`), Demo trip (`Pass`), Admin member controls (`Pass`).
- **Route:** Origin/destination auto-created (`Pass`), Insert stop in middle RPC (`Pass`), Mode picker (`Pass`), Reorder & delete RPCs (`Pass`), Optimistic locking 409 (`Pass`), Stop `arrive_at`/`depart_at`/`stay_minutes`/`lat`/`lng` (`Partial` — API/DB pass, `arrive_at`/`depart_at`/`lat`/`lng` omitted in UI).
- **Expenses:** Create with equal/exact + `is_fixed` + `requestId` + date bounds (`Pass`), Eligibility pre-selection + greyed out + admin override (`Pass`), Edit & Delete (`Partial` — `/ 100` bug on `JPY` edit), Grouped by date + filter chips + FAB (`Pass`).
- **Live Balances:** Pure `computeBalances` & `simplifyDebts`, SWR 4s polling, paid/share/net + settlement (`Pass`).
- **Closed Summary:** Summary endpoint + total/per-person/day-wise/paid-vs-share/settlement/share (`Partial` — stacked bar instead of Recharts donut, `/ 100` chart scaling for `JPY`).
- **Frontend:** Responsive, skeletons, empty states, friendly errors (`Partial` — Goal 3C uses 3 fonts instead of `Inter`).
- **Deployment Readiness:** `README.md` (setup + NP-hard guarantees), `.env.example` (empty vars), `git log -p -S "sb_secret"` & `git grep -n "eyJ"` clean, `npm test` 20/20 passed (`Pass`).

### Nine Edge Cases (All Pass)
1. **Fixture A** (Rajasthan late joiner, 3 payments): **Pass** (`lib/money/__tests__/money.test.ts:65-157`)
2. **Fixture B** (Circular debt -> 0 transactions): **Pass** (`lib/money/__tests__/money.test.ts:159-202`)
3. **Fixture C** (Rounding 100.00 / 3 -> 3334, 3333, 3333): **Pass** (`lib/money/__tests__/money.test.ts:204-219`)
4. **Fixture D** (Early leaver `left_on` inclusive Day 3, ineligible Day 4): **Pass** (`lib/money/__tests__/money.test.ts:221-234`)
5. **Fixture E** (Payer in own split, no double counting): **Pass** (`lib/money/__tests__/money.test.ts:236-257`)
6. **Fixture F** (Exact split mismatch rejected): **Pass** (`lib/money/__tests__/money.test.ts:259-272`)
7. **Fixture G** (Partial split 2 of 4 people): **Pass** (`lib/money/__tests__/money.test.ts:274-319`)
8. **Admin override (`is_override=true`, non-admin -> 403)**: **Pass** (`lib/api/__tests__/api-validation.test.ts:28-98`, `audit/spec-audit.ts`)
9. **Optimistic locking 409 & `requestId` idempotency**: **Pass** (`audit/api-audit.ts`, `audit/spec-audit.ts`)

---

## F. Math Audit Summary

- **Independent implementation:** `audit/math-audit.ts` (plain `BigInt` from scratch for `splitEqual`, `computeBalances`, and `simplifyDebts`).
- **Random cases compared:** `2,000` seeded random trips (1–20 members, 1–25 expenses).
- **Mismatches:** `0` across all 2,000 random cases and all safe-integer edge cases (`1 paisa / 3`, `999999999.99 INR`, `Number.MAX_SAFE_INTEGER`, payer not in split, 1-person split, zero-balance members, 20 members).
- **Precision edge finding:** When multiple valid safe-integer expenses sum above `Number.MAX_SAFE_INTEGER` (`5e15 + 1` + `5e15 + 2`), `computeBalances` loses 1 paisa in `Number` addition and throws `Net balances invariant violated: sum is 1, expected 0.`, whereas `BigInt` succeeds.
- **Remainder fairness verdict:** **Biased.** Across `1,500` equal splits of `100` paisa among `[alice, bob, charlie]`, `alice` received all `1,500` extra remainder paise (`51,000` total, `+1,000` bias vs exact `50,000`), while `bob` and `charlie` each received `49,500` (`-500` bias).

---

## G. Recommended 3-Hour Fix Plan (Commit-Safe Batches)

- **Batch 1 (35 min — API & Money Safety):** Add `requireOpenTrip` to `POST /api/join` and `PATCH /api/trips/[id]`; fix `/ 100` in `ExpenseFormModal.tsx` and `SummaryTab.tsx` using `formatMinor` & `getCurrencyDecimals`; add `BigInt` internal accumulation in `computeBalances` + `isSafeInteger` checks in `summary/route.ts`. Commit `"Fix: closed-trip guards, JPY scaling, and BigInt balance safety"`.
- **Batch 2 (45 min — Mobile UX & Contrast):** Add `pb-36` on Expenses list; move `ToastBanner` above FAB / top on mobile; make `BottomSheet` modal footers sticky; fix `44px` tap targets (remove `16px` People date button, resize Route `+` / leg pills); fix `4.03:1` error banner contrast and `Summary` chart headroom/empty states. Commit `"Fix: mobile FAB/modal/toast layout, tap targets, and contrast"`.
- **Batch 3 (45 min — Spec Completeness):** Add admin "Edit trip" sheet (`PATCH /api/trips/[id]` with currency lock), add `arrive_at`/`depart_at` display & inputs on `RouteTab`, and add lightweight rate limiting on `POST /api/demo`. Commit `"Feat: edit trip settings, stop timestamps, and demo rate limit"`.
- **Batch 4 (30 min — Final Verification):** Re-run `npx tsx audit/run-all.ts`, `npm test`, `npm run build`, and verify mobile + desktop in `/browser` before deploying to Vercel.
