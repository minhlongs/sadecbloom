import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiFetch } from '../../lib/api.js';
import { AsyncActionButton } from '../../components/AsyncActionButton.js';

function fmtVnd(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'N/A';
  return `${val.toLocaleString('vi-VN')} VNĐ`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'N/A';
  return `${val}%`;
}

export function MarketingOverviewPage() {
  const [data, setData] = useState<{
    mode: string;
    funnel: Record<string, number | null>;
    actualBusinessGuards: { actualG1Interviews: number; actualPayingCustomers: number; note: string };
    economics: Record<string, number | null>;
    flags: Array<{ flag_key: string; status: string }>;
  } | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch<typeof data>('/api/admin/marketing/overview').then((r) => {
      if (r.ok && r.data) {
        setData(r.data);
      } else {
        setLoadError(r.error ?? 'Không thể tải Marketing Overview.');
      }
    });
  }, []);

  if (loadError) {
    return (
      <div role="alert" className="md3-card" style={{ color: 'var(--md-sys-color-error)' }}>
        {loadError}
      </div>
    );
  }
  if (!data) return <div className="md3-card">Đang tải Marketing Overview…</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <h1 style={{ margin: 0 }}>Marketing OS — Tổng quan</h1>
        <span className="md3-chip md3-chip-warn">Chế độ: {data.mode}</span>
      </div>

      <div className="md3-grid">
        <div className="md3-card"><div className="md3-kpi-label">Lượt truy cập (Synthetic)</div><div className="md3-kpi-val tabular-nums">{data.funnel.measuredVisits ?? 0}</div></div>
        <div className="md3-card"><div className="md3-kpi-label">Đăng ký hợp lệ (Unique)</div><div className="md3-kpi-val tabular-nums">{data.funnel.validUniqueLeads ?? 0}</div></div>
        <div className="md3-card"><div className="md3-kpi-label">Tỷ lệ chuyển đổi Lead</div><div className="md3-kpi-val tabular-nums">{fmtPct(data.funnel.leadConversionRatePct)}</div></div>
        <div className="md3-card"><div className="md3-kpi-label">Ứng viên trùng lặp (Dedup)</div><div className="md3-kpi-val tabular-nums">{data.funnel.dedupCandidates ?? 0}</div></div>
        <div className="md3-card"><div className="md3-kpi-label">Cash CAC</div><div className="md3-kpi-val tabular-nums">{fmtVnd(data.economics.cashCacVnd)}</div></div>
        <div className="md3-card"><div className="md3-kpi-label">Economic CAC (gồm giờ công)</div><div className="md3-kpi-val tabular-nums">{fmtVnd(data.economics.economicCacVnd)}</div></div>
      </div>

      <div className="md3-card">
        <h3 style={{ marginTop: 0 }}>Tách biệt chỉ số thực tế (G1 / G4 Guard)</h3>
        <p style={{ margin: '4px 0' }}>Phỏng vấn thực địa G1 thực tế: <strong className="tabular-nums">{data.actualBusinessGuards.actualG1Interviews}</strong> | Khách hàng trả phí thực tế: <strong className="tabular-nums">{data.actualBusinessGuards.actualPayingCustomers}</strong></p>
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface-variant)' }}>{data.actualBusinessGuards.note}</p>
      </div>
    </div>
  );
}

