import path from 'node:path';
import type { BrowserContext, Page } from 'playwright';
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

async function switchTabVisible(
  page: Page,
  label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary',
) {
  const navBtn = page.locator(`nav button:has-text("${label}"):visible`).first();
  await navBtn.click();
  await page.waitForTimeout(150);
}

interface ErrorLog {
  consoleErrors: Array<{ label: string; text: string }>;
  pageErrors: Array<{ label: string; text: string }>;
  unexpectedHttpErrors: Array<{ label: string; url: string; status: number }>;
  expectedHttpErrors: Array<{ label: string; url: string; status: number }>;
}

function attachListeners(
  page: Page,
  label: string,
  logs: ErrorLog,
  expectedStatuses: Set<number> = new Set(),
) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Browser logs "Failed to load resource: the server responded with a status of 404/409/403" for expected negative tests
      if (expectedStatuses.size > 0 && /status of (400|403|404|409)/.test(text)) {
        return;
      }
      logs.consoleErrors.push({ label, text });
    }
  });
  page.on('pageerror', (err) => {
    logs.pageErrors.push({ label, text: err.message });
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status >= 400) {
      if (expectedStatuses.has(status)) {
        logs.expectedHttpErrors.push({ label, url: res.url(), status });
      } else {
        logs.unexpectedHttpErrors.push({ label, url: res.url(), status });
      }
    }
  });
}

async function detectActiveTab(page: Page): Promise<string> {
  // Mobile bottom nav (sm:hidden at 390x844) or desktop nav
  const activeMobileBtn = page.locator('nav[aria-label="Mobile trip navigation"] button.font-bold');
  if ((await activeMobileBtn.count()) > 0) {
    return (await activeMobileBtn.first().innerText()).trim();
  }
  const activeDesktopBtn = page.locator('nav[aria-label="Trip sections"] button.font-bold');
  if ((await activeDesktopBtn.count()) > 0) {
    return (await activeDesktopBtn.first().innerText()).trim();
  }
  return 'UNKNOWN';
}

