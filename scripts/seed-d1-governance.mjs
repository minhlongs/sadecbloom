#!/usr/bin/env node
/**
 * Idempotent D1 Governance Seed Script (SC06)
 *
 * Outputs or applies INSERT OR IGNORE SQL for:
 * - gate_reviews (G0-G9, all HOLD, zero fabricated passes)
 * - founder_decisions (FD-01..FD-06)
 * - 1 SYNTHETIC_ONLY FIELD_AGENT fixture (synthetic-collector@sadecbloom.invalid)
 *
 * Never overwrites existing approvals or resets D1.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function buildGovernanceSeedSql() {
  const gates = [
    [
      'gate_g0',
      'G0',
      'G0 — Research, Financial & Legal Clearance',
      'Đồng bộ PDF gốc (FD-01), đối chiếu tài chính, xác nhận pháp lý (FD-04/05).',
      'HOLD',
      'FD-01 PDF_SYNC_REQUIRED; FD-05 HOLD',
    ],
    [
      'gate_g1',
      'G1',
      'G1 — Field Discovery & WTP Validation',
      '30 phỏng vấn độc lập thực tế; >=10 xác nhận báo giá là top-3 pain & có WTP đáng tin cậy (W2/W3); 10 phỏng vấn đầu trong 7 ngày.',
      'HOLD',
      'NOT_STARTED — 0 phỏng vấn thực tế (chưa chốt Day 1)',
    ],
    [
      'gate_g2',
      'G2',
      'G2 — Speech & AI Unit Economics',
      '>=100 mẫu giọng Nam Bộ có đồng thuận; WER số lượng/đơn giá <5%; chi phí AI <1.000đ/báo giá.',
      'HOLD',
      'NOT_STARTED — FD-04 HOLD; G1 chưa đạt',
    ],
    [
      'gate_g3',
      'G3',
      'G3 — Pilot Usage Proof',
      '5 cơ sở sỉ thật; >=20 báo giá thật gửi cho khách hàng.',
      'HOLD',
      'NOT_STARTED — Seller MVP đang HOLD',
    ],
    [
      'gate_g4',
      'G4',
      'G4 — Initial Paying Customers',
      '>=3 khách hàng trả phí độc lập thật trong khung xác thực gốc.',
      'HOLD',
      'NOT_STARTED — Thanh toán thương mại đang HOLD',
    ],
    [
      'gate_g5',
      'G5',
      'G5 — Repeatable Acquisition',
      '>=15 khách hàng trả phí; CAC < 1,5 triệu VNĐ.',
      'HOLD',
      'NOT_STARTED',
    ],
    [
      'gate_g6',
      'G6',
      'G6 — Cohort Retention',
      '>=70% cohort tháng 1 tiếp tục dùng và gia hạn tháng 3.',
      'HOLD',
      'NOT_STARTED',
    ],
    [
      'gate_g7',
      'G7',
      'G7 — Unit Economics',
      'Đạt biên lợi nhuận chủ sở hữu bền vững theo Research v1.0.',
      'HOLD',
      'NOT_STARTED',
    ],
    [
      'gate_g8',
      'G8',
      'G8 — OPC Scalability',
      'Mở rộng vận hành một người / đội tinh gọn.',
      'HOLD',
      'NOT_STARTED',
    ],
    [
      'gate_g9',
      'G9',
      'G9 — Regional Expansion',
      'Mở rộng sang các vùng hoa kiểng / cảnh quan khác.',
      'HOLD',
      'NOT_STARTED',
    ],
  ];

  // Note: founder_decisions.status CHECK constraint permits ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED').
  // FD-05 is held (status='PENDING' with explicit HOLD authorization_source and scope_summary).
  const decisions = [
    [
      'dec_fd01',
      'FD-01',
      'CORE_FD',
      'Đồng bộ 2 file PDF gốc (Research & PRD)',
      'PENDING',
      'SC02 Baseline (PDF_SYNC_REQUIRED)',
      'Chờ đối chiếu SHA-256 của 2 file PDF gốc (Research & PRD) trước G2 / Seller BUILD.',
    ],
    [
      'dec_fd02',
      'FD-02',
      'CORE_FD',
      'Phê duyệt AMD-01..06 & Corrigendum C01–C05',
      'REJECTED',
      'SC06 Fail-Closed Governance Seed',
      'Chưa được phê duyệt lại trên D1 Private Pilot; mặc định REJECTED cho tới khi Founder duyệt tường minh.',
    ],
    [
      'dec_fd03',
      'FD-03',
      'CORE_FD',
      'Stage 1 Discovery & Approved Day 1',
      'REJECTED',
      'SC06 Fail-Closed Governance Seed',
      'Chưa chốt APPROVED_DAY_1 trên Private Field Pilot.',
    ],
    [
      'dec_fd04',
      'FD-04',
      'CORE_FD',
      'Chính sách Quyền riêng tư, Ghi âm & Xuyên biên giới',
      'REJECTED',
      'SC02 CONFIRMED HOLD',
      'LOCAL_RECORDING: HOLD; CROSS_BORDER_PROCESSING: HOLD.',
    ],
    [
      'dec_fd05',
      'FD-05',
      'CORE_FD',
      'Hiện trạng Pháp nhân / ĐKKD & HĐĐT (HOLD)',
      'PENDING',
      'SC02 HOLD',
      'HOLD — Chờ Founder xác nhận pháp nhân. Không đăng ký mới trong Stage 1.',
    ],
    [
      'dec_fd06',
      'FD-06',
      'CORE_FD',
      'Seller MVP BUILD, Production & Thanh toán thương mại',
      'REJECTED',
      'SC02 CONFIRMED HOLD',
      'SELLER_MVP_BUILD: HOLD; PRODUCTION: HOLD; COMMERCIAL_PAYMENT: HOLD.',
    ],
  ];

  const lines = [
    '-- Idempotent D1 Governance Seed (INSERT OR IGNORE only; never overwrites existing rows)',
    '',
  ];

  for (const [id, gateCode, title, criteriaSummary, founderDecision, remainingBlockers] of gates) {
    lines.push(
      `INSERT OR IGNORE INTO gate_reviews (id, gate_code, title, criteria_summary, founder_decision, remaining_blockers)` +
        ` VALUES (${sqlString(id)}, ${sqlString(gateCode)}, ${sqlString(title)}, ${sqlString(criteriaSummary)}, ${sqlString(founderDecision)}, ${sqlString(remainingBlockers)});`
    );
  }

  lines.push('');

  for (const [id, decisionCode, category, title, status, authSource, scopeSummary] of decisions) {
    lines.push(
      `INSERT OR IGNORE INTO founder_decisions (id, decision_code, category, title, status, authorization_source, scope_summary)` +
        ` VALUES (${sqlString(id)}, ${sqlString(decisionCode)}, ${sqlString(category)}, ${sqlString(title)}, ${sqlString(status)}, ${sqlString(authSource)}, ${sqlString(scopeSummary)});`
    );
  }

  lines.push('');
  lines.push(
    `INSERT OR IGNORE INTO users (id, username, display_name, role, status, password_hash, password_salt, data_classification, email)` +
      ` VALUES ('usr_syn_collector_01', 'synthetic_collector', 'Synthetic Field Collector (TEST ONLY)', 'FIELD_AGENT', 'ACTIVE', 'cf-access-only', 'cf-access-only', 'SYNTHETIC_ONLY', 'synthetic-collector@sadecbloom.invalid');`
  );
  lines.push('');

  return lines.join('\n');
}

function runCli() {
  const args = process.argv.slice(2);
  const sql = buildGovernanceSeedSql();

  if (!args.includes('--apply')) {
    process.stdout.write(sql);
    return;
  }

  const dbIndex = args.indexOf('--db');
  const dbName = dbIndex >= 0 && args[dbIndex + 1] ? args[dbIndex + 1] : 'sadecbloom-pilot-db';
  const remoteFlag = args.includes('--remote') ? '--remote' : '--local';

  const tmpFile = path.join(os.tmpdir(), `sadecbloom-governance-seed-${process.pid}.sql`);
  try {
    fs.writeFileSync(tmpFile, sql, 'utf8');
    execFileSync('npx', ['wrangler', 'd1', 'execute', dbName, remoteFlag, '--file', tmpFile], {
      stdio: 'inherit',
    });
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup failure
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
