import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = 'http://127.0.0.1:4100';
const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  'plans/reports/261129-1633-sc04-acceptance/screenshots'
);

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

async function runSellerJourney(
  page: import('@playwright/test').Page,
  viewportName: string,
  width: number,
  height: number
) {
  await page.setViewportSize({ width, height });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  const startedAt = Date.now();

  // E01: Synthetic OTP Login
  await page.goto(`${BASE_URL}/seller/home`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Đăng nhập Nhà vườn' })).toBeVisible();
  await page.getByRole('button', { name: 'Đăng nhập Seller OS' }).click();
  await expect(page.getByRole('button', { name: 'Tạo báo giá' })).toBeVisible();

  // Verify touch target >= 44px for primary CTA
  const ctaBox = await page.getByRole('button', { name: 'Tạo báo giá' }).boundingBox();
  expect(ctaBox).not.toBeNull();
  expect(ctaBox!.height).toBeGreaterThanOrEqual(44);

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `sc04-${viewportName}-home.png`),
    fullPage: true,
  });

  // E07, E10, E11: Navigate to New Quote, run synthetic extraction, create draft
  await page.getByRole('button', { name: 'Tạo báo giá' }).click();
  await expect(page.getByRole('heading', { name: 'Tạo báo giá mới' })).toBeVisible();
  await page.getByRole('button', { name: 'Trích xuất nháp (Mô phỏng)' }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await page.getByRole('button', { name: 'Lưu bản nháp & Kiểm tra tổng tiền' }).click();
  await expect(page.getByText('Tổng cộng: 102.000.000 đ').first()).toBeVisible();

  // E12, E13: Explicit Seller Approval -> Immutable Issued Snapshot
  await page.getByRole('button', { name: 'Chủ vựa Duyệt & Phát hành' }).click();
  await expect(page.getByRole('button', { name: 'Sao chép link gửi Zalo' })).toBeVisible();

  // E17: Manual Zalo Copy
  await page.getByRole('button', { name: 'Sao chép link gửi Zalo' }).click();
  await expect(page.getByText('Đã sao chép liên kết báo giá')).toBeVisible();

  // E14, E15, E16, E18: Open Public Quote Link & verify VietQR synthetic + PDF parity
  const shareHref = await page.getByRole('link', { name: 'Mở trang báo giá' }).getAttribute('href');
  expect(shareHref).toMatch(/^\/q\//);
  const pdfHref = await page.getByRole('link', { name: 'Tải PDF' }).getAttribute('href');
  expect(pdfHref).toMatch(/^\/api\/public\/q\/.+\/pdf$/);

  await page.goto(`${BASE_URL}${shareHref}`, { waitUntil: 'networkidle' });
  await expect(page.getByText('102.000.000 đ').first()).toBeVisible();
  await expect(page.getByText('SYNTHETIC_NON_PAYABLE')).toBeVisible();

  const pdfResp = await page.request.get(`${BASE_URL}${pdfHref}`);
  expect(pdfResp.status()).toBe(200);
  expect(pdfResp.headers()['content-type']).toContain('application/pdf');
  const pdfText = (await pdfResp.body()).toString('utf8');
  expect(pdfText).toContain('102.000.000 VND');

  const elapsedMs = Date.now() - startedAt;
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `sc04-${viewportName}-public-quote.png`),
    fullPage: true,
  });

  expect(pageErrors).toEqual([]);
  return elapsedMs;
}

test.describe('SC04-B Live Local Browser E2E Matrix', () => {
  test('Desktop Chromium (1280x800): full seller-to-buyer quote journey', async ({ page }) => {
    const ms = await runSellerJourney(page, 'desktop-1280x800', 1280, 800);
    expect(ms).toBeLessThan(45_000);
  });

  test('Mobile Viewport (390x844): full seller-to-buyer quote journey & >=44px targets', async ({ page }) => {
    const ms = await runSellerJourney(page, 'mobile-390x844', 390, 844);
    expect(ms).toBeLessThan(45_000);
  });

  test('Mobile Viewport (360x800): full seller-to-buyer quote journey & >=44px targets', async ({ page }) => {
    const ms = await runSellerJourney(page, 'mobile-360x800', 360, 800);
    expect(ms).toBeLessThan(45_000);
  });
});
