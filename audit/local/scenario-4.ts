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

async function clickVisibleTab(
  page: Page,
  label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary',
) {
  const navBtn = page.locator(`nav button:visible:has-text("${label}")`).first();
  await navBtn.click();
  await page.waitForTimeout(150);
}

interface StopRow {
  id: string;
  trip_id: string;
  position: number;
  name: string;
  arrive_at: string | null;
  depart_at: string | null;
  stay_minutes: number | null;
  notes: string | null;
  mode_to_next: string | null;
  version: number;
}

interface TripRow {
  id: string;
  name: string;
  origin: string;
  destination: string;
  join_code: string;
}

interface TripPayload {
  trip: TripRow;
  stops: StopRow[];
}

const MODE_LABELS: Record<string, string> = {
  car: 'Cab',
  bus: 'Bus',
  train: 'Train',
  flight: 'Flight',
  bike: 'Bike',
  walk: 'Walk',
};

function expectedModeLabel(mode: string | null): string {
  if (!mode) return 'Set mode';
  return MODE_LABELS[mode] ?? 'Cab';
}

async function joinViaInvitePage(
  page: Page,
  joinCode: string,
  displayName: string,
): Promise<{ tripId: string; memberId: string }> {
  await page.goto(`${LOCAL_URL}/join?code=${encodeURIComponent(joinCode)}`, {
    waitUntil: 'networkidle',
  });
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

async function readUIRouteState(page: Page): Promise<{
  headerRoute: string;
  stopNames: string[];
  legLabels: string[];
}> {
  const headerRoute = (await page.locator('header p:visible').first().innerText()).trim();
  const stopNames = (await page.locator('main h3:visible').allInnerTexts()).map((t) =>
    t.trim(),
  );
  const legLabels = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('main button'))
      .filter((btn) => {
        const el = btn as HTMLElement;
        if (el.offsetParent === null) return false;
        const txt = (el.textContent ?? '').trim();
        return (
          txt === 'Set mode' ||
          /^(Cab|Bus|Train|Flight|Bike|Walk)(\s*·.*)?$/.test(txt)
        );
      })
      .map((btn) => {
        const span = btn.querySelector('span');
        return (span?.textContent ?? btn.textContent ?? '').trim();
      });
  });
  return { headerRoute, stopNames, legLabels };
}

function attachErrorListeners(
  label: string,
  page: Page,
  consoleErrors: string[],
  pageErrors: string[],
  http5xx: string[],
) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore expected browser network log when testing intentional 409 conflict
      if (text.includes('409')) return;
      consoleErrors.push(`[${label}] console.error: ${text}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`[${label}] pageerror: ${err.message}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      http5xx.push(`[${label}] HTTP ${res.status()} ${res.url()}`);
    }
  });
}

