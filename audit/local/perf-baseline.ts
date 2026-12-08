import 'dotenv/config';
import { config } from 'dotenv';
config({ path: '.env.local' });

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { Page } from 'playwright';
import {
  apiJson,
  createTripViaUI,
  createUserContext,
  launchBrowser,
  LOCAL_URL,
  percentile,
  SCREENSHOT_DIR,
  summarizeTimings,
  switchTab,
  type StepResult,
} from './helpers';

interface SummaryResp {
  trip: { id: string; name: string; pinned_note?: string | null };
  totalCostMinor: number;
  expenseCount: number;
  balances: Record<string, { memberId: string; paidMinor: number; consumedMinor: number; netMinor: number }>;
  payments: Array<{ id: string; kind: string; status: string; amount_minor: number; note: string | null }>;
}

interface TripResp {
  trip: { id: string; name: string; join_code: string; pinned_note?: string | null };
  currentMember: { id: string; name: string };
  members: Array<{ id: string; name: string; role: string }>;
  stops: Array<{ id: string; name: string }>;
  expenses: Array<{ id: string; title: string; amount_minor: number }>;
}

async function timedFetchWithTTFB(
  urlPath: string,
  memberId: string,
): Promise<{ status: number; headers: Headers; ttfbMs: number; totalMs: number; bodyText: string }> {
  const t0 = performance.now();
  const res = await fetch(`${LOCAL_URL}${urlPath}`, {
    headers: { 'x-member-id': memberId },
    cache: 'no-store',
  });
  const ttfbMs = Math.round((performance.now() - t0) * 100) / 100;
  const bodyText = await res.text();
  const totalMs = Math.round((performance.now() - t0) * 100) / 100;
  return { status: res.status, headers: res.headers, ttfbMs, totalMs, bodyText };
}

function median(nums: number[]): number {
  return percentile(nums, 50);
}

function visibleTabBtn(page: Page, label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary') {
  return page.locator(`nav button:has-text("${label}"):visible`).first();
}

async function clickVisibleTab(
  page: Page,
  label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary',
) {
  const btn = visibleTabBtn(page, label);
  await btn.waitFor({ state: 'visible', timeout: 15000 });
  await btn.click();
  await page.waitForTimeout(100);
}

async function injectLcpObserver(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __lcpMs: number }).__lcpMs = 0;
    try {
      const obs = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1];
        if (last) {
          (window as unknown as { __lcpMs: number }).__lcpMs = Math.round(last.startTime);
        }
      });
      obs.observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {
      // ignore if unsupported
    }
  });
}

async function getNavMetrics(page: Page): Promise<{ loadMs: number; dclMs: number; lcpMs: number }> {
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const loadMs = nav ? Math.round(nav.loadEventEnd || nav.domComplete || 0) : 0;
    const dclMs = nav ? Math.round(nav.domContentLoadedEventEnd || 0) : 0;
    const lcpMs = (window as unknown as { __lcpMs?: number }).__lcpMs ?? 0;
    return { loadMs, dclMs, lcpMs };
  });
}

