import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalSqliteDb, applyMigrations } from '../apps/api/src/db.js';
import { seedDatabase } from '../apps/api/src/seed.js';
import { createApp } from '../apps/api/src/app.js';
import { computeLandedCostVnd } from '../apps/api/src/buyer-routes.js';

describe('Offer C — Buyer Internal Quote Comparison Tool (SYNTHETIC_ONLY)', () => {
  let tmpDir: string;
  let db: LocalSqliteDb;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sadecbloom-buyer-'));
    db = new LocalSqliteDb(path.join(tmpDir, 'test.db'));
    applyMigrations(db, path.resolve(process.cwd(), 'db/migrations'));
    seedDatabase(db);
    app = createApp({ db, gitSha: '095113768993d196775e112bd4480cfcdf1d5852' });
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('computes deterministic integer VND landed cost', () => {
    const calc = computeLandedCostVnd(600, 170_000, 3_000_000);
    expect(calc.landedTotalVnd).toBe(105_000_000);
    expect(calc.landedUnitVnd).toBe(175_000);
  });

  it('lists seeded synthetic comparison sheet and adds a new normalized quote line', async () => {
    const listRes = await app.request('/api/public/buyer/sheets');
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { mode: string; sheets: Array<{ id: string }> };
    expect(listJson.mode).toBe('SYNTHETIC_ONLY');
    expect(listJson.sheets.length).toBeGreaterThanOrEqual(1);

    const sheetId = listJson.sheets[0]!.id;
    const addRes = await app.request(`/api/public/buyer/sheets/${sheetId}/lines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceLabel: 'Báo giá tự thu thập #99',
        sourceType: 'MANUAL_ENTRY',
        plantName: 'Cúc mâm xôi vàng',
        heightCm: 50,
        canopyCm: 60,
        potSpec: 'Chậu C12',
        quantity: 600,
        tradingUnit: 'cặp',
        unitPriceVnd: 165_000,
        shippingFeeVnd: 3_000_000,
      }),
    });
    expect(addRes.status).toBe(201);
    const addJson = (await addRes.json()) as { landedTotalVnd: number; landedUnitVnd: number; dataClassification: string };
    expect(addJson.landedTotalVnd).toBe(102_000_000);
    expect(addJson.landedUnitVnd).toBe(170_000);
    expect(addJson.dataClassification).toBe('SYNTHETIC_ONLY');
  });

  it('rejects XSS/HTML injection and does not contaminate ACTUAL_FIELD G1 counters', async () => {
    const xss = await app.request('/api/public/buyer/sheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectName: '<script>alert(1)</script> Dự án' }),
    });
    expect(xss.status).toBe(400);

    const actualInterviews = db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM interviews WHERE data_classification = 'ACTUAL_FIELD'`)?.cnt ?? 0;
    expect(actualInterviews).toBe(0);
  });
});
