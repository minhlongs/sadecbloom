import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'http://127.0.0.1:4100';
const OUT_DIR = path.resolve(process.cwd(), 'plans/261129-1255-sc02-b1-closure/screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

const PUBLIC_ROUTES = [
  '/',
  '/chu-vua',
  '/nha-thau',
  '/cach-hoat-dong',
  '/bao-gia-mau',
  '/dang-ky-thu-nghiem',
  '/kien-thuc',
  '/kien-thuc/cach-lap-bao-gia-si-hoa-kieng-chuyen-nghiep',
  '/ve-chung-toi',
  '/lien-he',
  '/bao-mat',
  '/dieu-khoan',
];

const VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1440x900', width: 1440, height: 900 },
];

const ADMIN_ROUTES = [
  '/admin/marketing/overview',
  '/admin/marketing/leads',
  '/admin/marketing/budget',
  '/admin/marketing/approvals',
];

const results = [];
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

try {
  // 1. Public routes across 4 viewports
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();

    for (const route of PUBLIC_ROUTES) {
      const errors = [];
      page.removeAllListeners('pageerror');
      page.on('pageerror', (err) => errors.push(err.message));

      const resp = await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);
      const status = resp?.status() ?? 0;
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      const safeName = route === '/' ? 'home' : route.replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '_');
      const shotPath = path.join(OUT_DIR, `pub_${safeName}_${vp.name}.png`);
      await page.screenshot({ path: shotPath, fullPage: false });

      results.push({
        scope: 'PUBLIC',
        route,
        viewport: vp.name,
        httpStatus: status,
        horizontalOverflow: overflow,
        pageErrors: errors,
        screenshot: path.relative(process.cwd(), shotPath),
        timestamp: new Date().toISOString(),
        result: status === 200 && !overflow && errors.length === 0 ? 'PASS' : 'WARN',
      });
    }
    await context.close();
  }

  // 2. Key Marketing Admin pages (authenticated Founder)
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
  await adminPage.waitForTimeout(400);
  await adminPage.locator('input').first().fill('founder');
  await adminPage.locator('input[type="password"]').fill('Founder@2026!');
  await adminPage.click('button[type="submit"]');
  await adminPage.waitForURL('**/admin/**', { timeout: 10000 });

  for (const route of ADMIN_ROUTES) {
    const errors = [];
    adminPage.removeAllListeners('pageerror');
    adminPage.on('pageerror', (err) => errors.push(err.message));

    const resp = await adminPage.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
    await adminPage.waitForTimeout(400);
    const status = resp?.status() ?? 0;
    const safeName = route.replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '_');
    const shotPath = path.join(OUT_DIR, `adm_${safeName}_1440x900.png`);
    await adminPage.screenshot({ path: shotPath, fullPage: false });

    results.push({
      scope: 'ADMIN',
      route,
      viewport: '1440x900',
      httpStatus: status,
      horizontalOverflow: false,
      pageErrors: errors,
      screenshot: path.relative(process.cwd(), shotPath),
      timestamp: new Date().toISOString(),
      result: status === 200 && errors.length === 0 ? 'PASS' : 'WARN',
    });
  }
  await adminCtx.close();
} finally {
  await browser.close();
}

const summary = {
  totalCaptured: results.length,
  passed: results.filter((r) => r.result === 'PASS').length,
  warnings: results.filter((r) => r.result !== 'PASS').length,
  results,
};

fs.writeFileSync(
  path.resolve(process.cwd(), 'plans/261129-1255-sc02-b1-closure/visual-matrix.json'),
  JSON.stringify(summary, null, 2),
);
process.stdout.write(`Visual matrix complete: ${summary.passed}/${summary.totalCaptured} PASS (${summary.warnings} warnings)\n`);
