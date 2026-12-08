import { createTripViaUI, createUserContext, launchBrowser, LOCAL_URL, switchTab } from './helpers';

async function main() {
  const browser = await launchBrowser();
  try {
    const { context, page } = await createUserContext(browser);
    const ts = Date.now();
    const { tripId } = await createTripViaUI(page, {
      name: `LT-B2-${ts}`,
      origin: 'Delhi',
      destination: 'Jaipur',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      creatorName: 'Aman',
    });

    await switchTab(page, 'Expenses');
    await page.locator('button[aria-label="Add expense"]').click();
    await page.waitForSelector('#exp-title');

    await page.fill('#exp-title', 'Poll Survival Dinner');
    await page.fill('#exp-amount', '1234.50');

    let pollCount = 0;
    page.on('response', (res) => {
      if (res.url().includes(`/api/trips/${tripId}`) && res.status() === 200) {
        pollCount++;
      }
    });

    // Wait 10.5 seconds across multiple 4s SWR polling cycles
    await page.waitForTimeout(10_500);

    const titleAfter = await page.inputValue('#exp-title');
    const amountAfter = await page.inputValue('#exp-amount');
    console.log(
      `B2 check: pollsObserved=${pollCount}, title=${JSON.stringify(titleAfter)}, amount=${JSON.stringify(amountAfter)}`,
    );
    if (pollCount < 2 || titleAfter !== 'Poll Survival Dinner' || amountAfter !== '1234.50') {
      throw new Error('Form values did not survive 10s of 4s polling');
    }
    console.log('PASS: Typed #exp-title and #exp-amount survived 10.5s of 4s SWR polling.');
    await context.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
