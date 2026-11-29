import type { LocalSqliteDb } from './db.js';

export function seedRevOpsData(db: LocalSqliteDb): void {
  // 1. SC02-C Scope Founder Decisions (preserve FD-01..FD-06 untouched; sensitive ops default to PENDING/HOLD)
  const revopsDecisions: Array<[string, string, string, string, string]> = [
    ['dec_revops_local', 'REVOPS_LOCAL_BUILD', 'Xây dựng RevOps OS cục bộ (SYNTHETIC_ONLY)', 'APPROVED', 'SC02-C Founder Command'],
    ['dec_revops_deploy', 'REVOPS_PRIVATE_DEPLOYMENT', 'Triển khai RevOps private staging/production', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_real_cust_data', 'REAL_CUSTOMER_DATA', 'Xử lý dữ liệu khách hàng thực tế', 'PENDING', 'HOLD_PENDING_CLEARANCE'],
    ['dec_del_sales', 'DELEGATED_SALES_STAFF', 'Ủy quyền nhân sự Sales tiếp xúc thương mại', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_del_cs', 'DELEGATED_CUSTOMER_SUCCESS', 'Ủy quyền nhân sự Customer Success vận hành thực tế', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_live_offers', 'LIVE_COMMERCIAL_OFFERS', 'Công bố báo giá thương mại chính thức', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_contract_exec', 'CONTRACT_EXECUTION', 'Ký kết hợp đồng thương mại thực tế', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_comm_payment', 'COMMERCIAL_PAYMENT', 'Thu tiền & ghi nhận thanh toán thực tế', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_live_subs', 'LIVE_SUBSCRIPTIONS', 'Kích hoạt gói thuê bao thương mại thực tế', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_renew_comms', 'RENEWAL_COMMUNICATIONS', 'Gửi thông báo gia hạn ra bên ngoài', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_ref_rewards', 'REFERRAL_REWARDS', 'Chính sách thưởng giới thiệu khách hàng', 'PENDING', 'HOLD — Chờ phê duyệt Founder'],
    ['dec_orca_auto', 'ORCA_AUTO_LOCAL_EXECUTION', 'Tự động thực thi Orca cục bộ Lane A', 'PENDING', 'HOLD — ORCA_AUTO_DISPATCH_UNVERIFIED'],
  ];

  for (const [id, code, title, status, source] of revopsDecisions) {
    db.run(
      `INSERT OR IGNORE INTO founder_decisions (
        id, decision_code, category, title, status, authorization_source, scope_summary
      ) VALUES (?, ?, 'ADMIN_DECISION', ?, ?, ?, ?)`,
      [id, code, title, status, source, title]
    );
  }

  // 2. Versioned Offers (Approved Hypotheses + Unvalidated Scenarios)
  const offerVersions: Array<
    [string, string, string, string, string, number, number, number, number, number | null, string]
  > = [
    [
      'ov_a1_v1',
      'A1',
      'v1.0',
      'Offer A1 — Gói số hóa danh mục ban đầu (≤50 SKU) + 1 tháng Starter',
      'APPROVED_HYPOTHESIS',
      1500000,
      1201000,
      299000,
      299000,
      100,
      '1.500.000 VNĐ trọn gói (phân bổ quản trị: 1.201.000 setup + 299.000 thuê bao tháng đầu).',
    ],
    [
      'ov_b_v1',
      'B',
      'v1.0',
      'Offer B — Seller Quote Agent (Starter)',
      'APPROVED_HYPOTHESIS',
      0,
      0,
      0,
      299000,
      100,
      '299.000 VNĐ/tháng. Giả thuyết hạn mức 100 lượt AI/tháng (không cam kết không giới hạn).',
    ],
    [
      'ov_c_v1',
      'C',
      'v1.0',
      'Offer C — Phần mềm so sánh báo giá nội bộ cho Buyer',
      'APPROVED_HYPOTHESIS',
      0,
      0,
      0,
      499000,
      100,
      '499.000 VNĐ/tháng. Chỉ so sánh báo giá buyer tự thu thập; không môi giới/ghép nhà cung cấp.',
    ],
    [
      'ov_spro_v01',
      'SELLER_PRO',
      'v0.1',
      'Kịch bản chưa kiểm chứng — Seller Pro',
      'UNVALIDATED_SCENARIO',
      0,
      0,
      0,
      499000,
      250,
      '499.000 VNĐ/tháng (chưa kiểm chứng, không phải cam kết thương mại công khai).',
    ],
    [
      'ov_bpro_v01',
      'BUYER_PRO',
      'v0.1',
      'Kịch bản chưa kiểm chứng — Buyer Pro',
      'UNVALIDATED_SCENARIO',
      0,
      0,
      0,
      990000,
      250,
      '990.000 VNĐ/tháng (chưa kiểm chứng, không phải cam kết thương mại công khai).',
    ],
  ];

  for (const ov of offerVersions) {
    db.run(
      `INSERT OR IGNORE INTO offer_versions (
        id, offer_code, version_tag, name, offer_type, one_time_vnd,
        setup_allocation_vnd, bundled_subscription_vnd, recurring_monthly_vnd,
        ai_quota_hypothesis, effective_from, terms_summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-29', ?)`,
      ov
    );
  }

  // 3. Synthetic Customer 360 profile + Opportunity for existing synthetic lead_syn_01
  const lead1 = db.get<{ id: string }>(`SELECT id FROM leads WHERE id = 'lead_syn_01'`);
  if (lead1) {
    db.run(
      `INSERT OR IGNORE INTO customer_profiles (
        lead_id, lifecycle_stage, source_lead_ids_json, campaign_attribution,
        assigned_owner_id, public_source_score, field_qualification_score, commercial_readiness_score,
        score_rationale_json, data_classification
      ) VALUES (
        'lead_syn_01', 'PILOT_CANDIDATE', '["lead_syn_01"]', 'MARKETING_HOMEPAGE_V1',
        'usr_agent_01', 80, 75, 65,
        '["Hoạt động bán sỉ quanh năm","Tần suất báo giá B2B cao","Đang kiểm chứng WTP Offer A1"]',
        'SYNTHETIC_ONLY'
      )`
    );

    db.run(
      `INSERT OR IGNORE INTO opportunities (
        id, opportunity_code, lead_id, owner_id, stage, priority, primary_use_case,
        offer_version_id, estimated_one_time_vnd, estimated_recurring_vnd,
        probability_hypothesis, next_action, next_action_deadline, data_classification
      ) VALUES (
        'opp_syn_01', 'OPP-SYN-01', 'lead_syn_01', 'usr_agent_01', 'WTP_VALIDATION', 'HIGH',
        'Lập báo giá sỉ nhanh từ giọng nói & danh mục 50 SKU',
        'ov_a1_v1', 1500000, 299000, 35,
        'Xác nhận mức WTP Offer A1 và nhu cầu pilot không ràng buộc', '2026-12-03T10:00:00.000Z',
        'SYNTHETIC_ONLY'
      )`
    );

    db.run(
      `INSERT OR IGNORE INTO sales_activities (
        id, lead_id, opportunity_id, owner_id, activity_type, status, summary,
        draft_message, next_action, due_at, data_classification
      ) VALUES (
        'act_syn_01', 'lead_syn_01', 'opp_syn_01', 'usr_agent_01', 'OFFER_DISCUSSION', 'OPEN',
        'Trao đổi giả thuyết Offer A1 (1.5M) & Offer B (299k/tháng) — dữ liệu mẫu',
        'Bản nháp tin nhắn gửi lại tóm tắt Offer A1 (chỉ gửi sau khi nhân sự duyệt).',
        'Gọi xác nhận phản hồi về giá Offer A1', '2026-11-28T09:00:00.000Z',
        'SYNTHETIC_ONLY'
      )`
    );
  }
}
