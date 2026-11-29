import crypto from 'node:crypto';
import type { LocalSqliteDb } from './db.js';

export function seedMarketingData(db: LocalSqliteDb): void {
  const now = new Date().toISOString();

  // 1. Fail-closed authorization flags (Section 25 & 33)
  const flags: Array<[string, 'AUTHORIZED' | 'HOLD', string]> = [
    ['MARKETING_LOCAL_BUILD', 'AUTHORIZED', 'Authorized locally by Founder under SC02-B'],
    ['MARKETING_PUBLIC_DEPLOYMENT', 'HOLD', 'Public deployment blocked until Founder approval'],
    ['MARKETING_REAL_LEAD_CAPTURE', 'HOLD', 'Real customer personal data capture disabled; SYNTHETIC_ONLY mode'],
    ['MARKETING_ANALYTICS_ACTIVATION', 'HOLD', 'External/live analytics disabled; local synthetic events only'],
    ['MARKETING_CAMPAIGN_ACTIVATION', 'HOLD', 'External campaign activation blocked'],
    ['MARKETING_PAID_SPEND', 'HOLD', 'Paid advertising and marketing spend pending Founder approval'],
    ['MARKETING_EXTERNAL_MESSAGING', 'HOLD', 'No automated Zalo/SMS/email outreach'],
    ['MARKETING_CONTENT_PUBLICATION', 'HOLD', 'External publication blocked; local preview only'],
  ];
  for (const [key, status, note] of flags) {
    db.run(
      `INSERT OR IGNORE INTO mkt_authorization_flags (flag_key, status, scope_note, updated_by, updated_at)
       VALUES (?, ?, ?, 'system-seed', ?)`,
      [key, status, note, now],
    );
  }

  // 2. Technical SEO pages (Section 7 & 18) — robots_policy defaults to noindex, nofollow
  const seoPages: Array<[string, string, string, string]> = [
    ['/', 'SaDecBloom — Trợ lý báo giá sỉ chuyên biệt cho ngành hoa kiểng', 'SaDecBloom đang phát triển trợ lý giúp chủ vựa hoa kiểng Sa Đéc chuẩn hóa báo giá từ giọng nói và hình ảnh, gửi khách hàng qua Zalo quen thuộc.', 'WebSite'],
    ['/chu-vua', 'Giải pháp cho Chủ vựa hoa kiểng | SaDecBloom', 'Hỗ trợ chủ vựa hoa kiểng bán sỉ quanh năm chuẩn hóa quy cách, giảm lặp lại thao tác báo giá và gửi qua Zalo.', 'WebPage'],
    ['/nha-thau', 'Giải pháp cho Nhà thầu cảnh quan | SaDecBloom', 'Hỗ trợ chuẩn hóa và so sánh báo giá cây công trình từ tài liệu người mua tự thu thập. Không phải sàn giao dịch.', 'WebPage'],
    ['/cach-hoat-dong', 'Cách hoạt động — AI tạo bản nháp, chủ vựa duyệt giá | SaDecBloom', 'Quy trình 4 bước dự kiến: Chụp ảnh hoặc ghi âm, AI tạo bản nháp, chủ vựa kiểm tra và duyệt, gửi báo giá qua Zalo.', 'WebPage'],
    ['/bao-gia-mau', 'Báo giá mẫu (Dữ liệu giả lập) | SaDecBloom', 'Xem ví dụ báo giá sỉ hoa kiểng giả lập với phép tính tiền hàng minh bạch và tách riêng phí vận chuyển.', 'WebPage'],
    ['/dang-ky-thu-nghiem', 'Đăng ký tham gia chương trình thử nghiệm | SaDecBloom', 'Đăng ký quan tâm chương trình nghiên cứu & thử nghiệm SaDecBloom dành cho chủ vựa và nhà thầu (chế độ giả lập cục bộ).', 'WebPage'],
    ['/kien-thuc', 'Kiến thức báo giá sỉ & quy cách hoa kiểng | SaDecBloom', 'Thư viện hướng dẫn thực tế về lập báo giá sỉ hoa kiểng, chuẩn hóa quy cách cây công trình và so sánh báo giá nội bộ.', 'CollectionPage'],
    ['/ve-chung-toi', 'Về SaDecBloom — Bắt đầu từ làng hoa Sa Đéc', 'Tìm hiểu định hướng Service-first, Software-second của SaDecBloom cho thương mại hoa kiểng sỉ Việt Nam.', 'AboutPage'],
    ['/lien-he', 'Liên hệ & Trạng thái phát triển | SaDecBloom', 'Thông tin kênh liên hệ chính thức đang chờ xác nhận pháp nhân; hiện chỉ vận hành ở môi trường xem trước cục bộ.', 'ContactPage'],
    ['/bao-mat', 'Thông báo Quyền riêng tư (Dự thảo xem trước) | SaDecBloom', 'Nguyên tắc tối giản dữ liệu, tách riêng đồng ý tiếp thị và lưu trữ phân quyền của SaDecBloom.', 'WebPage'],
    ['/dieu-khoan', 'Điều khoản sử dụng (Dự thảo xem trước) | SaDecBloom', 'Phạm vi chương trình thử nghiệm, không thu tiền, không trung gian thanh toán và không cam kết ngày phát hành.', 'WebPage'],
  ];
  for (const [routePath, title, desc, schemaType] of seoPages) {
    db.run(
      `INSERT OR IGNORE INTO mkt_seo_pages
       (route_path, title, meta_description, canonical_path, robots_policy, og_title, og_description, schema_type, is_public, updated_at)
       VALUES (?, ?, ?, ?, 'noindex, nofollow', ?, ?, ?, 1, ?)`,
      [routePath, title, desc, routePath, title, desc, schemaType, now],
    );
  }

  // 3. Initial Content Library (Section 17): 6 foundational articles + 12 short scripts + 7 Zalo templates + 2 pilot invites + 30-day editorial plan
  const articles: Array<[string, string, string, string, string, string]> = [
    [
      'cach-lap-bao-gia-si-hoa-kieng-chuyen-nghiep',
      'Cách lập báo giá sỉ hoa kiểng chuyên nghiệp',
      'Hướng dẫn cấu trúc bảng báo giá sỉ rõ ràng giúp chủ vựa giảm hỏi đi hỏi lại về quy cách, đơn vị tính và giá.',
      '## Mục tiêu của một bảng báo giá sỉ rõ ràng\n\nTrong giao dịch hoa kiểng sỉ, báo giá thiếu quy cách tán, chiều cao hoặc đơn vị tính (cặp/chậu/bầu) thường khiến hai bên phải nhắn tin xác nhận nhiều lần.\n\n### 5 nhóm thông tin nên có\n1. **Tên giống & màu sắc** (ví dụ giả lập: Cúc mâm xôi vàng).\n2. **Quy cách cụ thể**: chiều cao, đường kính tán, đường kính bầu, tình trạng nụ.\n3. **Số lượng & đơn vị tính rõ ràng**: cặp, chậu, giỏ hay cây.\n4. **Đơn giá & thành tiền hàng** tách bạch.\n5. **Ghi chú vận chuyển & thời hạn hiệu lực báo giá**.\n\n> *Nhãn trạng thái: PROTOTYPE / Tài liệu hướng dẫn thực hành.*',
      'WHOLESALE_QUOTATION',
      'SELLER',
    ],
    [
      'cach-tach-tien-hang-va-phi-van-chuyen',
      'Cách tách tiền hàng và phí vận chuyển trong báo giá cây cảnh',
      'Vì sao nên tách riêng tiền hàng tại vựa và cước chành xe để tránh hiểu nhầm biên lợi nhuận và dễ đối chiếu.',
      '## Tại sao không nên gộp cước xe vào đơn giá cây?\n\nCước vận chuyển hoa kiểng phụ thuộc vào tuyến đường, loại xe và thời điểm bốc xếp. Khi tách riêng **Tiền hàng tại vựa** và **Phí vận chuyển dự kiến**, người mua dễ so sánh đơn giá cây và chủ vựa tránh rủi ro hụt biên lợi nhuận khi giá cước biến động.\n\n> *Nhãn trạng thái: PROTOTYPE / Hướng dẫn nghiệp vụ.*',
      'WHOLESALE_QUOTATION',
      'SELLER',
    ],
    [
      'phan-biet-cap-chau-tan-va-bau-trong-bao-gia',
      'Phân biệt cặp, chậu, tán và bầu trong báo giá hoa kiểng',
      'Chuẩn hóa thuật ngữ đo đạc phổ biến tại làng hoa Sa Đéc để hạn chế tranh cãi khi nhận hàng.',
      '## Các đơn vị và thông số hay gây nhầm lẫn\n\n- **Cặp**: Thường dùng cho hoa chậu trưng bày (2 chậu/cặp). Cần ghi rõ đơn giá theo *cặp* hay theo *chậu*.\n- **Tán (cm)**: Đường kính tán lá/hoa đo ở điểm rộng nhất.\n- **Bầu (cm)**: Kích thước bầu đất/chậu nhựa, quyết định chi phí vận chuyển và khả năng sống khi trồng công trình.\n\n> *Nhãn trạng thái: PROTOTYPE / Kiến thức ngành.*',
      'FLORICULTURE_KNOWLEDGE',
      'BOTH',
    ],
    [
      'chuan-hoa-quy-cach-cay-cong-trinh',
      'Chuẩn hóa quy cách cây công trình khi nhận báo giá từ nhiều vựa',
      'Cách nhà thầu cảnh quan chuẩn hóa bảng báo giá tự thu thập để so sánh công bằng theo cùng quy cách.',
      '## So sánh báo giá nội bộ cho nhà thầu\n\nKhi thu thập báo giá từ nhiều nhà cung cấp qua Zalo hoặc Excel, mỗi nơi ghi quy cách một kiểu. Nhà thầu nên chuẩn hóa về các cột chung: *Tên cây, Chiều cao, Tán, Đường kính gốc/bầu, Đơn vị, Đơn giá tại vựa, Ghi chú giao hàng*.\n\n*Lưu ý: SaDecBloom chỉ hỗ trợ công cụ chuẩn hóa nội bộ từ tài liệu người mua tự thu thập, không vận hành sàn giao dịch hay kết nối tự động.*\n\n> *Nhãn trạng thái: PROTOTYPE.*',
      'PROCUREMENT',
      'BUYER',
    ],
    [
      'vi-sao-sadecbloom-bat-dau-tu-sa-dec',
      'Vì sao SaDecBloom bắt đầu nghiên cứu từ Sa Đéc',
      'Cách tiếp cận Service-first, Software-second: đi thực địa, kiểm chứng nỗi đau thật trước khi xây phần mềm.',
      '## Bắt đầu từ thực tế giao thương tại Sa Đéc\n\nSaDecBloom không vội xây sàn thương mại điện tử hay cam kết tự động hóa toàn bộ giao dịch. Đội ngũ tập trung khảo sát trực tiếp chủ vựa bán sỉ quanh năm để hiểu quy trình báo giá hiện tại qua Zalo và hình ảnh.\n\n> *Nhãn trạng thái: PILOT / Định hướng phát triển.*',
      'SADECBLOOM_DEVELOPMENT',
      'BOTH',
    ],
    [
      'quy-trinh-ai-ho-tro-chu-vua-quyet-dinh',
      'Quy trình AI hỗ trợ tạo bản nháp nhưng chủ vựa luôn là người quyết định giá',
      'Nguyên tắc Human-in-the-Loop: không tự động chốt giá, không tự gửi khách hàng khi chưa được duyệt.',
      '## Chủ vựa kiểm duyệt 100% trước khi gửi\n\nTrong quy trình dự kiến của SaDecBloom:\n1. Chủ vựa chụp ảnh hoặc ghi âm nhanh.\n2. AI hỗ trợ sắp xếp thành bản nháp báo giá có cấu trúc.\n3. **Chủ vựa trực tiếp kiểm tra, chỉnh sửa đơn giá và duyệt**.\n4. Xuất bảng báo giá rõ ràng để gửi qua Zalo quen thuộc.\n\n> *Nhãn trạng thái: PROTOTYPE / Nguyên tắc thiết kế.*',
      'SADECBLOOM_DEVELOPMENT',
      'SELLER',
    ],
  ];

  for (const [slug, title, summary, bodyMd, pillar, audience] of articles) {
    db.run(
      `INSERT OR IGNORE INTO mkt_content_items
       (id, slug, title, summary, body_md, pillar, content_type, audience, channel, search_intent, keyword_hypothesis, cta, related_offer, evidence_refs_json, claim_verification_status, author, reviewer, revision, approval_state, publication_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ARTICLE', ?, 'WEB_ORGANIC', 'INFORMATIONAL', ?, '/dang-ky-thu-nghiem', 'HYPOTHESIS_A1_B', '["SC01-Research","SC02-B"]', 'PROTOTYPE', 'SaDecBloom Editorial', 'Founder', 1, 'APPROVED', 'LOCAL_PREVIEW_ONLY', ?, ?)`,
      [crypto.randomUUID(), slug, title, summary, bodyMd, pillar, audience, slug.replace(/-/g, ' '), now, now],
    );
  }

  // 12 short-form scripts (TikTok/Reels/Shorts drafts)
  for (let i = 1; i <= 12; i++) {
    const slug = `short-script-${String(i).padStart(2, '0')}`;
    db.run(
      `INSERT OR IGNORE INTO mkt_content_items
       (id, slug, title, summary, body_md, pillar, content_type, audience, channel, search_intent, claim_verification_status, approval_state, publication_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'WHOLESALE_QUOTATION', 'SHORT_SCRIPT', ?, 'SHORT_VIDEO', 'EDUCATIONAL', 'PROTOTYPE', 'DRAFT', 'UNPUBLISHED', ?, ?)`,
      [
        crypto.randomUUID(),
        slug,
        `Kịch bản video ngắn #${i}: Chuẩn hóa báo giá hoa kiểng thực tế`,
        `Bản nháp kịch bản 45 giây giải thích quy cách & báo giá sỉ (không dùng cảnh quay AI giả lập thành công).`,
        `Hook (5s): Khi khách hỏi giá sỉ 600 cặp hoa qua Zalo...\nBody (30s): Ghi rõ tên giống, tán, đơn vị tính, tách phí xe.\nCTA (10s): Xem báo giá mẫu giả lập tại SaDecBloom.`,
        i % 3 === 0 ? 'BUYER' : 'SELLER',
        now,
        now,
      ],
    );
  }

  // 7 manual Zalo communication templates (no automation)
  const zaloTemplates = [
    'Mẫu Zalo #1: Giới thiệu chương trình khảo sát chủ vựa Sa Đéc (không bán hàng)',
    'Mẫu Zalo #2: Gửi đường link xem báo giá mẫu giả lập sau khi khách quan tâm',
    'Mẫu Zalo #3: Nhắc lịch hẹn trao đổi trực tiếp 15 phút tại vựa',
    'Mẫu Zalo #4: Cảm ơn sau buổi phỏng vấn khảo sát thực địa',
    'Mẫu Zalo #5: Giới thiệu khảo sát nhà thầu cảnh quan (so sánh báo giá nội bộ)',
    'Mẫu Zalo #6: Xác nhận ghi nhận quan tâm Pilot (không ràng buộc, không thu phí)',
    'Mẫu Zalo #7: Cập nhật tiến độ nghiên cứu cho người đã đồng ý nhận tin',
  ];
  zaloTemplates.forEach((title, idx) => {
    db.run(
      `INSERT OR IGNORE INTO mkt_content_items
       (id, slug, title, summary, body_md, pillar, content_type, audience, channel, search_intent, claim_verification_status, approval_state, publication_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'SADECBLOOM_DEVELOPMENT', 'ZALO_TEMPLATE', 'BOTH', 'ZALO_MANUAL', 'FOLLOWUP', 'PILOT', 'DRAFT', 'UNPUBLISHED', ?, ?)`,
      [
        crypto.randomUUID(),
        `zalo-template-${idx + 1}`,
        title,
        'Mẫu tin nhắn thủ công — chỉ gửi khi khách hàng yêu cầu hoặc đã liên hệ trực tiếp.',
        `Chào anh/chị [Tên], em là [Tên nhân sự] từ nhóm nghiên cứu SaDecBloom. Đây là tin nhắn thủ công theo trao đổi trước đó. Mọi thông tin mẫu đều là dữ liệu giả lập, không thu phí khảo sát.`,
        now,
        now,
      ],
    );
  });

  // 2 printable pilot invitation concepts + 30-day editorial plan
  const extraAssets: Array<[string, string, 'PILOT_INVITE' | 'EDITORIAL_PLAN', string]> = [
    ['pilot-invite-a5-seller', 'Mẫu thư mời Pilot bản in A5 — Chủ vựa Sa Đéc (Kèm QR giả lập)', 'PILOT_INVITE', 'Bản thiết kế tờ rơi A5 một trang cho chuyến thăm thực địa tại Sa Đéc. Có nhãn PROTOTYPE, không có VietQR thanh toán.'],
    ['pilot-invite-onepager-buyer', 'Mẫu giới thiệu 1 trang — Nhà thầu cảnh quan', 'PILOT_INVITE', 'Tài liệu giới thiệu công cụ chuẩn hóa & so sánh báo giá nội bộ từ file nhà thầu tự thu thập.'],
    ['editorial-calendar-30-days', 'Kế hoạch biên tập đề xuất 30 ngày (Proposed Editorial Calendar)', 'EDITORIAL_PLAN', 'Tuần 1: Chuẩn hóa báo giá sỉ (2 bài + 3 video ngắn). Tuần 2: Quy cách tán/bầu/cặp (2 bài + 3 video). Tuần 3: So sánh báo giá nhà thầu (1 bài + 3 video). Tuần 4: Quy trình AI + Chủ vựa duyệt giá (1 bài + 3 video). Trạng thái: HOLD xuất bản công khai.'],
  ];
  for (const [slug, title, contentType, body] of extraAssets) {
    db.run(
      `INSERT OR IGNORE INTO mkt_content_items
       (id, slug, title, summary, body_md, pillar, content_type, audience, channel, search_intent, claim_verification_status, approval_state, publication_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'SADECBLOOM_DEVELOPMENT', ?, 'BOTH', 'LOCAL_SADEC', 'ENABLEMENT', 'PLANNED', 'DRAFT', 'UNPUBLISHED', ?, ?)`,
      [crypto.randomUUID(), slug, title, body.slice(0, 160), body, contentType, now, now],
    );
  }

  // 4. Synthetic Campaigns (Section 14)
  db.run(
    `INSERT OR IGNORE INTO mkt_campaigns
     (id, code, name, channel, icp, objective, offer_version, landing_page, budget_proposed_vnd, budget_authorized_vnd, actual_cash_spend_vnd, founder_hours, staff_hours, status, utm_source, utm_medium, utm_campaign, data_classification, created_at, updated_at)
     VALUES (?, 'CMP-SADEC-PILOT-01', 'Khảo sát trực tiếp Chủ vựa Sa Đéc (Giả lập)', 'LOCAL_SADEC', 'SELLER_NURSERY', 'Thu thập phản hồi quy trình báo giá sỉ qua tờ rơi QR giả lập', 'HYPOTHESIS_A1_B', '/chu-vua', 0, 0, 0, 4, 6, 'DRAFT', 'sadec_field', 'qr_print', 'pilot_discovery_01', 'SYNTHETIC_ONLY', ?, ?)`,
    [crypto.randomUUID(), now, now],
  );
  db.run(
    `INSERT OR IGNORE INTO mkt_campaigns
     (id, code, name, channel, icp, objective, offer_version, landing_page, budget_proposed_vnd, budget_authorized_vnd, actual_cash_spend_vnd, founder_hours, staff_hours, status, utm_source, utm_medium, utm_campaign, data_classification, created_at, updated_at)
     VALUES (?, 'CMP-BUYER-SURVEY-01', 'Khảo sát nhu cầu so sánh báo giá Nhà thầu (Giả lập)', 'ZALO_MANUAL', 'BUYER_CONTRACTOR', 'Kiểm chứng nhu cầu chuẩn hóa bảng báo giá cây công trình nội bộ', 'HYPOTHESIS_C', '/nha-thau', 0, 0, 0, 2, 2, 'DRAFT', 'zalo_manual', 'direct_link', 'buyer_survey_01', 'SYNTHETIC_ONLY', ?, ?)`,
    [crypto.randomUUID(), now, now],
  );

  // 5. Experiment Lab (Section 22): EXP-01 .. EXP-05
  const experiments: Array<[string, string, string, string, string, string, string]> = [
    ['EXP-01', 'Thông điệp trang chủ tập trung vào độ chính xác báo giá chuyển đổi tốt hơn thông điệp tốc độ', 'SELLER_NURSERY', 'Chủ vựa lo ngại sai quy cách và đơn vị tính', 'Tiêu đề nhấn mạnh tốc độ lập báo giá', 'Tiêu đề nhấn mạnh chuẩn hóa & chính xác quy cách', 'cta_click_to_form_submit_rate'],
    ['EXP-02', 'CTA "Xem báo giá mẫu" trước khi đăng ký giúp tăng tỷ lệ điền form hợp lệ', 'SELLER_NURSERY', 'Chủ vựa muốn thấy kết quả trực quan trước khi để lại thông tin', 'CTA chính: Đăng ký tham gia thử nghiệm', 'CTA chính: Xem báo giá mẫu giả lập', 'valid_synthetic_lead_rate'],
    ['EXP-03', 'Định vị trợ lý báo giá sỉ dễ hiểu hơn định vị số hóa danh mục cây', 'SELLER_NURSERY', 'Khái niệm số hóa danh mục quá trừu tượng', 'Định vị: Số hóa danh mục cây cảnh', 'Định vị: Trợ lý lập báo giá sỉ gửi Zalo', 'landing_to_pilot_interest_rate'],
    ['EXP-04', 'Kiểm chứng mức độ sẵn sàng giữa Offer A1 (1.5M thiết lập) và Offer B (299k/tháng) trong phỏng vấn thực địa', 'SELLER_NURSERY', 'Chưa rõ chủ vựa thích gói trọn gói khởi tạo hay thuê bao tháng', 'Offer A1: 1.5M VNĐ (tối đa 50 SKU + 1 tháng Starter)', 'Offer B: 299k VNĐ/tháng Seller Quote Agent', 'credible_wtp_signal_rate'],
    ['EXP-05', 'Nhà thầu cảnh quan có nhu cầu thực tế cho công cụ so sánh báo giá nội bộ (Offer C)', 'BUYER_CONTRACTOR', 'Mất thời gian ghép báo giá từ nhiều định dạng Zalo/Excel', 'Trang giới thiệu chung', 'Trang chuyên biệt so sánh quy cách cây công trình', 'buyer_discovery_interest_rate'],
  ];
  for (const [code, hypothesis, icp, problem, varA, varB, metric] of experiments) {
    db.run(
      `INSERT OR IGNORE INTO mkt_experiments
       (id, code, hypothesis, icp, problem, variant_a, variant_b, primary_metric, guardrail_metric, sample_target, test_period, owner, approval_state, evidence, result, decision, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'form_validation_error_rate', 30, '14 ngày (đề xuất)', 'Founder', 'PENDING_APPROVAL', 'Chưa có dữ liệu thực tế', 'INCONCLUSIVE_INSUFFICIENT_SAMPLE', 'HOLD', ?, ?)`,
      [crypto.randomUUID(), code, hypothesis, icp, problem, varA, varB, metric, now, now],
    );
  }

  // 6. Synthetic Referrals (Section 15F)
  db.run(
    `INSERT OR IGNORE INTO mkt_referrals (id, code, partner_label, channel, target_route, status, commission_status, attributed_leads, created_at)
     VALUES (?, 'REF-SADEC-FIELD-SYNTH', 'Giới thiệu trực tiếp thực địa Sa Đéc (Giả lập)', 'LOCAL_SADEC', '/chu-vua', 'LOCAL_SYNTHETIC_ONLY', 'HOLD_UNAPPROVED', 0, ?)`,
    [crypto.randomUUID(), now],
  );
  db.run(
    `INSERT OR IGNORE INTO mkt_referrals (id, code, partner_label, channel, target_route, status, commission_status, attributed_leads, created_at)
     VALUES (?, 'REF-BUYER-NET-SYNTH', 'Giới thiệu nhà thầu cảnh quan (Giả lập)', 'REFERRAL', '/nha-thau', 'LOCAL_SYNTHETIC_ONLY', 'HOLD_UNAPPROVED', 0, ?)`,
    [crypto.randomUUID(), now],
  );
}