async function main() {
  const ts = Date.now();
  const browser = await launchBrowser();
  const steps: StepResult[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  function attachErrorListeners(page: Page, label: string) {
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(`[${label}] ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(`[${label}] ${err.message}`);
    });
  }

  try {
    // =========================================================================
    // 5a. DEMO BASELINE CHECK (single hit of POST /api/demo + s0-demo-balances.png)
    // =========================================================================
    console.log('\n=== 5a. DEMO BASELINE (POST /api/demo) ===');
    let demoTripId = '';
    let demoMemberId = '';
    let demoPostMs = 0;
    let demoClickToBalancesMs = 0;

    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'demo');
      page.on('response', async (res) => {
        if (res.url().endsWith('/api/demo') && res.request().method() === 'POST') {
          const timing = res.request().timing();
          if (timing.responseEnd > 0) demoPostMs = Math.round(timing.responseEnd);
        }
      });

      await page.goto(LOCAL_URL, { waitUntil: 'networkidle' });
      const tDemoStart = performance.now();
      const demoRespPromise = page.waitForResponse(
        (r) => r.url().endsWith('/api/demo') && r.request().method() === 'POST',
      );
      await page.click('button:has-text("Try the demo trip")');
      const demoResp = await demoRespPromise;
      const demoBody = (await demoResp.json()) as { tripId: string; memberId: string };
      demoTripId = demoBody.tripId;
      demoMemberId = demoBody.memberId;
      if (!demoPostMs) demoPostMs = Math.round(performance.now() - tDemoStart);

      await page.waitForURL(/\/trip\/[0-9a-f-]+/i, { timeout: 15000 });
      await clickVisibleTab(page, 'Balances');
      await page.locator('text=Your net balance').waitFor({ state: 'visible', timeout: 15000 });
      await page.locator('text=Settlement plan').waitFor({ state: 'visible', timeout: 15000 });
      demoClickToBalancesMs = Math.round(performance.now() - tDemoStart);

      const summaryCheck = await apiJson<SummaryResp>(`/api/trips/${demoTripId}/summary`, {}, demoMemberId);
      const tripCheck = await apiJson<TripResp>(`/api/trips/${demoTripId}`, {}, demoMemberId);
      const byName = new Map<string, number>();
      for (const m of tripCheck.data.members) {
        byName.set(m.name, summaryCheck.data.balances[m.id]?.netMinor ?? NaN);
      }

      const expected = { Aman: 560000, Riya: -140000, Karan: -430000, Neha: 10000 };
      const exactMatch =
        byName.get('Aman') === expected.Aman &&
        byName.get('Riya') === expected.Riya &&
        byName.get('Karan') === expected.Karan &&
        byName.get('Neha') === expected.Neha;

      const bodyText = await page.locator('main:visible').first().innerText();
      const uiMatch =
        bodyText.includes('Aman') &&
        bodyText.includes('5,600') &&
        bodyText.includes('Riya') &&
        bodyText.includes('1,400') &&
        bodyText.includes('Karan') &&
        bodyText.includes('4,300') &&
        bodyText.includes('Neha') &&
        bodyText.includes('100');

      const shotPath = path.join(SCREENSHOT_DIR, 's0-demo-balances.png');
      await page.screenshot({ path: shotPath, fullPage: true });
      console.log(`Saved screenshot: ${shotPath}`);
      console.log(
        `Demo timings: POST /api/demo=${demoPostMs}ms, click-to-Balances-visible=${demoClickToBalancesMs}ms`,
      );
      console.log('Demo balances minor:', Object.fromEntries(byName));

      steps.push({
        step: '5a. Demo baseline (POST /api/demo < 5s & exact balances)',
        status: demoClickToBalancesMs < 5000 && exactMatch && uiMatch ? 'PASS' : 'FAIL',
        proof: `clickToBalances=${demoClickToBalancesMs}ms (POST=${demoPostMs}ms), minor=${JSON.stringify(
          Object.fromEntries(byName),
        )}, uiMatch=${uiMatch}`,
      });
      await context.close();
    }

    // =========================================================================
    // Create fresh LT-Baseline-<ts> trip via real UI + add Bob + expenses
    // =========================================================================
    console.log('\n=== SETUP FRESH LT-Baseline TRIP VIA UI ===');
    let ltTripId = '';
    let aliceId = '';
    let bobId = '';
    let joinCode = '';
    let flaggedExpId = '';

    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'setup-alice');
      const created = await createTripViaUI(page, {
        name: `LT-Baseline-${ts}`,
        origin: 'Mumbai',
        destination: 'Goa',
        startDate: '2026-12-10',
        endDate: '2026-12-15',
        creatorName: 'Alice',
      });
      ltTripId = created.tripId;
      aliceId = created.memberId;

      const tripData = await apiJson<TripResp>(`/api/trips/${ltTripId}`, {}, aliceId);
      joinCode = tripData.data.trip.join_code;
      await context.close();
    }

    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'setup-bob');
      await page.goto(`${LOCAL_URL}/join?code=${joinCode}`, { waitUntil: 'networkidle' });
      await page.fill('#invite-name', 'Bob');
      await page.click('button[type="submit"]:has-text("Join trip")');
      await page.waitForURL(/\/trip\/[0-9a-f-]+/i, { timeout: 20000 });
      bobId = await page.evaluate((id) => {
        const raw = localStorage.getItem('tripsplit_sessions');
        return raw ? (JSON.parse(raw)[id] as string) : '';
      }, ltTripId);
      await context.close();
    }

    // Align Bob's dates and add 2 baseline expenses so summary/balances have non-zero numbers
    await apiJson(
      `/api/members/${bobId}`,
      { method: 'PATCH', body: JSON.stringify({ joined_on: '2026-12-10', left_on: null }) },
      aliceId,
    );

    const exp1 = await apiJson<{ expense: { id: string } }>(
      `/api/trips/${ltTripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Hotel booking',
          amount: '2000',
          category: 'stay',
          expense_date: '2026-12-10',
          paid_by: aliceId,
          split_type: 'equal',
          participant_ids: [aliceId, bobId],
          requestId: randomUUID(),
        }),
      },
      aliceId,
    );
    flaggedExpId = exp1.data.expense.id;

    await apiJson(
      `/api/trips/${ltTripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Train tickets',
          amount: '1000',
          category: 'transport',
          expense_date: '2026-12-11',
          paid_by: bobId,
          split_type: 'equal',
          participant_ids: [aliceId, bobId],
          requestId: randomUUID(),
        }),
      },
      bobId,
    );
    console.log(`Created LT-Baseline-${ts}: tripId=${ltTripId}, joinCode=${joinCode}`);

    // =========================================================================
    // 1. FIRST-CALL VS WARM TIMING (API TTFB/total + UI Balances cold vs warm)
    // =========================================================================
    console.log('\n=== 1. FIRST-CALL VS WARM TIMING ===');
    // Cold API calls on newly created trip
    const tripCold = await timedFetchWithTTFB(`/api/trips/${ltTripId}`, aliceId);
    const summaryCold = await timedFetchWithTTFB(`/api/trips/${ltTripId}/summary`, aliceId);

    // 5 warm calls each
    const tripWarmTtfb: number[] = [];
    const tripWarmTotal: number[] = [];
    const summaryWarmTtfb: number[] = [];
    const summaryWarmTotal: number[] = [];

    for (let i = 0; i < 5; i++) {
      const r1 = await timedFetchWithTTFB(`/api/trips/${ltTripId}`, aliceId);
      tripWarmTtfb.push(r1.ttfbMs);
      tripWarmTotal.push(r1.totalMs);
      const r2 = await timedFetchWithTTFB(`/api/trips/${ltTripId}/summary`, aliceId);
      summaryWarmTtfb.push(r2.ttfbMs);
      summaryWarmTotal.push(r2.totalMs);
    }

    // UI Balances cold vs warm median of 5 reloads
    let uiBalColdNavMs = 0;
    let uiBalColdTabMs = 0;
    const uiBalWarmNavMs: number[] = [];
    const uiBalWarmTabMs: number[] = [];

    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'ui-bal-perf');
      await page.addInitScript(
        ([tid, mid]) => {
          localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tid]: mid }));
        },
        [ltTripId, aliceId],
      );

      const tCold0 = performance.now();
      await page.goto(`${LOCAL_URL}/trip/${ltTripId}`, { waitUntil: 'domcontentloaded' });
      await visibleTabBtn(page, 'Balances').waitFor({ state: 'visible', timeout: 15000 });
      const tTab0 = performance.now();
      await clickVisibleTab(page, 'Balances');
      await page.locator('text=Your net balance').waitFor({ state: 'visible', timeout: 15000 });
      await page.locator('text=Settlement plan').waitFor({ state: 'visible', timeout: 15000 });
      uiBalColdNavMs = Math.round(performance.now() - tCold0);
      uiBalColdTabMs = Math.round(performance.now() - tTab0);

      for (let i = 0; i < 5; i++) {
        const tW0 = performance.now();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await visibleTabBtn(page, 'Balances').waitFor({ state: 'visible', timeout: 15000 });
        const tWTab0 = performance.now();
        await clickVisibleTab(page, 'Balances');
        await page.locator('text=Your net balance').waitFor({ state: 'visible', timeout: 15000 });
        await page.locator('text=Settlement plan').waitFor({ state: 'visible', timeout: 15000 });
        uiBalWarmNavMs.push(Math.round(performance.now() - tW0));
        uiBalWarmTabMs.push(Math.round(performance.now() - tWTab0));
      }
      await context.close();
    }

    console.log(
      `GET /api/trips/[id] — cold: TTFB=${tripCold.ttfbMs}ms total=${tripCold.totalMs}ms | warm median(5): TTFB=${median(tripWarmTtfb)}ms total=${median(tripWarmTotal)}ms`,
    );
    console.log(
      `GET /api/trips/[id]/summary — cold: TTFB=${summaryCold.ttfbMs}ms total=${summaryCold.totalMs}ms | warm median(5): TTFB=${median(summaryWarmTtfb)}ms total=${median(summaryWarmTotal)}ms`,
    );
    console.log(
      `UI Balances visible — cold: navToBalances=${uiBalColdNavMs}ms (tabClickToVisible=${uiBalColdTabMs}ms) | warm median(5): navToBalances=${median(uiBalWarmNavMs)}ms (tabClickToVisible=${median(uiBalWarmTabMs)}ms)`,
    );

    steps.push({
      step: '1. First-call vs warm timing (API + UI Balances)',
      status: tripCold.status === 200 && summaryCold.status === 200 ? 'PASS' : 'FAIL',
      proof: `trip(cold=${tripCold.ttfbMs}/${tripCold.totalMs}ms, warmMed=${median(tripWarmTtfb)}/${median(tripWarmTotal)}ms); summary(cold=${summaryCold.ttfbMs}/${summaryCold.totalMs}ms, warmMed=${median(summaryWarmTtfb)}/${median(summaryWarmTotal)}ms); UI Balances(cold=${uiBalColdNavMs}ms, warmMed=${median(uiBalWarmNavMs)}ms)`,
    });

    // =========================================================================
    // 2. PAGE LOAD ON 390x844 WITH CDP FAST 4G THROTTLE + LCP
    // =========================================================================
    console.log('\n=== 2. FAST 4G PAGE LOAD + LCP (390x844) ===');
    const fast4gOpts = {
      offline: false,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
      latency: 150,
    };

    // (2a) Landing /
    let landingMetrics = { loadMs: 0, dclMs: 0, lcpMs: 0, dataVisibleMs: 0 };
    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'fast4g-landing');
      await injectLcpObserver(page);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', fast4gOpts);

      const t0 = performance.now();
      await page.goto(LOCAL_URL, { waitUntil: 'load', timeout: 30000 });
      await page.locator('#trip-name').waitFor({ state: 'visible', timeout: 30000 });
      const dataVisibleMs = Math.round(performance.now() - t0);
      const nav = await getNavMetrics(page);
      landingMetrics = { ...nav, dataVisibleMs };
      await context.close();
    }

    // (2b) Trip page /trip/[id] & (2c) Reload on Summary tab
    let trip4gMetrics = { loadMs: 0, dclMs: 0, lcpMs: 0, dataVisibleMs: 0 };
    let reloadSummaryMetrics = { loadMs: 0, dclMs: 0, lcpMs: 0, routeVisibleAfterReloadMs: 0, summaryVisibleAfterClickMs: 0 };
    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'fast4g-trip');
      await injectLcpObserver(page);
      await page.addInitScript(
        ([tid, mid]) => {
          localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tid]: mid }));
        },
        [ltTripId, aliceId],
      );
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', fast4gOpts);

      const t0 = performance.now();
      await page.goto(`${LOCAL_URL}/trip/${ltTripId}`, { waitUntil: 'load', timeout: 30000 });
      await page.locator('h1').waitFor({ state: 'visible', timeout: 30000 });
      await page.locator('text=Mumbai').first().waitFor({ state: 'visible', timeout: 30000 });
      const dataVisibleMs = Math.round(performance.now() - t0);
      const nav = await getNavMetrics(page);
      trip4gMetrics = { ...nav, dataVisibleMs };

      // Switch to Summary tab first
      await clickVisibleTab(page, 'Summary');
      await page.locator('button:has-text("Share summary")').waitFor({ state: 'visible', timeout: 30000 });

      // Reload while on Summary tab
      const tR0 = performance.now();
      await page.reload({ waitUntil: 'load', timeout: 30000 });
      await page.locator('h1').waitFor({ state: 'visible', timeout: 30000 });
      const routeVisibleAfterReloadMs = Math.round(performance.now() - tR0);
      const reloadNav = await getNavMetrics(page);

      const tSum0 = performance.now();
      await clickVisibleTab(page, 'Summary');
      await page.locator('button:has-text("Share summary")').waitFor({ state: 'visible', timeout: 30000 });
      const summaryVisibleAfterClickMs = Math.round(performance.now() - tSum0);

      reloadSummaryMetrics = {
        ...reloadNav,
        routeVisibleAfterReloadMs,
        summaryVisibleAfterClickMs,
      };
      await context.close();
    }

    console.log('Fast 4G Landing /:', JSON.stringify(landingMetrics));
    console.log('Fast 4G Trip /trip/[id]:', JSON.stringify(trip4gMetrics));
    console.log('Fast 4G Reload on Summary tab:', JSON.stringify(reloadSummaryMetrics));

    steps.push({
      step: '2. Fast 4G page load & LCP (Landing, Trip, Summary reload)',
      status: landingMetrics.dataVisibleMs > 0 && trip4gMetrics.dataVisibleMs > 0 ? 'PASS' : 'FAIL',
      proof: `Landing(load=${landingMetrics.loadMs}ms, visible=${landingMetrics.dataVisibleMs}ms, LCP=${landingMetrics.lcpMs}ms); Trip(load=${trip4gMetrics.loadMs}ms, visible=${trip4gMetrics.dataVisibleMs}ms, LCP=${trip4gMetrics.lcpMs}ms); ReloadSummary(load=${reloadSummaryMetrics.loadMs}ms, visible=${reloadSummaryMetrics.routeVisibleAfterReloadMs}ms, LCP=${reloadSummaryMetrics.lcpMs}ms, summaryClick=${reloadSummaryMetrics.summaryVisibleAfterClickMs}ms)`,
    });

    // =========================================================================
    // 3. 8 CONTEXTS POLLING FOR 40s
    // =========================================================================
    console.log('\n=== 3. 8 CONTEXTS POLLING FOR 40s ===');
    // Join 6 more members so we have 8 distinct members in 8 separate contexts
    const memberIds: string[] = [aliceId, bobId];
    for (let i = 3; i <= 8; i++) {
      const jr = await apiJson<{ memberId: string }>('/api/join', {
        method: 'POST',
        body: JSON.stringify({ joinCode, name: `User${i}` }),
      });
      memberIds.push(jr.data.memberId);
    }

    const contexts8: Array<{ context: Awaited<ReturnType<typeof createUserContext>>['context']; page: Page }> = [];
    const reqStartTimes = new WeakMap<object, number>();
    const tripPollLatencies: number[] = [];
    const summaryPollLatencies: number[] = [];
    const allPollLatencies: number[] = [];
    const badStatuses: Array<{ url: string; status: number; body?: string }> = [];
    const failedRequests: string[] = [];

    for (let i = 0; i < 8; i++) {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, `poll-ctx-${i}`);
      await page.addInitScript(
        ([tid, mid]) => {
          localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tid]: mid }));
        },
        [ltTripId, memberIds[i]],
      );

      page.on('request', (req) => {
        if (req.method() === 'GET' && req.url().includes(`/api/trips/${ltTripId}`)) {
          reqStartTimes.set(req, performance.now());
        }
      });
      page.on('requestfinished', async (req) => {
        if (req.method() === 'GET' && req.url().includes(`/api/trips/${ltTripId}`)) {
          const t0 = reqStartTimes.get(req);
          const res = await req.response();
          if (t0 !== undefined && res) {
            const ms = Math.round(performance.now() - t0);
            allPollLatencies.push(ms);
            if (req.url().endsWith('/summary')) {
              summaryPollLatencies.push(ms);
            } else {
              tripPollLatencies.push(ms);
            }
            if (res.status() >= 400) {
              let body = '';
              try {
                body = await res.text();
              } catch {
                // ignore
              }
              badStatuses.push({ url: req.url(), status: res.status(), body });
            }
          }
        }
      });
      page.on('requestfailed', (req) => {
        if (req.url().includes(`/api/trips/${ltTripId}`)) {
          failedRequests.push(`${req.url()}: ${req.failure()?.errorText ?? 'failed'}`);
        }
      });

      await page.goto(`${LOCAL_URL}/trip/${ltTripId}`, { waitUntil: 'load', timeout: 30000 });
      // Half on Balances, half on Summary so both tabs are watched
      await clickVisibleTab(page, i % 2 === 0 ? 'Balances' : 'Summary');
      if (i % 2 === 0) {
        await page.locator('text=Your net balance').waitFor({ state: 'visible', timeout: 20000 });
      } else {
        await page.locator('button:has-text("Share summary")').waitFor({ state: 'visible', timeout: 20000 });
      }
      contexts8.push({ context, page });
    }

    // Poll for 40s, injecting 1 new expense at t=15s to verify convergence & zero stale/flicker
    let expenseInjected = false;
    let injectionTime = 0;
    const sawNewTotalAt: number[] = new Array(8).fill(-1);
    let flickerCount = 0;
    const pollStart = performance.now();

    while (performance.now() - pollStart < 40_000) {
      const elapsed = performance.now() - pollStart;
      if (!expenseInjected && elapsed >= 15_000) {
        expenseInjected = true;
        injectionTime = performance.now();
        await apiJson(
          `/api/trips/${ltTripId}/expenses`,
          {
            method: 'POST',
            body: JSON.stringify({
              title: 'Mid-poll snacks',
              amount: '500',
              category: 'food',
              expense_date: '2026-12-12',
              paid_by: aliceId,
              split_type: 'equal',
              participant_ids: [aliceId, bobId],
              requestId: randomUUID(),
            }),
          },
          aliceId,
        );
        console.log('Injected 500 INR expense at t=15s (total should go 3,000 -> 3,500)');
      }

      for (let i = 0; i < 8; i++) {
        const text = await contexts8[i].page.locator('main:visible').first().innerText().catch(() => '');
        // Check for skeleton/error flicker
        if (text.includes('Could not load') || text.includes('NaN')) {
          flickerCount++;
        }
        const hasNewVal =
          i % 2 === 0
            ? text.includes('750') // Alice net goes +500 -> +750
            : text.includes('3,500'); // Summary total goes 3,000 -> 3,500
        if (hasNewVal && sawNewTotalAt[i] === -1) {
          sawNewTotalAt[i] = Math.round(performance.now() - injectionTime);
        } else if (sawNewTotalAt[i] !== -1 && !hasNewVal) {
          flickerCount++;
        }
      }

      await contexts8[0].page.waitForTimeout(1000);
    }

    for (const c of contexts8) {
      await c.context.close();
    }

    const combinedSummary = summarizeTimings(allPollLatencies);
    const tripPollSummary = summarizeTimings(tripPollLatencies);
    const sumPollSummary = summarizeTimings(summaryPollLatencies);
    const errors429or5xx = badStatuses.filter((b) => b.status === 429 || b.status >= 500);
    const allConverged = sawNewTotalAt.every((t) => t > 0);

    console.log('8-context 40s polling combined:', JSON.stringify(combinedSummary));
    console.log('  /api/trips/[id]:', JSON.stringify(tripPollSummary));
    console.log('  /api/trips/[id]/summary:', JSON.stringify(sumPollSummary));
    console.log('  badStatuses:', JSON.stringify(badStatuses), 'failedRequests:', JSON.stringify(failedRequests));
    console.log('  convergence ms after expense added:', JSON.stringify(sawNewTotalAt), 'flickerCount:', flickerCount);

    steps.push({
      step: '3. 8 contexts polling 40s (latency, errors, convergence, no flicker)',
      status:
        errors429or5xx.length === 0 &&
        badStatuses.length === 0 &&
        failedRequests.length === 0 &&
        allConverged &&
        flickerCount === 0
          ? 'PASS'
          : 'FAIL',
      proof: `requests=${combinedSummary.count} (p50=${combinedSummary.p50}ms, p95=${combinedSummary.p95}ms, max=${combinedSummary.max}ms), 429/5xx=${errors429or5xx.length}, failed=${failedRequests.length}, convergenceMs=${JSON.stringify(
        sawNewTotalAt,
      )}, flicker=${flickerCount}`,
    });

    // =========================================================================
    // 4. HIDDEN-TAB TEST (30s)
    // =========================================================================
    console.log('\n=== 4. HIDDEN-TAB TEST (30s) ===');
    let hiddenReqs = 0;
    let visibleAfterBringToFront = 'unknown';
    let resumedReqs = 0;
    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'hidden-tab');
      await page.addInitScript(
        ([tid, mid]) => {
          localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tid]: mid }));
        },
        [ltTripId, aliceId],
      );
      await page.goto(`${LOCAL_URL}/trip/${ltTripId}`, { waitUntil: 'load', timeout: 30000 });
      await page.locator('h1').waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(1000);

      // First check whether opening a 2nd tab in headless Chromium changes visibilityState
      const tab2 = await context.newPage();
      await tab2.goto('about:blank');
      await tab2.bringToFront();
      visibleAfterBringToFront = await page.evaluate(() => document.visibilityState);
      await tab2.close();

      // Now explicitly simulate browser tab going hidden via visibilityState + visibilitychange
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForTimeout(300);

      let countingHidden = true;
      let countingResumed = false;
      page.on('request', (req) => {
        if (req.method() === 'GET' && req.url().includes(`/api/trips/${ltTripId}`)) {
          if (countingHidden) hiddenReqs++;
          if (countingResumed) resumedReqs++;
        }
      });

      await page.waitForTimeout(30_000);
      countingHidden = false;

      // Restore visibility and verify immediate refresh + polling resumes
      countingResumed = true;
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        Object.defineProperty(document, 'hidden', { value: false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForTimeout(5000);
      countingResumed = false;

      await context.close();
    }
    console.log(
      `Hidden-tab 30s: bringToFront visibilityState=${visibleAfterBringToFront}; hiddenReqs(30s)=${hiddenReqs}; resumedReqs(5s)=${resumedReqs}`,
    );

    steps.push({
      step: '4. Hidden-tab test (0 polling requests over 30s, resumes on visible)',
      status: hiddenReqs === 0 && resumedReqs >= 2 ? 'PASS' : 'FAIL',
      proof: `bringToFrontState=${visibleAfterBringToFront}; hiddenRequests30s=${hiddenReqs}; resumedRequests5s=${resumedReqs}`,
    });

    // =========================================================================
    // 5b. API HEADERS, ERROR BODY SANITY & XSS / QUOTE ESCAPING
    // =========================================================================
    console.log('\n=== 5b. HEADERS, ERROR BODIES & XSS ESCAPING ===');
    const hdrTrip = await timedFetchWithTTFB(`/api/trips/${ltTripId}`, aliceId);
    const hdrSummary = await timedFetchWithTTFB(`/api/trips/${ltTripId}/summary`, aliceId);
    const ccTrip = hdrTrip.headers.get('cache-control') ?? '';
    const ccSummary = hdrSummary.headers.get('cache-control') ?? '';

    const errProbes = [
      await apiJson('/api/trips/not-a-uuid', {}, aliceId),
      await apiJson(`/api/trips/${ltTripId}`, {}),
      await apiJson(`/api/trips/${ltTripId}`, {}, randomUUID()),
      await apiJson(`/api/trips/${randomUUID()}`, {}, aliceId),
      await apiJson(`/api/trips/${ltTripId}/expenses`, { method: 'POST', body: 'not-json' }, aliceId),
      await apiJson(
        `/api/trips/${ltTripId}/expenses`,
        { method: 'POST', body: JSON.stringify({ title: '', amount: '-5' }) },
        aliceId,
      ),
    ];
    const leakPattern = /(SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|postgres:\/\/|eyJhbGci|\bat\s+\S+\s+\(|node_modules|\.tsx?:[0-9]+)/i;
    const leakedBodies = errProbes.filter((p) => leakPattern.test(JSON.stringify(p.data)));

    // XSS & quotes test across trip name, member name (<=40 chars), stop name/notes, expense title
    const xssPayload = `<script>window.__xss=1</script> "Quoted" 'Single'`;
    const xssShort = `<script>window.__xss2=1</script> "Q"`;
    const tripGetBeforeStop = await apiJson<TripResp>(`/api/trips/${ltTripId}`, {}, aliceId);
    const firstStopId = tripGetBeforeStop.data.stops[0]?.id;

    const pTripXss = await apiJson(
      `/api/trips/${ltTripId}`,
      { method: 'PATCH', body: JSON.stringify({ name: `LT-${ts} ${xssPayload}` }) },
      aliceId,
    );
    const pMemXss = await apiJson(
      `/api/members/${bobId}`,
      { method: 'PATCH', body: JSON.stringify({ name: xssShort }) },
      aliceId,
    );
    const pStopXss = firstStopId
      ? await apiJson(
          `/api/trips/${ltTripId}/stops`,
          {
            method: 'POST',
            body: JSON.stringify({
              afterStopId: firstStopId,
              name: `Stop ${xssShort}`,
              notes: xssPayload,
            }),
          },
          aliceId,
        )
      : { status: 0 };
    const pExpXss = await apiJson(
      `/api/trips/${ltTripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: xssPayload,
          amount: '100',
          category: 'food',
          expense_date: '2026-12-12',
          paid_by: aliceId,
          split_type: 'equal',
          participant_ids: [aliceId, bobId],
          requestId: randomUUID(),
        }),
      },
      aliceId,
    );

    let xssTriggered = false;
    let xssScriptElementCount = -1;
    let xssEscapedVisible = false;
    let xssDetails = '';
    {
      const { context, page } = await createUserContext(browser, 390, 844);
      attachErrorListeners(page, 'xss-check');
      page.on('dialog', async (d) => {
        xssTriggered = true;
        await d.dismiss();
      });
      await page.addInitScript(
        ([tid, mid]) => {
          localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tid]: mid }));
        },
        [ltTripId, aliceId],
      );
      await page.goto(`${LOCAL_URL}/trip/${ltTripId}`, { waitUntil: 'load', timeout: 30000 });
      await page.locator('h1').waitFor({ state: 'visible', timeout: 20000 });
      const headerText = await page.locator('header').first().innerText();
      const routeText = await page.locator('main:visible').first().innerText();

      await clickVisibleTab(page, 'Expenses');
      await page.locator('text=Hotel booking').waitFor({ state: 'visible', timeout: 20000 });
      const expText = await page.locator('main:visible').first().innerText();

      await clickVisibleTab(page, 'People');
      await page.locator('text=Alice').first().waitFor({ state: 'visible', timeout: 20000 });
      const peopleText = await page.locator('main:visible').first().innerText();

      const winXss = await page.evaluate(() =>
        Boolean(
          (window as unknown as { __xss?: unknown; __xss2?: unknown }).__xss ||
            (window as unknown as { __xss?: unknown; __xss2?: unknown }).__xss2,
        ),
      );
      if (winXss) xssTriggered = true;
      xssScriptElementCount = await page.locator('header script, main script').count();

      const headerOk = headerText.includes('<script>window.__xss=1</script>') && headerText.includes('"Quoted"');
      const routeOk = routeText.includes(xssShort) && routeText.includes(xssPayload);
      const expOk = expText.includes(xssPayload);
      const peopleOk = peopleText.includes(xssShort);
      xssEscapedVisible = headerOk && routeOk && expOk && peopleOk;
      xssDetails = `statuses=[trip:${pTripXss.status},mem:${pMemXss.status},stop:${pStopXss.status},exp:${pExpXss.status}] visible=[header:${headerOk},route:${routeOk},exp:${expOk},people:${peopleOk}]`;

      await context.close();
    }

    console.log(`Cache-Control: trip="${ccTrip}", summary="${ccSummary}"`);
    console.log(`Error probes count=${errProbes.length}, leaks=${leakedBodies.length}`);
    console.log(`XSS check: triggered=${xssTriggered}, scriptTagsInDom=${xssScriptElementCount}, escapedVisible=${xssEscapedVisible} (${xssDetails})`);

    steps.push({
      step: '5b. Cache-Control: no-store, clean errors, XSS/quote escaping',
      status:
        ccTrip.includes('no-store') &&
        ccSummary.includes('no-store') &&
        leakedBodies.length === 0 &&
        !xssTriggered &&
        xssScriptElementCount === 0 &&
        xssEscapedVisible
          ? 'PASS'
          : 'FAIL',
      proof: `ccTrip="${ccTrip}", ccSummary="${ccSummary}", errLeaks=${leakedBodies.length}, xssTriggered=${xssTriggered}, scriptTags=${xssScriptElementCount}, ${xssDetails}`,
    });

    // =========================================================================
    // 5c. EXTRAS CHECK (payments, advances, trip_updates, pinned_note)
    // =========================================================================
    console.log('\n=== 5c. EXTRAS CHECK ===');
    // 1. Payment (settlement pending -> confirmed)
    const payRes = await apiJson<{ payment: { id: string; status: string } }>(
      `/api/trips/${ltTripId}/payments`,
      {
        method: 'POST',
        body: JSON.stringify({
          from_member_id: bobId,
          to_member_id: aliceId,
          amount: '250',
          kind: 'settlement',
          note: 'LT settlement',
          requestId: randomUUID(),
        }),
      },
      bobId,
    );
    const payConfirmRes = await apiJson<{ payment: { id: string; status: string } }>(
      `/api/payments/${payRes.data.payment.id}`,
      { method: 'PATCH', body: JSON.stringify({ status: 'confirmed' }) },
      aliceId,
    );

    // 2. Advance
    const advRes = await apiJson<{ payment: { id: string; kind: string; status: string } }>(
      `/api/trips/${ltTripId}/payments`,
      {
        method: 'POST',
        body: JSON.stringify({
          from_member_id: bobId,
          to_member_id: aliceId,
          amount: '400',
          kind: 'advance',
          note: 'LT advance',
          auto_confirm: true,
          requestId: randomUUID(),
        }),
      },
      aliceId,
    );

    // Verify both appear in /summary
    const sumAfterExtras = await apiJson<SummaryResp>(`/api/trips/${ltTripId}/summary`, {}, aliceId);
    const hasSettlement = sumAfterExtras.data.payments?.some(
      (p) => p.id === payRes.data.payment.id && p.kind === 'settlement' && p.status === 'confirmed',
    );
    const hasAdvance = sumAfterExtras.data.payments?.some(
      (p) => p.id === advRes.data.payment.id && p.kind === 'advance' && p.status === 'confirmed',
    );

    // 3. Pinned note via PATCH + GET
    const pinnedText = `LT pinned note ${ts}`;
    const patchNote = await apiJson<{ trip: { pinned_note?: string | null } }>(
      `/api/trips/${ltTripId}`,
      { method: 'PATCH', body: JSON.stringify({ pinned_note: pinnedText }) },
      aliceId,
    );
    const getNote = await apiJson<TripResp>(`/api/trips/${ltTripId}`, {}, aliceId);
    const pinnedOk = patchNote.status === 200 && getNote.data.trip.pinned_note === pinnedText;

    // 4. trip_updates (activity entry via POST /api/expenses/[id]/flag)
    const flagRes = await apiJson<{ flag: { id: string } }>(
      `/api/expenses/${flaggedExpId}/flag`,
      { method: 'POST', body: JSON.stringify({ note: 'Verify hotel receipt' }) },
      bobId,
    );
    let tripUpdatesOk = false;
    let tripUpdatesCount = 0;
    const sbUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (sbUrl && sbKey) {
      const sb = createClient(sbUrl, sbKey);
      const { data: updRows } = await sb
        .from('trip_updates')
        .select('id, kind, message')
        .eq('trip_id', ltTripId);
      tripUpdatesCount = updRows?.length ?? 0;
      tripUpdatesOk = flagRes.status === 201 && tripUpdatesCount > 0;
    }

    console.log(
      `Extras: payments=${hasSettlement}, advances=${hasAdvance}, pinned_note=${pinnedOk}, trip_updates=${tripUpdatesOk} (rows=${tripUpdatesCount})`,
    );

    steps.push({
      step: '5c. Extras (payments, advances, trip_updates, pinned_note)',
      status: hasSettlement && hasAdvance && pinnedOk && tripUpdatesOk ? 'PASS' : 'FAIL',
      proof: `paymentConfirmed=${hasSettlement}, advanceConfirmed=${hasAdvance}, pinned_note=${pinnedOk}, trip_updates=${tripUpdatesOk} (flagStatus=${flagRes.status}, rows=${tripUpdatesCount})`,
    });

    // Summary report
    console.log('\n================ RESULT SUMMARY ================');
    for (const s of steps) {
      console.log(`[${s.status}] ${s.step} -> ${s.proof}`);
    }
    console.log(`Console errors: ${consoleErrors.length}`);
    if (consoleErrors.length) console.log(consoleErrors.join('\n'));
    console.log(`Page errors: ${pageErrors.length}`);
    if (pageErrors.length) console.log(pageErrors.join('\n'));

    const anyFail = steps.some((s) => s.status === 'FAIL') || pageErrors.length > 0;
    process.exitCode = anyFail ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
