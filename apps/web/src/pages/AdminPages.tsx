import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api.js';
import { AsyncActionButton } from '../components/AsyncActionButton.js';
import { MdListDetail } from '../design-system/primitives.js';

interface OverviewData {
  actualMetrics: Record<string, number>;
  syntheticMetrics: Record<string, number>;
  g1Progress: {
    targetInterviews: number;
    targetPainWtp: number;
    actualInterviews: number;
    actualCredibleWtp: number;
    computedEligible: boolean;
  };
  operations: Record<string, number>;
  finance: {
    budgetAuthorizedVnd: number;
    expensesPendingVnd: number;
    expensesApprovedUnpaidVnd: number;
    expensesPaidVnd: number;
    remainingAuthorizedVnd: number;
  };
  sync: { latestEventSeq: number; lastSyncAt: string };
}

interface GateItem {
  gate_code?: string;
  title?: string;
  founder_decision?: string;
  remaining_blockers?: string;
}

interface ApprovalItem {
  id?: string;
  decision_code?: string;
  title?: string;
  status?: string;
  authorization_source?: string;
}

interface AuditEventItem {
  seq?: number;
  action?: string;
  summary?: string;
  created_at?: string;
}

interface SellerOpsSummary {
  dataClassification: string;
  tenantsCount: number;
  syntheticQuotesIssued: number;
  extractionJobs: number;
  extractionFailures: number;
  avgExtractionLatencyMs: number;
  actualGateImpact: {
    g1ActualInterviews: number;
    g2ActualSamples: number;
    g3ActualSent: number;
    actualRevenueVnd: number;
  };
}

const PILOT_SPECIMENS = [
  {
    src: '/images/sadec-studio-botanical.jpg',
    code: 'LOT-SD-01',
    title: 'Cúc Mâm Xôi & Kiểng Lá Quy Chuẩn',
    meta: 'Tân Quy Đông · Mẫu quy cách minh họa',
  },
  {
    src: '/images/stitch/sadec-nursery-landscape.jpg',
    code: 'LOT-SD-02',
    title: 'Vựa Cây Công Trình & Bóng Mát',
    meta: 'An Hòa · Mẫu quy cách minh họa',
  },
  {
    src: '/images/stitch/sadec-contractor-landscape.jpg',
    code: 'LOT-SD-03',
    title: 'Danh Mục Phối Cảnh Nhà Thầu B2B',
    meta: 'Sa Đéc Hub · Mẫu quy cách minh họa',
  },
];

