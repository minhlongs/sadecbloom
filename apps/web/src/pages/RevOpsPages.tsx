import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/api.js';
import { MdButtonGroup } from '../design-system/primitives.js';

interface OpportunityRow {
  id: string;
  opportunity_code: string;
  lead_id: string;
  organization_name: string;
  owner_name: string;
  stage: string;
  priority: string;
  primary_use_case: string;
  wtp_level: string;
  estimated_one_time_vnd: number;
  estimated_recurring_vnd: number;
  probability_hypothesis: number;
  next_action: string;
  version: number;
}

interface CustomerRow {
  id: string;
  lead_code: string;
  organization_name: string;
  business_side: string;
  geographic_area: string;
  icp_status: string;
  lifecycle_stage: string;
  campaign_attribution: string;
  health_state: string | null;
  data_classification: string;
}

interface RevenueOverviewData {
  mode: string;
  mrr: {
    openingMrrVnd: number;
    newMrrVnd: number;
    expansionMrrVnd: number;
    contractionMrrVnd: number;
    churnMrrVnd: number;
    reactivationMrrVnd: number;
    closingMrrVnd: number;
    arrVnd: number;
    reconciled: boolean;
  };
  totalCashCollectedVnd: number;
  totalSetupRevenueVnd: number;
  totalRefundsVnd: number;
  payingCustomers: number;
  unitEconomics: {
    cashCacVnd: number | 'N/A';
    economicCacVnd: number | 'N/A';
    cashContributionVnd: number;
    economicContributionVnd: number;
    cacPaybackMonths: number | 'N/A' | 'NOT_RECOVERABLE';
  };
  copilotActions: string[];
  ledgerEntries: Array<{
    id: string;
    entry_type: string;
    period_month: string;
    setup_revenue_vnd: number;
    bundled_subscription_vnd: number;
    cash_collected_vnd: number;
    data_classification: string;
  }>;
}

function formatVnd(v: number | 'N/A' | 'NOT_RECOVERABLE'): string {
  if (typeof v !== 'number') return String(v);
  return `${v.toLocaleString('vi-VN')} VNĐ`;
}

