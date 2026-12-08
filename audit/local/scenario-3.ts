import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import {
  LOCAL_URL,
  SCREENSHOT_DIR,
  type StepResult,
  apiJson,
  createTripViaUI,
  createUserContext,
  launchBrowser,
  summarizeTimings,
} from './helpers';

interface MemberDto {
  id: string;
  trip_id: string;
  name: string;
  role: 'admin' | 'member';
  joined_on: string;
  left_on: string | null;
  is_guest: boolean;
  covered_by: string | null;
}

interface ShareDto {
  id: string;
  expense_id: string;
  member_id: string;
  share_minor: number;
  is_override: boolean;
}

interface ExpenseDto {
  id: string;
  title: string;
  amount_minor: number;
  category: string;
  expense_date: string;
  paid_by: string;
  split_type: string;
  is_fixed: boolean;
  version: number;
  expense_shares: ShareDto[];
}

interface TripGetResponse {
  trip: {
    id: string;
    name: string;
    start_date: string;
    end_date: string;
    currency: string;
    join_code: string;
    status: string;
  };
  currentMember: MemberDto;
  members: MemberDto[];
  expenses: ExpenseDto[];
}

interface SummaryResponse {
  balances: Record<
    string,
    { memberId: string; paidMinor: number; consumedMinor: number; netMinor: number }
  >;
  rolledNets: Record<string, number>;
  expenseCount: number;
  totalCostMinor: number;
}

async function switchMobileTab(
  page: Page,
  label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary',
) {
  const navBtn = page
    .locator(`nav[aria-label="Mobile trip navigation"] button:has-text("${label}")`)
    .first();
  await navBtn.click();
  await page.waitForTimeout(200);
}

async function joinViaInvitePageUI(
  page: Page,
  inviteUrl: string,
  displayName: string,
): Promise<{ tripId: string; memberId: string }> {
  await page.goto(inviteUrl, { waitUntil: 'networkidle' });
  await page.fill('#invite-name', displayName);
  await page.click('button[type="submit"]:has-text("Join trip")');
  await page.waitForURL(/\/trip\/[0-9a-f-]+/i, { timeout: 20000 });
  const tripId = page.url().split('/trip/')[1].split('?')[0];
  const memberId = await page.evaluate((id) => {
    const raw = localStorage.getItem('tripsplit_sessions');
    if (raw) {
      const map = JSON.parse(raw);
      if (map[id]) return map[id] as string;
    }
    return '';
  }, tripId);
  return { tripId, memberId };
}

async function editMemberDatesViaUI(
  adminPage: Page,
  memberName: string,
  joinedOn: string,
  leftOn = '',
) {
  await switchMobileTab(adminPage, 'People');
  // Find the member card row and click its date button (e.g. "Dec 1–6" or "Dec 8–6")
  const memberRow = adminPage
    .locator('div.divide-y > div')
    .filter({ has: adminPage.locator(`span:text-is("${memberName}")`) })
    .first();
  await memberRow.locator('button[type="button"]').first().click();
  await adminPage.waitForSelector('#member-joined', { timeout: 10000 });
  await adminPage.fill('#member-joined', joinedOn);
  await adminPage.fill('#member-left', leftOn);
  await adminPage.click('button[type="submit"]:has-text("Save dates")');
  await adminPage.waitForSelector('#member-joined', { state: 'detached', timeout: 10000 });
  await adminPage.waitForTimeout(300);
}

