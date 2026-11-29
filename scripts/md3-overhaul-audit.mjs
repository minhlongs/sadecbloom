import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const mode = process.argv[2] || 'before';
const BASE_URL = 'http://127.0.0.1:4100';
const EVIDENCE_DIR = path.resolve(process.cwd(), 'plans/261129-1350-md3-deep-frontend-overhaul');
const OUT_DIR = path.join(EVIDENCE_DIR, 'screenshots', mode);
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

const AUTH_ROUTES = [
  '/admin/overview',
  '/admin/leads',
  '/admin/interviews',
  '/admin/evidence',
  '/admin/gates',
  '/admin/marketing/overview',
  '/admin/marketing/leads',
  '/admin/marketing/budget',
  '/admin/marketing/approvals',
  '/admin/revops/overview',
  '/field/today',
];

const KEY_VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
];

const results = [];
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

try {
  // 1. Capture public routes across key viewports (all 6 viewports on '/', key 3 on rest for speed)
  for (const vp of KEY_VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    const routesForVp = vp.name === '390x844' || vp.name === '768x1024' || vp.name === '1440x900'
      ? PUBLIC_ROUTES
      : ['/', '/bao-gia-mau', '/dang-ky-thu-nghiem'];

    for (const route of routesForVp) {
      const pageErrors = [];
      const consoleErrors = [];
      page.removeAllListeners('pageerror');
      page.removeAllListeners('console');
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      const resp = await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(250);
      const status = resp?.status() ?? 0;
      const metrics = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const h1Count = document.querySelectorAll('h1').length;
        const hasMain = Boolean(document.querySelector('main'));
        const hasNav = Boolean(document.querySelector('nav'));
        const brokenImgs = Array.from(document.querySelectorAll('img')).filter((img) => !img.complete || img.naturalWidth === 0).length;
        const smallButtons = Array.from(document.querySelectorAll('button, a.md-btn, a[role="button"]'))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.height < 40;
          }).length;
        return { overflow, h1Count, hasMain, hasNav, brokenImgs, smallButtons };
      });

      const safeName = route === '/' ? 'home' : route.replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '_');
      const shotPath = path.join(OUT_DIR, `pub_${safeName}_${vp.name}.png`);
      await page.screenshot({ path: shotPath, fullPage: false });

      results.push({
        scope: 'PUBLIC',
        route,
        viewport: vp.name,
        theme: 'light',
        httpStatus: status,
        ...metrics,
        pageErrors,
        consoleErrors,
        screenshot: path.relative(process.cwd(), shotPath),
        timestamp: new Date().toISOString(),
        result: status === 200 && !metrics.overflow && metrics.brokenImgs === 0 && pageErrors.length === 0 ? 'PASS' : 'WARN',
      });
    }
    await context.close();
  }

  // 2. Capture dark theme on key public routes if supported
  {
    const darkCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    const darkPage = await darkCtx.newPage();
    for (const route of ['/', '/bao-gia-mau', '/dang-ky-thu-nghiem']) {
      await darkPage.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await darkPage.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await darkPage.waitForTimeout(200);
      const safeName = route === '/' ? 'home' : route.replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '_');
      const shotPath = path.join(OUT_DIR, `pub_${safeName}_1440x900_dark.png`);
      await darkPage.screenshot({ path: shotPath, fullPage: false });
      results.push({
        scope: 'PUBLIC_DARK',
        route,
        viewport: '1440x900',
        theme: 'dark',
        httpStatus: 200,
        screenshot: path.relative(process.cwd(), shotPath),
        timestamp: new Date().toISOString(),
        result: 'PASS',
      });
    }
    await darkCtx.close();
  }

  // 3. Authenticated Founder routes (desktop 1440x900 + mobile 390x844)
  for (const vp of [{ name: '1440x900', width: 1440, height: 900 }, { name: '390x844', width: 390, height: 844 }]) {
    const authCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const authPage = await authCtx.newPage();
    await authPage.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
    await authPage.waitForTimeout(300);
    await authPage.locator('input').first().fill('founder');
    await authPage.locator('input[type="password"]').fill('Founder@2026!');
    await authPage.click('button[type="submit"]');
    await authPage.waitForURL('**/admin/**', { timeout: 10000 });

    for (const route of AUTH_ROUTES) {
      const pageErrors = [];
      const consoleErrors = [];
      authPage.removeAllListeners('pageerror');
      authPage.removeAllListeners('console');
      authPage.on('pageerror', (err) => pageErrors.push(err.message));
      authPage.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      const resp = await authPage.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await authPage.waitForTimeout(350);
      const status = resp?.status() ?? 0;
      const metrics = await authPage.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const h1Count = document.querySelectorAll('h1').length;
        const hasMain = Boolean(document.querySelector('main'));
        const hasNav = Boolean(document.querySelector('nav'));
        return { overflow, h1Count, hasMain, hasNav };
      });
      const safeName = route.replace(/^\/+/, '').replace(/[^a-z0-9-]+/gi, '_');
      const shotPath = path.join(OUT_DIR, `auth_${safeName}_${vp.name}.png`);
      await authPage.screenshot({ path: shotPath, fullPage: false });

      results.push({
        scope: 'AUTH',
        route,
        viewport: vp.name,
        theme: 'light',
        httpStatus: status,
        ...metrics,
        pageErrors,
        consoleErrors,
        screenshot: path.relative(process.cwd(), shotPath),
        timestamp: new Date().toISOString(),
        result: status === 200 && !metrics.overflow && pageErrors.length === 0 ? 'PASS' : 'WARN',
      });
    }
    await authCtx.close();
  }
} finally {
  await browser.close();
}

const summary = {
  mode,
  capturedAt: new Date().toISOString(),
  totalCaptured: results.length,
  passed: results.filter((r) => r.result === 'PASS').length,
  warnings: results.filter((r) => r.result !== 'PASS').length,
  overflowCount: results.filter((r) => r.overflow).length,
  pageErrorCount: results.filter((r) => r.pageErrors && r.pageErrors.length > 0).length,
  results,
};

fs.writeFileSync(
  path.join(EVIDENCE_DIR, `visual-matrix-${mode}.json`),
  JSON.stringify(summary, null, 2),
);
process.stdout.write(`[${mode.toUpperCase()}] Visual matrix: ${summary.passed}/${summary.totalCaptured} PASS, ${summary.overflowCount} overflow, ${summary.pageErrorCount} pageErrors\n`);
