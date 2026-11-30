import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalSqliteDb, applyMigrations } from './db.js';
import { hashPassword } from './security.js';
import { normalizeDuplicateKey } from '@sadecbloom/shared';
import { seedMarketingData } from './seed-marketing.js';
import { seedRevOpsData } from './revops-seed.js';
import { seedSellerData } from './seller-seed.js';

export function seedDatabase(db: LocalSqliteDb): void {
  if (
    process.env.SADECBLOOM_ENV === 'production' ||
    process.env.SADECBLOOM_ENV === 'private_pilot' ||
    process.env.NODE_ENV === 'production'
  ) {
    throw new Error('Refusing to seed local synthetic credentials in production or private_pilot environment.');
  }
  const founderPass = hashPassword(process.env.SEED_FOUNDER_PASSWORD ?? 'Founder@2026!');
  const leadPass = hashPassword(process.env.SEED_LEAD_PASSWORD ?? 'FieldLead@2026!');
  const agentPass = hashPassword(process.env.SEED_AGENT_PASSWORD ?? 'FieldAgent@2026!');
  const auditorPass = hashPassword(process.env.SEED_AUDITOR_PASSWORD ?? 'Auditor@2026!');
  const engPass = hashPassword(process.env.SEED_ENG_PASSWORD ?? 'EngAgent@2026!');

  const users = [
    ['usr_founder', 'founder', 'Founder SaDecBloom (Local)', 'FOUNDER', 'ACTIVE', founderPass.hash, founderPass.salt, 'INTERNAL_OPERATIONAL'],
    ['usr_lead_01', 'field.lead', 'Trưởng nhóm Thực địa (Synthetic)', 'FIELD_LEAD', 'ACTIVE', leadPass.hash, leadPass.salt, 'SYNTHETIC_ONLY'],
    ['usr_agent_01', 'field.agent1', 'Nhân sự Thực địa 01 (Synthetic)', 'FIELD_AGENT', 'ACTIVE', agentPass.hash, agentPass.salt, 'SYNTHETIC_ONLY'],
    ['usr_agent_02', 'field.agent2', 'Nhân sự Thực địa 02 (Synthetic)', 'FIELD_AGENT', 'ACTIVE', agentPass.hash, agentPass.salt, 'SYNTHETIC_ONLY'],
    ['usr_auditor_01', 'auditor', 'Kiểm toán Độc lập (Synthetic)', 'AUDITOR', 'ACTIVE', auditorPass.hash, auditorPass.salt, 'SYNTHETIC_ONLY'],
    ['usr_eng_01', 'orca.agent', 'Orca Engineering Service Identity', 'ENGINEERING_AGENT', 'ACTIVE', engPass.hash, engPass.salt, 'INTERNAL_OPERATIONAL'],
  ] as const;

  for (const u of users) {
    db.run(
      `INSERT OR IGNORE INTO users (id, username, display_name, role, status, password_hash, password_salt, data_classification)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [...u]
    );
  }

  db.run(
    `INSERT OR IGNORE INTO discovery_programs (id, name, status, approved_day_1, target_interviews, target_pain_wtp)
     VALUES ('prog_stage1', 'Stage 1 Field Discovery (Sa Đéc & TP.HCM)', 'PENDING_DAY1', NULL, 30, 10)`
  );

  // Offers A1 / B / C (Versioned Hypotheses)
  const offers = [
    ['off_a1', 'A1', 'Offer A1 — Catalog Setup + 1 tháng Starter', 1_500_000, 'ONE_TIME_SETUP', 'Thiết lập danh mục ban đầu tối đa 50 SKU + 1 tháng gói Starter (giả thuyết, không phải hợp đồng).'],
    ['off_b', 'B', 'Offer B — Seller Quote Agent', 299_000, 'MONTHLY', 'Trợ lý báo giá nhanh cho nhà vườn/vựa sỉ (giả thuyết định giá).'],
    ['off_c', 'C', 'Offer C — Internal Buyer Procurement Tool', 499_000, 'MONTHLY', 'Công cụ so sánh báo giá nội bộ cho nhà thầu cảnh quan, không ghép nối nhà cung cấp.'],
  ] as const;
  for (const o of offers) {
    db.run(
      `INSERT OR IGNORE INTO offers (id, code, name, price_vnd, billing_cycle, description)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [...o]
    );
  }

  // Budgets (Integer VND)
  db.run(
    `INSERT OR IGNORE INTO budgets (id, tranche_code, name, authorized_vnd, status, scope_note)
     VALUES ('bud_tranche_a', 'TRANCHE_A', 'Tranche A — 7 ngày đầu (10 phỏng vấn)', 1000000, 'AUTHORIZED', 'Phạm vi tối đa đã duyệt cho Founder Discovery; chưa bao gồm lương nhân sự.')`
  );
  db.run(
    `INSERT OR IGNORE INTO budgets (id, tranche_code, name, authorized_vnd, status, scope_note)
     VALUES ('bud_tranche_b', 'TRANCHE_B', 'Tranche B — Sau Day 7 Review', 2000000, 'HOLD', 'Đang HOLD — chỉ mở sau Day 7 Review có chữ ký Founder.')`
  );

  // Founder Decisions (FD-01..06 preserved + 6 Admin decisions)
  const decisions = [
    ['dec_fd01', 'FD-01', 'CORE_FD', 'Đồng bộ 2 file PDF gốc (Research & PRD)', 'PENDING', 'SC02 Baseline (PDF_SYNC_REQUIRED)', 'Bắt buộc đồng bộ trước G2 / Seller BUILD.'],
    ['dec_fd02', 'FD-02', 'CORE_FD', 'Phê duyệt AMD-01..06 & Corrigendum C01–C05', 'APPROVED', 'SC02 Founder Decision', 'Phê duyệt có điều kiện: không trình bày giả định thành kết quả thực địa.'],
    ['dec_fd03', 'FD-03', 'CORE_FD', 'Stage 1 Discovery & Approved Day 1', 'PENDING', 'SC02 Founder Decision (APPROVED_PENDING_DAY1)', 'Đã duyệt phạm vi Tranche A nhưng chưa chốt APPROVED_DAY_1.'],
    ['dec_fd04', 'FD-04', 'CORE_FD', 'Chính sách Quyền riêng tư, Ghi âm & Xuyên biên giới', 'REJECTED', 'SC02 CONFIRMED HOLD', 'LOCAL_RECORDING: HOLD; CROSS_BORDER_PROCESSING: HOLD.'],
    ['dec_fd05', 'FD-05', 'CORE_FD', 'Hiện trạng Pháp nhân / ĐKKD & HĐĐT', 'PENDING', 'SC02 UNKNOWN', 'Chờ Founder xác nhận pháp nhân. Không đăng ký mới trong Stage 1.'],
    ['dec_fd06', 'FD-06', 'CORE_FD', 'Seller MVP BUILD, Production & Thanh toán thương mại', 'REJECTED', 'SC02 CONFIRMED HOLD', 'SELLER_MVP_BUILD: HOLD; PRODUCTION: HOLD; COMMERCIAL_PAYMENT: HOLD.'],
    ['dec_adm_build', 'ADMIN_LOCAL_BUILD', 'ADMIN_DECISION', 'Xây dựng Internal Admin OS chạy Local (SC02-A)', 'APPROVED', 'Supreme Command SC02-A', 'Chỉ cho phép xây dựng và kiểm thử local với dữ liệu synthetic.'],
    ['dec_adm_pilot', 'ADMIN_PRIVATE_PILOT_DEPLOYMENT', 'ADMIN_DECISION', 'Triển khai Admin Private Pilot', 'PENDING', 'SC02-A Boundary', 'HOLD — cần duyệt đề xuất pilot riêng.'],
    ['dec_adm_data', 'ADMIN_REAL_FIELD_DATA', 'ADMIN_DECISION', 'Xử lý dữ liệu thực địa khách hàng thật', 'PENDING', 'SC02-A Boundary', 'HOLD_PENDING_APPLICABLE_CLEARANCE.'],
    ['dec_adm_staff', 'DELEGATED_FIELD_STAFF', 'ADMIN_DECISION', 'Ủy quyền nhân sự thực địa thu thập dữ liệu', 'PENDING', 'SC02-A Boundary', 'Cần phê duyệt riêng cho nhân sự/CTV đi thực địa.'],
    ['dec_adm_orca', 'ORCA_BRIDGE_ACTIVATION', 'ADMIN_DECISION', 'Kích hoạt Orca Engineering Bridge', 'PENDING', 'SC02-A Boundary', 'Chế độ local mock cho đến khi xác minh native dispatch.'],
    ['dec_adm_auto', 'ORCA_AUTO_LOCAL_EXECUTION_LANE', 'ADMIN_DECISION', 'Luồng thực thi tự động Lane A (Local)', 'PENDING', 'SC02-A Boundary', 'Mặc định tắt (fail-closed) cho đến khi Founder bật tường minh.'],
  ] as const;

  for (const d of decisions) {
    db.run(
      `INSERT OR IGNORE INTO founder_decisions (id, decision_code, category, title, status, authorization_source, scope_summary)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [...d]
    );
  }

  // Gate Reviews (G0..G9 preserved)
  const gates = [
    ['gate_g0', 'G0', 'G0 — Research, Financial & Legal Clearance', 'Đồng bộ PDF gốc (FD-01), đối chiếu tài chính, xác nhận pháp lý (FD-04/05).', 'HOLD', 'FD-01 PDF_SYNC_REQUIRED; FD-05 UNKNOWN'],
    ['gate_g1', 'G1', 'G1 — Field Discovery & WTP Validation', '30 phỏng vấn độc lập thực tế; >=10 xác nhận báo giá là top-3 pain & có WTP đáng tin cậy (W2/W3); 10 phỏng vấn đầu trong 7 ngày.', 'HOLD', '0 phỏng vấn thực tế (chưa chốt Day 1)'],
    ['gate_g2', 'G2', 'G2 — Speech & AI Unit Economics', '>=100 mẫu giọng Nam Bộ có đồng thuận; WER số lượng/đơn giá <5%; chi phí AI <1.000đ/báo giá.', 'HOLD', 'FD-04 HOLD; G1 chưa đạt'],
    ['gate_g3', 'G3', 'G3 — Pilot Usage Proof', '5 cơ sở sỉ thật; >=20 báo giá thật gửi cho khách hàng.', 'HOLD', 'Seller MVP đang HOLD'],
    ['gate_g4', 'G4', 'G4 — Initial Paying Customers', '>=3 khách hàng trả phí độc lập thật trong khung xác thực gốc.', 'HOLD', 'Thanh toán thương mại đang HOLD'],
    ['gate_g5', 'G5', 'G5 — Repeatable Acquisition', '>=15 khách hàng trả phí; CAC < 1,5 triệu VNĐ.', 'HOLD', 'Chưa mở'],
    ['gate_g6', 'G6', 'G6 — Cohort Retention', '>=70% cohort tháng 1 tiếp tục dùng và gia hạn tháng 3.', 'HOLD', 'Chưa mở'],
    ['gate_g7', 'G7', 'G7 — Unit Economics', 'Đạt biên lợi nhuận chủ sở hữu bền vững theo Research v1.0.', 'HOLD', 'Chưa mở'],
    ['gate_g8', 'G8', 'G8 — OPC Scalability', 'Mở rộng vận hành một người / đội tinh gọn.', 'HOLD', 'Chưa mở'],
    ['gate_g9', 'G9', 'G9 — Regional Expansion', 'Mở rộng sang các vùng hoa kiểng / cảnh quan khác.', 'HOLD', 'Chưa mở'],
  ] as const;

  for (const g of gates) {
    db.run(
      `INSERT OR IGNORE INTO gate_reviews (id, gate_code, title, criteria_summary, founder_decision, remaining_blockers)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [...g]
    );
  }

  // Synthetic Demo Leads (Explicitly SYNTHETIC_ONLY — NEVER counted in actual G1)
  const syntheticLeads = [
    ['lead_syn_01', 'SYN-SD-001', 'Vựa Hoa Kiểng Minh Tâm (SYNTHETIC)', 'Vựa sỉ hoa kiểng', 'SELLER', 'synthetic://sadec-demo-01', 'Sa Đéc, Đồng Tháp', 'Cây công trình & hoa chậu', 'PRELIMINARY_ICP_QUALIFIED', 'usr_agent_01'],
    ['lead_syn_02', 'SYN-SD-002', 'Nhà Vườn Tân Quy Đông Mẫu (SYNTHETIC)', 'Nhà vườn sản xuất sỉ', 'SELLER', 'synthetic://sadec-demo-02', 'Sa Đéc, Đồng Tháp', 'Kiểng lá & bonsai sỉ', 'PRELIMINARY_ICP_QUALIFIED', 'usr_agent_01'],
    ['lead_syn_03', 'SYN-SD-003', 'Hợp Tác Xã Hoa Kiểng Mẫu (SYNTHETIC)', 'HTX nông nghiệp', 'SELLER', 'synthetic://sadec-demo-03', 'Sa Đéc, Đồng Tháp', 'Hoa công trình quanh năm', 'PUBLIC_SOURCE_VERIFIED', 'usr_agent_02'],
    ['lead_syn_04', 'SYN-HCM-001', 'Công Ty Cảnh Quan Xanh Mẫu (SYNTHETIC)', 'Nhà thầu cảnh quan', 'BUYER', 'synthetic://hcm-demo-01', 'TP.HCM', 'Thi công mảng xanh dự án', 'PRELIMINARY_ICP_QUALIFIED', 'usr_agent_01'],
    ['lead_syn_05', 'SYN-BD-001', 'Đơn Vị Hạ Tầng Cây Xanh Mẫu (SYNTHETIC)', 'Nhà thầu đô thị', 'BUYER', 'synthetic://bd-demo-01', 'Bình Dương', 'Cây xanh khu công nghiệp', 'PUBLIC_CANDIDATE', null],
  ] as const;

  for (const l of syntheticLeads) {
    db.run(
      `INSERT OR IGNORE INTO leads (
        id, lead_code, organization_name, organization_type, business_side,
        public_source_ref, geographic_area, product_segment, icp_status,
        assigned_staff_id, duplicate_key, data_classification
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNTHETIC_ONLY')`,
      [l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8], l[9], normalizeDuplicateKey(l[2], l[6])]
    );
  }

  // Sample synthetic assignment
  db.run(
    `INSERT OR IGNORE INTO assignments (
      id, lead_id, staff_id, assigned_by, objective, priority, deadline,
      script_version, checklist_json, expense_limit_vnd, status, data_classification
    ) VALUES (
      'asg_syn_01', 'lead_syn_01', 'usr_agent_01', 'usr_founder',
      'Phỏng vấn quy trình báo giá sỉ & kiểm chứng Offer A1/B (Dữ liệu mẫu)',
      'HIGH', '2026-12-05', 'v1.0',
      '["Xác nhận loại hình sỉ quanh năm","Ghi nhận thời gian lập báo giá","Kiểm chứng mức độ sẵn sàng trả phí"]',
      150000, 'ASSIGNED', 'SYNTHETIC_ONLY'
    )`
  );

  // System settings (kill switch & limits)
  db.run(`INSERT OR IGNORE INTO system_settings (key, value) VALUES ('orca_dispatch_paused', 'false')`);
  db.run(`INSERT OR IGNORE INTO system_settings (key, value) VALUES ('orca_max_daily_tasks', '5')`);

  // SC02-B Marketing Full-Stack OS seed data
  seedMarketingData(db);

  // SC02-C Sales & Customer Success OS (RevOps) seed data
  seedRevOpsData(db);

  // SC03 Seller Product OS (LANE 1: Local Synthetic MVP) seed data
  seedSellerData(db);
}

// CLI execution support
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dbPath = process.env.DB_PATH ?? path.resolve(process.cwd(), '../../data/sadecbloom-local.db');
  const migrationsDir = path.resolve(process.cwd(), '../../db/migrations');
  const db = new LocalSqliteDb(dbPath);
  applyMigrations(db, migrationsDir);
  seedDatabase(db);
  db.close();
  process.stdout.write(`Seeded local database at ${dbPath}\n`);
}
