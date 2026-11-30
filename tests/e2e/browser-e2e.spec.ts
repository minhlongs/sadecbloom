import path from 'node:path';
import { test, expect } from '@playwright/test';

const SCREENSHOT_DIR = process.env.PLAYWRIGHT_SCREENSHOT_DIR ?? 'test-results/browser-e2e';

test.describe('Track E — Real Browser E2E (Desktop & Mobile Viewports)', () => {
  test('Founder critical journey: login, Mission Control, navigation, logout', async ({ page }, testInfo) => {
    await page.goto('/admin/overview');
    await expect(page.getByRole('heading', { name: /SaDecBloom/i })).toBeVisible();

    // Login as Founder
    await page.locator('input[autocomplete="username"]').fill('founder');
    await page.locator('input[autocomplete="current-password"]').fill('Founder@2026!');
    await page.getByRole('button', { name: /Đăng nhập nội bộ/i }).click();
    await expect(
      page.getByRole('heading', { name: /Bàn làm việc Founder & Trung tâm Kiểm soát/i })
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Founder Mission Control/i)).toBeVisible();

    // Verify Actual G1 vs Synthetic separation visible in rendered DOM
    await expect(page.getByText(/0 \/ 30/)).toBeVisible();
    await expect(page.getByText(/SYNTHETIC_ONLY/i).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Seller Product OS — Lane 1/i })).toBeVisible();

    // Navigate to Budgets & Approvals & Engineering
    await page.getByRole('link', { name: /Ngân sách/i }).first().click();
    await expect(page.getByText(/TRANCHE_A/)).toBeVisible();

    await page.getByRole('link', { name: /Orca Bridge/i }).first().click();
    await expect(page.getByText(/LOCAL_MOCK_ADAPTER/)).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `screenshot-founder-${testInfo.project.name}.png`),
    });

    // Logout
    await page.getByRole('button', { name: /Đăng xuất/i }).click();
    await expect(page.getByRole('button', { name: /Đăng nhập nội bộ/i })).toBeVisible();
  });

  test('Field Agent critical journey: login, 44px touch targets, 7-step interview, offline queue & reconnect sync', async ({
    page,
    context,
  }, testInfo) => {
    await page.goto('/field/today');
    await page.locator('input[autocomplete="username"]').fill('field.agent1');
    await page.locator('input[autocomplete="current-password"]').fill('FieldAgent@2026!');
    await page.getByRole('button', { name: /Đăng nhập nội bộ/i }).click();

    await expect(page.getByRole('heading', { name: /Hôm nay — Thực địa/i })).toBeVisible({ timeout: 10_000 });

    // Verify minimum 44px interactive target on primary CTA
    const openFormLink = page.getByRole('link', { name: /Mở biểu mẫu phỏng vấn/i }).first();
    await expect(openFormLink).toBeVisible();
    const box = await openFormLink.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);

    await openFormLink.click();
    await expect(page.getByRole('heading', { name: /Phỏng vấn Thực địa \(Bước 1\/7\)/i })).toBeVisible();

    // Step through 1 -> 7
    for (let step = 1; step < 7; step++) {
      await page.getByRole('button', { name: /Tiếp theo/i }).click();
    }
    await expect(page.getByRole('heading', { name: /Phỏng vấn Thực địa \(Bước 7\/7\)/i })).toBeVisible();

    // Go offline, submit to IndexedDB queue (PENDING_SYNC)
    await context.setOffline(true);
    await page.getByTestId('submit-interview-btn').click();
    await expect(page.getByText(/PENDING_SYNC/i)).toBeVisible({ timeout: 10_000 });

    // Reconnect and sync from /field/sync
    await context.setOffline(false);
    await page.goto('/field/sync');
    await page.getByTestId('sync-now-btn').click();
    await expect(page.getByText(/Đã đồng bộ thành công/i)).toBeVisible({ timeout: 10_000 });

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `screenshot-field-${testInfo.project.name}.png`),
    });

    // Logout cleans offline data
    await page.getByRole('button', { name: /Đăng xuất/i }).click();
    await expect(page.getByRole('button', { name: /Đăng nhập nội bộ/i })).toBeVisible();
  });
});
