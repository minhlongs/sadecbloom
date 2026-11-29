import crypto from 'node:crypto';
import { z } from 'zod';
import type { Hono } from 'hono';
import type { LocalSqliteDb } from './db.js';
import { containsUnsafeHtml } from '@sadecbloom/shared';

const CreateSheetSchema = z
  .object({
    projectName: z.string().trim().min(2).max(160),
    projectArea: z.string().trim().max(120).default(''),
    notes: z.string().trim().max(400).default(''),
  })
  .strict();

const AddLineSchema = z
  .object({
    sourceLabel: z.string().trim().min(1).max(120),
    sourceType: z.enum(['MANUAL_ENTRY', 'Q_TOKEN_IMPORT', 'SYNTHETIC_FIXTURE']).default('MANUAL_ENTRY'),
    plantName: z.string().trim().min(2).max(160),
    heightCm: z.number().int().min(0).max(2000).default(0),
    canopyCm: z.number().int().min(0).max(2000).default(0),
    potSpec: z.string().trim().max(80).default(''),
    quantity: z.number().int().min(1).max(1_000_000),
    tradingUnit: z.string().trim().min(1).max(40).default('chậu'),
    unitPriceVnd: z.number().int().min(0).max(1_000_000_000),
    shippingFeeVnd: z.number().int().min(0).max(1_000_000_000).default(0),
  })
  .strict();

export function computeLandedCostVnd(quantity: number, unitPriceVnd: number, shippingFeeVnd: number): {
  landedTotalVnd: number;
  landedUnitVnd: number;
} {
  const qty = Math.max(1, Math.trunc(quantity));
  const unit = Math.max(0, Math.trunc(unitPriceVnd));
  const ship = Math.max(0, Math.trunc(shippingFeeVnd));
  const landedTotalVnd = qty * unit + ship;
  const landedUnitVnd = Math.round(landedTotalVnd / qty);
  return { landedTotalVnd, landedUnitVnd };
}

