import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext, Page } from 'playwright';
import {
  apiJson,
  createTripViaUI,
  createUserContext,
  launchBrowser,
  LOCAL_URL,
  SCREENSHOT_DIR,
  summarizeTimings,
  type StepResult,
} from './helpers';

async function joinViaInvitePage(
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

interface MemberRow {
  id: string;
  trip_id: string;
  name: string;
  role: 'admin' | 'member';
  is_guest: boolean;
  covered_by: string | null;
  joined_on: string;
  left_on: string | null;
}

interface ExpenseShareRow {
  id: string;
  expense_id: string;
  member_id: string;
  share_minor: number;
  is_override: boolean;
}

interface ExpenseFlagRow {
  id: string;
  expense_id: string;
  member_id: string;
  note: string | null;
  status: 'open' | 'resolved';
}

interface ExpenseRow {
  id: string;
  trip_id: string;
  title: string;
  amount_minor: number;
  category: string;
  expense_date: string;
  paid_by: string;
  split_type: string;
  is_fixed: boolean;
  version: number;
  expense_shares?: ExpenseShareRow[];
  expense_flags?: ExpenseFlagRow[];
}

interface StopRow {
  id: string;
  name: string;
  position: number;
  version: number;
}

interface TripRow {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  currency: string;
  join_code: string;
  status: 'open' | 'closed';
}

interface TripPayload {
  trip: TripRow;
  currentMember: MemberRow;
  members: MemberRow[];
  stops: StopRow[];
  expenses: ExpenseRow[];
}

interface PaymentRow {
  id: string;
  trip_id: string;
  from_member_id: string;
  to_member_id: string;
  amount_minor: number;
  kind: 'settlement' | 'advance';
  status: 'pending' | 'confirmed' | 'rejected';
  note: string | null;
}

interface SummaryPayload {
  trip: TripRow;
  totalCostMinor: number;
  expenseCount: number;
  perDayAverageMinor: number;
  daySubtotalsMinor: Record<string, number>;
  balances: Record<
    string,
    { memberId: string; paidMinor: number; consumedMinor: number; netMinor: number }
  >;
  rolledNets: Record<string, number>;
  payments: PaymentRow[];
  settlements: Array<{ from: string; to: string; amountMinor: number }>;
  categoryBreakdownMinor: Record<string, number>;
  dayWiseTrend: Array<{ date: string; totalMinor: number }>;
}

interface ErrorLog {
  consoleErrors: string[];
  pageErrors: string[];
  http5xx: string[];
  unexpectedHttp4xx: string[];
}

async function goToTab(
  page: Page,
  label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary',
) {
  const btn = page.locator(`nav button:visible`, { hasText: label }).first();
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  await btn.click();
  await page.waitForTimeout(150);
}

function attachListeners(
  page: Page,
  userLabel: string,
  logs: ErrorLog,
  allow4xxRef: { allow: boolean },
) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Browser logs "Failed to load resource: net::ERR_INTERNET_DISCONNECTED" or 409 during intentional tests
      if (!allow4xxRef.allow) {
        logs.consoleErrors.push(`[${userLabel}] ${txt}`);
      }
    }
  });
  page.on('pageerror', (err) => {
    logs.pageErrors.push(`[${userLabel}] ${err.message}`);
  });
  page.on('response', async (res) => {
    const status = res.status();
    if (status >= 500) {
      let bodySnippet = '';
      try {
        bodySnippet = (await res.text()).slice(0, 200);
      } catch {
        // ignore
      }
      logs.http5xx.push(
        `[${userLabel}] ${status} ${res.request().method()} ${res.url()} :: ${bodySnippet}`,
      );
    } else if (status >= 400 && !allow4xxRef.allow) {
      logs.unexpectedHttp4xx.push(
        `[${userLabel}] ${status} ${res.request().method()} ${res.url()}`,
      );
    }
  });
}

async function addExpenseViaUI(
  page: Page,
  opts: { title: string; amount: string; date?: string; category?: string },
): Promise<{ ms: number; wipedBySwr: boolean }> {
  await goToTab(page, 'Expenses');
  await page.locator('button[aria-label="Add expense"]').click();
  const fillForm = async () => {
    await page.fill('#exp-title', opts.title);
    await page.fill('#exp-amount', opts.amount);
    if (opts.date) {
      await page.fill('#exp-date', opts.date);
    }
    if (opts.category) {
      await page
        .locator('form button', { hasText: new RegExp(`^${opts.category}$`, 'i') })
        .first()
        .click();
    }
  };
  await fillForm();
  let wipedBySwr = false;
  const t0 = performance.now();
  await page.locator('form button[type="submit"]', { hasText: 'Save expense' }).click();
  try {
    await page.locator('#exp-title').waitFor({ state: 'hidden', timeout: 8000 });
  } catch {
    const curVal = await page.inputValue('#exp-title').catch(() => '');
    if (curVal === '') {
      wipedBySwr = true;
      await fillForm();
      await page.locator('form button[type="submit"]', { hasText: 'Save expense' }).click();
    }
    await page.locator('#exp-title').waitFor({ state: 'hidden', timeout: 30000 });
  }
  return { ms: Math.round(performance.now() - t0), wipedBySwr };
}

function isoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function main() {
  const ts = Date.now();
  const tripName = `LT-Closing-${ts}`;
  const day0 = isoDateOffset(0);
  const day1 = isoDateOffset(1);
  const day2 = isoDateOffset(2);
  const day3 = isoDateOffset(3);
  const day4 = isoDateOffset(4);
  const results: StepResult[] = [];
  const apiTimingsMs: number[] = [];
  const slow3gTimings: Record<string, number> = {};
  const errorLogs: ErrorLog = {
    consoleErrors: [],
    pageErrors: [],
    http5xx: [],
    unexpectedHttp4xx: [],
  };
  const allow4xxRef = { allow: false };

  const browser = await launchBrowser();
  const contexts: BrowserContext[] = [];

  try {
    // -------------------------------------------------------------------------
    // SETUP: 4 contexts (Aman desktop 1280x800, Riya/Karan/Neha mobile 390x844)
    // -------------------------------------------------------------------------
    const aman = await createUserContext(browser, 1280, 800);
    contexts.push(aman.context);
    await aman.context.grantPermissions(['clipboard-read', 'clipboard-write']);
    attachListeners(aman.page, 'Aman', errorLogs, allow4xxRef);

    const amanSession = await createTripViaUI(aman.page, {
      name: tripName,
      origin: 'Delhi',
      destination: 'Jaipur',
      startDate: day0,
      endDate: day4,
      creatorName: 'Aman',
    });
    const tripId = amanSession.tripId;

    const tripInitRes = await apiJson<TripPayload>(
      `/api/trips/${tripId}`,
      {},
      amanSession.memberId,
    );
    apiTimingsMs.push(tripInitRes.ms);
    const joinCode = tripInitRes.data.trip.join_code;
    const inviteUrl = `${LOCAL_URL}/join?code=${joinCode}`;

    const riya = await createUserContext(browser, 390, 844);
    const karan = await createUserContext(browser, 390, 844);
    const neha = await createUserContext(browser, 390, 844);
    contexts.push(riya.context, karan.context, neha.context);

    attachListeners(riya.page, 'Riya', errorLogs, allow4xxRef);
    attachListeners(karan.page, 'Karan', errorLogs, allow4xxRef);
    attachListeners(neha.page, 'Neha', errorLogs, allow4xxRef);

    const [riyaSession, karanSession, nehaSession] = await Promise.all([
      joinViaInvitePage(riya.page, inviteUrl, 'Riya'),
      joinViaInvitePage(karan.page, inviteUrl, 'Karan'),
      joinViaInvitePage(neha.page, inviteUrl, 'Neha'),
    ]);

    const memberIds = [
      amanSession.memberId,
      riyaSession.memberId,
      karanSession.memberId,
      nehaSession.memberId,
    ];

    // Add 10 expenses (1 via UI + 9 via API across categories & dates)
    await addExpenseViaUI(aman.page, {
      title: 'Jaipur Heritage Stay',
      amount: '4000',
      date: day0,
      category: 'stay',
    });

    const seedSpecs = [
      { title: 'Highway Breakfast', amount: '640', cat: 'food', date: day0, by: riyaSession.memberId },
      { title: 'Fuel Tank', amount: '2200', cat: 'transport', date: day0, by: karanSession.memberId },
      { title: 'Amber Fort Tickets', amount: '1200', cat: 'activities', date: day1, by: nehaSession.memberId },
      { title: 'Dal Baati Dinner', amount: '1600', cat: 'food', date: day1, by: amanSession.memberId },
      { title: 'Block Print Shop', amount: '1000', cat: 'shopping', date: day2, by: riyaSession.memberId },
      { title: 'Cab to Nahargarh', amount: '800', cat: 'transport', date: day2, by: karanSession.memberId },
      { title: 'Rooftop Chai', amount: '480', cat: 'food', date: day3, by: nehaSession.memberId },
      { title: 'Toll & Parking', amount: '360', cat: 'other', date: day3, by: amanSession.memberId },
      { title: 'Bapu Bazaar Crafts', amount: '1400', cat: 'shopping', date: day4, by: riyaSession.memberId },
    ];

    for (let i = 0; i < seedSpecs.length; i++) {
      const sp = seedSpecs[i];
      const res = await apiJson<{ expense: ExpenseRow }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: sp.title,
            amount: sp.amount,
            category: sp.cat,
            expense_date: sp.date,
            paid_by: sp.by,
            split_type: 'equal',
            participant_ids: memberIds,
            requestId: `seed-${ts}-${i}`,
          }),
        },
        sp.by,
      );
      apiTimingsMs.push(res.ms);
      if (res.status !== 201) {
        throw new Error(`Seed expense ${sp.title} failed with ${res.status}`);
      }
    }

    // -------------------------------------------------------------------------
    // STEP 1: Concurrent submissions while Aman closes the trip
    // -------------------------------------------------------------------------
    allow4xxRef.allow = true;

    // Neha opens Add expense modal BEFORE close and leaves it open with typed values
    await goToTab(neha.page, 'Expenses');
    await neha.page.locator('button[aria-label="Add expense"]').click();
    await neha.page.fill('#exp-title', 'Neha After Close');
    await neha.page.fill('#exp-amount', '450');

    // Aman switches to Summary tab and opens Close trip confirmation sheet
    await goToTab(aman.page, 'Summary');
    await aman.page.locator('button', { hasText: 'Close trip' }).first().click();
    await aman.page.locator('text=Close this trip?').waitFor({ state: 'visible', timeout: 10000 });

    const raceSubmissions: Array<{
      who: string;
      title: string;
      amountMinor: number;
      status: number;
      error?: string;
      expenseId?: string;
    }> = [];

    const submitLoop = async (who: string, memberId: string) => {
      for (let k = 0; k < 6; k++) {
        const title = `${who} Race #${k + 1}`;
        const res = await apiJson<{ expense?: ExpenseRow; error?: string }>(
          `/api/trips/${tripId}/expenses`,
          {
            method: 'POST',
            body: JSON.stringify({
              title,
              amount: '200',
              category: 'food',
              expense_date: day2,
              paid_by: memberId,
              split_type: 'equal',
              participant_ids: memberIds,
              requestId: `race-${ts}-${who}-${k}`,
            }),
          },
          memberId,
        );
        apiTimingsMs.push(res.ms);
        raceSubmissions.push({
          who,
          title,
          amountMinor: 20000,
          status: res.status,
          error: res.data?.error,
          expenseId: res.data?.expense?.id,
        });
        await new Promise((r) => setTimeout(r, 35));
      }
    };

    const closePromise = (async () => {
      await new Promise((r) => setTimeout(r, 90));
      // Click the confirm button inside ConfirmSheet (second "Close trip" button)
      const confirmBtn = aman.page.locator('button', { hasText: 'Close trip' }).last();
      const closeRespPromise = aman.page.waitForResponse(
        (r) => r.url().includes(`/api/trips/${tripId}/close`) && r.request().method() === 'POST',
      );
      await confirmBtn.click();
      const closeResp = await closeRespPromise;
      await aman.page.locator('header').getByText('Closed', { exact: true }).waitFor({
        state: 'visible',
        timeout: 10000,
      });
      return closeResp.status();
    })();

    const [, , closeStatus] = await Promise.all([
      submitLoop('Riya', riyaSession.memberId),
      submitLoop('Karan', karanSession.memberId),
      closePromise,
    ]);

    // Now Neha submits her modal AFTER trip is closed
    const preSubmitTitle = await neha.page.inputValue('#exp-title').catch(() => 'MODAL_CLOSED');
    const preSubmitAmt = await neha.page.inputValue('#exp-amount').catch(() => 'MODAL_CLOSED');
    const wasWipedDuringClose = preSubmitTitle !== 'Neha After Close' || preSubmitAmt !== '450';
    if (preSubmitTitle === '') {
      await neha.page.fill('#exp-title', 'Neha After Close');
      await neha.page.fill('#exp-amount', '450');
    }
    const nehaPostPromise = neha.page.waitForResponse(
      (r) => r.url().includes(`/api/trips/${tripId}/expenses`) && r.request().method() === 'POST',
    );
    await neha.page.locator('form button[type="submit"]', { hasText: 'Save expense' }).click();
    const nehaPostResp = await nehaPostPromise;
    const nehaPostStatus = nehaPostResp.status();
    let nehaPostBody: { error?: string } = {};
    try {
      nehaPostBody = (await nehaPostResp.json()) as { error?: string };
    } catch {
      // ignore
    }

    // Read UI error banner inside Neha's modal
    const nehaErrorBanner = neha.page.locator('form p[class*="negative"]').first();
    await nehaErrorBanner.waitFor({ state: 'visible', timeout: 5000 });
    const nehaUiErrorText = (await nehaErrorBanner.textContent())?.trim() ?? '';
    // Close Neha's modal so she's clean for later steps
    await neha.page.locator('form button', { hasText: 'Cancel' }).click();

    // Verify DB consistency after close race
    const afterRaceTrip = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanSession.memberId);
    const afterRaceSummary = await apiJson<SummaryPayload>(
      `/api/trips/${tripId}/summary`,
      {},
      amanSession.memberId,
    );
    apiTimingsMs.push(afterRaceTrip.ms, afterRaceSummary.ms);

    const expensesList = afterRaceTrip.data.expenses;
    const halfSaved = expensesList.filter((exp) => {
      const shares = exp.expense_shares ?? [];
      const sum = shares.reduce((acc, s) => acc + Number(s.share_minor), 0);
      return shares.length === 0 || sum !== Number(exp.amount_minor);
    });

    const created201 = raceSubmissions.filter((s) => s.status === 201);
    const rejected409 = raceSubmissions.filter((s) => s.status === 409);
    const otherStatus = raceSubmissions.filter((s) => s.status !== 201 && s.status !== 409);

    const dbIds = new Set(expensesList.map((e) => e.id));
    const all201Present = created201.every((s) => s.expenseId && dbIds.has(s.expenseId));
    const exactSumMinor = expensesList.reduce((acc, e) => acc + Number(e.amount_minor), 0);
    const countedMatches =
      afterRaceSummary.data.expenseCount === expensesList.length &&
      afterRaceSummary.data.totalCostMinor === exactSumMinor &&
      expensesList.length === 10 + created201.length;

    const uiExplainsClosed = /closed|reopen/i.test(nehaUiErrorText);

    results.push({
      step: '1. Close trip during concurrent submissions',
      status:
        closeStatus === 200 &&
        halfSaved.length === 0 &&
        all201Present &&
        countedMatches &&
        otherStatus.length === 0 &&
        rejected409.length > 0 &&
        nehaPostStatus === 409 &&
        uiExplainsClosed
          ? 'PASS'
          : 'FAIL',
      proof:
        `closeStatus=${closeStatus}, initial=10, race201=${created201.length}, race409=${rejected409.length}, otherStatus=${otherStatus.length}, ` +
        `halfSaved=${halfSaved.length}, all201Present=${all201Present}, summaryCount=${afterRaceSummary.data.expenseCount}/${expensesList.length}, ` +
        `sumMinor=${exactSumMinor}, nehaPostStatus=${nehaPostStatus} (server: "${nehaPostBody.error ?? ''}"), ` +
        `nehaUIError="${nehaUiErrorText}" (explainsClosed=${uiExplainsClosed}, wasWipedDuringClose=${wasWipedDuringClose}: title="${preSubmitTitle}", amt="${preSubmitAmt}")`,
    });

    // -------------------------------------------------------------------------
    // STEP 2: Closed trip protections + payments/queries + race + settle all
    // -------------------------------------------------------------------------
    const targetExp = expensesList[0];
    const targetStop = afterRaceTrip.data.stops[0];

    const [
      closedExpPost,
      closedExpPatch,
      closedExpDel,
      closedStopPost,
      closedStopPatch,
      closedTripPatch,
    ] = await Promise.all([
      apiJson<{ error?: string }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Blocked After Close',
            amount: '100',
            category: 'other',
            expense_date: day2,
            paid_by: amanSession.memberId,
            split_type: 'equal',
            participant_ids: memberIds,
          }),
        },
        amanSession.memberId,
      ),
      apiJson<{ error?: string }>(
        `/api/expenses/${targetExp.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: 'Blocked Edit',
            amount: '4000',
            category: targetExp.category,
            expense_date: targetExp.expense_date,
            paid_by: targetExp.paid_by,
            split_type: 'equal',
            participant_ids: memberIds,
            version: targetExp.version,
          }),
        },
        amanSession.memberId,
      ),
      apiJson<{ error?: string }>(
        `/api/expenses/${targetExp.id}`,
        { method: 'DELETE' },
        amanSession.memberId,
      ),
      apiJson<{ error?: string }>(
        `/api/trips/${tripId}/stops`,
        {
          method: 'POST',
          body: JSON.stringify({ afterStopId: targetStop.id, name: 'Blocked Stop' }),
        },
        amanSession.memberId,
      ),
      apiJson<{ error?: string }>(
        `/api/stops/${targetStop.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ version: targetStop.version, name: 'Blocked Rename' }),
        },
        amanSession.memberId,
      ),
      apiJson<{ error?: string }>(
        `/api/trips/${tripId}`,
        { method: 'PATCH', body: JSON.stringify({ name: 'Blocked Trip Rename' }) },
        amanSession.memberId,
      ),
    ]);

    apiTimingsMs.push(
      closedExpPost.ms,
      closedExpPatch.ms,
      closedExpDel.ms,
      closedStopPost.ms,
      closedStopPatch.ms,
      closedTripPatch.ms,
    );

    const mutationsRejected409 =
      closedExpPost.status === 409 &&
      closedExpPatch.status === 409 &&
      closedExpDel.status === 409 &&
      closedStopPost.status === 409 &&
      closedStopPatch.status === 409 &&
      closedTripPatch.status === 409;

    // Queries on closed trip via Riya's UI (flag an expense paid by Aman)
    await riya.page.reload({ waitUntil: 'networkidle' });
    await goToTab(riya.page, 'Expenses');
    const amanExpBtn = riya.page.locator('button', { hasText: 'Jaipur Heritage Stay' }).first();
    await amanExpBtn.click();
    await riya.page.locator('button', { hasText: /^Query$/ }).click();
    await riya.page.fill('#expense-query-note', 'Check hotel GST invoice');
    const flagRespPromise = riya.page.waitForResponse(
      (r) => r.url().includes('/flag') && r.request().method() === 'POST',
    );
    await riya.page.locator('button', { hasText: 'Submit query' }).click();
    const flagResp = await flagRespPromise;
    const queryStatusWhileClosed = flagResp.status();
    await riya.page.locator('text=Query posted.').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});

    // Payments while trip is CLOSED (test both UI button presence and API POST)
    await goToTab(aman.page, 'Balances');
    const advanceBtnVisibleClosed = await aman.page
      .locator('button', { hasText: 'Record advance or refund' })
      .isVisible()
      .catch(() => false);
    const closedPayPost = await apiJson<{ payment?: PaymentRow; error?: string }>(
      `/api/trips/${tripId}/payments`,
      {
        method: 'POST',
        body: JSON.stringify({
          from_member_id: karanSession.memberId,
          to_member_id: riyaSession.memberId,
          amount: '100',
          kind: 'advance',
          requestId: `closed-pay-${ts}`,
        }),
      },
      karanSession.memberId,
    );
    apiTimingsMs.push(closedPayPost.ms);

    // Reopen briefly ONLY to run the confirm vs reject race and settlement plan clearing
    // (because closed-trip payments returned 409)
    let raceFinalStatus = 'N/A';
    let raceNetsSum = -1;
    let deleteStatus = -1;
    let planSettledCount = 0;
    let remainingSettlements = -1;
    let maxAbsNetAfterSettle = -1;
    let uiAllSettledVisible = false;

    const needsTempReopen = closedPayPost.status !== 201;
    if (needsTempReopen) {
      await apiJson(`/api/trips/${tripId}/reopen`, { method: 'POST' }, amanSession.memberId);
    }

    // Create pending payment from Karan -> Riya
    const pendingPay = await apiJson<{ payment?: PaymentRow; error?: string }>(
      `/api/trips/${tripId}/payments`,
      {
        method: 'POST',
        body: JSON.stringify({
          from_member_id: karanSession.memberId,
          to_member_id: riyaSession.memberId,
          amount: '100',
          kind: 'advance',
          requestId: `race-pay-${ts}`,
        }),
      },
      karanSession.memberId,
    );

    if (pendingPay.status === 201 && pendingPay.data.payment) {
      const payId = pendingPay.data.payment.id;
      // Two people at same moment: Riya (receiver) confirms, Aman (admin) rejects, plus check DELETE
      const [confirmRes, rejectRes, delRes] = await Promise.all([
        apiJson<{ payment?: PaymentRow; error?: string }>(
          `/api/payments/${payId}`,
          { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) },
          riyaSession.memberId,
        ),
        apiJson<{ payment?: PaymentRow; error?: string }>(
          `/api/payments/${payId}`,
          { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) },
          amanSession.memberId,
        ),
        apiJson<{ error?: string }>(`/api/payments/${payId}`, { method: 'DELETE' }, amanSession.memberId),
      ]);
      deleteStatus = delRes.status;
      apiTimingsMs.push(confirmRes.ms, rejectRes.ms, delRes.ms);

      const payListRes = await apiJson<{ payments: PaymentRow[] }>(
        `/api/trips/${tripId}/payments`,
        {},
        amanSession.memberId,
      );
      const finalPay = payListRes.data.payments?.find((p) => p.id === payId);
      raceFinalStatus = finalPay?.status ?? 'missing';

      const afterRacePaySummary = await apiJson<SummaryPayload>(
        `/api/trips/${tripId}/summary`,
        {},
        amanSession.memberId,
      );
      raceNetsSum = Object.values(afterRacePaySummary.data.rolledNets ?? {}).reduce(
        (a, b) => a + b,
        0,
      );

      // Confirm payments for the whole settlement plan
      const plan = afterRacePaySummary.data.settlements ?? [];
      planSettledCount = plan.length;
      for (let i = 0; i < plan.length; i++) {
        const s = plan[i];
        const setRes = await apiJson<{ payment?: PaymentRow; error?: string }>(
          `/api/trips/${tripId}/payments`,
          {
            method: 'POST',
            body: JSON.stringify({
              from_member_id: s.from,
              to_member_id: s.to,
              amount_minor: s.amountMinor,
              kind: 'settlement',
              auto_confirm: true,
              requestId: `settle-${ts}-${i}`,
            }),
          },
          amanSession.memberId,
        );
        apiTimingsMs.push(setRes.ms);
        if (setRes.status !== 201) {
          throw new Error(`Settlement payment failed: ${setRes.status} ${setRes.data?.error}`);
        }
      }

      const settledSummary = await apiJson<SummaryPayload>(
        `/api/trips/${tripId}/summary`,
        {},
        amanSession.memberId,
      );
      remainingSettlements = settledSummary.data.settlements.length;
      maxAbsNetAfterSettle = Math.max(
        0,
        ...Object.values(settledSummary.data.balances).map((b) => Math.abs(b.netMinor)),
      );

      await aman.page.reload({ waitUntil: 'networkidle' });
      await goToTab(aman.page, 'Balances');
      uiAllSettledVisible = await aman.page
        .locator('text=All settled.')
        .isVisible({ timeout: 5000 })
        .catch(() => false);
    }

    if (needsTempReopen) {
      await apiJson(`/api/trips/${tripId}/close`, { method: 'POST' }, amanSession.memberId);
      await aman.page.reload({ waitUntil: 'networkidle' });
    }

    results.push({
      step: '2. Closed protections, queries, payments, settle plan',
      status:
        mutationsRejected409 &&
        queryStatusWhileClosed === 201 &&
        closedPayPost.status === 201 &&
        advanceBtnVisibleClosed &&
        remainingSettlements === 0 &&
        maxAbsNetAfterSettle === 0
          ? 'PASS'
          : 'FAIL',
      proof:
        `409s=[expPost:${closedExpPost.status}, expPatch:${closedExpPatch.status}, expDel:${closedExpDel.status}, ` +
        `stopPost:${closedStopPost.status}, stopPatch:${closedStopPatch.status}, tripPatch:${closedTripPatch.status}], ` +
        `closedQueryStatus=${queryStatusWhileClosed}, closedPaymentPostStatus=${closedPayPost.status} ("${closedPayPost.data?.error ?? ''}"), ` +
        `advanceBtnVisibleWhileClosed=${advanceBtnVisibleClosed}, deletePaymentStatus=${deleteStatus}, ` +
        `raceConfirmVsRejectFinalStatus=${raceFinalStatus} (netsSum=${raceNetsSum}), ` +
        `settledPlanTransfers=${planSettledCount}, remainingSettlements=${remainingSettlements}, maxAbsNet=${maxAbsNetAfterSettle}, uiAllSettled=${uiAllSettledVisible}`,
    });

    allow4xxRef.allow = false;

    // -------------------------------------------------------------------------
    // STEP 3: Summary verification, charts, copy-summary, independent settlement
    // -------------------------------------------------------------------------
    await goToTab(aman.page, 'Summary');
    // Wait for Recharts SVG to mount
    await aman.page
      .locator('.recharts-responsive-container svg')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 });
    await aman.page.waitForTimeout(500);

    const [sumTripRes, sumDataRes] = await Promise.all([
      apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanSession.memberId),
      apiJson<SummaryPayload>(`/api/trips/${tripId}/summary`, {}, amanSession.memberId),
    ]);
    apiTimingsMs.push(sumTripRes.ms, sumDataRes.ms);

    const sumTrip = sumTripRes.data;
    const sumData = sumDataRes.data;

    const sumExpensesMinor = sumTrip.expenses.reduce((acc, e) => acc + Number(e.amount_minor), 0);
    const sumCategoryMinor = Object.values(sumData.categoryBreakdownMinor).reduce(
      (acc, v) => acc + v,
      0,
    );
    const sumDayWiseMinor = sumData.dayWiseTrend.reduce((acc, d) => acc + d.totalMinor, 0);

    const totalsMatch =
      sumData.totalCostMinor === sumExpensesMinor &&
      sumCategoryMinor === sumData.totalCostMinor &&
      sumDayWiseMinor === sumData.totalCostMinor;

    // Charts rendered check
    const chartCheck = await aman.page.evaluate(() => {
      const catSvg = document.querySelector('svg[aria-label="Category breakdown"]');
      const catRects = catSvg ? catSvg.querySelectorAll('rect').length : 0;
      const rechartsSvgs = Array.from(
        document.querySelectorAll('.recharts-responsive-container svg'),
      );
      const validRecharts = rechartsSvgs.filter((svg) => {
        const r = svg.getBoundingClientRect();
        return r.width > 50 && r.height > 50;
      });
      const bars = document.querySelectorAll(
        '.recharts-bar-rectangle path, .recharts-bar-rectangle rect',
      ).length;
      return {
        catSvgOk: Boolean(catSvg && catRects > 0),
        rechartsCount: validRecharts.length,
        barsCount: bars,
      };
    });

    // Copy summary button check
    await aman.page.locator('button', { hasText: /Share summary|Copied/ }).click();
    await aman.page.waitForTimeout(200);
    const copiedText = await aman.page.evaluate(async () => {
      try {
        return await navigator.clipboard.readText();
      } catch (e) {
        return `CLIPBOARD_ERR:${String(e)}`;
      }
    });
    const copyWorks = copiedText.includes(tripName) && copiedText.includes('Settlement:');

    // Independent settlement verification from raw expenses + confirmed payments
    const indepPaid: Record<string, number> = {};
    const indepConsumed: Record<string, number> = {};
    for (const m of sumTrip.members) {
      indepPaid[m.id] = 0;
      indepConsumed[m.id] = 0;
    }
    for (const exp of sumTrip.expenses) {
      indepPaid[exp.paid_by] += Number(exp.amount_minor);
      for (const sh of exp.expense_shares ?? []) {
        indepConsumed[sh.member_id] += Number(sh.share_minor);
      }
    }
    const prePayNet: Record<string, number> = {};
    for (const m of sumTrip.members) {
      prePayNet[m.id] = indepPaid[m.id] - indepConsumed[m.id];
    }
    // Independent greedy settle on pre-payment nets
    const simNets = { ...prePayNet };
    const indepTransfers: Array<{ from: string; to: string; amount: number }> = [];
    for (let guard = 0; guard < 100; guard++) {
      const creds = Object.entries(simNets).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
      const debts = Object.entries(simNets).filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1]);
      if (creds.length === 0 || debts.length === 0) break;
      const [cid, cAmt] = creds[0];
      const [did, dAmt] = debts[0];
      const amt = Math.min(cAmt, -dAmt);
      indepTransfers.push({ from: did, to: cid, amount: amt });
      simNets[did] += amt;
      simNets[cid] -= amt;
    }
    const indepPrePayZeroed = Object.values(simNets).every((v) => v === 0);

    // Also verify post-payment nets + summary.settlements === 0
    const postPayNet = { ...prePayNet };
    for (const p of sumData.payments) {
      if (p.status === 'confirmed') {
        postPayNet[p.from_member_id] += Number(p.amount_minor);
        postPayNet[p.to_member_id] -= Number(p.amount_minor);
      }
    }
    for (const s of sumData.settlements) {
      postPayNet[s.from] += s.amountMinor;
      postPayNet[s.to] -= s.amountMinor;
    }
    const postPayZeroed = Object.values(postPayNet).every((v) => v === 0);

    const summaryShotPath = path.join(SCREENSHOT_DIR, 's5-summary.png');
    await aman.page.screenshot({ path: summaryShotPath, fullPage: true });

    results.push({
      step: '3. Summary totals, charts, copy, independent settle',
      status:
        totalsMatch &&
        chartCheck.catSvgOk &&
        chartCheck.rechartsCount >= 2 &&
        chartCheck.barsCount > 0 &&
        copyWorks &&
        indepPrePayZeroed &&
        postPayZeroed
          ? 'PASS'
          : 'FAIL',
      proof:
        `total=${sumData.totalCostMinor} (expSum=${sumExpensesMinor}, catSum=${sumCategoryMinor}, daySum=${sumDayWiseMinor}), ` +
        `charts(catSvg=${chartCheck.catSvgOk}, recharts=${chartCheck.rechartsCount}, bars=${chartCheck.barsCount}), ` +
        `copyWorks=${copyWorks} (${copiedText.split('\n')[0]}), indepPrePayZeroed=${indepPrePayZeroed} (${indepTransfers.length} transfers), postPayZeroed=${postPayZeroed}`,
    });

    // -------------------------------------------------------------------------
    // STEP 4: Reopen trip, add 1 more expense, balances update on all 4 screens
    // -------------------------------------------------------------------------
    await aman.page.locator('button', { hasText: /^Reopen$/ }).click();
    await aman.page.locator('header').getByText('Active', { exact: true }).waitFor({
      state: 'visible',
      timeout: 10000,
    });

    await addExpenseViaUI(aman.page, {
      title: 'Farewell Chai',
      amount: '800',
      date: day4,
      category: 'food',
    });

    // Switch all 4 screens to Balances tab (no manual reload) and wait for SWR 4s poll to reflect +600 / -200
    await Promise.all([
      goToTab(aman.page, 'Balances'),
      goToTab(riya.page, 'Balances'),
      goToTab(karan.page, 'Balances'),
      goToTab(neha.page, 'Balances'),
    ]);

    const checkScreenBalance = async (p: Page, expectedRegex: RegExp) => {
      try {
        await p.locator('text=/600/').first().waitFor({ state: 'visible', timeout: 10000 });
        const body = await p.locator('main').innerText();
        return expectedRegex.test(body);
      } catch {
        return false;
      }
    };

    const [amanBalOk, riyaBalOk, karanBalOk, nehaBalOk] = await Promise.all([
      checkScreenBalance(aman.page, /\+.*600/),
      checkScreenBalance(riya.page, /[−-].*200/),
      checkScreenBalance(karan.page, /[−-].*200/),
      checkScreenBalance(neha.page, /[−-].*200/),
    ]);

    results.push({
      step: '4. Reopen trip, add expense, all 4 balances update',
      status: amanBalOk && riyaBalOk && karanBalOk && nehaBalOk ? 'PASS' : 'FAIL',
      proof: `updatedOnScreens={Aman:${amanBalOk}, Riya:${riyaBalOk}, Karan:${karanBalOk}, Neha:${nehaBalOk}}`,
    });

    // -------------------------------------------------------------------------
    // STEP 5: Slow 3G, Offline 20s, Double-tap Save idempotency
    // -------------------------------------------------------------------------
    // 5a: Slow 3G on Riya's context
    const riyaCdp = await riya.context.newCDPSession(riya.page);
    await riyaCdp.send('Network.enable');
    await riyaCdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: 50000,
      uploadThroughput: 50000,
      latency: 400,
    });

    const slowAddRes = await addExpenseViaUI(riya.page, {
      title: 'Slow 3G Coffee',
      amount: '240',
      date: day3,
      category: 'food',
    });
    const slowAddMs = slowAddRes.ms;
    slow3gTimings.addExpenseMs = slowAddMs;

    const tReload0 = performance.now();
    await riya.page.reload({ waitUntil: 'networkidle' });
    await riya.page.locator('header h1').waitFor({ state: 'visible', timeout: 30000 });
    slow3gTimings.reloadMs = Math.round(performance.now() - tReload0);

    for (const tab of ['Route', 'Expenses', 'Balances', 'People', 'Summary'] as const) {
      const tTab0 = performance.now();
      await goToTab(riya.page, tab);
      if (tab === 'Summary') {
        await riya.page
          .locator('.recharts-responsive-container svg')
          .first()
          .waitFor({ state: 'visible', timeout: 15000 })
          .catch(() => {});
      }
      slow3gTimings[`tab_${tab}_ms`] = Math.round(performance.now() - tTab0);
    }

    await riyaCdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: -1,
      uploadThroughput: -1,
      latency: 0,
    });

    results.push({
      step: '5a. Slow 3G add, reload, all tabs',
      status: slowAddMs > 0 && slow3gTimings.reloadMs > 0 ? 'PASS' : 'FAIL',
      proof: `${JSON.stringify(slow3gTimings)}, wipedBySwrDuringFill=${slowAddRes.wipedBySwr}`,
    });

    // 5b: Offline 20s on Karan's context
    allow4xxRef.allow = true;
    await goToTab(karan.page, 'Expenses');
    const tOfflineStart = performance.now();
    await karan.context.setOffline(true);

    // Wait for Offline banner
    const offlineBanner = karan.page.locator('text=Offline · Showing last synced data');
    await offlineBanner.waitFor({ state: 'visible', timeout: 10000 });
    const offlineBannerVisible = await offlineBanner.isVisible();

    const offlineShotPath = path.join(SCREENSHOT_DIR, 's5-offline.png');
    await karan.page.screenshot({ path: offlineShotPath, fullPage: true });

    // Try saving an expense while offline
    await karan.page.locator('button[aria-label="Add expense"]').click();
    await karan.page.fill('#exp-title', 'Karan Offline Snack');
    await karan.page.fill('#exp-amount', '320');
    await karan.page.locator('form button[type="submit"]', { hasText: 'Save expense' }).click();

    const offlineErrEl = karan.page.locator('form p[class*="negative"]').first();
    await offlineErrEl.waitFor({ state: 'visible', timeout: 10000 });
    const offlineErrText = (await offlineErrEl.textContent())?.trim() ?? '';
    const keptTitle = await karan.page.inputValue('#exp-title');
    const keptAmount = await karan.page.inputValue('#exp-amount');
    const valuesKept = keptTitle === 'Karan Offline Snack' && keptAmount === '320';

    // Hold offline for full 20 seconds total
    const elapsedOffline = performance.now() - tOfflineStart;
    if (elapsedOffline < 20000) {
      await karan.page.waitForTimeout(Math.ceil(20000 - elapsedOffline));
    }
    const stillOfflineBanner = await offlineBanner.isVisible();
    const totalOfflineMs = Math.round(performance.now() - tOfflineStart);

    // Go back online and retry Save without re-entering
    await karan.context.setOffline(false);
    await offlineBanner.waitFor({ state: 'hidden', timeout: 10000 });
    allow4xxRef.allow = false;

    await karan.page.locator('form button[type="submit"]', { hasText: 'Save expense' }).click();
    await karan.page.locator('#exp-title').waitFor({ state: 'hidden', timeout: 15000 });

    const afterOfflineTrip = await apiJson<TripPayload>(
      `/api/trips/${tripId}`,
      {},
      karanSession.memberId,
    );
    const offlineMatches = afterOfflineTrip.data.expenses.filter(
      (e) => e.title === 'Karan Offline Snack',
    );

    results.push({
      step: '5b. Offline 20s banner, failed save keeps values, retry creates 1',
      status:
        offlineBannerVisible &&
        stillOfflineBanner &&
        totalOfflineMs >= 20000 &&
        valuesKept &&
        offlineMatches.length === 1
          ? 'PASS'
          : 'FAIL',
      proof:
        `offlineDurationMs=${totalOfflineMs}, bannerVisible=${offlineBannerVisible}, stillVisibleAt20s=${stillOfflineBanner}, ` +
        `offlineError="${offlineErrText}", valuesKept=${valuesKept}, createdCountAfterRetry=${offlineMatches.length}`,
    });

    // 5c: Double-tap Save quickly on Neha's context + concurrent requestId API check
    await goToTab(neha.page, 'Expenses');
    await neha.page.locator('button[aria-label="Add expense"]').click();
    await neha.page.fill('#exp-title', 'Neha DoubleTap');
    await neha.page.fill('#exp-amount', '180');

    const saveBtn = neha.page.locator('form button[type="submit"]', { hasText: 'Save expense' });
    await Promise.all([
      saveBtn.click({ force: true }).catch(() => undefined),
      saveBtn.click({ force: true }).catch(() => undefined),
    ]);
    await neha.page.locator('#exp-title').waitFor({ state: 'hidden', timeout: 15000 });

    // Also verify concurrent API POSTs with identical requestId
    const sharedReqId = `idem-${ts}`;
    const [idemA, idemB] = await Promise.all([
      apiJson<{ expense?: ExpenseRow }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'API Idem Check',
            amount: '150',
            category: 'other',
            expense_date: day4,
            paid_by: nehaSession.memberId,
            split_type: 'equal',
            participant_ids: memberIds,
            requestId: sharedReqId,
          }),
        },
        nehaSession.memberId,
      ),
      apiJson<{ expense?: ExpenseRow }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'API Idem Check',
            amount: '150',
            category: 'other',
            expense_date: day4,
            paid_by: nehaSession.memberId,
            split_type: 'equal',
            participant_ids: memberIds,
            requestId: sharedReqId,
          }),
        },
        nehaSession.memberId,
      ),
    ]);
    apiTimingsMs.push(idemA.ms, idemB.ms);

    const finalTrip = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, nehaSession.memberId);
    const uiDoubleCount = finalTrip.data.expenses.filter(
      (e) => e.title === 'Neha DoubleTap',
    ).length;
    const apiIdemCount = finalTrip.data.expenses.filter(
      (e) => e.title === 'API Idem Check',
    ).length;
    const sameIdReturned =
      Boolean(idemA.data.expense?.id) && idemA.data.expense?.id === idemB.data.expense?.id;

    results.push({
      step: '5c. Double-tap Save & requestId idempotency',
      status:
        uiDoubleCount === 1 && apiIdemCount === 1 && sameIdReturned ? 'PASS' : 'FAIL',
      proof:
        `uiDoubleTapCount=${uiDoubleCount}, apiConcurrentCount=${apiIdemCount}, ` +
        `apiStatuses=[${idemA.status},${idemB.status}], sameExpenseId=${sameIdReturned}`,
    });

    // Print full JSON report
    const report = {
      tripName,
      tripId,
      results,
      apiTimingsSummaryMs: summarizeTimings(apiTimingsMs),
      slow3gTimings,
      screenshots: [summaryShotPath, offlineShotPath],
      errorLogs,
    };

    console.log('\n=== SCENARIO 5 REPORT ===');
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await Promise.all(contexts.map((c) => c.close().catch(() => undefined)));
    await browser.close();
  }
}

main().catch((err) => {
  console.error('SCENARIO 5 FATAL:', err);
  process.exit(1);
});
