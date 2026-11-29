import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE_WEB = 'http://127.0.0.1:4100';
const BASE_API = 'http://127.0.0.1:4101';
const SHOT_DIR = path.resolve(process.cwd(), 'plans/reports/sc02d-integration-closure/screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

async function waitForUrl(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  await waitForUrl(`${BASE_API}/api/health`);
  await waitForUrl(`${BASE_WEB}/`);

  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const errors = [];

  try {
    // 1. Desktop Viewport (1280x800)
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));

    // Marketing public homepage
    await page.goto(`${BASE_WEB}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1, main', { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '01-marketing-home-desktop.png'), fullPage: false });

    // Admin login
    await page.goto(`${BASE_WEB}/admin/overview`, { waitUntil: 'domcontentloaded' });
    const usernameInput = page.locator('input').first();
    await usernameInput.waitFor({ state: 'visible', timeout: 10000 });
    await usernameInput.fill('founder');
    await page.locator('input[type="password"]').first().fill('Founder@2026!');
    await page.locator('button[type="submit"]').first().click();
    await page.waitForSelector('button:has-text("Đăng xuất")', { timeout: 10000 });

    // Sales Pipeline (SPA navigation)
    await page.locator('a[href="/admin/sales/pipeline"]').first().click();
    await page.waitForSelector('h1:has-text("Sales Pipeline")', { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '02-sales-pipeline-desktop.png') });

    // Customer Success Onboarding
    await page.locator('a[href="/admin/customer-success/onboarding"]').first().click();
    await page.waitForSelector('h1', { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '03-cs-onboarding-desktop.png') });

    // Revenue Overview
    await page.locator('a[href="/admin/revenue/overview"]').first().click();
    await page.waitForSelector('h1:has-text("Revenue OS")', { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '04-revenue-overview-desktop.png') });

    // 2. Mobile Viewport (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('a[href="/admin/sales/pipeline"]').first().click();
    await page.waitForSelector('h1:has-text("Sales Pipeline")', { timeout: 10000 });
    await page.screenshot({ path: path.join(SHOT_DIR, '05-sales-pipeline-mobile.png') });

    if (errors.length > 0) {
      throw new Error(`Uncaught page errors:\n${errors.join('\n')}`);
    }

    process.stdout.write('PLAYWRIGHT_E2E_PASS: Desktop (1280x800) & Mobile (390x844) verified with 5 screenshots.\n');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  process.stderr.write(`PLAYWRIGHT_E2E_FAIL: ${err.message}\n`);
  process.exit(1);
});