export function registerBuyerCompareRoutes(app: Hono<{ Variables: Record<string, unknown> }>, db: LocalSqliteDb): void {
  // Seed one default synthetic comparison sheet if empty (guarded for empty/read-only/private_pilot init)
  const runtimeEnv = process.env.SADECBLOOM_ENV ?? 'local_synthetic';
  if (runtimeEnv !== 'private_pilot' && runtimeEnv !== 'production') {
    try {
      const existing = db.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM buyer_comparison_sheets`);
      if ((existing?.cnt ?? 0) === 0) {
        const sheetId = 'sheet_synth_demo_01';
        db.run(
          `INSERT OR IGNORE INTO buyer_comparison_sheets (id, project_name, project_area, notes, data_classification)
           VALUES (?, 'Dự án Cảnh quan Mẫu — Công viên Khu Đô Thị (Giả lập)', 'TP.HCM / Đồng Nai', 'Dữ liệu giả lập để minh họa so sánh báo giá nội bộ nhà thầu tự thu thập.', 'SYNTHETIC_ONLY')`,
          [sheetId],
        );
        const seedLines: Array<[string, string, number, number, string, number, string, number, number]> = [
          ['Báo giá tự thu thập #1 (Vựa A — Giả lập)', 'Cúc mâm xôi vàng', 50, 60, 'Chậu C12', 600, 'cặp', 170_000, 3_500_000],
          ['Báo giá tự thu thập #2 (Vựa B — Giả lập)', 'Cúc mâm xôi vàng', 50, 60, 'Chậu C12', 600, 'cặp', 175_000, 1_800_000],
          ['Báo giá tự thu thập #3 (Vựa C — Giả lập)', 'Bàng Đài Loan công trình', 350, 120, 'Bầu 60cm', 40, 'cây', 850_000, 4_000_000],
        ];
        for (const [src, plant, h, c, pot, qty, unit, price, ship] of seedLines) {
          const { landedTotalVnd, landedUnitVnd } = computeLandedCostVnd(qty, price, ship);
          db.run(
            `INSERT OR IGNORE INTO buyer_comparison_lines
             (id, sheet_id, source_label, source_type, plant_name, height_cm, canopy_cm, pot_spec, quantity, trading_unit, unit_price_vnd, shipping_fee_vnd, landed_total_vnd, landed_unit_vnd, data_classification)
             VALUES (?, ?, ?, 'SYNTHETIC_FIXTURE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC_ONLY')`,
            [crypto.randomUUID(), sheetId, src, plant, h, c, pot, qty, unit, price, ship, landedTotalVnd, landedUnitVnd],
          );
        }
      }
    } catch {
      // Ignore startup seed failure on unmigrated/read-only DB
    }
  }

  app.get('/api/public/buyer/sheets', (c) => {
    const sheets = db.all(`SELECT * FROM buyer_comparison_sheets ORDER BY created_at DESC LIMIT 50`);
    return c.json({
      mode: 'SYNTHETIC_ONLY',
      disclaimer: 'Công cụ so sánh báo giá nội bộ (Offer C Pilot) — KHÔNG phải sàn giao dịch, không kết nối nhà cung cấp tự động.',
      sheets,
    });
  });

  app.post('/api/public/buyer/sheets', async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateSheetSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: 'Thông tin bảng so sánh không hợp lệ.' }, 400);
    }
    const d = parsed.data;
    if (containsUnsafeHtml(d.projectName) || containsUnsafeHtml(d.projectArea) || containsUnsafeHtml(d.notes)) {
      return c.json({ error: 'Nội dung chứa mã HTML/script không được phép.' }, 400);
    }
    const id = crypto.randomUUID();
    db.run(
      `INSERT INTO buyer_comparison_sheets (id, project_name, project_area, notes, data_classification)
       VALUES (?, ?, ?, ?, 'SYNTHETIC_ONLY')`,
      [id, d.projectName, d.projectArea, d.notes],
    );
    return c.json({ ok: true, id, dataClassification: 'SYNTHETIC_ONLY' }, 201);
  });

  app.get('/api/public/buyer/sheets/:id/lines', (c) => {
    const sheetId = c.req.param('id');
    const sheet = db.get(`SELECT * FROM buyer_comparison_sheets WHERE id = ?`, [sheetId]);
    if (!sheet) return c.json({ error: 'Không tìm thấy bảng so sánh.' }, 404);
    const lines = db.all(
      `SELECT * FROM buyer_comparison_lines WHERE sheet_id = ? ORDER BY plant_name ASC, landed_unit_vnd ASC`,
      [sheetId],
    );
    return c.json({ sheet, lines, mode: 'SYNTHETIC_ONLY' });
  });

  app.post('/api/public/buyer/sheets/:id/lines', async (c) => {
    const sheetId = c.req.param('id');
    const sheet = db.get(`SELECT id FROM buyer_comparison_sheets WHERE id = ?`, [sheetId]);
    if (!sheet) return c.json({ error: 'Không tìm thấy bảng so sánh.' }, 404);

    const raw = await c.req.json().catch(() => null);
    const parsed = AddLineSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: 'Dòng báo giá so sánh không hợp lệ.' }, 400);
    }
    const d = parsed.data;
    if (containsUnsafeHtml(d.sourceLabel) || containsUnsafeHtml(d.plantName) || containsUnsafeHtml(d.potSpec)) {
      return c.json({ error: 'Nội dung chứa mã HTML/script không được phép.' }, 400);
    }
    const { landedTotalVnd, landedUnitVnd } = computeLandedCostVnd(d.quantity, d.unitPriceVnd, d.shippingFeeVnd);
    const id = crypto.randomUUID();
    db.run(
      `INSERT INTO buyer_comparison_lines
       (id, sheet_id, source_label, source_type, plant_name, height_cm, canopy_cm, pot_spec, quantity, trading_unit, unit_price_vnd, shipping_fee_vnd, landed_total_vnd, landed_unit_vnd, data_classification)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC_ONLY')`,
      [
        id,
        sheetId,
        d.sourceLabel,
        d.sourceType,
        d.plantName,
        d.heightCm,
        d.canopyCm,
        d.potSpec,
        d.quantity,
        d.tradingUnit,
        d.unitPriceVnd,
        d.shippingFeeVnd,
        landedTotalVnd,
        landedUnitVnd,
      ],
    );
    return c.json({ ok: true, id, landedTotalVnd, landedUnitVnd, dataClassification: 'SYNTHETIC_ONLY' }, 201);
  });
}
