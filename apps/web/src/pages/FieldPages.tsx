import { useEffect, useState, useCallback } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/api.js';
import {
  enqueueMutation,
  listQueuedMutations,
  removeQueuedMutation,
  type QueuedMutation,
} from '../lib/offline-queue.js';
import { AsyncActionButton } from '../components/AsyncActionButton.js';
import { MdButtonGroup, MdLinearProgress } from '../design-system/primitives.js';

const TOUCH_48: React.CSSProperties = { minHeight: '48px' };
const LABEL_HIGH_CONTRAST: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '6px',
  fontWeight: 600,
  fontSize: '0.94rem',
  color: 'var(--md-sys-color-on-surface)',
};

export function FieldTodayPage({ userId }: { userId: string }) {
  const { pathname } = useLocation();
  const isAssignmentsView = pathname === '/field/assignments';
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'STANDARD'>('ALL');

  const load = useCallback(async () => {
    const q = await listQueuedMutations(userId);
    setPendingCount(q.length);
    const res = await apiFetch<{ items: Array<Record<string, unknown>> }>('/api/assignments');
    if (res.ok && res.data) {
      setAssignments(res.data.items);
      setLoadError(null);
    } else if (!navigator.onLine || res.status === 0) {
      setLoadError('Đang ngoại tuyến — hiển thị danh sách cục bộ. Dữ liệu nộp mới sẽ lưu vào hàng đợi PENDING_SYNC.');
    } else {
      setLoadError(res.error ?? 'Không tải được nhiệm vụ hôm nay.');
    }
  }, [userId]);

  useEffect(() => {
    void load();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [load]);

  const completedCount = assignments.filter((a) => String(a.status).toUpperCase() === 'COMPLETED').length;
  const todayLabel = new Date().toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' });
  const normalizedQuery = query.trim().toLowerCase();
  const filteredAssignments = assignments.filter((a) => {
    const matchesQuery =
      !normalizedQuery ||
      String(a.organization_name ?? '').toLowerCase().includes(normalizedQuery) ||
      String(a.geographic_area ?? '').toLowerCase().includes(normalizedQuery);
    const priority = String(a.priority ?? 'STANDARD').toUpperCase();
    const matchesPriority = !isAssignmentsView || priorityFilter === 'ALL' || priority === priorityFilter;
    return matchesQuery && matchesPriority;
  });

  return (
    <div className="st-field-page">
      <section className="st-field-hero">
        <div className="st-field-hero-kicker-row">
          <span className="st-field-kicker">
            {isAssignmentsView ? 'PHÂN CÔNG KHẢO SÁT' : 'NHẬT TRÌNH THỰC ĐỊA'}
          </span>
          <span className="st-field-date-pill">{todayLabel}</span>
        </div>
        <h1 className="st-field-title">
          {isAssignmentsView ? 'Danh sách phân công khảo sát' : 'Hôm nay — Thực địa'}
        </h1>
        <p className="st-field-subtitle">
          {isAssignmentsView
            ? 'Toàn bộ nhiệm vụ khảo sát thực địa được giao theo mức độ ưu tiên'
            : 'Lịch khảo sát & chuẩn hóa danh mục vựa kiểng Sa Đéc'}
        </p>
      </section>

      {isAssignmentsView && (
        <section aria-label="Lọc theo mức độ ưu tiên" data-ax-state={priorityFilter}>
          <MdButtonGroup
            items={[
              { id: 'ALL', label: 'Tất cả ưu tiên' },
              { id: 'HIGH', label: 'HIGH' },
              { id: 'MEDIUM', label: 'MEDIUM' },
              { id: 'STANDARD', label: 'STANDARD' },
            ]}
            value={priorityFilter}
            onChange={(id) => setPriorityFilter(id as 'ALL' | 'HIGH' | 'MEDIUM' | 'STANDARD')}
            ariaLabel="Lọc theo mức độ ưu tiên"
          />
        </section>
      )}

      <section className="st-field-kpi-strip" aria-label="Chỉ số thực địa hôm nay">
        <div className="st-field-kpi-cell">
          <span className="st-field-kpi-value tabular-nums">{completedCount}</span>
          <span className="st-field-kpi-label">Vựa hoàn thành</span>
        </div>
        <div className="st-field-kpi-cell">
          <span className="st-field-kpi-value tabular-nums">{assignments.length}</span>
          <span className="st-field-kpi-label">Nhiệm vụ hôm nay</span>
        </div>
        <Link to="/field/sync" className="st-field-kpi-cell st-field-kpi-link">
          <span className="st-field-kpi-value tabular-nums">{pendingCount}</span>
          <span className="st-field-kpi-label">Đợi đồng bộ</span>
        </Link>
      </section>

      <section className="st-field-fd04-card" aria-label="Quy chuẩn FD-04">
        <div className="st-field-fd04-top">
          <div className="st-field-fd04-title">
            <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">policy</span>
            <span>QUY CHUẨN FD-04</span>
          </div>
          <span className="st-field-fd04-badge">GIỮ TRẠNG THÁI HOLD</span>
        </div>
        <p className="st-field-fd04-body">
          Không ghi âm, không chụp ảnh/tài liệu khách hàng, không thu thập SĐT/CCCD trái phép. Không đánh dấu phỏng vấn mẫu (SYNTHETIC) là thực tế.
        </p>
      </section>

      <section className="st-field-lookup-wrap">
        <div className="st-field-lookup-bar">
          <div className="st-field-lookup-left">
            <span className="material-symbols-outlined st-icon-md" aria-hidden="true">qr_code_scanner</span>
            <span>TRA CỨU NHÀ VƯỜN PHÁT SINH</span>
          </div>
          <button
            type="button"
            className="st-field-lookup-btn"
            data-ax-state={searchOpen ? 'open' : 'closed'}
            onClick={() => setSearchOpen((v) => !v)}
            aria-expanded={searchOpen}
            aria-label="Mở bộ lọc tra cứu nhà vườn"
          >
            <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">
              {searchOpen ? 'close' : 'search'}
            </span>
            <span>{searchOpen ? 'Đóng' : 'Lọc'}</span>
          </button>
        </div>
        {searchOpen && (
          <input
            type="search"
            className="md3-input st-field-search-input"
            placeholder="Tìm theo tên vựa kiểng hoặc khu vực Sa Đéc…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </section>

      {loadError && (
        <div role="alert" className="md3-card" style={{ background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" className="md3-btn md3-btn-outlined" style={TOUCH_48} onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}

      {filteredAssignments.length === 0 ? (
        <div className="st-field-task-card">
          <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>Chưa có nhiệm vụ được giao hôm nay.</p>
        </div>
      ) : (
        <div className="st-field-task-list">
          {filteredAssignments.map((a, idx) => (
            <article
              key={String(a.id)}
              className="st-field-task-card"
              data-ax-entity="field_assignment"
              data-ax-id={String(a.id)}
            >
              <div className="st-field-task-top">
                <span className="st-field-task-kicker">
                  KHẢO SÁT #{String(idx + 1).padStart(2, '0')} • {String(a.priority ?? 'STANDARD')}
                </span>
                <span className="st-field-task-status">{String(a.status)}</span>
              </div>

              <h2 className="st-field-task-title">{String(a.organization_name)}</h2>

              <div className="st-field-task-meta">
                <div className="st-field-task-meta-row">
                  <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">person</span>
                  <span>{String(a.staff_name ?? 'Chuyên viên thực địa')}</span>
                </div>
                <div className="st-field-task-meta-row">
                  <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">pin_drop</span>
                  <span>{String(a.geographic_area ?? 'Làng hoa Sa Đéc')}</span>
                </div>
              </div>

              <div className="st-field-scope-box">
                <strong>Mục tiêu khảo sát:</strong> {String(a.objective ?? 'Thu thập quy trình báo giá & WTP')}
              </div>

              <Link
                to={`/field/interview/${String(a.lead_id)}?asg=${String(a.id)}`}
                className="st-field-cta-btn"
                data-ax-state={String(a.status ?? 'PENDING')}
              >
                <span>Mở biểu mẫu phỏng vấn (7 bước)</span>
                <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">arrow_forward</span>
              </Link>

              <div className="st-field-quick-links">
                <Link to="/field/expenses" className="st-field-quick-link" data-ax-state="ready">
                  <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">receipt_long</span>
                  <span>Ghi nhận chi phí</span>
                </Link>
                <Link to="/field/feedback" className="st-field-quick-link" data-ax-state="ready">
                  <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">forum</span>
                  <span>Phản hồi thực địa</span>
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      <footer className="st-field-offline-footer">
        <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">
          {online ? 'cloud_done' : 'cloud_off'}
        </span>
        <span>
          Offline Ready · {online ? 'Kết nối trực tuyến ổn định' : 'Đang ngoại tuyến — lưu cục bộ PENDING_SYNC'}
        </span>
      </footer>
    </div>
  );
}

export function FieldInterviewFormPage({ userId }: { userId: string }) {
  const { id: leadId = '' } = useParams();
  const [step, setStep] = useState(1);
  const [method, setMethod] = useState<'IN_PERSON' | 'PHONE' | 'ZALO_TEXT' | 'VIDEO'>('IN_PERSON');
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [respondentRoleCategory, setRespondentRoleCategory] = useState('Chủ cơ sở / Quản lý sỉ');
  const [quotesLast7d, setQuotesLast7d] = useState('15');
  const [typicalSkusPerQuote, setTypicalSkusPerQuote] = useState('12');
  const [currentQuoteChannel, setCurrentQuoteChannel] = useState('Zalo + Sổ tay');
  const [reportedQuoteDurationMin, setReportedQuoteDurationMin] = useState('20');
  const [observedQuoteDurationMin, setObservedQuoteDurationMin] = useState('NOT_OBSERVED');
  const [topThreePain, setTopThreePain] = useState(true);
  const [offerTested, setOfferTested] = useState<'NONE' | 'A1' | 'B' | 'C'>('A1');
  const [wtpCategory, setWtpCategory] = useState<'W0' | 'W1' | 'W2' | 'W3'>('W2');
  const [nonIdentifyingNotes, setNonIdentifyingNotes] = useState('');

  const submitInterview = async (): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const idempotencyKey = `int_${userId}_${leadId}_${Date.now()}`;
    const payload = {
      leadId,
      interviewDate: new Date().toISOString().slice(0, 10),
      method,
      durationMinutes: Number(durationMinutes),
      completed: true,
      isFollowUp: false,
      respondentRoleCategory,
      quotesLast7d,
      typicalSkusPerQuote,
      currentQuoteChannel,
      reportedQuoteDurationMin,
      observedQuoteDurationMin,
      topThreePain,
      wtpCategory,
      offerTested,
      nonIdentifyingNotes,
      idempotencyKey,
    };

    if (!navigator.onLine) {
      await enqueueMutation({
        id: idempotencyKey,
        userId,
        endpoint: '/api/interviews',
        method: 'POST',
        payload,
        idempotencyKey,
        status: 'PENDING_SYNC',
        attempts: 0,
        createdAt: new Date().toISOString(),
      });
      return { ok: true, message: 'Đang ngoại tuyến — đã lưu vào hàng đợi PENDING_SYNC (chưa xác nhận máy chủ).' };
    }

    const res = await apiFetch('/api/interviews', { method: 'POST', body: payload });
    if (res.ok) return { ok: true, message: 'Đã nộp phỏng vấn thành công (SYNCED).' };
    if (res.status === 0) {
      await enqueueMutation({
        id: idempotencyKey,
        userId,
        endpoint: '/api/interviews',
        method: 'POST',
        payload,
        idempotencyKey,
        status: 'PENDING_SYNC',
        attempts: 1,
        lastError: res.error,
        createdAt: new Date().toISOString(),
      });
      return { ok: true, message: 'Mất kết nối — đã chuyển vào hàng đợi PENDING_SYNC.' };
    }
    return { ok: false, error: res.error };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
      <header style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Phỏng vấn Thực địa (<span className="tabular-nums">Bước {step}/7</span>)</h1>
          <span className="md3-chip md3-chip-warn">FD-04 CONSENT &amp; HOLD</span>
        </div>
        <MdLinearProgress value={step} max={7} label={`Bước ${step}/7`} />
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
          Ghi âm, tải ảnh khách hàng &amp; tài liệu khách hàng đang TẮT theo chính sách FD-04. Không nhập PII trái phép; không đánh dấu mẫu (SYNTHETIC) là thực tế.
        </p>
      </header>

      <div className="md3-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {step === 1 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 1: Xác nhận cơ sở &amp; phương thức</strong>
            <div style={{ fontSize: '0.92rem' }}>Mã cơ sở: <code>{leadId}</code></div>
            <label style={LABEL_HIGH_CONTRAST}>
              Phương thức phỏng vấn
              <select className="md3-select" style={TOUCH_48} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="IN_PERSON">Trực tiếp tại cơ sở</option>
                <option value="PHONE">Điện thoại</option>
                <option value="ZALO_TEXT">Zalo (chỉ văn bản)</option>
                <option value="VIDEO">Video call (không ghi hình)</option>
              </select>
            </label>
          </>
        )}
        {step === 2 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 2: Vai trò người trả lời (không ghi tên cá nhân)</strong>
            <label style={LABEL_HIGH_CONTRAST}>
              Nhóm vai trò người trả lời
              <input className="md3-input" style={TOUCH_48} value={respondentRoleCategory} onChange={(e) => setRespondentRoleCategory(e.target.value)} />
            </label>
            <label style={LABEL_HIGH_CONTRAST}>
              Thời lượng phỏng vấn (phút)
              <input className="md3-input tabular-nums" style={TOUCH_48} type="number" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} />
            </label>
          </>
        )}
        {step === 3 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 3: Quy trình báo giá hiện tại</strong>
            <label style={LABEL_HIGH_CONTRAST}>
              Kênh báo giá hiện tại
              <input className="md3-input" style={TOUCH_48} value={currentQuoteChannel} onChange={(e) => setCurrentQuoteChannel(e.target.value)} placeholder="Kênh báo giá hiện tại" />
            </label>
          </>
        )}
        {step === 4 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 4: Định lượng cơ sở (Phân biệt ước tính vs quan sát)</strong>
            <label style={LABEL_HIGH_CONTRAST}>
              Số yêu cầu báo giá 7 ngày qua
              <input className="md3-input tabular-nums" style={TOUCH_48} value={quotesLast7d} onChange={(e) => setQuotesLast7d(e.target.value)} />
            </label>
            <label style={LABEL_HIGH_CONTRAST}>
              Số SKU trung bình / báo giá
              <input className="md3-input tabular-nums" style={TOUCH_48} value={typicalSkusPerQuote} onChange={(e) => setTypicalSkusPerQuote(e.target.value)} />
            </label>
            <label style={LABEL_HIGH_CONTRAST}>
              Thời gian báo giá (khách ước tính, phút)
              <input className="md3-input tabular-nums" style={TOUCH_48} value={reportedQuoteDurationMin} onChange={(e) => setReportedQuoteDurationMin(e.target.value)} />
            </label>
            <label style={LABEL_HIGH_CONTRAST}>
              Thời gian báo giá (quan sát trực tiếp)
              <input className="md3-input tabular-nums" style={TOUCH_48} value={observedQuoteDurationMin} onChange={(e) => setObservedQuoteDurationMin(e.target.value)} />
            </label>
          </>
        )}
        {step === 5 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 5: Nỗi đau hàng đầu (Top-3 Pain)</strong>
            <label style={{ display: 'flex', alignItems: 'center', gap: '12px', minHeight: '48px', fontWeight: 600, color: 'var(--md-sys-color-on-surface)' }}>
              <input
                type="checkbox"
                style={{ width: '24px', height: '24px', flexShrink: 0 }}
                checked={topThreePain}
                onChange={(e) => setTopThreePain(e.target.checked)}
              />
              Xác nhận lập báo giá là một trong 3 nỗi đau lớn nhất
            </label>
          </>
        )}
        {step === 6 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 6: Kiểm chứng Giả thuyết Offer (A1 / B / C) &amp; Phân loại WTP</strong>
            <label style={LABEL_HIGH_CONTRAST}>
              Giả thuyết Offer kiểm chứng
              <select className="md3-select" style={TOUCH_48} value={offerTested} onChange={(e) => setOfferTested(e.target.value as typeof offerTested)}>
                <option value="A1">Offer A1 — 1.500.000₫ (Setup 50 SKU + 1 tháng)</option>
                <option value="B">Offer B — 299.000₫/tháng (Seller Quote Agent)</option>
                <option value="C">Offer C — 499.000₫/tháng (Buyer Procurement)</option>
                <option value="NONE">Chưa kiểm chứng</option>
              </select>
            </label>
            <label style={LABEL_HIGH_CONTRAST}>
              Phân loại Bằng chứng WTP (Chỉ W2/W3 được tính G1)
              <select className="md3-select" style={TOUCH_48} value={wtpCategory} onChange={(e) => setWtpCategory(e.target.value as typeof wtpCategory)}>
                <option value="W0">W0 — Không quan tâm</option>
                <option value="W1">W1 — Quan tâm chung, chưa chốt giá</option>
                <option value="W2">W2 — Chấp nhận giá cụ thể &amp; có thẩm quyền</option>
                <option value="W3">W3 — Cam kết pilot bằng văn bản không ràng buộc</option>
              </select>
            </label>
            <div className="md3-card-tonal" style={{ fontSize: '0.84rem' }}>
              <strong>Quy chuẩn WTP:</strong> W0/W1 = chưa đủ chuẩn G1. W2 = đồng ý mức giá cụ thể với người có quyền quyết định. W3 = có xác nhận văn bản không ràng buộc tham gia pilot.
            </div>
          </>
        )}
        {step === 7 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 7: Ghi chú không định danh &amp; Nộp bài</strong>
            <label style={LABEL_HIGH_CONTRAST}>
              Ghi chú vận hành (KHÔNG nhập SĐT, email, CCCD)
              <textarea
                className="md3-textarea"
                style={{ minHeight: '96px' }}
                placeholder="Ghi chú vận hành (KHÔNG nhập số điện thoại, email, CCCD)"
                value={nonIdentifyingNotes}
                onChange={(e) => setNonIdentifyingNotes(e.target.value)}
              />
            </label>
            <AsyncActionButton label="Nộp phỏng vấn" testId="submit-interview-btn" onAction={submitInterview} />
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginTop: '8px' }}>
          <button
            type="button"
            className="md3-btn md3-btn-outlined"
            style={{ ...TOUCH_48, flex: 1 }}
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
          >
            Quay lại
          </button>
          {step < 7 && (
            <button
              type="button"
              className="md3-btn md3-btn-tonal"
              style={{ ...TOUCH_48, flex: 1 }}
              onClick={() => setStep((s) => Math.min(7, s + 1))}
            >
              Tiếp theo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function FieldExpensesPage() {
  const [category, setCategory] = useState<'TRAVEL' | 'PHONE_DATA' | 'PRINTING' | 'REFRESHMENT' | 'OTHER_APPROVED'>('TRAVEL');
  const [submittedVnd, setSubmittedVnd] = useState(50000);
  const [reason, setReason] = useState('Di chuyển thực địa làng hoa Sa Đéc');

  return (
    <div className="md3-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
      <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Gửi Chi phí Thực địa (Tranche A)</h1>
      <label style={LABEL_HIGH_CONTRAST}>
        Hạng mục chi phí
        <select className="md3-select" style={TOUCH_48} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
          <option value="TRAVEL">Di chuyển (TRAVEL)</option>
          <option value="PHONE_DATA">Điện thoại / 4G</option>
          <option value="PRINTING">In ấn tài liệu</option>
          <option value="REFRESHMENT">Tiếp khách cơ bản</option>
        </select>
      </label>
      <label style={LABEL_HIGH_CONTRAST}>
        Số tiền đề nghị (VNĐ)
        <input className="md3-input tabular-nums" style={TOUCH_48} type="number" value={submittedVnd} onChange={(e) => setSubmittedVnd(Number(e.target.value))} />
      </label>
      <label style={LABEL_HIGH_CONTRAST}>
        Lý do chi phí
        <input className="md3-input" style={TOUCH_48} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Lý do chi phí" />
      </label>
      <AsyncActionButton
        label="Gửi đề nghị chi phí"
        onAction={async () => {
          const res = await apiFetch('/api/expenses', {
            method: 'POST',
            body: { trancheCode: 'TRANCHE_A', category, submittedVnd: Number(submittedVnd), reason },
          });
          return res.ok ? { ok: true, message: 'Đã gửi chi phí chờ Founder duyệt.' } : { ok: false, error: res.error };
        }}
      />
    </div>
  );
}

export function FieldFeedbackPage() {
  const [category, setCategory] = useState('UX_FRICTION');
  const [observedIssue, setObservedIssue] = useState('');

  return (
    <div className="md3-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
      <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Báo cáo Phản hồi Thực địa</h1>
      <label style={LABEL_HIGH_CONTRAST}>
        Phân loại vấn đề
        <select className="md3-select" style={TOUCH_48} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="BUG">Lỗi hệ thống (BUG)</option>
          <option value="UX_FRICTION">Khó thao tác (UX_FRICTION)</option>
          <option value="MISSING_FIELD">Thiếu trường dữ liệu</option>
          <option value="DOMAIN_VOCABULARY">Thuật ngữ hoa kiểng</option>
          <option value="PRICE_OBJECTION">Phản đối giá</option>
        </select>
      </label>
      <label style={LABEL_HIGH_CONTRAST}>
        Mô tả vấn đề quan sát thực tế (không nhập PII)
        <textarea className="md3-textarea" style={{ minHeight: '96px' }} value={observedIssue} onChange={(e) => setObservedIssue(e.target.value)} placeholder="Mô tả vấn đề quan sát thực tế…" />
      </label>
      <AsyncActionButton
        label="Gửi phản hồi"
        onAction={async () => {
          const res = await apiFetch('/api/feedback', {
            method: 'POST',
            body: { category, observedIssue, severity: 'MEDIUM' },
          });
          if (res.ok) {
            setObservedIssue('');
            return { ok: true, message: 'Đã gửi vào Product Feedback Inbox.' };
          }
          return { ok: false, error: res.error };
        }}
      />
    </div>
  );
}

export function FieldSyncPage({ userId }: { userId: string }) {
  const [queue, setQueue] = useState<QueuedMutation[]>([]);
  const [online, setOnline] = useState(navigator.onLine);

  const load = useCallback(async () => {
    setQueue(await listQueuedMutations(userId));
  }, [userId]);

  useEffect(() => {
    void load();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [load]);

  const syncAll = async (): Promise<{ ok: boolean; message?: string; error?: string }> => {
    if (!navigator.onLine) {
      return { ok: false, error: 'Thiết bị đang ngoại tuyến. Vui lòng bật kết nối mạng rồi nhấn Đồng bộ ngay.' };
    }
    const items = await listQueuedMutations(userId);
    let synced = 0;
    for (const item of items) {
      const res = await apiFetch(item.endpoint, { method: item.method, body: item.payload });
      if (res.ok) {
        await removeQueuedMutation(item.id);
        synced += 1;
      } else {
        await load();
        return { ok: false, error: `Đồng bộ dừng tại ${item.id}: ${res.error ?? 'Lỗi mạng / máy chủ'}` };
      }
    }
    await load();
    return { ok: true, message: `Đã đồng bộ thành công ${synced} bản ghi.` };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Trạng thái Đồng bộ Ngoại tuyến</h1>
        <span className={`md3-chip ${online ? 'md3-chip-ok' : 'md3-chip-err'}`}>
          {online ? 'ONLINE' : 'OFFLINE'}
        </span>
      </header>
      <AsyncActionButton label="Đồng bộ ngay" testId="sync-now-btn" onAction={syncAll} />
      <div className="md3-card">
        {queue.length === 0 ? (
          <p style={{ margin: 0 }}>Tất cả dữ liệu đã được đồng bộ (SYNCED).</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {queue.map((q) => (
              <div
                key={q.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: '12px',
                  border: '1px solid var(--md-sys-color-outline-variant)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  <code style={{ wordBreak: 'break-all' }}>{q.endpoint}</code>
                  <span className="md3-chip md3-chip-warn">{q.status}</span>
                </div>
                <div className="tabular-nums" style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Lần thử: {q.attempts} · Tạo lúc: {new Date(q.createdAt).toLocaleString('vi-VN')}
                </div>
                {q.lastError && (
                  <div role="alert" style={{ fontSize: '0.84rem', color: 'var(--md-sys-color-error)' }}>
                    Lỗi gần nhất: {q.lastError}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