async function main() {
  const ts = Date.now();
  const trip1Name = `LT-Invite-${ts}`;
  const trip2Name = `LT-Second-${ts}`;
  const scratchName = `LT-Scratch-${ts}`;

  const steps: StepResult[] = [];
  const timingsMs: number[] = [];
  const actionTimings: Record<string, number> = {};
  const logs: ErrorLog = {
    consoleErrors: [],
    pageErrors: [],
    unexpectedHttpErrors: [],
    expectedHttpErrors: [],
  };
  const screenshots: string[] = [];
  const contexts: BrowserContext[] = [];

  const browser = await launchBrowser();

  async function timed<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const t0 = performance.now();
    const res = await fn();
    const ms = Math.round(performance.now() - t0);
    timingsMs.push(ms);
    actionTimings[name] = ms;
    return res;
  }

  try {
    // =========================================================================
    // STEP 1: Create trip "LT-Invite-<ts>" as Aman and get invite link
    // =========================================================================
    const { context: amanCtx, page: amanPage } = await createUserContext(browser, 390, 844);
    contexts.push(amanCtx);
    await amanCtx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: LOCAL_URL });
    attachListeners(amanPage, 'aman', logs);

    const today = new Date().toISOString().slice(0, 10);
    const { tripId: trip1Id, memberId: amanMemberId } = await timed('1.create_trip_1', () =>
      createTripViaUI(amanPage, {
        name: trip1Name,
        origin: 'Delhi',
        destination: 'Jaipur',
        startDate: today,
        endDate: today,
        creatorName: 'Aman',
      }),
    );

    await switchTabVisible(amanPage, 'People');
    await amanPage.click('button:has-text("Invite")');
    await amanPage.waitForSelector('text=Join code', { timeout: 10000 });
    const joinCode = (
      await amanPage.locator('div:has(> p:text-is("Join code")) p.tabular-amount').innerText()
    ).trim();

    await amanPage.click('button:has-text("Copy link")');
    const copiedLink = await amanPage.evaluate(async () => {
      try {
        return await navigator.clipboard.readText();
      } catch {
        return '';
      }
    });
    const invitePath = `/join?code=${joinCode}`;
    const inviteUrl = `${LOCAL_URL}${invitePath}`;

    // Close Invite bottom sheet
    await amanPage.keyboard.press('Escape');
    await amanPage.waitForTimeout(150);

    const step1Pass =
      Boolean(trip1Id) &&
      Boolean(amanMemberId) &&
      /^[A-Z0-9]{6}$/.test(joinCode) &&
      (copiedLink === inviteUrl || copiedLink === '');
    steps.push({
      step: '1. Create trip & get invite link',
      status: step1Pass ? 'PASS' : 'FAIL',
      proof: `tripId=${trip1Id}, joinCode=${joinCode}, invitePath=${invitePath}, copiedLink=${copiedLink || '(clipboard unavailable)'}`,
    });

    // =========================================================================
    // STEP 2a: Open invite link in fresh context -> prefilled & usable; test wrong code "XXXXXX"
    // =========================================================================
    const { context: guestCtx1, page: guestPage1 } = await createUserContext(browser, 390, 844);
    contexts.push(guestCtx1);
    const expected404 = new Set([404]);
    attachListeners(guestPage1, 'guest-wrong-code', logs, expected404);

    await timed('2a.open_invite_link', async () => {
      await guestPage1.goto(inviteUrl, { waitUntil: 'networkidle' });
    });
    const prefilledVal = await guestPage1.inputValue('#invite-code');
    const isCodeUsable = prefilledVal === joinCode;

    // Test wrong code "XXXXXX"
    await guestPage1.fill('#invite-code', 'XXXXXX');
    await guestPage1.fill('#invite-name', 'WrongCodeUser');
    const wrongCodeRespPromise = guestPage1.waitForResponse((r) => r.url().includes('/api/join'));
    await timed('2a.submit_wrong_code', async () => {
      await guestPage1.click('button[type="submit"]:has-text("Join trip")');
    });
    const wrongCodeResp = await wrongCodeRespPromise;
    const wrongCodeStatus = wrongCodeResp.status();
    await guestPage1.waitForSelector('form p', { timeout: 5000 });
    const wrongCodeErrorText = (await guestPage1.locator('form p').first().innerText()).trim();

    steps.push({
      step: '2a. Prefilled invite link & wrong code ("XXXXXX")',
      status:
        isCodeUsable && wrongCodeStatus === 404 && wrongCodeErrorText.length > 0 ? 'PASS' : 'FAIL',
      proof: `prefilled="${prefilledVal}" (expected "${joinCode}"), wrongCodeHTTP=${wrongCodeStatus}, error="${wrongCodeErrorText}"`,
    });

    // =========================================================================
    // STEP 2b: Join with lowercase code (code.toLowerCase())
    // =========================================================================
    const { context: riyaCtx, page: riyaPage } = await createUserContext(browser, 390, 844);
    contexts.push(riyaCtx);
    attachListeners(riyaPage, 'riya-lowercase', logs);

    const lowerCode = joinCode.toLowerCase();
    await riyaPage.goto(`${LOCAL_URL}/join?code=${lowerCode}`, { waitUntil: 'networkidle' });
    const prefilledLower = await riyaPage.inputValue('#invite-code');
    // Also explicitly fill lowercase in the input to verify onChange uppercases it
    await riyaPage.fill('#invite-code', lowerCode);
    const afterFillLower = await riyaPage.inputValue('#invite-code');
    await riyaPage.fill('#invite-name', 'Riya');
    const lowerRespPromise = riyaPage.waitForResponse((r) => r.url().includes('/api/join'));
    await timed('2b.join_lowercase', async () => {
      await riyaPage.click('button[type="submit"]:has-text("Join trip")');
      await riyaPage.waitForURL(new RegExp(`/trip/${trip1Id}`), { timeout: 15000 });
    });
    const lowerResp = await lowerRespPromise;
    const riyaMemberId = await riyaPage.evaluate((id) => {
      const map = JSON.parse(localStorage.getItem('tripsplit_sessions') || '{}');
      return map[id] || '';
    }, trip1Id);

    steps.push({
      step: '2b. Join with lowercase code',
      status: lowerResp.status() === 201 && Boolean(riyaMemberId) ? 'PASS' : 'FAIL',
      proof: `query="${lowerCode}" -> prefilled="${prefilledLower}", typed="${lowerCode}" -> input="${afterFillLower}", HTTP=${lowerResp.status()}, memberId=${riyaMemberId}`,
    });

    // =========================================================================
    // STEP 2c: Join with spaces (" " + code + " ")
    // =========================================================================
    const { context: spaceCtx, page: spacePage } = await createUserContext(browser, 390, 844);
    contexts.push(spaceCtx);
    attachListeners(spacePage, 'spaces-code', logs, new Set([400, 404]));

    const paddedCode = ` ${joinCode} `;
    await spacePage.goto(`${LOCAL_URL}/join`, { waitUntil: 'networkidle' });
    await spacePage.fill('#invite-code', paddedCode);
    const inputValAfterPaddedFill = await spacePage.inputValue('#invite-code');
    await spacePage.fill('#invite-name', 'Kabir');

    const spaceRespPromise = spacePage.waitForResponse((r) => r.url().includes('/api/join'));
    await timed('2c.join_with_spaces_ui', async () => {
      await spacePage.click('button[type="submit"]:has-text("Join trip")');
    });
    const spaceResp = await spaceRespPromise;
    const spaceStatus = spaceResp.status();
    let spaceUiError = '';
    if (spaceStatus >= 400) {
      await spacePage.waitForSelector('form p', { timeout: 5000 });
      spaceUiError = (await spacePage.locator('form p').first().innerText()).trim();
    } else {
      await spacePage.waitForURL(new RegExp(`/trip/${trip1Id}`), { timeout: 15000 });
    }

    // Also test API directly with padded code to distinguish UI maxLength=6 truncation from API trim()
    const spaceApiRes = await apiJson<{ tripId?: string; memberId?: string; error?: string }>(
      '/api/join',
      {
        method: 'POST',
        body: JSON.stringify({ joinCode: paddedCode, name: 'KabirSpaceAPI' }),
      },
    );

    steps.push({
      step: '2c. Join with spaces (" " + code + " ")',
      status: spaceStatus === 201 ? 'PASS' : 'FAIL',
      proof:
        `UI input value after fill("${paddedCode}")="${inputValAfterPaddedFill}" (maxLength=6 truncates leading space + last char!), ` +
        `UI HTTP=${spaceStatus}, UI error="${spaceUiError}"; ` +
        `API direct with "${paddedCode}" HTTP=${spaceApiRes.status} (backend trims, UI maxLength=6 breaks paste with leading space)`,
    });

    // =========================================================================
    // STEP 2d: Closed trip code -> reject with clear message
    // =========================================================================
    const { context: scratchCtx, page: scratchPage } = await createUserContext(browser, 390, 844);
    contexts.push(scratchCtx);
    attachListeners(scratchPage, 'scratch-admin', logs);

    const { tripId: scratchTripId, memberId: scratchMemberId } = await createTripViaUI(
      scratchPage,
      {
        name: scratchName,
        origin: 'Mumbai',
        destination: 'Pune',
        startDate: today,
        endDate: today,
        creatorName: 'ScratchAdmin',
      },
    );

    // Get scratch join code
    const scratchTripRes = await apiJson<{ trip: { join_code: string } }>(
      `/api/trips/${scratchTripId}`,
      {},
      scratchMemberId,
    );
    const scratchCode = scratchTripRes.data.trip.join_code;

    // Add 1 expense via API so SummaryTab renders the "Close trip" button
    const expRes = await apiJson(
      `/api/trips/${scratchTripId}/expenses`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Tea',
          amount: '50',
          category: 'food',
          expense_date: today,
          paid_by: scratchMemberId,
          split_type: 'equal',
          participant_ids: [scratchMemberId],
        }),
      },
      scratchMemberId,
    );
    if (expRes.status !== 201) {
      throw new Error(`Failed to add scratch expense: ${expRes.status} ${JSON.stringify(expRes.data)}`);
    }

    await scratchPage.reload({ waitUntil: 'networkidle' });
    await switchTabVisible(scratchPage, 'Summary');
    await scratchPage.waitForSelector('button:has-text("Close trip")', { timeout: 10000 });
    await scratchPage.click('button:has-text("Close trip")');
    // Confirm inside ConfirmSheet
    const confirmCloseBtn = scratchPage.locator('div[role="dialog"] button:has-text("Close trip")');
    const closeRespPromise = scratchPage.waitForResponse((r) => r.url().includes('/close'));
    await confirmCloseBtn.click();
    const closeResp = await closeRespPromise;
    if (closeResp.status() !== 200) {
      throw new Error(`Failed to close scratch trip: HTTP ${closeResp.status()}`);
    }
    await scratchPage.waitForSelector('button:has-text("Reopen")', { timeout: 10000 });

    // Try joining closed trip in fresh context
    const { context: closedJoinCtx, page: closedJoinPage } = await createUserContext(
      browser,
      390,
      844,
    );
    contexts.push(closedJoinCtx);
    attachListeners(closedJoinPage, 'closed-join', logs, new Set([400, 403, 409]));

    await closedJoinPage.goto(`${LOCAL_URL}/join?code=${scratchCode}`, {
      waitUntil: 'networkidle',
    });
    await closedJoinPage.fill('#invite-name', 'LateJoiner');
    const closedRespPromise = closedJoinPage.waitForResponse((r) => r.url().includes('/api/join'));
    await timed('2d.join_closed_trip', async () => {
      await closedJoinPage.click('button[type="submit"]:has-text("Join trip")');
    });
    const closedResp = await closedRespPromise;
    const closedStatus = closedResp.status();
    await closedJoinPage.waitForSelector('form p', { timeout: 5000 });
    const closedErrorText = (await closedJoinPage.locator('form p').first().innerText()).trim();

    steps.push({
      step: '2d. Join closed trip rejected',
      status: closedStatus === 409 && closedErrorText.toLowerCase().includes('closed') ? 'PASS' : 'FAIL',
      proof: `scratchTripId=${scratchTripId}, scratchCode=${scratchCode}, HTTP=${closedStatus}, error="${closedErrorText}"`,
    });

    // =========================================================================
    // STEP 3: Same person opens link twice in same context + different person same name (409)
    // =========================================================================
    // 3a: Riya (same context) opens invite link again
    const riyaListenersExpected = new Set([409]);
    // Re-attach response listener note: riyaPage already has listener without 409; let's open a second tab in riyaCtx with 409 expected so unexpectedHttpErrors stays clean
    const riyaPage2 = await riyaCtx.newPage();
    attachListeners(riyaPage2, 'riya-reopen-link', logs, riyaListenersExpected);

    await riyaPage2.goto(inviteUrl, { waitUntil: 'networkidle' });
    const reopenedHeading = (await riyaPage2.locator('h1, h2, h3').first().innerText()).trim();
    const hasJoinFormAgain = await riyaPage2.locator('#invite-name').isVisible();
    // Try submitting same name "Riya"
    let samePersonSameNameStatus = 0;
    let samePersonSameNameError = '';
    if (hasJoinFormAgain) {
      await riyaPage2.fill('#invite-name', 'Riya');
      const dupPromise = riyaPage2.waitForResponse((r) => r.url().includes('/api/join'));
      await riyaPage2.click('button[type="submit"]:has-text("Join trip")');
      const dupResp = await dupPromise;
      samePersonSameNameStatus = dupResp.status();
      await riyaPage2.waitForSelector('form p', { timeout: 5000 });
      samePersonSameNameError = (await riyaPage2.locator('form p').first().innerText()).trim();
    }

    // Check member count via API to confirm no duplicate Riya was created
    const membersAfterDupRes = await apiJson<{ members: Array<{ id: string; name: string }> }>(
      `/api/trips/${trip1Id}`,
      {},
      amanMemberId,
    );
    const riyaCount = (membersAfterDupRes.data.members || []).filter(
      (m) => m.name.toLowerCase() === 'riya',
    ).length;

    // 3b: Different person uses same display name ("Aman")
    const { context: dupNameCtx, page: dupNamePage } = await createUserContext(browser, 390, 844);
    contexts.push(dupNameCtx);
    attachListeners(dupNamePage, 'different-person-same-name', logs, new Set([409]));

    await dupNamePage.goto(inviteUrl, { waitUntil: 'networkidle' });
    await dupNamePage.fill('#invite-name', 'aman');
    const diffDupPromise = dupNamePage.waitForResponse((r) => r.url().includes('/api/join'));
    await timed('3b.duplicate_name_409', async () => {
      await dupNamePage.click('button[type="submit"]:has-text("Join trip")');
    });
    const diffDupResp = await diffDupPromise;
    const diffDupStatus = diffDupResp.status();
    await dupNamePage.waitForSelector('form p', { timeout: 5000 });
    const diffDupError = (await dupNamePage.locator('form p').first().innerText()).trim();

    steps.push({
      step: '3a. Same person opens invite link twice in same context',
      status: riyaCount === 1 && samePersonSameNameStatus === 409 ? 'PASS' : 'FAIL',
      proof:
        `Reopening /join?code=${joinCode} in existing session does NOT auto-redirect to trip (shows "${reopenedHeading}" form again); ` +
        `submitting "Riya" returns HTTP=${samePersonSameNameStatus} ("${samePersonSameNameError}"); riyaMemberCount=${riyaCount}. ` +
        `Note: entering a different name in the same context would create a second member.`,
    });

    steps.push({
      step: '3b. Different person uses same display name ("aman")',
      status: diffDupStatus === 409 && diffDupError.length > 0 ? 'PASS' : 'FAIL',
      proof: `HTTP=${diffDupStatus}, error="${diffDupError}"`,
    });

    // =========================================================================
    // STEP 4: Cleared site data (empty localStorage) + non-member access to /trip/<id>
    // =========================================================================
    const { context: emptyCtx, page: emptyPage } = await createUserContext(browser, 390, 844);
    contexts.push(emptyCtx);
    attachListeners(emptyPage, 'no-storage', logs);

    await timed('4a.open_trip_empty_storage', async () => {
      await emptyPage.goto(`${LOCAL_URL}/trip/${trip1Id}`, { waitUntil: 'networkidle' });
    });
    const emptyBodyText = (await emptyPage.locator('body').innerText()).trim();
    const joinBtnHref = await emptyPage.locator('a:has-text("Join with code")').getAttribute('href');
    const homeBtnHref = await emptyPage.locator('a:has-text("Return home")').getAttribute('href');
    const leaksTrip1Name = emptyBodyText.includes(trip1Name) || emptyBodyText.includes('Aman');

    const noStorageShot = path.join(SCREENSHOT_DIR, 's2-no-storage.png');
    await emptyPage.screenshot({ path: noStorageShot, fullPage: true });
    screenshots.push(noStorageShot);

    // 4b: Non-member with invalid/foreign memberId in localStorage
    const { context: nonMemberCtx, page: nonMemberPage } = await createUserContext(browser, 390, 844);
    contexts.push(nonMemberCtx);
    attachListeners(nonMemberPage, 'non-member', logs, new Set([403]));

    await nonMemberPage.goto(LOCAL_URL, { waitUntil: 'domcontentloaded' });
    await nonMemberPage.evaluate(
      ({ tId, fakeMId }) => {
        localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tId]: fakeMId }));
      },
      { tId: trip1Id, fakeMId: scratchMemberId },
    );
    await nonMemberPage.goto(`${LOCAL_URL}/trip/${trip1Id}`, { waitUntil: 'networkidle' });
    const nonMemberText = (await nonMemberPage.locator('body').innerText()).trim();
    const nonMemberLeaks = nonMemberText.includes(trip1Name) || nonMemberText.includes('Jaipur');

    steps.push({
      step: '4a. Cleared site data opens /trip/<id>',
      status: !leaksTrip1Name && emptyBodyText.includes('Join this trip to view it') ? 'PASS' : 'FAIL',
      proof:
        `Shows "${emptyBodyText.replace(/\s+/g, ' ').slice(0, 180)}"; ` +
        `buttons: "Join with code" -> "${joinBtnHref}" (no trip code prefilled; re-entering existing name hits 409, so returning member cannot recover session without knowing/creating new name), ` +
        `"Return home" -> "${homeBtnHref}". Screenshot: s2-no-storage.png`,
    });

    steps.push({
      step: '4b. Non-member opens /trip/<id> (clean denial, no crash)',
      status: !nonMemberLeaks && nonMemberText.includes('Could not load trip') ? 'PASS' : 'FAIL',
      proof: `Clean denial shown: "${nonMemberText.replace(/\s+/g, ' ').slice(0, 140)}", leaksData=${nonMemberLeaks}`,
    });

    // =========================================================================
    // STEP 5: Deep links — reload on all 5 tabs + unknown trip UUID
    // =========================================================================
    const tabReloadResults: string[] = [];
    let allStayLoggedIn = true;
    let allReturnedSameTab = true;
    const tabs: Array<'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary'> = [
      'Route',
      'Expenses',
      'Balances',
      'People',
      'Summary',
    ];

    for (const tab of tabs) {
      await switchTabVisible(amanPage, tab);
      await amanPage.waitForTimeout(100);
      const beforeUrl = amanPage.url();
      await timed(`5.reload_${tab.toLowerCase()}`, async () => {
        await amanPage.reload({ waitUntil: 'networkidle' });
      });
      await amanPage.waitForSelector('h1', { timeout: 10000 });
      const h1Text = (await amanPage.locator('h1').first().innerText()).trim();
      const stayedLoggedIn = h1Text === trip1Name;
      if (!stayedLoggedIn) allStayLoggedIn = false;
      const afterTab = await detectActiveTab(amanPage);
      if (afterTab !== tab) allReturnedSameTab = false;
      tabReloadResults.push(
        `${tab}: url=${beforeUrl.replace(LOCAL_URL, '')}, loggedIn=${stayedLoggedIn}, afterReloadTab=${afterTab}`,
      );
    }

    // Unknown trip ID: /trip/00000000-0000-0000-0000-000000000000
    const unknownId = '00000000-0000-0000-0000-000000000000';
    const { context: unknownCtx, page: unknownPage } = await createUserContext(browser, 390, 844);
    contexts.push(unknownCtx);
    attachListeners(unknownPage, 'unknown-trip-id', logs, new Set([403, 404]));

    // Check first with empty storage
    await unknownPage.goto(`${LOCAL_URL}/trip/${unknownId}`, { waitUntil: 'networkidle' });
    const unknownNoSessionText = (await unknownPage.locator('body').innerText()).trim();
    // Check with a session entry so API is actually hit with unknown UUID
    await unknownPage.evaluate(
      ({ tId, mId }) => {
        localStorage.setItem('tripsplit_sessions', JSON.stringify({ [tId]: mId }));
      },
      { tId: unknownId, mId: amanMemberId },
    );
    await unknownPage.reload({ waitUntil: 'networkidle' });
    const unknownWithSessionText = (await unknownPage.locator('body').innerText()).trim();
    const hasStackTrace =
      /Error:|at\s+\w+\s+\(|__next_error__|Application error/i.test(unknownWithSessionText) ||
      /Error:|at\s+\w+\s+\(|__next_error__|Application error/i.test(unknownNoSessionText);

    steps.push({
      step: '5a. Reload on each tab (Route, Expenses, Balances, People, Summary)',
      status: allStayLoggedIn ? 'PASS' : 'FAIL',
      proof:
        `allStayLoggedIn=${allStayLoggedIn}, returnedToSameTab=${allReturnedSameTab} (activeTab is React state only, no URL ?tab= or hash, so all tabs reset to Route on reload). ` +
        tabReloadResults.join(' | '),
    });

    steps.push({
      step: `5b. Open /trip/${unknownId} (unknown id)`,
      status: !hasStackTrace && unknownWithSessionText.includes('Could not load trip') ? 'PASS' : 'FAIL',
      proof:
        `noSession="${unknownNoSessionText.replace(/\s+/g, ' ').slice(0, 90)}"; ` +
        `withSession="${unknownWithSessionText.replace(/\s+/g, ' ').slice(0, 120)}"; stackTrace=${hasStackTrace}`,
    });

    // =========================================================================
    // STEP 6: One person in two trips + "My trips" switcher on `/`
    // =========================================================================
    const { tripId: trip2Id } = await timed('6.create_trip_2', () =>
      createTripViaUI(amanPage, {
        name: trip2Name,
        origin: 'Bengaluru',
        destination: 'Coorg',
        startDate: today,
        endDate: today,
        creatorName: 'Aman',
      }),
    );

    await amanPage.goto(LOCAL_URL, { waitUntil: 'networkidle' });
    await amanPage.waitForSelector('text=My trips', { timeout: 10000 });
    const myTripsVisible = await amanPage.locator('text=My trips').isVisible();
    const hasTrip1Link = await amanPage.locator(`a[href="/trip/${trip1Id}"]`).isVisible();
    const hasTrip2Link = await amanPage.locator(`a[href="/trip/${trip2Id}"]`).isVisible();

    const myTripsShot = path.join(SCREENSHOT_DIR, 's2-my-trips.png');
    await amanPage.screenshot({ path: myTripsShot, fullPage: true });
    screenshots.push(myTripsShot);

    // Switch to Trip 1 via "My trips"
    await timed('6.switch_to_trip_1', async () => {
      await amanPage.click(`a[href="/trip/${trip1Id}"]`);
      await amanPage.waitForURL(new RegExp(`/trip/${trip1Id}`), { timeout: 15000 });
      await amanPage.waitForSelector(`h1:has-text("${trip1Name}")`, { timeout: 10000 });
    });
    const switched1Title = (await amanPage.locator('h1').first().innerText()).trim();

    // Return to / and switch to Trip 2 via "My trips"
    await amanPage.goto(LOCAL_URL, { waitUntil: 'networkidle' });
    await timed('6.switch_to_trip_2', async () => {
      await amanPage.click(`a[href="/trip/${trip2Id}"]`);
      await amanPage.waitForURL(new RegExp(`/trip/${trip2Id}`), { timeout: 15000 });
      await amanPage.waitForSelector(`h1:has-text("${trip2Name}")`, { timeout: 10000 });
    });
    const switched2Title = (await amanPage.locator('h1').first().innerText()).trim();

    steps.push({
      step: '6. One person in two trips + "My trips" switcher',
      status:
        myTripsVisible &&
        hasTrip1Link &&
        hasTrip2Link &&
        switched1Title === trip1Name &&
        switched2Title === trip2Name
          ? 'PASS'
          : 'FAIL',
      proof: `myTripsVisible=${myTripsVisible}, trip1Link=${hasTrip1Link} -> "${switched1Title}", trip2Link=${hasTrip2Link} -> "${switched2Title}". Screenshot: s2-my-trips.png`,
    });

    const summary = {
      scenario: 'Scenario 2: The invite link goes around WhatsApp (linking and identity)',
      timestamp: new Date().toISOString(),
      tripsCreated: {
        trip1: { id: trip1Id, name: trip1Name, joinCode },
        trip2: { id: trip2Id, name: trip2Name },
        scratch: { id: scratchTripId, name: scratchName, joinCode: scratchCode },
      },
      steps,
      timingsSummaryMs: summarizeTimings(timingsMs),
      actionTimingsMs: actionTimings,
      screenshots,
      errors: logs,
    };

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    for (const ctx of contexts) {
      await ctx.close().catch(() => {});
    }
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