export function AdminOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [gates, setGates] = useState<GateItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [sellerOps, setSellerOps] = useState<SellerOpsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [overviewRes, gatesRes, approvalsRes, eventsRes, sellerOpsRes] = await Promise.all([
      apiFetch<OverviewData>('/api/dashboard/overview'),
      apiFetch<{ items: GateItem[] }>('/api/gates'),
      apiFetch<{ items: ApprovalItem[] }>('/api/approvals'),
      apiFetch<{ items: AuditEventItem[] }>('/api/events?afterSeq=0'),
      apiFetch<SellerOpsSummary>('/api/admin/seller-ops'),
    ]);

    if (overviewRes.ok && overviewRes.data) {
      setData(overviewRes.data);
      setError(null);
    } else {
      setError(overviewRes.error ?? 'Không tải được tổng quan.');
    }

    if (gatesRes.ok && gatesRes.data) setGates(gatesRes.data.items);
    if (approvalsRes.ok && approvalsRes.data) setApprovals(approvalsRes.data.items);
    if (eventsRes.ok && eventsRes.data) setEvents(eventsRes.data.items);
    if (sellerOpsRes.ok && sellerOpsRes.data) setSellerOps(sellerOpsRes.data);
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2500);
    return () => clearInterval(timer);
  }, [load]);

  if (error) return <div className="md3-alert" role="alert">{error}</div>;
  if (!data) return <div className="md3-card">Đang tải Founder Mission Control…</div>;

  const actualWtpRate =
    data.g1Progress.actualInterviews > 0
      ? `${Math.round((data.g1Progress.actualCredibleWtp / data.g1Progress.actualInterviews) * 100)}%`
      : 'N/A';

  const syntheticWtpRate =
    (data.syntheticMetrics.independentInterviews ?? 0) > 0
      ? `${Math.round(((data.syntheticMetrics.credibleWtpCount ?? 0) / (data.syntheticMetrics.independentInterviews ?? 1)) * 100)}%`
      : 'N/A';

  const totalBudget = Math.max(data.finance.budgetAuthorizedVnd, 1);
  const paidPct = Math.min(100, Math.round((data.finance.expensesPaidVnd / totalBudget) * 100));
  const committedPct = Math.min(
    100 - paidPct,
    Math.round(((data.finance.expensesApprovedUnpaidVnd + data.finance.expensesPendingVnd) / totalBudget) * 100),
  );
  const remainingPct = Math.max(0, 100 - paidPct - committedPct);

  const pendingApprovalsList = approvals.slice(0, 4);
  const recentEvents = [...events].reverse().slice(0, 5);

  return (
    <div className="st-admin-overview">
      <header className="st-admin-hero">
        <div className="st-admin-hero-left">
          <div className="st-admin-hero-kicker">
            KHU VỰC ĐIỀU HÀNH &amp; KIỂM SOÁT TỔNG THỂ • TRANCHE A V2.4
          </div>
          <h1 className="st-admin-hero-title">Bàn làm việc Founder &amp; Trung tâm Kiểm soát</h1>
          <p className="st-admin-hero-sub">
            <strong>Founder Mission Control</strong> · Đồng bộ lần cuối:{' '}
            <strong className="tabular-nums">{new Date(data.sync.lastSyncAt).toLocaleString('vi-VN')}</strong>{' '}
            (<span className="tabular-nums">seq #{data.sync.latestEventSeq}</span>)
          </p>
        </div>
        <div className="st-admin-hero-actions">
          <Link to="/admin/audit" className="st-admin-btn-outline">
            <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">description</span>
            <span>Báo cáo kiểm toán</span>
          </Link>
          <Link to="/admin/approvals" className="st-admin-btn-primary">
            <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">add</span>
            <span>+ Tạo quyết định</span>
          </Link>
        </div>
      </header>

      <section className="st-admin-gates-section" aria-label="Tiến độ cổng G0 đến G9">
        <div className="st-admin-section-head">
          <div>
            <h2 className="st-admin-section-title">G0 – G9 B2B Pipeline</h2>
            <p className="st-admin-section-sub">Trạng thái phê duyệt từng cổng vận hành &amp; thương mại hóa</p>
          </div>
          <Link to="/admin/gates" className="st-admin-inline-link">Xem chi tiết cổng →</Link>
        </div>
        <div className="st-admin-gates-grid">
          {(gates.length > 0
            ? gates.slice(0, 10)
            : Array.from({ length: 10 }, (_, i) => ({
                gate_code: `G${i}`,
                title: `Cổng G${i}`,
                founder_decision: 'HOLD',
              }))
          ).map((g, idx) => {
            const code = String(g.gate_code ?? `G${idx}`);
            const decision = String(g.founder_decision ?? 'HOLD').toUpperCase();
            const isHold = decision.includes('HOLD') || decision.includes('BLOCK');
            const isPass = decision.includes('PASS') || decision.includes('APPROV') || decision.includes('GO');
            return (
              <Link
                key={code}
                to="/admin/gates"
                className={`st-admin-gate-card ${isHold ? 'is-hold' : isPass ? 'is-pass' : ''}`}
              >
                <div className="st-admin-gate-top">
                  <span className="st-admin-gate-code tabular-nums">{code}</span>
                  <span className={`st-admin-gate-dot ${isHold ? 'is-hold' : isPass ? 'is-pass' : ''}`} />
                </div>
                <div className="st-admin-gate-title">{String(g.title ?? code)}</div>
                <div className="st-admin-gate-status">{decision}</div>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="st-admin-grid-8-4">
        <div className="st-admin-col-main">
          <section className="st-admin-integrity-split" aria-label="Phân tách dữ liệu thực địa và mô phỏng">
            <div className="st-admin-card st-admin-integrity-actual">
              <div className="st-admin-card-head">
                <div>
                  <div className="st-admin-kicker-ok">NGUỒN TÍNH G1</div>
                  <h2 className="st-admin-card-title">DỮ LIỆU THỰC ĐỊA (ACTUAL_FIELD)</h2>
                </div>
                <span className={`md3-chip ${data.g1Progress.computedEligible ? 'md3-chip-ok' : 'md3-chip-warn'}`}>
                  {data.g1Progress.computedEligible ? 'G1 ĐỦ ĐIỀU KIỆN' : 'HOLD'}
                </span>
              </div>
              <div className="st-admin-big-metric tabular-nums">
                {data.g1Progress.actualInterviews} / {data.g1Progress.targetInterviews}
              </div>
              <div className="st-admin-big-metric-label">Phỏng vấn độc lập thực tế đạt chuẩn G1</div>
              <div className="st-admin-mini-grid">
                <Link to="/admin/offers" className="st-admin-mini-stat">
                  <span>WTP (W2/W3)</span>
                  <strong className="tabular-nums">
                    {data.g1Progress.actualCredibleWtp} / {data.g1Progress.targetPainWtp}
                  </strong>
                </Link>
                <Link to="/admin/offers" className="st-admin-mini-stat">
                  <span>Tỷ lệ WTP</span>
                  <strong className="tabular-nums">{actualWtpRate}</strong>
                </Link>
                <Link to="/admin/leads" className="st-admin-mini-stat">
                  <span>Lead / ICP sơ bộ</span>
                  <strong className="tabular-nums">
                    {data.actualMetrics.totalPublicLeads ?? 0} / {data.actualMetrics.preliminaryIcp ?? 0}
                  </strong>
                </Link>
              </div>
            </div>

            <div className="st-admin-card st-admin-integrity-synthetic">
              <div className="st-admin-card-head">
                <div>
                  <div className="st-admin-kicker-warn">TÁCH BIỆT KHỎI G1</div>
                  <h2 className="st-admin-card-title">CHỈ SỐ MÔ PHỎNG (SYNTHETIC_ONLY)</h2>
                </div>
                <span className="md3-chip md3-chip-warn">SYNTHETIC_ONLY</span>
              </div>
              <div className="st-admin-big-metric tabular-nums">
                {data.syntheticMetrics.independentInterviews ?? 0}
              </div>
              <div className="st-admin-big-metric-label">Phỏng vấn mô phỏng nội bộ (kiểm thử luồng)</div>
              <div className="st-admin-mini-grid">
                <Link to="/admin/leads" className="st-admin-mini-stat">
                  <span>Lead mẫu</span>
                  <strong className="tabular-nums">{data.syntheticMetrics.totalLeads ?? 0}</strong>
                </Link>
                <Link to="/admin/evidence" className="st-admin-mini-stat">
                  <span>Đã xác minh</span>
                  <strong className="tabular-nums">{data.syntheticMetrics.verifiedInterviews ?? 0}</strong>
                </Link>
                <Link to="/admin/offers" className="st-admin-mini-stat">
                  <span>WTP mẫu</span>
                  <strong className="tabular-nums">
                    {data.syntheticMetrics.credibleWtpCount ?? 0} ({syntheticWtpRate})
                  </strong>
                </Link>
              </div>
            </div>
          </section>

          <section className="st-admin-card">
            <div className="st-admin-card-head">
              <div>
                <h2 className="st-admin-card-title">Quyết định chờ Founder (Pending Founder Decisions)</h2>
                <p className="st-admin-section-sub">
                  {data.operations.pendingApprovals ?? 0} quyết định đang chờ ký duyệt · FD-01..06
                </p>
              </div>
              <Link to="/admin/approvals" className="st-admin-inline-link">Mở trung tâm phê duyệt →</Link>
            </div>
            <div className="st-admin-decision-list">
              {pendingApprovalsList.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>Không có quyết định tồn đọng.</p>
              ) : (
                pendingApprovalsList.map((item, i) => (
                  <Link
                    key={String(item.id ?? item.decision_code ?? i)}
                    to="/admin/approvals"
                    className="st-admin-decision-row"
                  >
                    <div className="st-admin-decision-main">
                      <span className="st-admin-decision-code tabular-nums">
                        {String(item.decision_code ?? `FD-0${i + 1}`)}
                      </span>
                      <span className="st-admin-decision-title">{String(item.title ?? 'Quyết định vận hành')}</span>
                    </div>
                    <span className="md3-chip md3-chip-warn">{String(item.status ?? 'PENDING')}</span>
                  </Link>
                ))
              )}
            </div>
          </section>

          {sellerOps && (
            <section className="st-admin-card" aria-label="Tổng hợp Seller Product OS Lane 1">
              <div className="st-admin-card-head">
                <div>
                  <h2 className="st-admin-card-title">Seller Product OS — Lane 1 (Chỉ đọc tổng hợp)</h2>
                  <p className="st-admin-section-sub">
                    Chỉ số mô phỏng cục bộ · Không lộ dữ liệu riêng từng vựa · Tác động cổng G1/G2/G3 thực tế = 0
                  </p>
                </div>
                <span className="md3-chip">{sellerOps.dataClassification ?? 'SYNTHETIC_ONLY'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px' }}>
                <div className="st-admin-mini-stat">
                  <span>Tenant mẫu</span>
                  <strong className="tabular-nums">{sellerOps.tenantsCount ?? 0}</strong>
                </div>
                <div className="st-admin-mini-stat">
                  <span>Báo giá mẫu đã phát hành</span>
                  <strong className="tabular-nums">{sellerOps.syntheticQuotesIssued ?? 0}</strong>
                </div>
                <div className="st-admin-mini-stat">
                  <span>Lượt trích xuất (lỗi)</span>
                  <strong className="tabular-nums">
                    {sellerOps.extractionJobs ?? 0} ({sellerOps.extractionFailures ?? 0})
                  </strong>
                </div>
                <div className="st-admin-mini-stat">
                  <span>Độ trễ TB / Tác động G3</span>
                  <strong className="tabular-nums">
                    {sellerOps.avgExtractionLatencyMs ?? 0}ms · G3={sellerOps.actualGateImpact?.g3ActualSent ?? 0}
                  </strong>
                </div>
              </div>
            </section>
          )}

          <section className="st-admin-card">
            <div className="st-admin-card-head">
              <div>
                <h2 className="st-admin-card-title">Pilot Lot Verification — Kiểm chuẩn Lô Hàng Mẫu</h2>
                <p className="st-admin-section-sub">Mẫu quy cách minh họa phục vụ chuẩn hóa danh mục B2B Sa Đéc</p>
              </div>
              <span className="md3-chip">Mẫu quy cách minh họa</span>
            </div>
            <div className="st-admin-specimen-grid">
              {PILOT_SPECIMENS.map((sp) => (
                <article key={sp.code} className="st-admin-specimen-card">
                  <div className="st-admin-specimen-img-wrap">
                    <img src={sp.src} alt={sp.title} className="st-admin-specimen-img" />
                    <span className="st-admin-specimen-badge">{sp.code}</span>
                  </div>
                  <div className="st-admin-specimen-body">
                    <h3 className="st-admin-specimen-title">{sp.title}</h3>
                    <div className="st-admin-specimen-meta">{sp.meta}</div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>

        <aside className="st-admin-col-side">
          <section className="st-admin-card">
            <h2 className="st-admin-card-title" style={{ marginBottom: '12px' }}>Điểm nghẽn vận hành</h2>
            <div className="st-admin-bottleneck-list">
              <Link to="/admin/assignments" className="st-admin-alert-tile">
                <div>
                  <div className="st-admin-alert-label">Nhiệm vụ đang mở / quá hạn</div>
                  <div className="st-admin-alert-sub">Cần rà soát lịch khảo sát thực địa</div>
                </div>
                <strong className="st-admin-alert-val tabular-nums">
                  {data.operations.tasksPending ?? 0} / {data.operations.tasksOverdue ?? 0}
                </strong>
              </Link>
              <Link to="/admin/evidence" className="st-admin-alert-tile">
                <div>
                  <div className="st-admin-alert-label">Bằng chứng chờ duyệt</div>
                  <div className="st-admin-alert-sub">Cần kiểm định tính độc lập G1</div>
                </div>
                <strong className="st-admin-alert-val tabular-nums">
                  {data.operations.evidenceAwaitingReview ?? 0}
                </strong>
              </Link>
              <Link to="/admin/engineering" className="st-admin-alert-tile">
                <div>
                  <div className="st-admin-alert-label">Engineering Tasks (Orca)</div>
                  <div className="st-admin-alert-sub">Hàng đợi kỹ thuật đang mở</div>
                </div>
                <strong className="st-admin-alert-val tabular-nums">
                  {data.operations.engineeringTasksOpen ?? 0}
                </strong>
              </Link>
            </div>
          </section>

          <section className="st-admin-card">
            <div className="st-admin-card-head">
              <h2 className="st-admin-card-title">Ngân sách Tranche A</h2>
              <Link to="/admin/budgets" className="st-admin-inline-link">Chi tiết →</Link>
            </div>
            <div className="st-admin-budget-total tabular-nums">
              {data.finance.budgetAuthorizedVnd.toLocaleString('vi-VN')} ₫
            </div>
            <div className="st-admin-budget-sub">
              Còn lại khả dụng:{' '}
              <strong className="tabular-nums">{data.finance.remainingAuthorizedVnd.toLocaleString('vi-VN')} ₫</strong>
            </div>

            <div className="st-admin-progress-bar" role="img" aria-label={`Đã chi ${paidPct}%, cam kết ${committedPct}%, còn lại ${remainingPct}%`}>
              <div className="st-admin-progress-paid" style={{ width: `${paidPct}%` }} />
              <div className="st-admin-progress-committed" style={{ width: `${committedPct}%` }} />
              <div className="st-admin-progress-remaining" style={{ width: `${remainingPct}%` }} />
            </div>

            <div className="st-admin-budget-legend">
              <div className="st-admin-legend-row">
                <span><i className="st-dot-paid" /> Đã giải ngân</span>
                <strong className="tabular-nums">{data.finance.expensesPaidVnd.toLocaleString('vi-VN')} ₫</strong>
              </div>
              <div className="st-admin-legend-row">
                <span><i className="st-dot-committed" /> Đã duyệt / Chờ duyệt</span>
                <strong className="tabular-nums">
                  {(data.finance.expensesApprovedUnpaidVnd + data.finance.expensesPendingVnd).toLocaleString('vi-VN')} ₫
                </strong>
              </div>
              <div className="st-admin-legend-row">
                <span><i className="st-dot-remaining" /> Hạn mức còn lại</span>
                <strong className="tabular-nums">{data.finance.remainingAuthorizedVnd.toLocaleString('vi-VN')} ₫</strong>
              </div>
            </div>
          </section>

          <section className="st-admin-card">
            <div className="st-admin-card-head">
              <h2 className="st-admin-card-title">Nhật ký kiểm toán thực địa</h2>
              <span className="st-admin-live-tag">Live Audit Stream</span>
            </div>
            <div className="st-admin-timeline">
              {recentEvents.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--md-sys-color-on-surface-variant)' }}>Chưa có sự kiện kiểm toán mới.</p>
              ) : (
                recentEvents.map((ev, idx) => (
                  <div key={String(ev.seq ?? idx)} className="st-admin-timeline-item">
                    <div className="st-admin-timeline-dot" />
                    <div className="st-admin-timeline-content">
                      <div className="st-admin-timeline-action">
                        #{String(ev.seq ?? idx)} · {String(ev.action ?? 'EVENT')}
                      </div>
                      <div className="st-admin-timeline-summary">{String(ev.summary ?? '')}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="st-admin-card" aria-labelledby="day0-field-kit-heading">
            <div className="st-admin-card-head">
              <h2 id="day0-field-kit-heading" className="st-admin-card-title">
                Bộ Kit Thực Địa Day 0 (Sẵn in A4)
              </h2>
              <span className="st-admin-live-tag">OFFLINE_FALLBACK</span>
            </div>
            <p
              style={{
                margin: '0 0 12px',
                fontSize: '0.86rem',
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              Tài liệu tác chiến G1 (W0..W3, 0 PII, tuân thủ FD-04 / FD-05) để cộng sự tự mở in hoặc tải xuống.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {[
                {
                  id: 'kit-cover',
                  title: '1. Checklist Day 0 & Tờ bìa khóa W0..W3',
                  subtitle: 'Kịch bản phá băng 20s, test 5 quy cách, cửa thoát 90s, Glossary',
                  href: '/field-kit/00-day0-checklist-and-cover.md',
                  filename: '00-day0-checklist-and-cover.md',
                  viewLabel: 'Xem (.md)',
                  icon: 'checklist',
                },
                {
                  id: 'kit-seller',
                  title: '2. Phôi Báo Giá Giả Lập — Vựa Sa Đéc (A4)',
                  subtitle: 'In & ép plastic mờ cho chủ vựa gạch sửa bút đỏ (SYNTHETIC_ONLY)',
                  href: '/field-kit/01-mock-quote-seller-a4.html',
                  filename: '01-mock-quote-seller-a4.html',
                  viewLabel: 'Xem / In A4',
                  icon: 'description',
                },
                {
                  id: 'kit-buyer',
                  title: '3. Bảng So Sánh BOQ Giả Lập — Nhà Thầu (A4)',
                  subtitle: 'In & ép plastic mờ cho phòng Thu mua / QS (SYNTHETIC_ONLY)',
                  href: '/field-kit/02-mock-boq-buyer-a4.html',
                  filename: '02-mock-boq-buyer-a4.html',
                  viewLabel: 'Xem / In A4',
                  icon: 'table_chart',
                },
                {
                  id: 'kit-sheet',
                  title: '4. Phiếu Ghi Thực Địa Trống 100% (2 Mặt A4)',
                  subtitle: 'In 15 bản (INT-01..10 + 5 dự phòng), mặt 1 Vựa + mặt 2 Nhà thầu',
                  href: '/field-kit/03-offline-interview-sheet-a4.html',
                  filename: '03-offline-interview-sheet-a4.html',
                  viewLabel: 'Xem / In A4',
                  icon: 'assignment',
                },
              ].map((file) => (
                <div
                  key={file.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: 'var(--md-sys-shape-corner-medium, 12px)',
                    background: 'var(--md-sys-color-surface-container-low)',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0, flex: '1 1 220px' }}>
                    <span
                      className="material-symbols-outlined st-icon-md"
                      aria-hidden="true"
                      style={{ color: 'var(--md-sys-color-primary)', marginTop: '2px' }}
                    >
                      {file.icon}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--md-sys-color-on-surface)' }}>
                        {file.title}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {file.subtitle}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <a
                      href={file.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
                        border: '1px solid var(--md-sys-color-outline)',
                        background: 'var(--md-sys-color-surface)',
                        color: 'var(--md-sys-color-primary)',
                        fontWeight: 600,
                        fontSize: '0.84rem',
                        textDecoration: 'none',
                      }}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: '18px' }}>
                        print
                      </span>
                      {file.viewLabel}
                    </a>
                    <a
                      href={file.href}
                      download={file.filename}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        minHeight: '44px',
                        padding: '0 16px',
                        borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
                        background: 'var(--md-sys-color-primary-container)',
                        color: 'var(--md-sys-color-on-primary-container)',
                        fontWeight: 600,
                        fontSize: '0.84rem',
                        textDecoration: 'none',
                      }}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: '18px' }}>
                        download
                      </span>
                      Tải xuống
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="st-admin-heritage-card">
            <div className="st-admin-heritage-head">
              <span className="material-symbols-outlined st-icon-md" aria-hidden="true">verified_user</span>
              <strong>Bảo chứng Nguồn gốc Làng hoa Sa Đéc</strong>
            </div>
            <p className="st-admin-heritage-body">
              Mọi hồ sơ phỏng vấn và báo giá B2B đều tuân thủ phân tách tuyệt đối ACTUAL_FIELD và SYNTHETIC_ONLY theo chuẩn FD-04.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function AdminStaffPage() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState('FIELD_AGENT');
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    const res = await apiFetch<{ items: Array<Record<string, unknown>> }>('/api/staff');
    if (res.ok && res.data) {
      setItems(res.data.items);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được danh sách nhân sự.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Quản lý Nhân sự &amp; RBAC</h1>
      {loadError && (
        <div className="md3-alert" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" className="md3-btn md3-btn-outlined md3-btn-touch" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      <div className="md3-card" style={{ display: 'grid', gap: '10px', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', alignItems: 'end' }}>
        <label className="md3-field">
          <span>Tên đăng nhập (Username)</span>
          <input className="md3-input" placeholder="username (vd: field.agent3)" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="md3-field">
          <span>Tên hiển thị</span>
          <input className="md3-input" placeholder="Tên hiển thị (Synthetic)" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </label>
        <label className="md3-field">
          <span>Vai trò (RBAC)</span>
          <select className="md3-select" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="FIELD_AGENT">FIELD_AGENT</option>
            <option value="FIELD_LEAD">FIELD_LEAD</option>
            <option value="AUDITOR">AUDITOR</option>
            <option value="ENGINEERING_AGENT">ENGINEERING_AGENT</option>
          </select>
        </label>
        <label className="md3-field">
          <span>Mật khẩu khởi tạo</span>
          <input className="md3-input" type="password" placeholder="Mật khẩu" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <AsyncActionButton
          label="Tạo tài khoản"
          testId="create-staff-btn"
          onAction={async () => {
            const res = await apiFetch('/api/staff', {
              method: 'POST',
              body: { username, displayName, role, password, dataClassification: 'SYNTHETIC_ONLY' },
            });
            if (res.ok) {
              setUsername('');
              setDisplayName('');
              await load();
              return { ok: true, message: 'Đã tạo nhân sự mới.' };
            }
            return { ok: false, error: res.error };
          }}
        />
      </div>

      <div className="md3-card md3-table-wrap">
        <table className="md3-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Tên hiển thị</th>
              <th>Vai trò</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((u) => (
              <tr key={String(u.id)}>
                <td><code>{String(u.username)}</code></td>
                <td>{String(u.display_name)}</td>
                <td><span className="md3-chip">{String(u.role)}</span></td>
                <td><span className={`md3-chip ${u.status === 'ACTIVE' ? 'md3-chip-ok' : 'md3-chip-err'}`}>{String(u.status)}</span></td>
                <td>
                  {u.role !== 'FOUNDER' && (
                    <AsyncActionButton
                      label={u.status === 'ACTIVE' ? 'Tạm khóa' : 'Kích hoạt'}
                      variant={u.status === 'ACTIVE' ? 'outlined' : 'tonal'}
                      onAction={async () => {
                        const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
                        const res = await apiFetch(`/api/staff/${String(u.id)}/status`, {
                          method: 'PATCH',
                          body: { status: nextStatus, version: Number(u.version) },
                        });
                        if (res.ok) {
                          await load();
                          return { ok: true, message: `Đã chuyển sang ${nextStatus}.` };
                        }
                        return { ok: false, error: res.error };
                      }}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function isVndColumn(key: string, label: string): boolean {
  const k = key.toLowerCase();
  const l = label.toLowerCase();
  return k.includes('vnd') || l.includes('vnđ') || l.includes('vnd');
}

function formatCellValue(value: unknown, vndCol: boolean): { text: string; isNumeric: boolean; vndValue?: number } {
  if (value === null || value === undefined || value === '') {
    return { text: '—', isNumeric: false };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (vndCol) {
      return { text: `${value.toLocaleString('vi-VN')} ₫`, isNumeric: true, vndValue: value };
    }
    return { text: value.toLocaleString('vi-VN'), isNumeric: true };
  }
  if (vndCol && typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    const num = Number(value);
    return { text: `${num.toLocaleString('vi-VN')} ₫`, isNumeric: true, vndValue: num };
  }
  return { text: String(value), isNumeric: false };
}

export function AdminGenericTablePage({
  title,
  endpoint,
  columns,
}: {
  title: string;
  endpoint: string;
  columns: Array<{ key: string; label: string }>;
}) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);

  const entityName = endpoint.split('?')[0]?.split('/').filter(Boolean).pop() ?? 'record';

  const load = useCallback(async () => {
    const res = await apiFetch<{ items?: Array<Record<string, unknown>>; offers?: Array<Record<string, unknown>> }>(endpoint);
    if (res.ok && res.data) {
      setItems(res.data.items ?? res.data.offers ?? []);
      setError(null);
    } else {
      setError(res.error ?? 'Không tải được dữ liệu.');
    }
  }, [endpoint]);

  useEffect(() => {
    setSelectedRowId(null);
    setSearchQuery('');
    void load();
  }, [load]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = normalizedQuery
    ? items.filter((row) =>
        columns.some((col) => String(row[col.key] ?? '').toLowerCase().includes(normalizedQuery)) ||
        String(row.id ?? '').toLowerCase().includes(normalizedQuery),
      )
    : items;

  const selectedRow = selectedRowId
    ? filteredItems.find((row, idx) => String(row.id ?? row.seq ?? idx) === selectedRowId) ?? null
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
      <header className="st-admin-hero" style={{ marginBottom: 0 }}>
        <div className="st-admin-hero-left">
          <div className="st-admin-hero-kicker">
            KHÔNG GIAN QUẢN TRỊ DỮ LIỆU • {entityName.toUpperCase()}
          </div>
          <h1 className="st-admin-hero-title" style={{ fontSize: '1.4rem' }}>{title}</h1>
          <p className="st-admin-hero-sub">
            Hiển thị <strong className="tabular-nums">{filteredItems.length}</strong> /{' '}
            <strong className="tabular-nums">{items.length}</strong> bản ghi · Nhấn vào từng dòng để xem chi tiết
          </p>
        </div>
        <div className="st-admin-hero-actions" style={{ alignItems: 'center' }}>
          <span className="md3-chip md3-chip-ok tabular-nums" data-testid="table-count-badge">
            {filteredItems.length} / {items.length} bản ghi
          </span>
          <AsyncActionButton
            label="Làm mới"
            variant="outlined"
            onAction={async () => {
              await load();
              return { ok: true, message: 'Đã cập nhật.' };
            }}
          />
        </div>
      </header>

      <div
        className="md3-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          padding: '12px 16px',
        }}
      >
        <input
          type="search"
          className="md3-input"
          data-testid="table-search-input"
          placeholder={`Tìm kiếm trong ${title.toLowerCase()}…`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ flex: '1 1 260px', minHeight: '44px' }}
          aria-label={`Tìm kiếm ${title}`}
        />
        {searchQuery && (
          <button
            type="button"
            className="md3-btn md3-btn-outlined"
            style={{ minHeight: '44px' }}
            onClick={() => setSearchQuery('')}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {error && <div className="md3-alert" role="alert">{error}</div>}

      <MdListDetail
        hasSelection={Boolean(selectedRow)}
        onBack={() => setSelectedRowId(null)}
        list={
          <div className="md3-card md3-table-wrap">
            {filteredItems.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>
                {items.length === 0 ? 'Chưa có bản ghi nào.' : 'Không tìm thấy bản ghi phù hợp với từ khóa lọc.'}
              </p>
            ) : (
              <table className="md3-table">
                <thead>
                  <tr>
                    {columns.map((col) => (
                      <th key={col.key}>{col.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((row, idx) => {
                    const rowId = String(row.id ?? row.seq ?? idx);
                    const isSelected = selectedRowId === rowId;
                    return (
                      <tr
                        key={rowId}
                        tabIndex={0}
                        data-ax-entity={entityName}
                        data-ax-id={rowId}
                        aria-selected={isSelected}
                        onClick={() => setSelectedRowId((prev) => (prev === rowId ? null : rowId))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedRowId((prev) => (prev === rowId ? null : rowId));
                          }
                        }}
                        style={{
                          cursor: 'pointer',
                          background: isSelected ? 'var(--md-sys-color-primary-container)' : undefined,
                        }}
                      >
                        {columns.map((col) => {
                          const formatted = formatCellValue(row[col.key], isVndColumn(col.key, col.label));
                          return (
                            <td
                              key={col.key}
                              className={formatted.isNumeric ? 'tabular-nums' : undefined}
                              data-value-vnd={formatted.vndValue !== undefined ? String(formatted.vndValue) : undefined}
                            >
                              {formatted.text}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        }
        detail={
          selectedRow ? (
            <section
              className="md3-card-tonal"
              aria-label="Chi tiết bản ghi đang chọn"
              data-testid="table-detail-panel"
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--md-sys-color-primary)' }}>
                    CHI TIẾT BẢN GHI • {entityName.toUpperCase()}
                  </div>
                  <h2 style={{ margin: '2px 0 0', fontSize: '1.08rem' }}>
                    ID: <code>{selectedRowId}</code>
                  </h2>
                </div>
                <button
                  type="button"
                  className="md3-btn md3-btn-outlined"
                  style={{ minHeight: '40px' }}
                  onClick={() => setSelectedRowId(null)}
                >
                  Đóng chi tiết
                </button>
              </div>
              <dl
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '10px',
                  margin: 0,
                }}
              >
                {Object.entries(selectedRow).map(([key, value]) => {
                  const formatted = formatCellValue(value, isVndColumn(key, key));
                  return (
                    <div
                      key={key}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '10px',
                        background: 'var(--md-sys-color-surface)',
                        border: '1px solid var(--md-sys-color-outline-variant)',
                      }}
                    >
                      <dt style={{ fontSize: '0.75rem', color: 'var(--md-sys-color-on-surface-variant)', marginBottom: '2px' }}>
                        {key}
                      </dt>
                      <dd
                        style={{ margin: 0, fontWeight: 600, wordBreak: 'break-word' }}
                        className={formatted.isNumeric ? 'tabular-nums' : undefined}
                        data-value-vnd={formatted.vndValue !== undefined ? String(formatted.vndValue) : undefined}
                      >
                        {typeof value === 'object' && value !== null ? JSON.stringify(value) : formatted.text}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ) : (
            <div className="md3-card-tonal" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Chọn một bản ghi trong danh sách để xem chi tiết.
            </div>
          )
        }
      />
    </div>
  );
}

export function AdminEvidencePage() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<{ items: Array<Record<string, unknown>> }>('/api/evidence');
    if (res.ok && res.data) {
      setItems(res.data.items);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được danh sách bằng chứng.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Quản lý &amp; Duyệt Bằng chứng</h1>
      {loadError && (
        <div className="md3-alert" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" className="md3-btn md3-btn-outlined md3-btn-touch" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      <div className="md3-card md3-table-wrap">
        <table className="md3-table">
          <thead>
            <tr>
              <th>Nguồn</th>
              <th>Tóm tắt</th>
              <th>Phân loại</th>
              <th>Trạng thái</th>
              <th>Duyệt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((ev) => (
              <tr key={String(ev.id)}>
                <td>{String(ev.source_type)}</td>
                <td>{String(ev.summary)}</td>
                <td><span className="md3-chip">{String(ev.classification)}</span></td>
                <td><span className="md3-chip md3-chip-warn">{String(ev.status)}</span></td>
                <td style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <AsyncActionButton
                    label="Chấp nhận"
                    variant="tonal"
                    onAction={async () => {
                      const res = await apiFetch(`/api/evidence/${String(ev.id)}/review`, {
                        method: 'PATCH',
                        body: {
                          status: 'ACCEPTED',
                          classification: 'VERIFIED',
                          verificationMethod: 'FOUNDER_CROSS_CHECK',
                          reviewOutcome: 'Đã xác minh đầy đủ thông tin.',
                          version: Number(ev.version),
                        },
                      });
                      if (res.ok) { await load(); return { ok: true, message: 'Đã duyệt.' }; }
                      return { ok: false, error: res.error };
                    }}
                  />
                  <AsyncActionButton
                    label="Từ chối"
                    variant="outlined"
                    onAction={async () => {
                      const res = await apiFetch(`/api/evidence/${String(ev.id)}/review`, {
                        method: 'PATCH',
                        body: {
                          status: 'REJECTED',
                          classification: 'UNVERIFIED',
                          verificationMethod: 'FOUNDER_CROSS_CHECK',
                          reviewOutcome: 'Thiếu dữ liệu đối chứng.',
                          version: Number(ev.version),
                        },
                      });
                      if (res.ok) { await load(); return { ok: true, message: 'Đã từ chối.' }; }
                      return { ok: false, error: res.error };
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminExpensesPage() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<{ items: Array<Record<string, unknown>> }>('/api/expenses');
    if (res.ok && res.data) {
      setItems(res.data.items);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được danh sách chi phí thực địa.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Chi phí Thực địa &amp; Phê duyệt Ngân sách</h1>
      {loadError && (
        <div className="md3-alert" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" className="md3-btn md3-btn-outlined md3-btn-touch" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      <div className="md3-card md3-table-wrap">
        <table className="md3-table">
          <thead>
            <tr>
              <th>Nhân sự</th>
              <th>Hạng mục</th>
              <th>Tranche</th>
              <th>Số tiền (VNĐ)</th>
              <th>Trạng thái</th>
              <th>Phê duyệt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((exp) => (
              <tr key={String(exp.id)}>
                <td>{String(exp.staff_name)}</td>
                <td>{String(exp.category)}</td>
                <td>{String(exp.tranche_code)}</td>
                <td className="tabular-nums">{Number(exp.submitted_vnd).toLocaleString('vi-VN')} ₫</td>
                <td><span className="md3-chip">{String(exp.review_status)}</span></td>
                <td>
                  {exp.review_status === 'PENDING' && (
                    <AsyncActionButton
                      label="Phê duyệt"
                      variant="tonal"
                      onAction={async () => {
                        const res = await apiFetch(`/api/expenses/${String(exp.id)}/review`, {
                          method: 'PATCH',
                          body: { action: 'APPROVE', version: Number(exp.version) },
                        });
                        if (res.ok) { await load(); return { ok: true, message: 'Đã phê duyệt.' }; }
                        return { ok: false, error: res.error };
                      }}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminEngineeringPage() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [orcaInfo, setOrcaInfo] = useState<Record<string, unknown> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<{ items: Array<Record<string, unknown>>; orcaCapabilities: Record<string, unknown> }>(
      '/api/engineering/tasks'
    );
    if (res.ok && res.data) {
      setItems(res.data.items);
      setOrcaInfo(res.data.orcaCapabilities);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được hàng đợi kỹ thuật Orca.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Orca Engineering Task Bridge</h1>
      {loadError && (
        <div className="md3-alert" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" className="md3-btn md3-btn-outlined md3-btn-touch" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      {orcaInfo && (
        <div className="md3-card-tonal">
          <strong>Trạng thái Adapter:</strong> <code>{String(orcaInfo.adapterMode)}</code> ·{' '}
          <code>{String(orcaInfo.realDispatchStatus)}</code>
          <p style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>{String(orcaInfo.blocker)}</p>
        </div>
      )}
      <div className="md3-card md3-table-wrap">
        <table className="md3-table">
          <thead>
            <tr>
              <th>Mã Task</th>
              <th>Lane</th>
              <th>Vấn đề (Đã lọc PII/Injection)</th>
              <th>Duyệt</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((t) => (
              <tr key={String(t.id)}>
                <td><code>{String(t.task_code)}</code></td>
                <td><span className="md3-chip">{String(t.lane)}</span></td>
                <td>{String(t.sanitized_problem)}</td>
                <td>{String(t.approval_status)}</td>
                <td><span className="md3-chip md3-chip-ok">{String(t.delivery_status)}</span></td>
                <td style={{ display: 'flex', gap: '8px' }}>
                  {t.approval_status !== 'APPROVED' && (
                    <AsyncActionButton
                      label="Duyệt Task"
                      variant="tonal"
                      onAction={async () => {
                        const res = await apiFetch(`/api/engineering/tasks/${String(t.id)}/approve`, { method: 'POST' });
                        if (res.ok) { await load(); return { ok: true, message: 'Đã duyệt.' }; }
                        return { ok: false, error: res.error };
                      }}
                    />
                  )}
                  {t.approval_status === 'APPROVED' && t.delivery_status === 'APPROVED' && (
                    <AsyncActionButton
                      label="Dispatch Orca Mock"
                      variant="filled"
                      onAction={async () => {
                        const res = await apiFetch(`/api/engineering/tasks/${String(t.id)}/dispatch`, { method: 'POST' });
                        if (res.ok) { await load(); return { ok: true, message: 'Đã đẩy sang Local Mock Adapter.' }; }
                        return { ok: false, error: res.error };
                      }}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