async function addEqualExpenseViaUI(
  page: Page,
  opts: {
    title: string;
    amount: string;
    date: string;
    category: 'stay' | 'food' | 'transport' | 'activities' | 'shopping' | 'other';
    paidById: string;
    isFixed?: boolean;
    overrideNames?: string[];
    expectedIncludeNames?: string[];
  },
) {
  await switchMobileTab(page, 'Expenses');
  await page.click('button[aria-label="Add expense"]');
  await page.waitForSelector('#exp-title', { timeout: 10000 });
  await page.fill('#exp-title', opts.title);
  await page.fill('#exp-amount', opts.amount);
  await page.fill('#exp-date', opts.date);
  await page.waitForTimeout(100);

  // Category chip
  await page
    .locator(`form button:has-text("${opts.category}")`)
    .first()
    .click();

  await page.selectOption('#exp-paid-by', opts.paidById);

  if (opts.isFixed) {
    const fixedLabel = page.locator('label:has-text("This is a pre-booked fixed cost")');
    const cb = fixedLabel.locator('input[type="checkbox"]');
    if (!(await cb.isChecked())) {
      await cb.check();
    }
  }

  if (opts.overrideNames && opts.overrideNames.length > 0) {
    for (const name of opts.overrideNames) {
      const row = page
        .locator('form div.divide-y > div')
        .filter({ has: page.locator(`span.font-medium:text-is("${name}")`) })
        .first();
      const overrideCb = row.locator('label:has-text("Include anyway") input[type="checkbox"]');
      await overrideCb.check();
    }
  }

  if (opts.expectedIncludeNames) {
    for (const name of opts.expectedIncludeNames) {
      const row = page
        .locator('form div.divide-y > div')
        .filter({ has: page.locator(`span.font-medium:text-is("${name}")`) })
        .first();
      const participantCb = row.locator('input[type="checkbox"]').first();
      if (!(await participantCb.isChecked())) {
        await participantCb.check();
      }
    }
  }

  await page.click('button[type="submit"]:has-text("Save expense")');
  await page.waitForSelector('#exp-title', { state: 'detached', timeout: 15000 });
  await page.waitForTimeout(300);
}

function attachListeners(
  label: string,
  page: Page,
  consoleErrors: string[],
  pageErrors: string[],
  httpErrors: string[],
) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[${label}] console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`[${label}] pageerror: ${err.message}`);
  });
  page.on('response', async (res) => {
    if (res.status() >= 500) {
      let body = '';
      try {
        body = await res.text();
      } catch {
        // ignore
      }
      httpErrors.push(`[${label}] HTTP ${res.status()} ${res.url()} :: ${body}`);
    }
  });
}