export function SalesPipelinePage() {
  const { pathname } = useLocation();
  const [items, setItems] = useState<OpportunityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [evidenceInput, setEvidenceInput] = useState('EVD-SYN-001');

  const isSalesOverview = pathname.endsWith('/sales/overview');
  const isSalesOpportunities = pathname.endsWith('/sales/opportunities');

  const routeHeader = isSalesOverview
    ? {
        kicker: 'SALES OS • TỔNG QUAN PHỄU BÁN HÀNG',
        title: 'Tổng quan Bán hàng (Sales Overview)',
        subtitle:
          'Theo dõi sức khỏe phễu cơ hội, tổng giá trị ước tính (giả thuyết) và tỷ lệ chốt CLOSED_WON tách biệt hoàn toàn doanh thu thực tế.',
      }
    : isSalesOpportunities
      ? {
          kicker: 'SALES OS • DANH MỤC CƠ HỘI B2B',
          title: 'Danh sách Cơ hội Bán hàng (Opportunities)',
          subtitle:
            'Quản trị chi tiết từng cơ hội, mức độ sẵn sàng chi trả (WTP) và hành động kế tiếp theo từng vựa kiểng / nhà thầu.',
        }
      : {
          kicker: 'SALES OS • KANBAN VẬN HÀNH',
          title: 'Sales Pipeline (Kanban & Bảng vận hành)',
          subtitle:
            'Chuyển giai đoạn bắt buộc có mã bằng chứng. Giá trị pipeline là dự báo giả thuyết, tách biệt hoàn toàn doanh thu thực tế.',
        };

  const load = async () => {
    setLoading(true);
    const res = await apiFetch<{ items: OpportunityRow[] }>('/api/revops/opportunities');
    if (res.ok && res.data) {
      setItems(res.data.items);
      setError('');
    } else {
      setError(res.error ?? 'Không tải được pipeline bán hàng.');
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const advanceStage = async (opp: OpportunityRow, toStage: string) => {
    setBusyId(opp.id);
    setActionMsg('');
    setError('');
    const res = await apiFetch(`/api/revops/opportunities/${opp.id}/stage`, {
      method: 'PATCH',
      body: {
        toStage,
        evidenceRef: evidenceInput,
        reason: `Chuyển giai đoạn sang ${toStage}`,
        version: opp.version,
      },
    });
    if (res.ok) {
      setActionMsg(`Đã chuyển ${opp.opportunity_code} sang ${toStage}.`);
      await load();
    } else {
      setError(res.error ?? 'Chuyển giai đoạn thất bại.');
    }
    setBusyId(null);
  };

  const stages = ['NEW_LEAD', 'DISCOVERY', 'WTP_VALIDATION', 'PILOT_INTEREST', 'OFFER_PROPOSED', 'CLOSED_WON'];
  const totalOneTimeVnd = items.reduce((sum, opp) => sum + opp.estimated_one_time_vnd, 0);
  const totalRecurringVnd = items.reduce((sum, opp) => sum + opp.estimated_recurring_vnd, 0);
  const closedWonCount = items.filter((opp) => opp.stage === 'CLOSED_WON').length;

  return (
    <section>
      <div className="md3-card" style={{ marginBottom: '16px' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--md-sys-color-primary)', marginBottom: '4px' }}>
          {routeHeader.kicker}
        </div>
        <h1 style={{ margin: '0 0 8px' }}>{routeHeader.title}</h1>
        <p style={{ margin: '0 0 12px', color: 'var(--md-sys-color-on-surface-variant)' }}>
          {routeHeader.subtitle}
        </p>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label htmlFor="rev-evd-input">Mã bằng chứng (Evidence Ref):</label>
          <input
            id="rev-evd-input"
            className="md3-input"
            value={evidenceInput}
            onChange={(e) => setEvidenceInput(e.target.value)}
            style={{ maxWidth: '240px', minHeight: '44px' }}
          />
          <button
            type="button"
            className="md3-btn md3-btn-outlined"
            style={{ minHeight: '44px' }}
            onClick={() => void load()}
          >
            Làm mới
          </button>
        </div>
        {error && (
          <div role="alert" style={{ marginTop: '12px', color: 'var(--md-sys-color-error)', fontWeight: 600 }}>
            {error}
          </div>
        )}
        {actionMsg && (
          <div role="status" style={{ marginTop: '12px', color: 'var(--md-sys-color-primary)', fontWeight: 600 }}>
            {actionMsg}
          </div>
        )}
      </div>

      {isSalesOverview && (
        <div
          className="md3-card-tonal"
          style={{
            marginBottom: '16px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>Tổng cơ hội đang theo dõi</div>
            <strong className="tabular-nums" style={{ fontSize: '1.35rem' }}>{items.length}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>Ước tính phí Setup (Giả thuyết)</div>
            <strong className="tabular-nums" data-value-vnd={String(totalOneTimeVnd)} style={{ fontSize: '1.2rem' }}>
              {formatVnd(totalOneTimeVnd)}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>Ước tính Recurring / tháng</div>
            <strong className="tabular-nums" data-value-vnd={String(totalRecurringVnd)} style={{ fontSize: '1.2rem' }}>
              {formatVnd(totalRecurringVnd)}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>Đã chốt (CLOSED_WON)</div>
            <strong className="tabular-nums" style={{ fontSize: '1.35rem' }}>{closedWonCount}</strong>
          </div>
        </div>
      )}

      {isSalesOpportunities && !loading && (
        <div className="md3-card md3-table-wrap" style={{ marginBottom: '16px' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Bảng tổng hợp Cơ hội &amp; Mức WTP</h2>
          <table className="md3-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Tổ chức</th>
                <th>Giai đoạn</th>
                <th>WTP</th>
                <th>Phí Setup (VNĐ)</th>
                <th>Recurring/tháng (VNĐ)</th>
                <th>Phụ trách</th>
              </tr>
            </thead>
            <tbody>
              {items.map((opp) => (
                <tr key={opp.id} data-ax-entity="opportunity" data-ax-id={opp.id}>
                  <td><code>{opp.opportunity_code}</code></td>
                  <td><Link to={`/admin/customers/${opp.lead_id}`}>{opp.organization_name}</Link></td>
                  <td><span className="md3-chip">{opp.stage}</span></td>
                  <td>{opp.wtp_level}</td>
                  <td className="tabular-nums" data-value-vnd={String(opp.estimated_one_time_vnd)}>
                    {formatVnd(opp.estimated_one_time_vnd)}
                  </td>
                  <td className="tabular-nums" data-value-vnd={String(opp.estimated_recurring_vnd)}>
                    {formatVnd(opp.estimated_recurring_vnd)}
                  </td>
                  <td>{opp.owner_name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {loading ? (
        <div className="md3-card">Đang tải pipeline…</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
          {stages.map((stage) => (
            <div key={stage} className="md3-card" style={{ padding: '12px' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem' }}>{stage}</h3>
              {items
                .filter((i) => i.stage === stage)
                .map((opp) => (
                  <div
                    key={opp.id}
                    data-ax-entity="opportunity"
                    data-ax-id={opp.id}
                    style={{
                      border: '1px solid var(--md-sys-color-outline-variant)',
                      borderRadius: '12px',
                      padding: '10px',
                      marginBottom: '8px',
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>
                      <Link to={`/admin/customers/${opp.lead_id}`}>{opp.organization_name}</Link>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {opp.opportunity_code} · WTP: {opp.wtp_level} · {opp.owner_name}
                    </div>
                    <div className="tabular-nums" style={{ fontSize: '0.85rem', margin: '6px 0' }}>
                      Ước tính:{' '}
                      <span data-value-vnd={String(opp.estimated_one_time_vnd)}>
                        {formatVnd(opp.estimated_one_time_vnd)}
                      </span>{' '}
                      +{' '}
                      <span data-value-vnd={String(opp.estimated_recurring_vnd)}>
                        {formatVnd(opp.estimated_recurring_vnd)}
                      </span>
                      /tháng
                    </div>
                    <div style={{ fontSize: '0.8rem', marginBottom: '8px' }}>Tiếp theo: {opp.next_action}</div>
                    {stage !== 'CLOSED_WON' && (
                      <button
                        type="button"
                        className="md3-btn md3-btn-filled"
                        style={{ minHeight: '44px', width: '100%' }}
                        disabled={busyId === opp.id}
                        onClick={() => {
                          const nextStage = stages[stages.indexOf(stage) + 1] ?? 'CLOSED_WON';
                          void advanceStage(opp, nextStage);
                        }}
                      >
                        {busyId === opp.id ? 'Đang xử lý…' : 'Chuyển bước tiếp theo'}
                      </button>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function CustomersListPage() {
  const [items, setItems] = useState<CustomerRow[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      const res = await apiFetch<{ items: CustomerRow[] }>('/api/revops/customers');
      if (res.ok && res.data) setItems(res.data.items);
      else setError(res.error ?? 'Không tải được danh sách khách hàng.');
    })();
  }, []);

  return (
    <section className="md3-card" style={{ minWidth: 0 }}>
      <h1 style={{ margin: '0 0 12px' }}>Customer 360 — Hồ sơ Khách hàng Hợp nhất</h1>
      {error && (
        <div role="alert" style={{ color: 'var(--md-sys-color-error)', marginBottom: '12px' }}>
          {error}
        </div>
      )}
      <div className="md3-table-wrap">
        <table className="md3-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Cơ sở / Tổ chức</th>
              <th>Vòng đời</th>
              <th>Nguồn chiến dịch</th>
              <th>Sức khỏe</th>
              <th>Phân loại</th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <td>{c.lead_code}</td>
                <td>
                  <Link to={`/admin/customers/${c.id}`} style={{ fontWeight: 600 }}>
                    {c.organization_name}
                  </Link>
                </td>
                <td>{c.lifecycle_stage}</td>
                <td>{c.campaign_attribution}</td>
                <td>{c.health_state ?? 'UNKNOWN'}</td>
                <td><span className={`md3-chip ${c.data_classification === 'ACTUAL_FIELD' ? 'md3-chip-ok' : 'md3-chip-warn'}`}>{c.data_classification}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Customer360DetailPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!id) {
      setError('Thiếu mã hồ sơ khách hàng.');
      return;
    }
    setError('');
    const res = await apiFetch<Record<string, unknown>>(`/api/revops/customers/${id}`);
    if (res.ok && res.data) {
      setData(res.data);
      setError('');
    } else {
      setError(res.error ?? 'Không tải được hồ sơ Customer 360.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <section style={{ display: 'grid', gap: '12px' }}>
        <h1 style={{ margin: 0 }}>Customer 360</h1>
        <div className="md3-card" role="alert" style={{ color: 'var(--md-sys-color-error)', display: 'grid', gap: '12px' }}>
          <div>{error}</div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Link className="md3-btn md3-btn-outlined" to="/admin/customers">
              ← Quay lại danh sách Customer 360
            </Link>
            <button type="button" className="md3-btn md3-btn-tonal md3-btn-touch" onClick={() => void load()}>
              Thử lại
            </button>
          </div>
        </div>
      </section>
    );
  }
  if (!data) {
    return (
      <section style={{ display: 'grid', gap: '12px' }}>
        <h1 style={{ margin: 0 }}>Customer 360</h1>
        <div className="md3-card">Đang tải Customer 360…</div>
      </section>
    );
  }

  const customer = data.customer as Record<string, unknown>;
  const profile = data.profile as Record<string, unknown>;
  const opportunities = (data.opportunities as Array<Record<string, unknown>>) ?? [];
  const supportTickets = (data.supportTickets as Array<Record<string, unknown>>) ?? [];
  const ledgerEntries = (data.ledgerEntries as Array<Record<string, unknown>>) ?? [];

  return (
    <section style={{ display: 'grid', gap: '16px' }}>
      <div className="md3-card">
        <h1 style={{ margin: '0 0 8px' }}>
          Customer 360: {String(customer.organization_name)} ({String(customer.lead_code)})
        </h1>
        <p style={{ margin: 0 }}>
          Vòng đời: <strong>{String(profile?.lifecycle_stage ?? 'PUBLIC_PROSPECT')}</strong> · Nguồn:{' '}
          <strong>{String(profile?.campaign_attribution ?? 'DIRECT')}</strong> · Phân loại:{' '}
          <strong>{String(customer.data_classification)}</strong>
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
        <div className="md3-card">
          <h3>Cơ hội bán hàng ({opportunities.length})</h3>
          {opportunities.map((o) => (
            <div key={String(o.id)} style={{ marginBottom: '8px' }}>
              <strong>{String(o.opportunity_code)}</strong> — {String(o.stage)} (WTP: {String(o.wtp_level)})
            </div>
          ))}
        </div>
        <div className="md3-card">
          <h3>Hỗ trợ khách hàng ({supportTickets.length})</h3>
          {supportTickets.map((t) => (
            <div key={String(t.id)} style={{ marginBottom: '8px' }}>
              <strong>{String(t.ticket_code)}</strong> [{String(t.priority)}] — {String(t.summary)}
            </div>
          ))}
        </div>
        <div className="md3-card">
          <h3>Sổ cái doanh thu ({ledgerEntries.length})</h3>
          {ledgerEntries.map((l) => (
            <div key={String(l.id)} className="tabular-nums" style={{ marginBottom: '8px' }}>
              {String(l.entry_type)}: {formatVnd(Number(l.cash_collected_vnd))} ({String(l.data_classification)})
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function RevenueOverviewPage() {
  const { pathname } = useLocation();
  const [data, setData] = useState<RevenueOverviewData | null>(null);
  const [mode, setMode] = useState<'SYNTHETIC_ONLY' | 'ACTUAL_FIELD'>('SYNTHETIC_ONLY');
  const [error, setError] = useState('');

  const isLedger = pathname.endsWith('/revenue/ledger');
  const isSubscriptions = pathname.endsWith('/revenue/subscriptions');
  const isForecast = pathname.endsWith('/revenue/forecast');

  const routeHeader = isLedger
    ? {
        kicker: 'REVENUE OS • SỔ CÁI DOANH THU',
        title: `Sổ cái Doanh thu — Revenue Ledger (${mode})`,
        subtitle: 'Ghi nhận bất biến từng bút toán thực thu, tách bạch phí Setup một lần và gói thuê bao định kỳ.',
      }
    : isSubscriptions
      ? {
          kicker: 'REVENUE OS • GÓI THUÊ BAO & MRR',
          title: `Quản lý Gói Thuê bao & Biến động MRR (${mode})`,
          subtitle: 'Phân rã Opening, New, Expansion, Contraction, Churn và Closing MRR kèm trạng thái đối soát.',
        }
      : isForecast
        ? {
            kicker: 'REVENUE OS • DỰ BÁO & KINH TẾ ĐƠN VỊ',
            title: `Dự báo Doanh thu & Kinh tế Đơn vị (${mode})`,
            subtitle: 'Đánh giá tốc độ ARR, biên đóng góp Cash/Economic và thời gian hoàn vốn CAC Payback.',
          }
        : {
            kicker: 'REVENUE OS • TỔNG QUAN TÀI CHÍNH',
            title: `Revenue OS — Sổ cái & Kinh tế Đơn vị (${mode})`,
            subtitle: 'Tổng hợp MRR, tiền thực thu, kinh tế đơn vị và khuyến nghị vận hành tất định.',
          };

  const [preflight, setPreflight] = useState<{
    overallStatus: string;
    readyCount: number;
    totalCount: number;
    blockers: string[];
  } | null>(null);
  const [preflightBusy, setPreflightBusy] = useState(false);
  const [preflightStatusMsg, setPreflightStatusMsg] = useState('');
  const [preflightError, setPreflightError] = useState('');

  async function refreshPreflight() {
    setPreflightBusy(true);
    setPreflightError('');
    setPreflightStatusMsg('');
    const res = await apiFetch<{
      overallStatus: string;
      readyCount: number;
      totalCount: number;
      blockers: string[];
    }>('/api/revops/commercial/preflight');
    setPreflightBusy(false);
    if (res.ok && res.data) {
      setPreflight(res.data);
      setPreflightStatusMsg(`Đã kiểm tra Preflight A–M: ${res.data.readyCount}/${res.data.totalCount} điều kiện sẵn sàng.`);
    } else {
      setPreflightError(res.error ?? 'Không kiểm tra được trạng thái Preflight thương mại.');
    }
  }

  useEffect(() => {
    void (async () => {
      const res = await apiFetch<RevenueOverviewData>(`/api/revops/revenue/overview?mode=${mode}`);
      if (res.ok && res.data) {
        setData(res.data);
        setError('');
      } else {
        setError(res.error ?? 'Không tải được báo cáo doanh thu.');
      }
    })();
    void refreshPreflight();
  }, [mode]);

  return (
    <section style={{ display: 'grid', gap: '16px', minWidth: 0 }}>
      <div className="md3-card" style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--md-sys-color-primary)', marginBottom: '4px' }}>
              {routeHeader.kicker}
            </div>
            <h1 style={{ margin: 0 }}>{routeHeader.title}</h1>
            <p style={{ margin: '6px 0 0', color: 'var(--md-sys-color-on-surface-variant)' }}>
              {routeHeader.subtitle}
            </p>
          </div>
          <MdButtonGroup
            items={[
              { id: 'SYNTHETIC_ONLY', label: 'SYNTHETIC_ONLY' },
              { id: 'ACTUAL_FIELD', label: 'ACTUAL_FIELD' },
            ]}
            value={mode}
            onChange={(id) => setMode(id as 'SYNTHETIC_ONLY' | 'ACTUAL_FIELD')}
            ariaLabel="Chế độ dữ liệu doanh thu"
          />
        </div>
        {error && (
          <div role="alert" style={{ color: 'var(--md-sys-color-error)', marginTop: '12px' }}>
            {error}
          </div>
        )}
      </div>

      <div className="md3-card-tonal" data-ax-entity="commercial_preflight" data-ax-id="sc05_preflight">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>SC05 Commercial Preflight (A–M) &amp; Cổng G4</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              {preflight
                ? `Trạng thái: ${preflight.overallStatus} (${preflight.readyCount}/${preflight.totalCount} điều kiện mở)`
                : 'Đang tải trạng thái Preflight thương mại…'}
            </p>
          </div>
          <button
            type="button"
            className="md3-btn md3-btn-outlined"
            style={{ minHeight: '44px' }}
            disabled={preflightBusy}
            onClick={() => void refreshPreflight()}
          >
            {preflightBusy ? 'Đang kiểm tra…' : 'Kiểm tra lại Preflight A–M'}
          </button>
        </div>
        {preflightStatusMsg && (
          <div style={{ marginTop: '8px', fontSize: '0.85rem', color: 'var(--md-sys-color-primary)' }}>
            {preflightStatusMsg}
          </div>
        )}
        {preflightError && (
          <div role="alert" style={{ marginTop: '8px', fontSize: '0.85rem', color: 'var(--md-sys-color-error)' }}>
            {preflightError}
          </div>
        )}
      </div>

      {data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
            <div className="md3-card" data-ax-entity="revenue_metric" data-ax-id="closing_mrr">
              <div>Closing MRR (Tách biệt phí Setup)</div>
              <strong className="tabular-nums" data-value-vnd={String(data.mrr.closingMrrVnd)} style={{ fontSize: '1.3rem' }}>
                {formatVnd(data.mrr.closingMrrVnd)}
              </strong>
              <div className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                ARR: <span data-value-vnd={String(data.mrr.arrVnd)}>{formatVnd(data.mrr.arrVnd)}</span> · Đối soát: {data.mrr.reconciled ? 'KHỚP' : 'LỆCH'}
              </div>
            </div>
            <div className="md3-card" data-ax-entity="revenue_metric" data-ax-id="cash_collected">
              <div>Tiền thực thu (Cash Collected)</div>
              <strong className="tabular-nums" data-value-vnd={String(data.totalCashCollectedVnd)} style={{ fontSize: '1.3rem' }}>
                {formatVnd(data.totalCashCollectedVnd)}
              </strong>
              <div className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Setup: <span data-value-vnd={String(data.totalSetupRevenueVnd)}>{formatVnd(data.totalSetupRevenueVnd)}</span>
              </div>
            </div>
            <div className="md3-card" data-ax-entity="revenue_metric" data-ax-id="unit_economics">
              <div>Cash CAC / Economic CAC</div>
              <strong className="tabular-nums" style={{ fontSize: '1.1rem' }}>
                <span data-value-vnd={typeof data.unitEconomics.cashCacVnd === 'number' ? String(data.unitEconomics.cashCacVnd) : undefined}>
                  {formatVnd(data.unitEconomics.cashCacVnd)}
                </span>{' '}
                /{' '}
                <span data-value-vnd={typeof data.unitEconomics.economicCacVnd === 'number' ? String(data.unitEconomics.economicCacVnd) : undefined}>
                  {formatVnd(data.unitEconomics.economicCacVnd)}
                </span>
              </strong>
              <div className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Payback: {String(data.unitEconomics.cacPaybackMonths)}
              </div>
            </div>
            <div className="md3-card" data-ax-entity="revenue_metric" data-ax-id="paying_customers">
              <div>Khách hàng trả phí</div>
              <strong className="tabular-nums" style={{ fontSize: '1.3rem' }}>{data.payingCustomers}</strong>
              <div className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Hoàn tiền: <span data-value-vnd={String(data.totalRefundsVnd)}>{formatVnd(data.totalRefundsVnd)}</span>
              </div>
            </div>
          </div>

          {isSubscriptions && (
            <div className="md3-card-tonal" data-ax-entity="mrr_waterfall" data-ax-id={mode}>
              <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Phân rã Biến động MRR (MRR Waterfall)</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                <div><div>Opening MRR</div><strong className="tabular-nums" data-value-vnd={String(data.mrr.openingMrrVnd)}>{formatVnd(data.mrr.openingMrrVnd)}</strong></div>
                <div><div>New MRR</div><strong className="tabular-nums" data-value-vnd={String(data.mrr.newMrrVnd)}>{formatVnd(data.mrr.newMrrVnd)}</strong></div>
                <div><div>Expansion MRR</div><strong className="tabular-nums" data-value-vnd={String(data.mrr.expansionMrrVnd)}>{formatVnd(data.mrr.expansionMrrVnd)}</strong></div>
                <div><div>Contraction MRR</div><strong className="tabular-nums" data-value-vnd={String(data.mrr.contractionMrrVnd)}>{formatVnd(data.mrr.contractionMrrVnd)}</strong></div>
                <div><div>Churn MRR</div><strong className="tabular-nums" data-value-vnd={String(data.mrr.churnMrrVnd)}>{formatVnd(data.mrr.churnMrrVnd)}</strong></div>
                <div><div>Reactivation MRR</div><strong className="tabular-nums" data-value-vnd={String(data.mrr.reactivationMrrVnd)}>{formatVnd(data.mrr.reactivationMrrVnd)}</strong></div>
              </div>
            </div>
          )}

          {isForecast && (
            <div className="md3-card-tonal" data-ax-entity="revenue_forecast" data-ax-id={mode}>
              <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Biên Đóng góp &amp; Dự báo Hoàn vốn (Forecast)</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                <div>
                  <div>Cash Contribution</div>
                  <strong className="tabular-nums" data-value-vnd={String(data.unitEconomics.cashContributionVnd)}>
                    {formatVnd(data.unitEconomics.cashContributionVnd)}
                  </strong>
                </div>
                <div>
                  <div>Economic Contribution</div>
                  <strong className="tabular-nums" data-value-vnd={String(data.unitEconomics.economicContributionVnd)}>
                    {formatVnd(data.unitEconomics.economicContributionVnd)}
                  </strong>
                </div>
                <div>
                  <div>ARR Run-Rate</div>
                  <strong className="tabular-nums" data-value-vnd={String(data.mrr.arrVnd)}>
                    {formatVnd(data.mrr.arrVnd)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {isLedger && (
            <div className="md3-card md3-table-wrap">
              <h2 style={{ margin: '0 0 10px', fontSize: '1.05rem' }}>Chi tiết Bút toán Sổ cái ({data.ledgerEntries.length})</h2>
              <table className="md3-table">
                <thead>
                  <tr>
                    <th>Kỳ</th>
                    <th>Loại bút toán</th>
                    <th>Phí Setup (VNĐ)</th>
                    <th>Thuê bao (VNĐ)</th>
                    <th>Thực thu (VNĐ)</th>
                    <th>Phân loại</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ledgerEntries.map((entry) => (
                    <tr key={entry.id} data-ax-entity="ledger_entry" data-ax-id={entry.id}>
                      <td className="tabular-nums">{entry.period_month}</td>
                      <td>{entry.entry_type}</td>
                      <td className="tabular-nums" data-value-vnd={String(entry.setup_revenue_vnd)}>
                        {formatVnd(entry.setup_revenue_vnd)}
                      </td>
                      <td className="tabular-nums" data-value-vnd={String(entry.bundled_subscription_vnd)}>
                        {formatVnd(entry.bundled_subscription_vnd)}
                      </td>
                      <td className="tabular-nums" data-value-vnd={String(entry.cash_collected_vnd)}>
                        {formatVnd(entry.cash_collected_vnd)}
                      </td>
                      <td><span className="md3-chip">{entry.data_classification}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="md3-card">
            <h3 style={{ marginTop: 0 }}>Trợ lý Vận hành Tất định (Deterministic Copilot — 0 LLM)</h3>
            <ul>
              {data.copilotActions.map((a, idx) => (
                <li key={idx}>{a}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