export function MarketingLeadsPage() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = (): void => {
    setLoadError(null);
    void apiFetch<{ items: Array<Record<string, unknown>> }>('/api/admin/marketing/leads').then((r) => {
      if (r.ok && r.data) {
        setItems(r.data.items);
      } else {
        setLoadError('Không thể tải danh sách Marketing Leads. Vui lòng thử lại.');
      }
    });
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="md3-card" style={{ minWidth: 0 }}>
      <h1 style={{ marginTop: 0 }}>Marketing Leads &amp; Shared CRM Dedup</h1>
      {loadError && (
        <div role="alert" style={{ padding: '10px 14px', borderRadius: '12px', marginBottom: '12px', background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <span>{loadError}</span>
          <button type="button" className="md3-btn md3-btn-outlined" onClick={load}>Thử lại</button>
        </div>
      )}
      <div className="md3-table-wrap">
        <table className="md3-table">
          <thead>
            <tr>
              <th>Mã CRM</th>
              <th>Cơ sở</th>
              <th>Loại</th>
              <th>Khu vực</th>
              <th>UTM Source</th>
              <th>Dedup</th>
              <th>Giai đoạn</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={String(row.id)}>
                <td>{String(row.lead_code ?? '—')}</td>
                <td>{String(row.organization_name ?? '')}</td>
                <td>{String(row.inquiry_type ?? '')}</td>
                <td>{String(row.geographic_area ?? '')}</td>
                <td>{String(row.utm_source || 'DIRECT_UNKNOWN')}</td>
                <td><span className="md3-chip md3-chip-warn">{String(row.dedup_status)}</span></td>
                <td>{String(row.marketing_stage)}</td>
                <td>
                  <AsyncActionButton
                    label="Đánh dấu MQL"
                    variant="outlined"
                    onAction={async () => {
                      const res = await apiFetch(`/api/admin/marketing/leads/${String(row.id)}/stage`, {
                        method: 'PATCH',
                        body: { marketingStage: 'MARKETING_QUALIFIED_LEAD' },
                      });
                      if (!res.ok) return { ok: false, error: res.error };
                      load();
                      return { ok: true, message: 'Đã cập nhật MQL' };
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

export function MarketingCampaignsPage() {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [utmSource, setUtmSource] = useState('sadec_field');
  const [utmMedium, setUtmMedium] = useState('qr_print');
  const [utmCampaign, setUtmCampaign] = useState('pilot_01');

  const load = (): void => {
    setLoadError(null);
    void apiFetch<{ items: Array<Record<string, unknown>> }>('/api/admin/marketing/campaigns').then((r) => {
      if (r.ok && r.data) setItems(r.data.items);
      else setLoadError('Không thể tải danh sách chiến dịch.');
    });
  };

  useEffect(() => {
    load();
  }, []);

  const builtUrl = `http://127.0.0.1:4100/chu-vua?utm_source=${encodeURIComponent(utmSource)}&utm_medium=${encodeURIComponent(utmMedium)}&utm_campaign=${encodeURIComponent(utmCampaign)}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="md3-card">
        <h1 style={{ marginTop: 0 }}>Quản lý Chiến dịch &amp; UTM Builder (Không PII)</h1>
        <div className="sb-pub-grid-3" style={{ marginBottom: '12px' }}>
          <label className="md3-field"><span>utm_source</span><input value={utmSource} onChange={(e) => setUtmSource(e.target.value)} /></label>
          <label className="md3-field"><span>utm_medium</span><input value={utmMedium} onChange={(e) => setUtmMedium(e.target.value)} /></label>
          <label className="md3-field"><span>utm_campaign</span><input value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} /></label>
        </div>
        <div style={{ padding: '10px', borderRadius: '10px', background: 'var(--md-sys-color-surface-container-low)', wordBreak: 'break-all' }}>
          <strong>UTM Link (Synthetic QR target):</strong> {builtUrl}
        </div>
      </div>

      <div className="md3-card" style={{ minWidth: 0 }}>
        <h3 style={{ marginTop: 0 }}>Danh sách Chiến dịch (External Activation: HOLD)</h3>
        {loadError && (
          <div role="alert" style={{ padding: '10px 14px', borderRadius: '12px', marginBottom: '12px', background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span>{loadError}</span>
            <button type="button" className="md3-btn md3-btn-outlined" onClick={load}>Thử lại</button>
          </div>
        )}
        <div className="md3-table-wrap">
          <table className="md3-table">
            <thead><tr><th>Mã</th><th>Tên</th><th>Kênh</th><th>ICP</th><th>Trạng thái</th><th>Giờ công (F/S)</th></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={String(c.id)}>
                  <td>{String(c.code)}</td>
                  <td>{String(c.name)}</td>
                  <td>{String(c.channel)}</td>
                  <td>{String(c.icp)}</td>
                  <td><span className="md3-chip md3-chip-warn">{String(c.status)}</span></td>
                  <td className="tabular-nums">{String(c.founder_hours)}h / {String(c.staff_hours)}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function MarketingGenericListPage({ title, endpoint, columns }: { title: string; endpoint: string; columns: Array<{ key: string; label: string }> }) {
  const { pathname } = useLocation();
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [extra, setExtra] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const entityName = endpoint.split('?')[0]?.split('/').filter(Boolean).pop() ?? 'marketing_item';
  const isBudgetRoute = pathname.includes('/budget') || endpoint.includes('/budget');

  const load = (): void => {
    setLoadError(null);
    void apiFetch<Record<string, unknown>>(endpoint).then((r) => {
      if (r.ok && r.data) {
        const list = (r.data.items ?? r.data.pages ?? r.data.flags ?? r.data.byEvent ?? []) as Array<Record<string, unknown>>;
        setItems(list);
        if (typeof r.data.assumptions === 'string') setExtra(r.data.assumptions);
        if (typeof r.data.indexingStatus === 'string') setExtra(`Trạng thái lập chỉ mục: ${r.data.indexingStatus}`);
      } else {
        setLoadError('Không thể tải dữ liệu từ máy chủ cục bộ.');
      }
    });
  };

  useEffect(() => {
    setSearchQuery('');
    load();
  }, [endpoint]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredItems = normalizedQuery
    ? items.filter((row) =>
        columns.some((col) => String(row[col.key] ?? '').toLowerCase().includes(normalizedQuery)),
      )
    : items;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
      {isBudgetRoute && (
        <section className="md3-card-tonal" aria-label="Bối cảnh Kinh tế Marketing & Phê duyệt Ngân sách">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--md-sys-color-primary)' }}>
                MARKETING ECONOMICS &amp; BUDGET APPROVAL
              </div>
              <h2 style={{ margin: '2px 0 0', fontSize: '1.15rem' }}>Kiểm soát Ngân sách Marketing &amp; Kinh tế Đơn vị</h2>
            </div>
            <span className="md3-chip md3-chip-warn">EXTERNAL PAID MEDIA: HOLD</span>
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Mọi khoản chi quảng cáo ngoài hệ thống đang ở trạng thái <strong>HOLD</strong> cho đến khi đạt chuẩn G1/G4. Bảng dưới đây theo dõi phân bổ ngân sách, giả định Cash CAC / Economic CAC và trạng thái phê duyệt Founder.
          </p>
        </section>
      )}

      <div className="md3-card" style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <h1 style={{ margin: 0 }}>{title}</h1>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="md3-chip md3-chip-ok tabular-nums">
              Hiển thị: {filteredItems.length} / {items.length} mục
            </span>
            <button type="button" className="md3-btn md3-btn-outlined" style={{ minHeight: '44px' }} onClick={load}>
              Làm mới
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '12px' }}>
          <input
            type="search"
            className="md3-input"
            placeholder={`Lọc nhanh trong ${title.toLowerCase()}…`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ flex: '1 1 240px', minHeight: '44px' }}
            aria-label={`Tìm kiếm ${title}`}
          />
          {searchQuery && (
            <button type="button" className="md3-btn md3-btn-outlined" style={{ minHeight: '44px' }} onClick={() => setSearchQuery('')}>
              Xóa lọc
            </button>
          )}
        </div>

        {loadError && (
          <div role="alert" style={{ padding: '10px 14px', borderRadius: '12px', marginBottom: '12px', background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span>{loadError}</span>
            <button type="button" className="md3-btn md3-btn-outlined" onClick={load}>Thử lại</button>
          </div>
        )}
        {extra && <p style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{extra}</p>}
        <div className="md3-table-wrap">
          <table className="md3-table">
            <thead>
              <tr>{columns.map((col) => <th key={col.key}>{col.label}</th>)}</tr>
            </thead>
            <tbody>
              {filteredItems.map((row, idx) => {
                const rowId = String(row.id ?? row.flag_key ?? row.route_path ?? row.event_name ?? idx);
                return (
                  <tr key={rowId} data-ax-entity={entityName} data-ax-id={rowId}>
                    {columns.map((col) => {
                      const raw = row[col.key];
                      const isVnd = col.key.toLowerCase().includes('vnd') || col.label.toLowerCase().includes('vnđ');
                      const isNum = typeof raw === 'number' && Number.isFinite(raw);
                      return (
                        <td
                          key={col.key}
                          className={isNum ? 'tabular-nums' : undefined}
                          data-value-vnd={isVnd && isNum ? String(raw) : undefined}
                        >
                          {isVnd && isNum ? fmtVnd(raw) : String(raw ?? '—')}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function MarketingApprovalsAndOrcaPage() {
  const [flags, setFlags] = useState<Array<{ flag_key: string; status: string; scope_note: string }>>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [route, setRoute] = useState('/dang-ky-thu-nghiem');
  const [problem, setProblem] = useState('');

  const load = (): void => {
    setLoadError(null);
    void apiFetch<{ flags: Array<{ flag_key: string; status: string; scope_note: string }> }>('/api/admin/marketing/approvals').then((r) => {
      if (r.ok && r.data) setFlags(r.data.flags);
      else setLoadError('Không thể tải trạng thái phê duyệt.');
    });
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
      <div className="md3-card" style={{ minWidth: 0 }}>
        <h1 style={{ marginTop: 0 }}>Cổng Phê duyệt Marketing (Fail-Closed HOLD)</h1>
        {loadError && (
          <div role="alert" style={{ padding: '10px 14px', borderRadius: '12px', marginBottom: '12px', background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span>{loadError}</span>
            <button type="button" className="md3-btn md3-btn-outlined" onClick={load}>Thử lại</button>
          </div>
        )}
        <div className="md3-table-wrap">
          <table className="md3-table">
            <thead><tr><th>Cờ phân quyền</th><th>Trạng thái</th><th>Ghi chú phạm vi</th></tr></thead>
            <tbody>
              {flags.map((f) => (
                <tr key={f.flag_key}>
                  <td><code style={{ wordBreak: 'break-word' }}>{f.flag_key}</code></td>
                  <td><span className={`md3-chip ${f.status === 'AUTHORIZED' ? 'md3-chip-ok' : 'md3-chip-warn'}`}>{f.status}</span></td>
                  <td>{f.scope_note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="md3-card">
        <h2 style={{ marginTop: 0 }}>Chuyển phản hồi Marketing → Orca Engineering Task (Sanitized)</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '560px' }}>
          <label className="md3-field">
            <span>Route bị ảnh hưởng</span>
            <input value={route} onChange={(e) => setRoute(e.target.value)} />
          </label>
          <label className="md3-field">
            <span>Mô tả lỗi (tự động lọc PII &amp; injection)</span>
            <textarea rows={3} value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="VD: Nút CTA trên di động cần tăng khoảng cách..." />
          </label>
          <AsyncActionButton
            label="Tạo Engineering Task (Lane A)"
            onAction={async () => {
              const res = await apiFetch('/api/admin/marketing/feedback-to-orca', {
                method: 'POST',
                body: {
                  issueType: 'MOBILE_UX_PROBLEM',
                  affectedRoute: route,
                  severity: 'MEDIUM',
                  problemDescription: problem || 'Cần kiểm tra bố cục nút CTA trên màn hình nhỏ',
                  reproductionSteps: `Mở ${route} trên viewport 390px`,
                  expectedBehavior: 'Nút bấm đạt tối thiểu 44px và không tràn ngang',
                  lane: 'LANE_A',
                },
              });
              if (!res.ok) return { ok: false, error: res.error };
              setProblem('');
              return { ok: true, message: 'Đã tạo task kỹ thuật (sanitized) trong hàng đợi Orca.' };
            }}
          />
        </div>
      </div>
    </div>
  );
}
