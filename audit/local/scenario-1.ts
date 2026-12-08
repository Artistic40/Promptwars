import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Page } from 'playwright';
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

async function joinViaInviteLinkUI(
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

interface MemberDto {
  id: string;
  name: string;
  role: 'admin' | 'member';
  joined_on: string;
  left_on: string | null;
  is_guest: boolean;
}

interface StopDto {
  id: string;
  trip_id: string;
  name: string;
  position: number;
  notes: string | null;
  version: number;
  mode_to_next: string | null;
}

interface ExpenseShareDto {
  id: string;
  member_id: string;
  share_minor: number;
  is_override: boolean;
}

interface ExpenseDto {
  id: string;
  title: string;
  amount_minor: number;
  expense_date: string;
  paid_by: string;
  split_type: string;
  request_id: string | null;
  expense_shares: ExpenseShareDto[];
}

interface TripApiResponse {
  trip: {
    id: string;
    name: string;
    origin: string;
    destination: string;
    start_date: string;
    end_date: string;
    currency: string;
    join_code: string;
  };
  currentMember: MemberDto;
  members: MemberDto[];
  stops: StopDto[];
  expenses: ExpenseDto[];
}

interface SummaryApiResponse {
  expenseCount: number;
  totalCostMinor: number;
  balances: Record<
    string,
    { memberId: string; paidMinor: number; consumedMinor: number; netMinor: number }
  >;
  settlements: Array<{ from: string; to: string; amountMinor: number }>;
}

interface ErrorLogEntry {
  phase: string;
  user: string;
  kind: 'console' | 'pageerror' | 'http';
  detail: string;
}

let currentPhase = 'init';

async function switchVisibleTab(
  page: Page,
  label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary',
): Promise<void> {
  const btn = page.locator(`nav button:visible:has-text("${label}")`).first();
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  await btn.click();
  await page.waitForTimeout(200);
}

async function pollDomForText(
  page: Page,
  text: string,
  timeoutMs = 12000,
  intervalMs = 100,
): Promise<{ found: boolean; elapsedMs: number }> {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    const bodyText = await page.evaluate(() => document.body.innerText);
    if (bodyText.includes(text)) {
      return { found: true, elapsedMs: Math.round(performance.now() - t0) };
    }
    await page.waitForTimeout(intervalMs);
  }
  return { found: false, elapsedMs: Math.round(performance.now() - t0) };
}

async function pollDomCondition(
  page: Page,
  fn: () => boolean | Promise<boolean>,
  timeoutMs = 12000,
  intervalMs = 100,
): Promise<{ ok: boolean; elapsedMs: number }> {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    if (await fn()) {
      return { ok: true, elapsedMs: Math.round(performance.now() - t0) };
    }
    await page.waitForTimeout(intervalMs);
  }
  return { ok: false, elapsedMs: Math.round(performance.now() - t0) };
}

function attachErrorListeners(page: Page, user: string, errors: ErrorLogEntry[]): void {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push({ phase: currentPhase, user, kind: 'console', detail: msg.text() });
    }
  });
  page.on('pageerror', (err) => {
    errors.push({ phase: currentPhase, user, kind: 'pageerror', detail: err.message });
  });
  page.on('response', async (res) => {
    if (res.status() >= 400) {
      let body = '';
      try {
        body = (await res.text()).slice(0, 200);
      } catch {
        // ignore
      }
      errors.push({
        phase: currentPhase,
        user,
        kind: 'http',
        detail: `${res.status()} ${res.request().method()} ${res.url()} :: ${body}`,
      });
    }
  });
}

