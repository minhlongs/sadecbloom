import type { LocalSqliteDb } from './db.js';

export function seedSellerData(db: LocalSqliteDb): void {
  const now = new Date().toISOString();
  const staleDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
  const periodYm = now.slice(0, 7);

  // Tenant A: Vựa Hoa Hai Châu (Synthetic)
  db.run(
    `INSERT OR IGNORE INTO seller_tenants (
      id, slug, business_name, area, phone_masked, plan_tier, monthly_ai_quota, data_classification, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'ten_sadec_01',
      'vua-hai-chau-synthetic',
      'Vựa Hoa Kiểng Hai Châu (Synthetic)',
      'Tân Quy Đông, Sa Đéc, Đồng Tháp',
      '0909***101',
      'STARTER_SYNTHETIC',
      100,
      'SYNTHETIC_ONLY',
      'ACTIVE',
      now,
      now,
    ]
  );

  // Tenant B: Vựa Kiểng Năm Bộ (Synthetic — for cross-tenant isolation tests)
  db.run(
    `INSERT OR IGNORE INTO seller_tenants (
      id, slug, business_name, area, phone_masked, plan_tier, monthly_ai_quota, data_classification, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'ten_sadec_02',
      'vua-nam-bo-synthetic',
      'Vựa Kiểng Năm Bộ (Synthetic)',
      'An Hòa, Sa Đéc, Đồng Tháp',
      '0909***202',
      'STARTER_SYNTHETIC',
      100,
      'SYNTHETIC_ONLY',
      'ACTIVE',
      now,
      now,
    ]
  );

  // Seller users (Development synthetic OTP fixture: 123456)
  const sellerUsers = [
    ['su_owner_01', 'ten_sadec_01', '+84909000101', 'Chú Hai Châu (Chủ vựa - Synthetic)', 'SELLER_OWNER', '123456'],
    ['su_op_01', 'ten_sadec_01', '+84909000102', 'Anh Tư (Nhân viên - Synthetic)', 'SELLER_OPERATOR', '123456'],
    ['su_view_01', 'ten_sadec_01', '+84909000103', 'Chị Ba (Kế toán xem - Synthetic)', 'SELLER_VIEWER', '123456'],
    ['su_owner_02', 'ten_sadec_02', '+84909000201', 'Chú Năm Bộ (Chủ vựa - Synthetic)', 'SELLER_OWNER', '123456'],
  ] as const;

  for (const [id, tenantId, phone, name, role, otp] of sellerUsers) {
    db.run(
      `INSERT OR IGNORE INTO seller_users (
        id, tenant_id, phone_e164, display_name, role, otp_dev_code, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, tenantId, phone, name, role, otp, now, now]
    );
  }

  // Non-payable synthetic VietQR beneficiary profiles
  db.run(
    `INSERT OR IGNORE INTO seller_beneficiary_profiles (
      id, tenant_id, bank_code, bank_name, account_number_masked, account_holder, mode, version, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'SYNTHETIC_NON_PAYABLE', 1, ?, ?)`,
    [
      'ben_01',
      'ten_sadec_01',
      'SYNTHETIC_VCB',
      'Ngân hàng Mô phỏng (KHÔNG THANH TOÁN)',
      '0000-SYNTHETIC-0101',
      'VUA HOA HAI CHAU (SYNTHETIC)',
      'su_owner_01',
      now,
    ]
  );
  db.run(
    `INSERT OR IGNORE INTO seller_beneficiary_profiles (
      id, tenant_id, bank_code, bank_name, account_number_masked, account_holder, mode, version, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'SYNTHETIC_NON_PAYABLE', 1, ?, ?)`,
    [
      'ben_02',
      'ten_sadec_02',
      'SYNTHETIC_AGR',
      'Ngân hàng Mô phỏng (KHÔNG THANH TOÁN)',
      '0000-SYNTHETIC-0202',
      'VUA KIENG NAM BO (SYNTHETIC)',
      'su_owner_02',
      now,
    ]
  );

  // Catalog products (Tenant 1: 1 fresh + 1 stale for freshness test D20; Tenant 2: 1 private product for S01)
  db.run(
    `INSERT OR IGNORE INTO seller_catalog_products (
      id, tenant_id, sku, local_name, trade_name, scientific_name, cultivar, flower_color,
      pot_spec, canopy_diameter_cm, plant_height_cm, bud_stage, trading_unit, min_order_qty,
      confirmed_unit_price_vnd, price_confirmed_at, availability_status, availability_updated_at,
      delivery_terms, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [
      'prod_01',
      'ten_sadec_01',
      'CMX-100-CAP',
      'Cúc Mâm Xôi',
      'Cúc Mâm Xôi Tán 100cm',
      'Chrysanthemum morifolium',
      'Mâm xôi vàng',
      'Vàng',
      'Giỏ tre 40cm',
      100,
      70,
      'Nụ xanh 30%',
      'cap',
      50,
      170000,
      now,
      'SELLER_DECLARED_AVAILABLE',
      now,
      'Giao tại vựa Sa Đéc',
      now,
      now,
    ]
  );

  db.run(
    `INSERT OR IGNORE INTO seller_catalog_products (
      id, tenant_id, sku, local_name, trade_name, flower_color,
      pot_spec, trading_unit, min_order_qty,
      confirmed_unit_price_vnd, price_confirmed_at, availability_status, availability_updated_at,
      delivery_terms, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [
      'prod_02_stale',
      'ten_sadec_01',
      'HG-NGUSAC-CHAU',
      'Hoa Giấy Ngũ Sắc',
      'Bông Giấy Ghép 5 Màu',
      'Ngũ sắc',
      'Chậu C10',
      'chau',
      20,
      250000,
      staleDate,
      'LIMITED',
      staleDate,
      'Xe tải ghép chuyến',
      staleDate,
      staleDate,
    ]
  );

  db.run(
    `INSERT OR IGNORE INTO seller_catalog_products (
      id, tenant_id, sku, local_name, trade_name, trading_unit, min_order_qty,
      confirmed_unit_price_vnd, price_confirmed_at, availability_status, availability_updated_at,
      version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [
      'prod_t2_secret',
      'ten_sadec_02',
      'MAI-VIP-T2',
      'Mai Vàng Ghép (Nội bộ Tenant 2)',
      'Mai Vàng Thủ Đức',
      'cay',
      10,
      950000,
      now,
      'SELLER_DECLARED_AVAILABLE',
      now,
      now,
      now,
    ]
  );

  db.run(
    `INSERT OR IGNORE INTO seller_product_aliases (id, tenant_id, product_id, alias_text, created_at)
     VALUES ('al_01', 'ten_sadec_01', 'prod_01', 'cúc mâm xôi cặp', ?)`,
    [now]
  );

  // Monthly quota periods
  db.run(
    `INSERT OR IGNORE INTO seller_quota_periods (id, tenant_id, period_ym, quota_limit, used_count, failed_count, estimated_cost_vnd, updated_at)
     VALUES (?, 'ten_sadec_01', ?, 100, 0, 0, 0, ?)`,
    [`qp_t1_${periodYm}`, periodYm, now]
  );
  db.run(
    `INSERT OR IGNORE INTO seller_quota_periods (id, tenant_id, period_ym, quota_limit, used_count, failed_count, estimated_cost_vnd, updated_at)
     VALUES (?, 'ten_sadec_02', ?, 100, 0, 0, 0, ?)`,
    [`qp_t2_${periodYm}`, periodYm, now]
  );
}
