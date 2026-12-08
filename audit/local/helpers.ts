import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

export const LOCAL_URL = process.env.LOCAL_URL || 'http://localhost:3100';
export const SCREENSHOT_DIR = path.resolve('docs/screenshots/local');

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

export interface StepResult {
  step: string;
  status: 'PASS' | 'FAIL';
  proof: string;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

export function summarizeTimings(values: number[]): { p50: number; p95: number; max: number; count: number } {
  return {
    count: values.length,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    max: values.length ? Math.round(Math.max(...values)) : 0,
  };
}

export async function apiJson<T>(
  urlPath: string,
  init: RequestInit = {},
  memberId?: string,
): Promise<{ status: number; headers: Headers; data: T; ms: number }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (memberId) headers['x-member-id'] = memberId;
  const t0 = performance.now();
  const res = await fetch(`${LOCAL_URL}${urlPath}`, { ...init, headers, cache: 'no-store' });
  const ms = Math.round(performance.now() - t0);
  let data: T = {} as T;
  try {
    data = (await res.json()) as T;
  } catch {
    // non-json
  }
  return { status: res.status, headers: res.headers, data, ms };
}

export async function launchBrowser(): Promise<Browser> {
  return chromium.launch({ headless: true });
}

export async function createUserContext(
  browser: Browser,
  width = 390,
  height = 844,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  return { context, page };
}

export async function createTripViaUI(
  page: Page,
  opts: {
    name: string;
    origin: string;
    destination: string;
    startDate: string;
    endDate: string;
    creatorName: string;
  },
): Promise<{ tripId: string; memberId: string }> {
  await page.goto(LOCAL_URL, { waitUntil: 'networkidle' });
  await page.fill('#trip-name', opts.name);
  await page.fill('#trip-origin', opts.origin);
  await page.fill('#trip-destination', opts.destination);
  await page.fill('#trip-start', opts.startDate);
  await page.fill('#trip-end', opts.endDate);
  await page.fill('#creator-name', opts.creatorName);
  await page.click('button[type="submit"]:has-text("Create trip")');
  await page.waitForURL(/\/trip\/[0-9a-f-]+/i, { timeout: 20000 });
  const url = page.url();
  const tripId = url.split('/trip/')[1].split('?')[0];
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

export async function joinTripViaLinkUI(
  page: Page,
  inviteUrl: string,
  displayName: string,
): Promise<{ tripId: string; memberId: string }> {
  await page.goto(inviteUrl, { waitUntil: 'networkidle' });
  await page.fill('#join-name', displayName);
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

export async function switchTab(page: Page, label: 'Route' | 'Expenses' | 'Balances' | 'People' | 'Summary') {
  const navBtn = page.locator(`nav button:has-text("${label}"):visible`).first();
  await navBtn.click();
  await page.waitForTimeout(150);
}