async function run() {
  const ts = Date.now();
  const tripName = `LT-Latejoin-${ts}`;
  const results: StepResult[] = [];
  const timingsMs: number[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const httpErrors: string[] = [];

  const browser = await launchBrowser();
  const amanCtx = await createUserContext(browser, 390, 844);
  const riyaCtx = await createUserContext(browser, 390, 844);
  const karanCtx = await createUserContext(browser, 390, 844);
  const nehaCtx = await createUserContext(browser, 390, 844);

  attachListeners('Aman', amanCtx.page, consoleErrors, pageErrors, httpErrors);
  attachListeners('Riya', riyaCtx.page, consoleErrors, pageErrors, httpErrors);
  attachListeners('Karan', karanCtx.page, consoleErrors, pageErrors, httpErrors);
  attachListeners('Neha', nehaCtx.page, consoleErrors, pageErrors, httpErrors);

  let tripId = '';
  let amanId = '';
  let riyaId = '';
  let karanId = '';
  let nehaId = '';
  let inviteUrl = '';

  try {
    // =========================================================================
    // STEP 1: Create trip + Aman, Riya, Karan all joined 2026-12-01
    // =========================================================================
    let t0 = performance.now();
    const created = await createTripViaUI(amanCtx.page, {
      name: tripName,
      origin: 'Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      creatorName: 'Aman',
    });
    timingsMs.push(Math.round(performance.now() - t0));
    tripId = created.tripId;
    amanId = created.memberId;

    const initialTrip = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(initialTrip.ms);
    inviteUrl = `${LOCAL_URL}/join?code=${initialTrip.data.trip.join_code}`;

    t0 = performance.now();
    const [riyaJoin, karanJoin] = await Promise.all([
      joinViaInvitePageUI(riyaCtx.page, inviteUrl, 'Riya'),
      joinViaInvitePageUI(karanCtx.page, inviteUrl, 'Karan'),
    ]);
    timingsMs.push(Math.round(performance.now() - t0));
    riyaId = riyaJoin.memberId;
    karanId = karanJoin.memberId;

    // Reload Aman's page so People tab shows Riya & Karan immediately
    await amanCtx.page.reload({ waitUntil: 'networkidle' });

    // Join endpoint sets joined_on = today (2026-12-08); admin sets Riya & Karan joined_on = 2026-12-01 via People UI
    t0 = performance.now();
    await editMemberDatesViaUI(amanCtx.page, 'Riya', '2026-12-01');
    await editMemberDatesViaUI(amanCtx.page, 'Karan', '2026-12-01');
    timingsMs.push(Math.round(performance.now() - t0));

    const afterStep1 = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(afterStep1.ms);
    const members1 = afterStep1.data.members;
    const allJoinedDec1 =
      members1.length === 3 &&
      members1.every((m) => m.joined_on === '2026-12-01' && m.left_on === null);
    const step1Pass =
      afterStep1.status === 200 &&
      afterStep1.data.trip.name === tripName &&
      afterStep1.data.trip.currency === 'INR' &&
      afterStep1.data.trip.start_date === '2026-12-01' &&
      afterStep1.data.trip.end_date === '2026-12-06' &&
      allJoinedDec1;

    results.push({
      step: '1. Create LT-Latejoin trip (INR, Dec 1-6) with Aman, Riya, Karan (all joined 2026-12-01)',
      status: step1Pass ? 'PASS' : 'FAIL',
      proof: `tripId=${tripId}, code=${afterStep1.data.trip.join_code}, members=${members1
        .map((m) => `${m.name}:${m.joined_on}`)
        .join(', ')}`,
    });

    // =========================================================================
    // STEP 2 & 3: Fixture A + Neha joins mid-trip (2026-12-04) while Riya adds expenses
    // =========================================================================
    // Reload Riya & Karan pages so they see updated joined_on=2026-12-01
    await Promise.all([
      riyaCtx.page.reload({ waitUntil: 'networkidle' }),
      karanCtx.page.reload({ waitUntil: 'networkidle' }),
    ]);

    // 2a. Aman adds Hotel 9000 fixed cost (Day 1, paid by Aman, split Aman/Riya/Karan) via UI
    t0 = performance.now();
    await addEqualExpenseViaUI(amanCtx.page, {
      title: 'Jaipur hotel',
      amount: '9000',
      date: '2026-12-01',
      category: 'stay',
      paidById: amanId,
      isFixed: true,
      expectedIncludeNames: ['Aman', 'Riya', 'Karan'],
    });
    timingsMs.push(Math.round(performance.now() - t0));

    // 2b + 3a. Concurrently: Riya adds Day 2 Dinner 2400 via UI while Neha joins via invite UI
    t0 = performance.now();
    const [, nehaJoin] = await Promise.all([
      addEqualExpenseViaUI(riyaCtx.page, {
        title: 'Dinner at Chokhi Dhani',
        amount: '2400',
        date: '2026-12-02',
        category: 'food',
        paidById: riyaId,
        expectedIncludeNames: ['Aman', 'Riya', 'Karan'],
      }),
      joinViaInvitePageUI(nehaCtx.page, inviteUrl, 'Neha'),
    ]);
    timingsMs.push(Math.round(performance.now() - t0));
    nehaId = nehaJoin.memberId;

    // Aman sets Neha joined_on = 2026-12-04 via People UI
    await amanCtx.page.reload({ waitUntil: 'networkidle' });
    t0 = performance.now();
    await editMemberDatesViaUI(amanCtx.page, 'Neha', '2026-12-04');
    timingsMs.push(Math.round(performance.now() - t0));

    // Reload Karan's page so Karan sees Neha (joined 2026-12-04) and adds Day 4 Scooter 1200 (paid by Karan per canonical Fixture A, split Aman/Riya/Karan/Neha)
    await karanCtx.page.reload({ waitUntil: 'networkidle' });
    t0 = performance.now();
    await addEqualExpenseViaUI(karanCtx.page, {
      title: 'Scooter rental',
      amount: '1200',
      date: '2026-12-04',
      category: 'transport',
      paidById: karanId,
      expectedIncludeNames: ['Aman', 'Riya', 'Karan', 'Neha'],
    });
    timingsMs.push(Math.round(performance.now() - t0));

    // Check Fixture A nets BEFORE extra expenses
    const fixtureSummary = await apiJson<SummaryResponse>(
      `/api/trips/${tripId}/summary`,
      {},
      amanId,
    );
    timingsMs.push(fixtureSummary.ms);
    const b = fixtureSummary.data.balances;
    const netsMatch =
      b[amanId]?.netMinor === 490000 &&
      b[riyaId]?.netMinor === -170000 &&
      b[karanId]?.netMinor === -290000 &&
      b[nehaId]?.netMinor === -30000;

    // Also check UI Balances tab renders on Aman's page after fresh load
    await amanCtx.page.reload({ waitUntil: 'networkidle' });
    await switchMobileTab(amanCtx.page, 'Balances');
    await amanCtx.page.waitForTimeout(400);
    const balancesText = await amanCtx.page.locator('main').innerText();

    const fixtureTrip = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(fixtureTrip.ms);
    const hotelExp = fixtureTrip.data.expenses.find((e) => e.title === 'Jaipur hotel');
    const dinnerExp = fixtureTrip.data.expenses.find(
      (e) => e.title === 'Dinner at Chokhi Dhani',
    );
    const scooterExp = fixtureTrip.data.expenses.find((e) => e.title === 'Scooter rental');

    const nehaNotInDay1 =
      Boolean(hotelExp) &&
      hotelExp!.is_fixed === true &&
      !(hotelExp!.expense_shares ?? []).some((s) => s.member_id === nehaId);
    const nehaNotInDay2 =
      Boolean(dinnerExp) &&
      !(dinnerExp!.expense_shares ?? []).some((s) => s.member_id === nehaId);
    const nehaInDay4 =
      Boolean(scooterExp) &&
      (scooterExp!.expense_shares ?? []).some(
        (s) => s.member_id === nehaId && s.share_minor === 30000,
      );

    results.push({
      step: '2. Fixture A expenses added (Hotel 9000 fixed Day 1, Dinner 2400 Day 2, Scooter 1200 Day 4)',
      status:
        hotelExp?.amount_minor === 900000 &&
        hotelExp?.is_fixed === true &&
        dinnerExp?.amount_minor === 240000 &&
        scooterExp?.amount_minor === 120000 &&
        nehaInDay4
          ? 'PASS'
          : 'FAIL',
      proof: `hotel=${hotelExp?.amount_minor}(fixed=${hotelExp?.is_fixed},shares=${hotelExp?.expense_shares.length}), dinner=${dinnerExp?.amount_minor}(shares=${dinnerExp?.expense_shares.length}), scooter=${scooterExp?.amount_minor}(paid_by=Karan canonical Fixture A, shares=${scooterExp?.expense_shares.length})`,
    });

    // Now while Riya keeps adding extra expenses concurrently via API, test:
    // - Day 2 without override -> 400
    // - Day 2 with override as non-admin Riya -> 403
    // - Day 2 with admin override by Aman via UI -> 201 with is_override=true
    const [extra1, extra2, rejectNoOverride, rejectNonAdminOverride] = await Promise.all([
      apiJson<{ expense: ExpenseDto }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Riya chai Day 3',
            amount: '150',
            category: 'food',
            expense_date: '2026-12-03',
            paid_by: riyaId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, karanId],
            requestId: `extra1-${ts}`,
          }),
        },
        riyaId,
      ),
      apiJson<{ expense: ExpenseDto }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Riya snacks Day 4',
            amount: '400',
            category: 'food',
            expense_date: '2026-12-04',
            paid_by: riyaId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, karanId, nehaId],
            requestId: `extra2-${ts}`,
          }),
        },
        riyaId,
      ),
      apiJson<{ error?: string }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Invalid Day 2 with Neha',
            amount: '300',
            category: 'food',
            expense_date: '2026-12-02',
            paid_by: riyaId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, nehaId],
            override: false,
            requestId: `rej-no-ovr-${ts}`,
          }),
        },
        riyaId,
      ),
      apiJson<{ error?: string }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Riya non-admin override Day 2',
            amount: '300',
            category: 'food',
            expense_date: '2026-12-02',
            paid_by: riyaId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, nehaId],
            override: true,
            requestId: `rej-non-admin-${ts}`,
          }),
        },
        riyaId,
      ),
    ]);
    timingsMs.push(extra1.ms, extra2.ms, rejectNoOverride.ms, rejectNonAdminOverride.ms);

    // Admin override on Day 2 via UI
    await amanCtx.page.reload({ waitUntil: 'networkidle' });
    t0 = performance.now();
    await addEqualExpenseViaUI(amanCtx.page, {
      title: 'Day 2 admin override cab',
      amount: '400',
      date: '2026-12-02',
      category: 'transport',
      paidById: amanId,
      overrideNames: ['Neha'],
    });
    timingsMs.push(Math.round(performance.now() - t0));

    const afterStep3 = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(afterStep3.ms);
    const overrideExp = afterStep3.data.expenses.find(
      (e) => e.title === 'Day 2 admin override cab',
    );
    const nehaOverrideShare = overrideExp?.expense_shares.find(
      (s) => s.member_id === nehaId,
    );

    const step3Pass =
      nehaNotInDay1 &&
      nehaNotInDay2 &&
      rejectNoOverride.status === 400 &&
      rejectNonAdminOverride.status === 403 &&
      extra1.status === 201 &&
      extra2.status === 201 &&
      Boolean(nehaOverrideShare?.is_override) &&
      netsMatch;

    results.push({
      step: '3. Neha joins 2026-12-04 under Riya writes; Day 1/2 exclusion, 400 without override, admin override accepted, Fixture A nets match',
      status: step3Pass ? 'PASS' : 'FAIL',
      proof: `FixtureA nets Aman=${b[amanId]?.netMinor}, Riya=${b[riyaId]?.netMinor}, Karan=${b[karanId]?.netMinor}, Neha=${b[nehaId]?.netMinor} (UI has 4,900=${balancesText.includes('4,900')}); day1Excluded=${nehaNotInDay1}, day2Excluded=${nehaNotInDay2}, noOverrideStatus=${rejectNoOverride.status}, nonAdminOverrideStatus=${rejectNonAdminOverride.status}, adminOverrideCreated=${Boolean(nehaOverrideShare?.is_override)}`,
    });

    // =========================================================================
    // STEP 4: Concurrent race: Karan adds Day 5 expense while Aman marks Karan left on 2026-12-03
    // =========================================================================
    const [karanDay5Res, amanMarkLeftRes] = await Promise.all([
      apiJson<{ expense?: ExpenseDto; error?: string }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Karan Day 5 concurrent lunch',
            amount: '800',
            category: 'food',
            expense_date: '2026-12-05',
            paid_by: karanId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, karanId, nehaId],
            override: false,
            requestId: `race-day5-${ts}`,
          }),
        },
        karanId,
      ),
      apiJson<{ member?: MemberDto; error?: string }>(
        `/api/members/${karanId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            joined_on: '2026-12-01',
            left_on: '2026-12-03',
          }),
        },
        amanId,
      ),
    ]);
    timingsMs.push(karanDay5Res.ms, amanMarkLeftRes.ms);

    // Also verify post-exit enforcement sequentially
    const postExitAttempt = await apiJson<{ error?: string }>(
      `/api/trips/${tripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Post-exit Karan Day 5 attempt',
          amount: '500',
          category: 'food',
          expense_date: '2026-12-05',
          paid_by: amanId,
          split_type: 'equal',
          participant_ids: [amanId, riyaId, karanId, nehaId],
          override: false,
          requestId: `post-exit-${ts}`,
        }),
      },
      amanId,
    );
    timingsMs.push(postExitAttempt.ms);

    const [afterStep4Trip, afterStep4Summary] = await Promise.all([
      apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId),
      apiJson<SummaryResponse>(`/api/trips/${tripId}/summary`, {}, amanId),
    ]);
    timingsMs.push(afterStep4Trip.ms, afterStep4Summary.ms);

    const karanUpdated = afterStep4Trip.data.members.find((m) => m.id === karanId);
    const raceDay5Exp = afterStep4Trip.data.expenses.find(
      (e) => e.title === 'Karan Day 5 concurrent lunch',
    );
    const raceDay5IncludesKaranWithoutOverride = Boolean(
      raceDay5Exp?.expense_shares.some(
        (s) => s.member_id === karanId && !s.is_override,
      ),
    );
    const allAfterExitWithoutOverride = afterStep4Trip.data.expenses.filter(
      (e) =>
        e.expense_date > '2026-12-03' &&
        e.expense_shares.some((s) => s.member_id === karanId && !s.is_override),
    );
    const netSum4 = Object.values(afterStep4Summary.data.balances).reduce(
      (acc, v) => acc + v.netMinor,
      0,
    );

    const step4Pass =
      amanMarkLeftRes.status === 200 &&
      karanUpdated?.left_on === '2026-12-03' &&
      !raceDay5IncludesKaranWithoutOverride &&
      postExitAttempt.status === 400 &&
      afterStep4Summary.status === 200 &&
      netSum4 === 0;

    results.push({
      step: '4. Race: Karan adds Day 5 expense while Aman marks Karan left 2026-12-03 (Promise.all)',
      status: step4Pass ? 'PASS' : 'FAIL',
      proof: `raceDay5Status=${karanDay5Res.status}(${karanDay5Res.data.error ?? 'created'}), markLeftStatus=${amanMarkLeftRes.status}, karanLeftOn=${karanUpdated?.left_on}, raceDay5HasKaranNoOverride=${raceDay5IncludesKaranWithoutOverride}, allExpensesAfterDec3WithKaranNoOverride=[${allAfterExitWithoutOverride
        .map((e) => `${e.title}@${e.expense_date}`)
        .join(', ')}], postExitDay5Status=${postExitAttempt.status}, netSum=${netSum4}`,
    });

    // =========================================================================
    // STEP 5: Admin changes Neha's joined_on back and forth in People UI; warning + screenshot
    // =========================================================================
    await amanCtx.page.reload({ waitUntil: 'networkidle' });
    const beforeStep5Trip = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(beforeStep5Trip.ms);
    const snapshotBefore = JSON.stringify(
      beforeStep5Trip.data.expenses.map((e) => ({
        id: e.id,
        amount_minor: e.amount_minor,
        expense_date: e.expense_date,
        paid_by: e.paid_by,
        shares: [...e.expense_shares]
          .sort((a, b) => a.member_id.localeCompare(b.member_id))
          .map((s) => ({ m: s.member_id, s: s.share_minor, o: s.is_override })),
      })),
    );

    await switchMobileTab(amanCtx.page, 'People');
    const nehaRow = amanCtx.page
      .locator('div.divide-y > div')
      .filter({ has: amanCtx.page.locator('span:text-is("Neha")') })
      .first();
    await nehaRow.locator('button[type="button"]').first().click();
    await amanCtx.page.waitForSelector('#member-joined', { timeout: 10000 });

    // Move Neha joined_on forward to 2026-12-05 (outside Day 4 Scooter & Day 2 override)
    await amanCtx.page.fill('#member-joined', '2026-12-05');
    await amanCtx.page.waitForTimeout(200);

    const warningLocator = amanCtx.page.locator('form p', {
      hasText: /existing expenses? includes? Neha outside these dates/i,
    });
    const warningVisible = await warningLocator.isVisible();
    const warningText = warningVisible ? await warningLocator.innerText() : '';

    const warningScreenshotPath = path.join(SCREENSHOT_DIR, 's3-date-warning.png');
    await amanCtx.page.screenshot({ path: warningScreenshotPath, fullPage: true });

    await amanCtx.page.click('button[type="submit"]:has-text("Save dates")');
    await amanCtx.page.waitForSelector('#member-joined', {
      state: 'detached',
      timeout: 10000,
    });
    await amanCtx.page.waitForTimeout(250);

    const midStep5Trip = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(midStep5Trip.ms);
    const snapshotMid = JSON.stringify(
      midStep5Trip.data.expenses.map((e) => ({
        id: e.id,
        amount_minor: e.amount_minor,
        expense_date: e.expense_date,
        paid_by: e.paid_by,
        shares: [...e.expense_shares]
          .sort((a, b) => a.member_id.localeCompare(b.member_id))
          .map((s) => ({ m: s.member_id, s: s.share_minor, o: s.is_override })),
      })),
    );

    // Move Neha joined_on back to 2026-12-04 via UI
    await editMemberDatesViaUI(amanCtx.page, 'Neha', '2026-12-04');

    const afterStep5Trip = await apiJson<TripGetResponse>(`/api/trips/${tripId}`, {}, amanId);
    timingsMs.push(afterStep5Trip.ms);
    const snapshotAfter = JSON.stringify(
      afterStep5Trip.data.expenses.map((e) => ({
        id: e.id,
        amount_minor: e.amount_minor,
        expense_date: e.expense_date,
        paid_by: e.paid_by,
        shares: [...e.expense_shares]
          .sort((a, b) => a.member_id.localeCompare(b.member_id))
          .map((s) => ({ m: s.member_id, s: s.share_minor, o: s.is_override })),
      })),
    );

    const nehaAfterStep5 = afterStep5Trip.data.members.find((m) => m.id === nehaId);
    const step5Pass =
      warningVisible &&
      snapshotBefore === snapshotMid &&
      snapshotBefore === snapshotAfter &&
      nehaAfterStep5?.joined_on === '2026-12-04' &&
      fs.existsSync(warningScreenshotPath);

    results.push({
      step: '5. Admin changes Neha joined_on back and forth in People UI; warning shown & expenses unchanged',
      status: step5Pass ? 'PASS' : 'FAIL',
      proof: `warningVisible=${warningVisible}, warningText="${warningText}", expensesUnchangedMid=${snapshotBefore === snapshotMid}, expensesUnchangedAfter=${snapshotBefore === snapshotAfter}, screenshot=${warningScreenshotPath}`,
    });

    // =========================================================================
    // STEP 6: Rounding under load: 5 people split 100.00 & 3 people split 10.00 concurrently
    // =========================================================================
    // Add 2 guests on 2026-12-04 so 5 eligible members exist on 2026-12-04 (Aman, Riya, Neha, Guest1, Guest2)
    const [g1Res, g2Res] = await Promise.all([
      apiJson<{ member: MemberDto }>(
        `/api/trips/${tripId}/guests`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: 'Guest1',
            covered_by: amanId,
            joined_on: '2026-12-04',
          }),
        },
        amanId,
      ),
      apiJson<{ member: MemberDto }>(
        `/api/trips/${tripId}/guests`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: 'Guest2',
            covered_by: riyaId,
            joined_on: '2026-12-04',
          }),
        },
        riyaId,
      ),
    ]);
    timingsMs.push(g1Res.ms, g2Res.ms);
    const fiveIds = [amanId, riyaId, nehaId, g1Res.data.member.id, g2Res.data.member.id];
    const threeIds = [amanId, riyaId, nehaId];

    // Fire 10 concurrent requests (5x 100.00 split 5-ways, 5x 10.00 split 3-ways)
    const fiveWayCalls = Array.from({ length: 5 }, (_, i) =>
      apiJson<{ expense: ExpenseDto }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: `Load 100 split-5 #${i + 1}`,
            amount: '100.00',
            category: 'other',
            expense_date: '2026-12-04',
            paid_by: amanId,
            split_type: 'equal',
            participant_ids: fiveIds,
            requestId: `load-100-${i}-${ts}`,
          }),
        },
        amanId,
      ),
    );
    const threeWayCalls = Array.from({ length: 5 }, (_, i) =>
      apiJson<{ expense: ExpenseDto }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: `Load 10 split-3 #${i + 1}`,
            amount: '10.00',
            category: 'other',
            expense_date: '2026-12-04',
            paid_by: riyaId,
            split_type: 'equal',
            participant_ids: threeIds,
            requestId: `load-10-${i}-${ts}`,
          }),
        },
        riyaId,
      ),
    );

    const loadResponses = await Promise.all([...fiveWayCalls, ...threeWayCalls]);
    for (const r of loadResponses) timingsMs.push(r.ms);

    const fiveResults = loadResponses.slice(0, 5);
    const threeResults = loadResponses.slice(5);

    const fiveAllOk = fiveResults.every((r) => {
      if (r.status !== 201 || !r.data.expense) return false;
      const sum = r.data.expense.expense_shares.reduce(
        (acc, s) => acc + Number(s.share_minor),
        0,
      );
      return r.data.expense.expense_shares.length === 5 && sum === 10000;
    });

    const threeAllOk = threeResults.every((r) => {
      if (r.status !== 201 || !r.data.expense) return false;
      const sum = r.data.expense.expense_shares.reduce(
        (acc, s) => acc + Number(s.share_minor),
        0,
      );
      return r.data.expense.expense_shares.length === 3 && sum === 1000;
    });

    const finalSummary = await apiJson<SummaryResponse>(
      `/api/trips/${tripId}/summary`,
      {},
      amanId,
    );
    timingsMs.push(finalSummary.ms);
    const finalRolledSum = Object.values(finalSummary.data.rolledNets ?? {}).reduce(
      (a, b) => a + b,
      0,
    );

    const sample5Shares = fiveResults[0]?.data.expense?.expense_shares.map((s) => s.share_minor);
    const sample3Shares = threeResults[0]?.data.expense?.expense_shares.map((s) => s.share_minor);

    results.push({
      step: '6. Rounding under load: 5-way 100.00 & 3-way 10.00 concurrently via API',
      status:
        fiveAllOk && threeAllOk && finalSummary.status === 200 && finalRolledSum === 0
          ? 'PASS'
          : 'FAIL',
      proof: `fiveAllOk=${fiveAllOk} (sampleShares=${JSON.stringify(sample5Shares)}, sum=10000), threeAllOk=${threeAllOk} (sampleShares=${JSON.stringify(sample3Shares)}, sum=1000), finalRolledSum=${finalRolledSum}`,
    });
  } finally {
    await Promise.all([
      amanCtx.context.close(),
      riyaCtx.context.close(),
      karanCtx.context.close(),
      nehaCtx.context.close(),
    ]);
    await browser.close();
  }

  const timingSummary = summarizeTimings(timingsMs);
  console.log('\n=== SCENARIO 3 RESULTS ===');
  console.log(JSON.stringify({ results, timingSummary, consoleErrors, pageErrors, httpErrors }, null, 2));

  const failed = results.filter((r) => r.status === 'FAIL');
  if (failed.length > 0 || consoleErrors.length > 0 || pageErrors.length > 0 || httpErrors.length > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error('Fatal error in scenario-3:', err);
  process.exit(1);
});