async function main() {
  const ts = Date.now();
  const tripName = `LT-Route-${ts}`;
  const results: StepResult[] = [];
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const http5xx: string[] = [];
  const apiTimings: number[] = [];

  const browser = await launchBrowser();

  try {
    // 1. Create 4 contexts (Aman, Riya, Karan, Neha) at 390x844
    const aman = await createUserContext(browser, 390, 844);
    const riya = await createUserContext(browser, 390, 844);
    const karan = await createUserContext(browser, 390, 844);
    const neha = await createUserContext(browser, 390, 844);

    attachErrorListeners('Aman', aman.page, consoleErrors, pageErrors, http5xx);
    attachErrorListeners('Riya', riya.page, consoleErrors, pageErrors, http5xx);
    attachErrorListeners('Karan', karan.page, consoleErrors, pageErrors, http5xx);
    attachErrorListeners('Neha', neha.page, consoleErrors, pageErrors, http5xx);

    const { tripId, memberId: amanId } = await createTripViaUI(aman.page, {
      name: tripName,
      origin: 'Delhi',
      destination: 'Udaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-06',
      creatorName: 'Aman',
    });

    const tripMetaRes = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanId);
    apiTimings.push(tripMetaRes.ms);
    const joinCode = tripMetaRes.data.trip.join_code;

    const riyaJoin = await joinViaInvitePage(riya.page, joinCode, 'Riya');
    const karanJoin = await joinViaInvitePage(karan.page, joinCode, 'Karan');
    const nehaJoin = await joinViaInvitePage(neha.page, joinCode, 'Neha');

    const users = [
      { name: 'Aman', page: aman.page, memberId: amanId },
      { name: 'Riya', page: riya.page, memberId: riyaJoin.memberId },
      { name: 'Karan', page: karan.page, memberId: karanJoin.memberId },
      { name: 'Neha', page: neha.page, memberId: nehaJoin.memberId },
    ];

    for (const u of users) {
      await clickVisibleTab(u.page, 'Route');
      await u.page.waitForSelector('main h3:has-text("Delhi")', { timeout: 15000 });
      await u.page.waitForSelector('main h3:has-text("Udaipur")', { timeout: 15000 });
    }

    results.push({
      step: '1. Create trip & join 4 users on Route tab (390x844)',
      status:
        tripId && amanId && riyaJoin.memberId && karanJoin.memberId && nehaJoin.memberId
          ? 'PASS'
          : 'FAIL',
      proof: `tripId=${tripId}, joinCode=${joinCode}, all 4 contexts loaded Delhi & Udaipur`,
    });

    // 2. Add 2 middle stops (Jaipur, Ajmer) via UI
    await aman.page.click('button[aria-label="Add stop after Delhi"]');
    await aman.page.fill('#new-stop-name', 'Jaipur');
    await aman.page.click('button[type="submit"]:has-text("Add stop")');
    await aman.page.waitForSelector('main h3:has-text("Jaipur")', { timeout: 10000 });

    await aman.page.click('button[aria-label="Add stop after Jaipur"]');
    await aman.page.fill('#new-stop-name', 'Ajmer');
    await aman.page.click('button[type="submit"]:has-text("Add stop")');
    await aman.page.waitForSelector('main h3:has-text("Ajmer")', { timeout: 10000 });

    const afterAddRes = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanId);
    apiTimings.push(afterAddRes.ms);
    const addedNames = afterAddRes.data.stops.map((s) => s.name);
    const addedPositions = afterAddRes.data.stops.map((s) => s.position);

    results.push({
      step: '2. Add Jaipur & Ajmer middle stops via UI',
      status:
        JSON.stringify(addedNames) === JSON.stringify(['Delhi', 'Jaipur', 'Ajmer', 'Udaipur']) &&
        JSON.stringify(addedPositions) === JSON.stringify([0, 1, 2, 3])
          ? 'PASS'
          : 'FAIL',
      proof: `stops=${JSON.stringify(addedNames)}, positions=${JSON.stringify(addedPositions)}`,
    });

    // 3a. Run 3 rounds of simultaneous route mutations
    const modes = ['train', 'bus', 'flight'] as const;
    const roundLogs: string[] = [];
    let roundFailure = false;

    for (let r = 1; r <= 3; r++) {
      // Ensure we have >= 6 stops (0: Delhi, 1: stop2, 2: stop3, 3: stop4, 4: stop5, 5: Udaipur)
      // so A & B race cleanly on stop2 (index 1), D moves index 3->2 without touching index 1,
      // and C deletes index 4 without touching index 0 or n-1.
      let snap = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanId);
      apiTimings.push(snap.ms);
      let stops = snap.data.stops;

      while (stops.length < 6) {
        const extraName = `Stop-R${r}-${stops.length}`;
        const addRes = await apiJson<{ stop: StopRow }>(
          `/api/trips/${tripId}/stops`,
          {
            method: 'POST',
            body: JSON.stringify({
              afterStopId: stops[1].id,
              name: extraName,
            }),
          },
          amanId,
        );
        apiTimings.push(addRes.ms);
        snap = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanId);
        apiTimings.push(snap.ms);
        stops = snap.data.stops;
      }

      const stop1 = stops[0]; // Delhi (origin)
      const stop2 = stops[1]; // target for simultaneous name + notes edit
      const stopMove = stops[3]; // middle stop to move to pos 2
      const stopDelete = stops[4]; // middle stop to delete

      const [resA, resB, resC, resD, resMode] = await Promise.all([
        apiJson<{ stop?: StopRow; error?: string }>(
          `/api/stops/${stop2.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              version: stop2.version,
              name: `Jaipur-R${r}`,
            }),
          },
          amanId,
        ),
        apiJson<{ stop?: StopRow; error?: string }>(
          `/api/stops/${stop2.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              version: stop2.version,
              notes: `Notes-R${r} by Riya`,
            }),
          },
          riyaJoin.memberId,
        ),
        apiJson<{ stops?: StopRow[]; error?: string }>(
          `/api/stops/${stopDelete.id}`,
          { method: 'DELETE' },
          karanJoin.memberId,
        ),
        apiJson<{ stops?: StopRow[]; error?: string }>(
          `/api/trips/${tripId}/stops/reorder`,
          {
            method: 'POST',
            body: JSON.stringify({
              stopId: stopMove.id,
              newPosition: 2,
            }),
          },
          nehaJoin.memberId,
        ),
        apiJson<{ stop?: StopRow; error?: string }>(
          `/api/stops/${stop1.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              version: stop1.version,
              mode_to_next: modes[r - 1],
            }),
          },
          amanId,
        ),
      ]);

      apiTimings.push(resA.ms, resB.ms, resC.ms, resD.ms, resMode.ms);

      // Verify no 5xx and optimistic concurrency resolved cleanly (one of A/B succeeded 200, other 200 or 409)
      const statuses = [resA.status, resB.status, resC.status, resD.status, resMode.status];
      const has5xx = statuses.some((s) => s >= 500);
      const abStatuses = [resA.status, resB.status];
      const oneAbWon = abStatuses.includes(200) && abStatuses.every((s) => s === 200 || s === 409);

      if (has5xx || !oneAbWon || resC.status !== 200 || resD.status !== 200 || resMode.status !== 200) {
        roundFailure = true;
      }

      roundLogs.push(
        `R${r}: A=${resA.status}(${resA.ms}ms), B=${resB.status}(${resB.ms}ms), C_del=${resC.status}(${resC.ms}ms), D_move=${resD.status}(${resD.ms}ms), Mode=${resMode.status}(${resMode.ms}ms)`,
      );
    }

    results.push({
      step: '3a. 3 rounds of simultaneous route mutations (A name, B notes, C delete, D move, leg mode)',
      status: !roundFailure ? 'PASS' : 'FAIL',
      proof: roundLogs.join(' | '),
    });

    // 3b. UI 409 Conflict test
    // Refresh Riya's page first so UI has latest stop list and version
    await riya.page.reload({ waitUntil: 'networkidle' });
    await clickVisibleTab(riya.page, 'Route');
    const preConflictSnap = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanId);
    apiTimings.push(preConflictSnap.ms);
    const conflictStop = preConflictSnap.data.stops[1];
    await riya.page.waitForSelector(`button[aria-label="Actions for ${conflictStop.name}"]`, {
      timeout: 10000,
    });

    // Riya opens Edit Stop sheet
    await riya.page.click(`button[aria-label="Actions for ${conflictStop.name}"]`);
    await riya.page.click('button[role="menuitem"]:has-text("Edit")');
    await riya.page.waitForSelector('[role="dialog"]', { timeout: 5000 });

    const bTypedName = 'Riya Unsaved Stop Name';
    const bTypedNotes = 'Riya typed notes must not be lost on 409';
    await riya.page.fill('#edit-stop-name', bTypedName);
    await riya.page.fill('#edit-stop-notes', bTypedNotes);

    // Aman saves a change to the SAME stop first (bumping version)
    const amanSavedName = 'Aman Won Stop Edit';
    const amanPatch = await apiJson<{ stop: StopRow }>(
      `/api/stops/${conflictStop.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          version: conflictStop.version,
          name: amanSavedName,
          notes: 'Updated by Aman before Riya saved',
        }),
      },
      amanId,
    );
    apiTimings.push(amanPatch.ms);

    // Now Riya clicks Save in UI
    await riya.page.click('[role="dialog"] button[type="submit"]:has-text("Save changes")');

    // Verify friendly 409 message appears, UI refreshes underneath, and Riya's typed text is preserved
    const conflictMsgLocator = riya.page.locator(
      '[role="dialog"] :text("Someone else changed this. Your changes are still here.")',
    );
    await conflictMsgLocator.waitFor({ state: 'visible', timeout: 10000 });

    const preservedName = await riya.page.inputValue('#edit-stop-name');
    const preservedNotes = await riya.page.inputValue('#edit-stop-notes');
    const underlyingUpdatedVisible = await riya.page
      .locator(`main h3:has-text("${amanSavedName}")`)
      .isVisible();

    const conflictScreenshotPath = path.join(SCREENSHOT_DIR, 's4-409-conflict.png');
    await riya.page.screenshot({ path: conflictScreenshotPath, fullPage: false });

    // Close the Edit Stop sheet
    await riya.page.click('[role="dialog"] button:has-text("Cancel")');
    await riya.page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 5000 });

    results.push({
      step: '3b. UI 409 conflict preserves typed text & refreshes UI underneath',
      status:
        amanPatch.status === 200 &&
        preservedName === bTypedName &&
        preservedNotes === bTypedNotes &&
        underlyingUpdatedVisible
          ? 'PASS'
          : 'FAIL',
      proof: `amanPatch=${amanPatch.status}, 409 message visible, preservedName="${preservedName}", preservedNotes="${preservedNotes}", underlyingUpdated=${underlyingUpdatedVisible}, screenshot=${conflictScreenshotPath}`,
    });

    // 4. Integrity & 8-second convergence across all 4 contexts
    const finalSnap = await apiJson<TripPayload>(`/api/trips/${tripId}`, {}, amanId);
    apiTimings.push(finalSnap.ms);
    const dbStops = finalSnap.data.stops;

    const expectedPositions = dbStops.map((_, idx) => idx);
    const actualPositions = dbStops.map((s) => s.position);
    const positionsValid =
      JSON.stringify(actualPositions) === JSON.stringify(expectedPositions);
    const originIntact = dbStops[0]?.name === 'Delhi';
    const destIntact = dbStops[dbStops.length - 1]?.name === 'Udaipur';
    const lastModeNull = dbStops[dbStops.length - 1]?.mode_to_next === null;

    // Origin & destination protection from deletion (API + UI menu check)
    const delOriginRes = await apiJson<{ error?: string }>(
      `/api/stops/${dbStops[0].id}`,
      { method: 'DELETE' },
      amanId,
    );
    const delDestRes = await apiJson<{ error?: string }>(
      `/api/stops/${dbStops[dbStops.length - 1].id}`,
      { method: 'DELETE' },
      amanId,
    );
    apiTimings.push(delOriginRes.ms, delDestRes.ms);

    await aman.page.click(`button[aria-label="Actions for ${dbStops[0].name}"]`);
    const originHasDelete = await aman.page
      .locator('[role="menu"] button:has-text("Delete")')
      .isVisible();
    await aman.page.keyboard.press('Escape');
    // Click outside to ensure menu closes
    await aman.page.click('header h1');

    await aman.page.click(
      `button[aria-label="Actions for ${dbStops[dbStops.length - 1].name}"]`,
    );
    const destHasDelete = await aman.page
      .locator('[role="menu"] button:has-text("Delete")')
      .isVisible();
    await aman.page.click('header h1');

    const expectedStopNames = dbStops.map((s) => s.name);
    const expectedLegLabels = dbStops.slice(0, -1).map((s) => expectedModeLabel(s.mode_to_next));
    const expectedHeaderPrefix = `${dbStops[0].name} → ${dbStops[dbStops.length - 1].name}`;

    const convergeStart = performance.now();
    let converged = false;
    let convergeMs = 0;
    let lastStates: Array<{
      user: string;
      headerRoute: string;
      stopNames: string[];
      legLabels: string[];
    }> = [];

    while (performance.now() - convergeStart <= 8000) {
      lastStates = await Promise.all(
        users.map(async (u) => {
          const st = await readUIRouteState(u.page);
          return { user: u.name, ...st };
        }),
      );

      const allMatch = lastStates.every(
        (st) =>
          st.headerRoute.startsWith(expectedHeaderPrefix) &&
          JSON.stringify(st.stopNames) === JSON.stringify(expectedStopNames) &&
          JSON.stringify(st.legLabels) === JSON.stringify(expectedLegLabels),
      );

      if (allMatch) {
        converged = true;
        convergeMs = Math.round(performance.now() - convergeStart);
        break;
      }
      await aman.page.waitForTimeout(250);
    }

    const convergedScreenshotPath = path.join(SCREENSHOT_DIR, 's4-route-converged.png');
    await aman.page.screenshot({ path: convergedScreenshotPath, fullPage: true });

    const integrityOk =
      positionsValid &&
      originIntact &&
      destIntact &&
      lastModeNull &&
      delOriginRes.status === 400 &&
      delDestRes.status === 400 &&
      !originHasDelete &&
      !destHasDelete &&
      converged;

    results.push({
      step: '4. Route integrity, origin/dest protection, header match & <=8s convergence',
      status: integrityOk ? 'PASS' : 'FAIL',
      proof: `positions=${JSON.stringify(actualPositions)}, origin="${dbStops[0]?.name}", dest="${dbStops[dbStops.length - 1]?.name}", delOrigin=${delOriginRes.status}, delDest=${delDestRes.status}, uiDeleteHidden=${!originHasDelete && !destHasDelete}, converged=${converged} in ${converged ? convergeMs : Math.round(performance.now() - convergeStart)}ms, stops=${JSON.stringify(expectedStopNames)}, legs=${JSON.stringify(expectedLegLabels)}${converged ? '' : `, lastStates=${JSON.stringify(lastStates)}`}, screenshot=${convergedScreenshotPath}`,
    });

    // 5. Stop times: depart_at < arrive_at warning (non-blocking), then valid times, save, reload, verify survival
    const targetStop = dbStops[1];
    await aman.page.click(`button[aria-label="Actions for ${targetStop.name}"]`);
    await aman.page.click('button[role="menuitem"]:has-text("Edit")');
    await aman.page.waitForSelector('[role="dialog"]', { timeout: 5000 });

    // Invalid ordering: depart < arrive
    await aman.page.fill('#edit-stop-arrive', '2026-12-02T14:00');
    await aman.page.fill('#edit-stop-depart', '2026-12-02T10:00');

    const warningLocator = aman.page.locator(
      '[role="dialog"] :text("Departure is earlier than arrival on this stop.")',
    );
    await warningLocator.waitFor({ state: 'visible', timeout: 5000 });
    const saveEnabledWithWarning = await aman.page
      .locator('[role="dialog"] button[type="submit"]:has-text("Save changes")')
      .isEnabled();

    // Now set valid times
    const validArrive = '2026-12-02T10:00';
    const validDepart = '2026-12-02T16:30';
    await aman.page.fill('#edit-stop-arrive', validArrive);
    await aman.page.fill('#edit-stop-depart', validDepart);

    const warningCleared = !(await warningLocator.isVisible());

    await aman.page.click('[role="dialog"] button[type="submit"]:has-text("Save changes")');
    await aman.page.waitForSelector('[role="dialog"]', { state: 'detached', timeout: 10000 });

    // Reload and verify times survive reload
    await aman.page.reload({ waitUntil: 'networkidle' });
    await clickVisibleTab(aman.page, 'Route');
    await aman.page.waitForSelector(`button[aria-label="Actions for ${targetStop.name}"]`, {
      timeout: 10000,
    });
    await aman.page.click(`button[aria-label="Actions for ${targetStop.name}"]`);
    await aman.page.click('button[role="menuitem"]:has-text("Edit")');
    await aman.page.waitForSelector('[role="dialog"]', { timeout: 5000 });

    const reloadedArrive = await aman.page.inputValue('#edit-stop-arrive');
    const reloadedDepart = await aman.page.inputValue('#edit-stop-depart');

    await aman.page.click('[role="dialog"] button:has-text("Cancel")');

    const timesOk =
      saveEnabledWithWarning &&
      warningCleared &&
      reloadedArrive === validArrive &&
      reloadedDepart === validDepart;

    results.push({
      step: '5. Stop times: depart < arrive warning, valid save, reload persistence',
      status: timesOk ? 'PASS' : 'FAIL',
      proof: `nonBlockingWarning=${saveEnabledWithWarning}, warningCleared=${warningCleared}, reloadedArrive="${reloadedArrive}", reloadedDepart="${reloadedDepart}"`,
    });

    // Summary report
    console.log('\n=== SCENARIO 4 PASS/FAIL TABLE ===');
    for (const r of results) {
      console.log(`[${r.status}] ${r.step}\n  Proof: ${r.proof}`);
    }

    const timingSummary = summarizeTimings(apiTimings);
    console.log(
      `\n=== API TIMINGS ===\ncount=${timingSummary.count}, p50=${timingSummary.p50}ms, p95=${timingSummary.p95}ms, max=${timingSummary.max}ms`,
    );
    console.log(
      `\n=== RUNTIME ERRORS ===\nconsoleErrors=${consoleErrors.length}, pageErrors=${pageErrors.length}, http5xx=${http5xx.length}`,
    );
    if (consoleErrors.length) console.log('Console errors:', consoleErrors);
    if (pageErrors.length) console.log('Page errors:', pageErrors);
    if (http5xx.length) console.log('HTTP 5xx:', http5xx);

    const anyFail =
      results.some((r) => r.status === 'FAIL') ||
      consoleErrors.length > 0 ||
      pageErrors.length > 0 ||
      http5xx.length > 0;

    if (anyFail) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Scenario 4 crashed:', err);
  process.exit(1);
});