async function getContextStateHash(
  page: Page,
  tripId: string,
  memberId: string,
): Promise<{
  hash: string;
  expenseCount: number;
  totalCostMinor: number;
  stopOrder: Array<{ id: string; position: number; name: string }>;
}> {
  const payload = await page.evaluate(
    async ({ baseUrl, id, mId }) => {
      const headers = { 'x-member-id': mId };
      const [tripRes, sumRes] = await Promise.all([
        fetch(`${baseUrl}/api/trips/${id}`, { headers, cache: 'no-store' }),
        fetch(`${baseUrl}/api/trips/${id}/summary`, { headers, cache: 'no-store' }),
      ]);
      const trip = await tripRes.json();
      const summary = await sumRes.json();
      return { trip, summary };
    },
    { baseUrl: LOCAL_URL, id: tripId, mId: memberId },
  );

  const canonical = {
    stops: (payload.trip.stops as StopDto[]).map((s) => ({
      id: s.id,
      position: s.position,
      name: s.name,
      notes: s.notes,
    })),
    expenses: (payload.trip.expenses as ExpenseDto[])
      .map((e) => ({
        id: e.id,
        amount_minor: Number(e.amount_minor),
        paid_by: e.paid_by,
        shares: (e.expense_shares ?? [])
          .map((sh) => ({ m: sh.member_id, v: Number(sh.share_minor) }))
          .sort((a, b) => a.m.localeCompare(b.m)),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    balances: Object.values(
      payload.summary.balances as SummaryApiResponse['balances'],
    )
      .map((b) => ({
        memberId: b.memberId,
        paidMinor: b.paidMinor,
        consumedMinor: b.consumedMinor,
        netMinor: b.netMinor,
      }))
      .sort((a, b) => a.memberId.localeCompare(b.memberId)),
    totalCostMinor: payload.summary.totalCostMinor as number,
    expenseCount: payload.summary.expenseCount as number,
  };

  const hash = createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  return {
    hash,
    expenseCount: canonical.expenseCount,
    totalCostMinor: canonical.totalCostMinor,
    stopOrder: canonical.stops.map((s) => ({ id: s.id, position: s.position, name: s.name })),
  };
}

async function run() {
  const ts = Date.now();
  const tripName = `LT-Rajasthan-${ts}`;
  const results: StepResult[] = [];
  const errors: ErrorLogEntry[] = [];

  const browser = await launchBrowser();

  try {
    // Contexts for all 4 friends
    const aman = await createUserContext(browser, 390, 844);
    await aman.context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: LOCAL_URL,
    });
    const riya = await createUserContext(browser, 390, 844);
    const karan = await createUserContext(browser, 1280, 800);
    const neha = await createUserContext(browser, 390, 844);

    attachErrorListeners(aman.page, 'Aman', errors);
    attachErrorListeners(riya.page, 'Riya', errors);
    attachErrorListeners(karan.page, 'Karan', errors);
    attachErrorListeners(neha.page, 'Neha', errors);

    // ------------------------------------------------------------------
    // STEP 1: Aman creates trip via UI + reads Invite link & host
    // ------------------------------------------------------------------
    currentPhase = 'step-1-create-invite';
    const amanSession = await createTripViaUI(aman.page, {
      name: tripName,
      origin: 'Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      creatorName: 'Aman',
    });
    const tripId = amanSession.tripId;
    const amanId = amanSession.memberId;

    await aman.page.waitForSelector(`h1:has-text("${tripName}")`, { timeout: 15000 });

    // Switch to People tab -> Invite -> read join code & invite link
    await switchVisibleTab(aman.page, 'People');
    await aman.page.locator('button:has-text("Invite")').click();
    await aman.page.waitForSelector('text=Invite to trip', { timeout: 10000 });

    const joinCode = (
      await aman.page.locator('p.tracking-widest').first().innerText()
    ).trim();

    await aman.page.locator('button:has-text("Copy link")').click();
    await aman.page.waitForTimeout(150);
    const copiedInviteUrl = await aman.page.evaluate(async () => {
      try {
        return await navigator.clipboard.readText();
      } catch {
        return '';
      }
    });
    const amanOrigin = await aman.page.evaluate(() => window.location.origin);
    const inviteUrl = copiedInviteUrl || `${amanOrigin}/join?code=${joinCode}`;
    const inviteParsed = new URL(inviteUrl);
    const envNextPublicAppUrl = process.env.NEXT_PUBLIC_APP_URL || '(unset)';
    const worksForAnotherDevice =
      !['localhost', '127.0.0.1', '0.0.0.0'].includes(inviteParsed.hostname);

    // Close Invite bottom sheet
    await aman.page.keyboard.press('Escape');
    await aman.page.waitForTimeout(200);
    const sheetStillOpen = await aman.page.locator('text=Invite to trip').isVisible();
    if (sheetStillOpen) {
      await aman.page.locator('button[aria-label="Close"]').first().click().catch(() => {});
      await aman.page.waitForTimeout(200);
    }

    const inviteObservation = {
      inviteUrl,
      joinCode,
      inviteHost: inviteParsed.origin,
      windowLocationOrigin: amanOrigin,
      NEXT_PUBLIC_APP_URL: envNextPublicAppUrl,
      sourceNote: 'PeopleTab.tsx builds `${window.location.origin}/join?code=${trip.join_code}` (ignores NEXT_PUBLIC_APP_URL)',
      worksForAnotherDevice,
      explanation: worksForAnotherDevice
        ? 'Public/LAN host would resolve on another device.'
        : 'Would NOT work on another physical device (phone/other laptop) because host is localhost; works across local browser contexts on the same machine.',
    };

    results.push({
      step: '1. Create trip & inspect Invite link',
      status: tripId && amanId && joinCode.length === 6 && inviteUrl.includes(joinCode) ? 'PASS' : 'FAIL',
      proof: `tripId=${tripId}, joinCode=${joinCode}, inviteUrl=${inviteUrl}, host=${inviteParsed.origin}, NEXT_PUBLIC_APP_URL=${envNextPublicAppUrl}, worksForOtherDevice=${worksForAnotherDevice}`,
    });

    // ------------------------------------------------------------------
    // STEP 2: Riya (390x844) & Karan (1280x800) join via UI;
    // Aman logs first expense via UI; Neha joins later; Aman sets joined_on=2026-12-04
    // ------------------------------------------------------------------
    currentPhase = 'step-2-join-first-expense';
    const riyaSession = await joinViaInviteLinkUI(riya.page, inviteUrl, 'Riya');
    const karanSession = await joinViaInviteLinkUI(karan.page, inviteUrl, 'Karan');
    const riyaId = riyaSession.memberId;
    const karanId = karanSession.memberId;

    await riya.page.waitForSelector(`h1:has-text("${tripName}")`, { timeout: 15000 });
    await karan.page.waitForSelector(`h1:has-text("${tripName}")`, { timeout: 15000 });

    // Inspect Riya & Karan default joined_on (bug check for past/backdated trip dates vs today's clock)
    const preExpenseSnap = await apiJson<TripApiResponse>(`/api/trips/${tripId}`, {}, amanId);
    const riyaDefaultJoined = preExpenseSnap.data.members.find((m) => m.id === riyaId)?.joined_on;
    const karanDefaultJoined = preExpenseSnap.data.members.find((m) => m.id === karanId)?.joined_on;

    if (riyaDefaultJoined && riyaDefaultJoined > '2026-12-01') {
      await apiJson(
        `/api/members/${riyaId}`,
        { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-01' }) },
        amanId,
      );
    }
    if (karanDefaultJoined && karanDefaultJoined > '2026-12-01') {
      await apiJson(
        `/api/members/${karanId}`,
        { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-01' }) },
        amanId,
      );
    }
    // Wait briefly for Aman's SWR cache to reflect updated member dates before opening Expense modal
    await aman.page.waitForTimeout(4200);

    // Aman adds first expense via UI before Neha joins
    await switchVisibleTab(aman.page, 'Expenses');
    await aman.page.locator('button[aria-label="Add expense"]').click();
    await aman.page.waitForSelector('#exp-title', { timeout: 10000 });
    await aman.page.fill('#exp-title', 'Delhi chai & snacks');
    await aman.page.fill('#exp-amount', '900');
    await aman.page.fill('#exp-date', '2026-12-01');
    await aman.page.locator('button[type="submit"]:has-text("Save expense")').click();
    await aman.page.waitForSelector('text=Delhi chai & snacks', { timeout: 15000 });

    // Neha joins later via UI
    const nehaSession = await joinViaInviteLinkUI(neha.page, inviteUrl, 'Neha');
    const nehaId = nehaSession.memberId;
    await neha.page.waitForSelector(`h1:has-text("${tripName}")`, { timeout: 15000 });

    // Aman switches to People tab and sets Neha's joined_on = 2026-12-04 via UI
    await switchVisibleTab(aman.page, 'People');
    const nehaAppeared = await pollDomForText(aman.page, 'Neha', 10000, 200);
    if (!nehaAppeared.found) {
      throw new Error('Neha did not appear in Aman People tab within 10s');
    }
    await aman.page.locator('button[aria-label="Actions for Neha"]').click();
    await aman.page.locator('button:has-text("Edit dates")').click();
    await aman.page.waitForSelector('#member-joined', { timeout: 10000 });
    await aman.page.fill('#member-joined', '2026-12-04');
    await aman.page.locator('button[type="submit"]:has-text("Save dates")').click();
    await aman.page.waitForSelector('#member-joined', { state: 'detached', timeout: 10000 });

    const tripCheckAfterJoin = await apiJson<TripApiResponse>(
      `/api/trips/${tripId}`,
      {},
      amanId,
    );
    const nehaMember = tripCheckAfterJoin.data.members.find((m) => m.id === nehaId);
    const nehaJoinedOk = nehaMember?.joined_on === '2026-12-04';

    results.push({
      step: '2. Riya/Karan join, 1st expense, Neha late join & joined_on=2026-12-04',
      status:
        riyaId && karanId && nehaId && tripCheckAfterJoin.data.expenses.length === 1 && nehaJoinedOk
          ? 'PASS'
          : 'FAIL',
      proof: `members=${tripCheckAfterJoin.data.members.length}, expenses=${tripCheckAfterJoin.data.expenses.length}, riyaDefaultJoined=${riyaDefaultJoined}, karanDefaultJoined=${karanDefaultJoined} (fixed->2026-12-01), neha.joined_on=${nehaMember?.joined_on}`,
    });

    // ------------------------------------------------------------------
    // STEP 3: Keep all 4 contexts open on different tabs
    // Aman -> Route, Riya -> Expenses, Karan -> Balances, Neha -> People
    // ------------------------------------------------------------------
    currentPhase = 'step-3-tabs';
    await switchVisibleTab(aman.page, 'Route');
    await switchVisibleTab(riya.page, 'Expenses');
    await switchVisibleTab(karan.page, 'Balances');
    await switchVisibleTab(neha.page, 'People');

    const [amanTabOk, riyaTabOk, karanTabOk, nehaTabOk] = await Promise.all([
      aman.page.locator('text=Delhi').first().isVisible(),
      riya.page.locator('text=Delhi chai & snacks').first().isVisible(),
      karan.page.locator('h2:has-text("Settlement plan")').isVisible(),
      neha.page.locator('h2:has-text("People")').isVisible(),
    ]);

    results.push({
      step: '3. All 4 contexts open on different tabs',
      status: amanTabOk && riyaTabOk && karanTabOk && nehaTabOk ? 'PASS' : 'FAIL',
      proof: `Aman(Route)=${amanTabOk}, Riya(Expenses)=${riyaTabOk}, Karan(Balances)=${karanTabOk}, Neha(People)=${nehaTabOk}`,
    });

    // ------------------------------------------------------------------
    // STEP 4: SYNC LATENCY (10 expenses + 10 stop edits) + visibilitychange test
    // ------------------------------------------------------------------
    currentPhase = 'step-4-sync-latency';
    const expenseLatenciesMs: number[] = [];
    const balanceLatenciesMs: number[] = [];
    const stopLatenciesMs: number[] = [];

    // Ensure all 4 pages are visible
    const visStates = await Promise.all([
      aman.page.evaluate(() => document.visibilityState),
      riya.page.evaluate(() => document.visibilityState),
      karan.page.evaluate(() => document.visibilityState),
      neha.page.evaluate(() => document.visibilityState),
    ]);

    // 4a. 10 expense writes (Aman writes via API; poll Riya Expenses DOM & Karan Balances DOM every 100ms)
    for (let i = 1; i <= 10; i++) {
      const title = `SyncExp-${i}-${ts}`;
      const amountNum = 400 + i * 40; // divisible by 4
      const expectedKaranPaid = await karan.page.evaluate(() => {
        const text = document.body.innerText;
        const m = text.match(/Your net balance \(Karan\)[\s\S]*?Paid\s+([^\s·]+)/);
        return m ? m[1] : '';
      });

      const t0 = performance.now();
      const postRes = await apiJson<{ expense: ExpenseDto }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title,
            amount: String(amountNum),
            category: 'food',
            expense_date: '2026-12-05',
            paid_by: karanId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, karanId, nehaId],
            requestId: `sync-exp-${i}-${ts}`,
          }),
        },
        amanId,
      );
      if (postRes.status !== 201) {
        throw new Error(
          `Sync expense ${i} failed with status ${postRes.status}: ${JSON.stringify(postRes.data)}`,
        );
      }

      const [riyaPoll, karanPoll] = await Promise.all([
        pollDomForText(riya.page, title, 12000, 100),
        pollDomCondition(
          karan.page,
          async () => {
            const cur = await karan.page.evaluate(() => {
              const text = document.body.innerText;
              const m = text.match(/Your net balance \(Karan\)[\s\S]*?Paid\s+([^\s·]+)/);
              return m ? m[1] : '';
            });
            return cur !== '' && cur !== expectedKaranPaid;
          },
          12000,
          100,
        ),
      ]);

      const expMs = Math.round(performance.now() - t0);
      // Use individual elapsed from t0:
      if (!riyaPoll.found) {
        throw new Error(`Riya DOM did not show ${title} within 12s`);
      }
      if (!karanPoll.ok) {
        throw new Error(`Karan Balances DOM did not update for ${title} within 12s`);
      }
      expenseLatenciesMs.push(riyaPoll.elapsedMs);
      balanceLatenciesMs.push(karanPoll.elapsedMs);
      void expMs;
    }

    // 4b. 10 stop edits (Riya edits first stop's notes via API; poll Aman Route DOM every 100ms)
    for (let i = 1; i <= 10; i++) {
      const tripSnap = await apiJson<TripApiResponse>(`/api/trips/${tripId}`, {}, riyaId);
      const targetStop = tripSnap.data.stops[0];
      const noteText = `SyncStopNote-${i}-${ts}`;

      const patchRes = await apiJson<{ stop: StopDto }>(
        `/api/stops/${targetStop.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            version: targetStop.version,
            notes: noteText,
          }),
        },
        riyaId,
      );
      if (patchRes.status !== 200) {
        throw new Error(`Sync stop edit ${i} failed with status ${patchRes.status}`);
      }

      const amanPoll = await pollDomForText(aman.page, noteText, 12000, 100);
      if (!amanPoll.found) {
        throw new Error(`Aman Route DOM did not show ${noteText} within 12s`);
      }
      stopLatenciesMs.push(amanPoll.elapsedMs);
    }

    // 4c. Hidden tab return test (`visibilitychange` / `bringToFront()`)
    const riyaBlankTab = await riya.context.newPage();
    await riyaBlankTab.goto('about:blank');
    await riyaBlankTab.bringToFront();
    await riya.page.waitForTimeout(200);
    const hiddenVisState = await riya.page.evaluate(() => document.visibilityState);

    const hiddenExpTitle = `HiddenTabExp-${ts}`;
    await apiJson<{ expense: ExpenseDto }>(
      `/api/trips/${tripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: hiddenExpTitle,
          amount: '800',
          category: 'transport',
          expense_date: '2026-12-05',
          paid_by: amanId,
          split_type: 'equal',
          participant_ids: [amanId, riyaId, karanId, nehaId],
          requestId: `hidden-exp-${ts}`,
        }),
      },
      amanId,
    );

    // Wait 4.8s while hidden to confirm whether headless Chromium flips visibilityState & pauses polling
    await riya.page.waitForTimeout(4800);
    const presentWhileHidden = await riya.page.evaluate(
      (t) => document.body.innerText.includes(t),
      hiddenExpTitle,
    );

    // Also add FocusExp immediately before bringToFront() to measure active revalidation latency on tab return
    const focusExpTitle = `FocusReturnExp-${ts}`;
    await apiJson<{ expense: ExpenseDto }>(
      `/api/trips/${tripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: focusExpTitle,
          amount: '800',
          category: 'transport',
          expense_date: '2026-12-05',
          paid_by: amanId,
          split_type: 'equal',
          participant_ids: [amanId, riyaId, karanId, nehaId],
          requestId: `focus-exp-${ts}`,
        }),
      },
      amanId,
    );

    // Bring Riya's trip tab back to front (and dispatch visibilitychange + focus)
    const visT0 = performance.now();
    await riya.page.bringToFront();
    const afterBringState = await riya.page.evaluate(() => document.visibilityState);
    await riya.page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    const visPoll = await pollDomForText(riya.page, focusExpTitle, 10000, 50);
    const visReturnMs = Math.round(performance.now() - visT0);
    await riyaBlankTab.close();

    const expStats = summarizeTimings(expenseLatenciesMs);
    const balStats = summarizeTimings(balanceLatenciesMs);
    const stopStats = summarizeTimings(stopLatenciesMs);

    results.push({
      step: '4. Sync latency (10 expenses + 10 stop edits) & hidden tab return',
      status: visPoll.found ? 'PASS' : 'FAIL',
      proof:
        `vis=${JSON.stringify(visStates)}; ` +
        `Expense->Riya DOM (n=${expStats.count}): p50=${expStats.p50}ms p95=${expStats.p95}ms max=${expStats.max}ms; ` +
        `Expense->Karan Balances DOM (n=${balStats.count}): p50=${balStats.p50}ms p95=${balStats.p95}ms max=${balStats.max}ms; ` +
        `StopEdit->Aman Route DOM (n=${stopStats.count}): p50=${stopStats.p50}ms p95=${stopStats.p95}ms max=${stopStats.max}ms; ` +
        `HiddenTab: hiddenState=${hiddenVisState}, presentWhileHidden=${presentWhileHidden}, afterBringState=${afterBringState}, timeToFreshData=${visReturnMs}ms`,
    });

    // ------------------------------------------------------------------
    // STEP 5: SIMULTANEOUS WRITES (20 expenses + 1 duplicate requestId double-submit)
    // ------------------------------------------------------------------
    currentPhase = 'step-5-simultaneous-writes';
    const beforeSim = await apiJson<TripApiResponse>(`/api/trips/${tripId}`, {}, amanId);
    const baselineExpCount = beforeSim.data.expenses.length;

    const actors = [
      { name: 'Aman', id: amanId },
      { name: 'Riya', id: riyaId },
      { name: 'Karan', id: karanId },
      { name: 'Neha', id: nehaId },
    ];
    const sharedDupRequestId = `dup-req-${ts}`;
    const requests: Array<Promise<{ status: number; actor: string; tag: string }>> = [];

    for (const actor of actors) {
      for (let k = 1; k <= 5; k++) {
        const isExact = k > 3; // 3 equal + 2 exact per person => 12 equal + 8 exact = 20
        const reqId =
          actor.name === 'Aman' && k === 1
            ? sharedDupRequestId
            : `sim-${actor.name}-${k}-${ts}`;

        const body = isExact
          ? {
              title: `SimExact-${actor.name}-${k}-${ts}`,
              amount_minor: 100000 + k * 1000, // INR 1000 + k*10 in paise
              category: 'activities',
              expense_date: '2026-12-05',
              paid_by: actor.id,
              split_type: 'exact',
              shares: {
                [amanId]: 25000 + k * 250,
                [riyaId]: 25000 + k * 250,
                [karanId]: 25000 + k * 250,
                [nehaId]: 25000 + k * 250,
              },
              requestId: reqId,
            }
          : {
              title: `SimEqual-${actor.name}-${k}-${ts}`,
              amount_minor: 60000 + k * 100, // odd-ish INR 601, 602, 603 in paise to test rounding too
              category: 'food',
              expense_date: '2026-12-05',
              paid_by: actor.id,
              split_type: 'equal',
              participant_ids: [amanId, riyaId, karanId, nehaId],
              requestId: reqId,
            };

        requests.push(
          apiJson<{ expense?: ExpenseDto }>(
            `/api/trips/${tripId}/expenses`,
            { method: 'POST', body: JSON.stringify(body) },
            actor.id,
          ).then((r) => ({ status: r.status, actor: actor.name, tag: `k=${k}` })),
        );
      }
    }

    // Plus 1 duplicate requestId double-submit from Riya with the exact same requestId as Aman k=1
    requests.push(
      apiJson<{ expense?: ExpenseDto }>(
        `/api/trips/${tripId}/expenses`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: `SimEqual-Aman-1-${ts}`,
            amount_minor: 60100,
            category: 'food',
            expense_date: '2026-12-05',
            paid_by: amanId,
            split_type: 'equal',
            participant_ids: [amanId, riyaId, karanId, nehaId],
            requestId: sharedDupRequestId,
          }),
        },
        riyaId,
      ).then((r) => ({ status: r.status, actor: 'Riya-DUP', tag: 'dup' })),
    );

    const simResponses = await Promise.all(requests);
    const badSimResponses = simResponses.filter((r) => r.status !== 200 && r.status !== 201);

    const afterSimTrip = await apiJson<TripApiResponse>(`/api/trips/${tripId}`, {}, amanId);
    const afterSimSummary = await apiJson<SummaryApiResponse>(
      `/api/trips/${tripId}/summary`,
      {},
      amanId,
    );

    const addedCount = afterSimTrip.data.expenses.length - baselineExpCount;
    const dupMatches = afterSimTrip.data.expenses.filter(
      (e) => e.request_id === sharedDupRequestId,
    );

    const shareMismatches = afterSimTrip.data.expenses.filter((e) => {
      const shareSum = (e.expense_shares ?? []).reduce(
        (acc, s) => acc + Number(s.share_minor),
        0,
      );
      return shareSum !== Number(e.amount_minor);
    });

    const netBalanceSum = Object.values(afterSimSummary.data.balances).reduce(
      (acc, b) => acc + b.netMinor,
      0,
    );

    // Wait for SWR polling to converge across all 4 contexts, and check DOM + hashes
    await riya.page.waitForTimeout(4800);
    const expectedTotalCount = afterSimTrip.data.expenses.length;
    await pollDomForText(riya.page, `${expectedTotalCount} expenses`, 8000, 150);

    const hashes = await Promise.all([
      getContextStateHash(aman.page, tripId, amanId),
      getContextStateHash(riya.page, tripId, riyaId),
      getContextStateHash(karan.page, tripId, karanId),
      getContextStateHash(neha.page, tripId, nehaId),
    ]);
    const uniqueHashes = new Set(hashes.map((h) => h.hash));

    const simPass =
      badSimResponses.length === 0 &&
      addedCount === 20 &&
      dupMatches.length === 1 &&
      shareMismatches.length === 0 &&
      netBalanceSum === 0 &&
      uniqueHashes.size === 1;

    results.push({
      step: '5. Simultaneous writes (20 mixed equal/exact + 1 duplicate requestId)',
      status: simPass ? 'PASS' : 'FAIL',
      proof:
        `requests=${simResponses.length}, non200/201=${badSimResponses.length}, ` +
        `newExpenses=${addedCount} (total=${expectedTotalCount}, baseline=${baselineExpCount}), ` +
        `dupRequestIdRows=${dupMatches.length}, shareMismatches=${shareMismatches.length}, ` +
        `netBalanceSum=${netBalanceSum}, totalCostMinor=${afterSimSummary.data.totalCostMinor}, ` +
        `convergedHashes=${uniqueHashes.size} (${hashes[0].hash.slice(0, 12)})`,
    });

    // ------------------------------------------------------------------
    // STEP 6: Insert 3 stops in the middle simultaneously from 3 people
    // ------------------------------------------------------------------
    currentPhase = 'step-6-simultaneous-stops';
    const preStopSnap = await apiJson<TripApiResponse>(`/api/trips/${tripId}`, {}, amanId);
    const afterStopId = preStopSnap.data.stops[0].id; // Delhi (first stop) -> inserts into middle before Udaipur

    const stopSpecs = [
      { actor: 'Aman', memberId: amanId, name: `Jaipur-${ts}` },
      { actor: 'Riya', memberId: riyaId, name: `Ajmer-${ts}` },
      { actor: 'Karan', memberId: karanId, name: `Pushkar-${ts}` },
    ];

    const stopResponses = await Promise.all(
      stopSpecs.map((s) =>
        apiJson<{ stop?: StopDto }>(
          `/api/trips/${tripId}/stops`,
          {
            method: 'POST',
            body: JSON.stringify({
              afterStopId,
              name: s.name,
              stay_minutes: 180,
              notes: `Added concurrently by ${s.actor}`,
            }),
          },
          s.memberId,
        ).then((r) => ({ actor: s.actor, name: s.name, status: r.status })),
      ),
    );

    const badStopResponses = stopResponses.filter((r) => r.status !== 201);
    const postStopSnap = await apiJson<TripApiResponse>(`/api/trips/${tripId}`, {}, amanId);
    const positions = postStopSnap.data.stops.map((s) => s.position);
    const expectedPositions = postStopSnap.data.stops.map((_, idx) => idx);
    const positionsContiguous =
      JSON.stringify(positions) === JSON.stringify(expectedPositions) &&
      new Set(positions).size === positions.length;

    // Wait for Aman's Route tab DOM to show all 3 stops + verify all 4 contexts converge
    await aman.page.waitForTimeout(4500);
    const [jaipurVis, ajmerVis, pushkarVis] = await Promise.all([
      pollDomForText(aman.page, `Jaipur-${ts}`, 8000, 150),
      pollDomForText(aman.page, `Ajmer-${ts}`, 8000, 150),
      pollDomForText(aman.page, `Pushkar-${ts}`, 8000, 150),
    ]);

    const stopHashes = await Promise.all([
      getContextStateHash(aman.page, tripId, amanId),
      getContextStateHash(riya.page, tripId, riyaId),
      getContextStateHash(karan.page, tripId, karanId),
      getContextStateHash(neha.page, tripId, nehaId),
    ]);
    const stopOrderStrings = new Set(stopHashes.map((h) => JSON.stringify(h.stopOrder)));

    results.push({
      step: '6. Simultaneous 3 middle stop insertions from 3 people',
      status:
        badStopResponses.length === 0 &&
        positionsContiguous &&
        jaipurVis.found &&
        ajmerVis.found &&
        pushkarVis.found &&
        stopOrderStrings.size === 1
          ? 'PASS'
          : 'FAIL',
      proof:
        `responses=${JSON.stringify(stopResponses.map((r) => `${r.actor}:${r.status}`))}, ` +
        `positions=${JSON.stringify(positions)}, contiguous=${positionsContiguous}, ` +
        `finalOrder=${JSON.stringify(postStopSnap.data.stops.map((s) => `${s.position}:${s.name}`))}, ` +
        `domVisible=[${jaipurVis.found},${ajmerVis.found},${pushkarVis.found}], ` +
        `convergedStopOrderCount=${stopOrderStrings.size}`,
    });

    // ------------------------------------------------------------------
    // STEP 7: Save end-of-scenario screenshots for Aman, Riya, Karan, Neha
    // ------------------------------------------------------------------
    currentPhase = 'step-7-screenshots';
    await Promise.all([
      aman.page.evaluate(() => window.scrollTo(0, 0)),
      riya.page.evaluate(() => window.scrollTo(0, 0)),
      karan.page.evaluate(() => window.scrollTo(0, 0)),
      neha.page.evaluate(() => window.scrollTo(0, 0)),
    ]);
    await aman.page.waitForTimeout(300);

    const shotPaths = {
      aman: path.join(SCREENSHOT_DIR, 's1-aman.png'),
      riya: path.join(SCREENSHOT_DIR, 's1-riya.png'),
      karan: path.join(SCREENSHOT_DIR, 's1-karan.png'),
      neha: path.join(SCREENSHOT_DIR, 's1-neha.png'),
    };

    await Promise.all([
      aman.page.screenshot({ path: shotPaths.aman, fullPage: false }),
      riya.page.screenshot({ path: shotPaths.riya, fullPage: false }),
      karan.page.screenshot({ path: shotPaths.karan, fullPage: false }),
      neha.page.screenshot({ path: shotPaths.neha, fullPage: false }),
    ]);

    results.push({
      step: '7. Save end-of-scenario screenshots (4 contexts)',
      status: 'PASS',
      proof: `Saved s1-aman.png (Route), s1-riya.png (Expenses), s1-karan.png (Balances), s1-neha.png (People) in ${SCREENSHOT_DIR}`,
    });

    // Print structured report
    console.log('\n=== SCENARIO 1 RESULTS ===');
    console.log('INVITE_OBSERVATION:', JSON.stringify(inviteObservation, null, 2));
    console.log('TIMING_STATS:', JSON.stringify({
      expenseToRiyaExpensesDOM_ms: expStats,
      expenseToKaranBalancesDOM_ms: balStats,
      stopEditToAmanRouteDOM_ms: stopStats,
      hiddenTabVisibilityReturn_ms: visReturnMs,
    }, null, 2));
    console.log('STEP_TABLE:');
    for (const r of results) {
      console.log(`- [${r.status}] ${r.step} :: ${r.proof}`);
    }
    console.log('SCREENSHOTS:', JSON.stringify(shotPaths, null, 2));
    console.log(`ERRORS_OBSERVED (${errors.length}):`, JSON.stringify(errors, null, 2));

    const anyFail = results.some((r) => r.status === 'FAIL');
    if (anyFail || errors.length > 0) {
      process.exitCode = anyFail ? 1 : 0;
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('SCENARIO 1 FATAL ERROR:', err);
  process.exit(1);
});
