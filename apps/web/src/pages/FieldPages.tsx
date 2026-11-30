import { useEffect, useState, useCallback } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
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

function detectClientPii(text: string): string | null {
  if (!text) return null;
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)) return 'email';
  const compact = text.replace(/(?<=\d)[\s.()/-]+(?=\d)/g, '');
  if (/(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)/.test(compact)) return 'số điện thoại';
  if (/(?<!\d)\d{12}(?!\d)/.test(compact)) return 'CCCD 12 số';
  if (/(?<!\d)\d{10,16}(?!\d)/.test(compact)) return 'chuỗi số dài (>=10 số, hãy viết gọn như "1,5 tỷ")';
  return null;
}

function QuickChoiceChips({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`md3-btn ${active ? 'md3-btn-filled' : 'md3-btn-outlined'}`}
            style={{ minHeight: '44px', padding: '0 14px', fontSize: '0.88rem' }}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function StepFreeTextBox({
  label,
  placeholder,
  value,
  onChange,
  forceOpen = false,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (next: string) => void;
  forceOpen?: boolean;
}) {
  const [open, setOpen] = useState(forceOpen || value.length > 0);
  const piiWarning = detectClientPii(value);
  const isVisible = forceOpen || open || value.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {!isVisible ? (
        <button
          type="button"
          className="md3-btn md3-btn-text"
          style={{ minHeight: '44px', alignSelf: 'flex-start', padding: '0 8px', fontSize: '0.86rem' }}
          onClick={() => setOpen(true)}
        >
          + {label} (tự luận tùy chọn)
        </button>
      ) : (
        <label style={{ ...LABEL_HIGH_CONTRAST, fontSize: '0.88rem' }}>
          {label} (tự luận — không nhập SĐT/email/CCCD)
          <input
            className="md3-input"
            style={TOUCH_48}
            placeholder={placeholder}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          {piiWarning && (
            <span role="alert" style={{ color: 'var(--md-sys-color-error)', fontSize: '0.82rem', fontWeight: 500 }}>
              Phát hiện {piiWarning}. Vui lòng xóa thông tin định danh trước khi nộp.
            </span>
          )}
        </label>
      )}
    </div>
  );
}

export function FieldInterviewFormPage({ userId }: { userId: string }) {
  const { id: leadId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const assignmentId = searchParams.get('asg') ?? undefined;

  const [step, setStep] = useState(1);
  const [method, setMethod] = useState<'IN_PERSON' | 'PHONE' | 'ZALO_TEXT' | 'VIDEO'>('IN_PERSON');
  const [durationMinutes, setDurationMinutes] = useState(10);
  const [respondentRoleCategory, setRespondentRoleCategory] = useState('Chủ vựa / Chủ cơ sở');
  const [quotesLast7d, setQuotesLast7d] = useState('6–15');
  const [typicalSkusPerQuote, setTypicalSkusPerQuote] = useState('6–15');
  const [currentQuoteChannel, setCurrentQuoteChannel] = useState('Zalo + Sổ tay');
  const [currentSoftwareCategory, setCurrentSoftwareCategory] = useState('Chưa dùng phần mềm');
  const [reportedQuoteDurationMin, setReportedQuoteDurationMin] = useState('5–15p');
  const [observedQuoteDurationMin, setObservedQuoteDurationMin] = useState('NOT_OBSERVED');
  const [topThreePain, setTopThreePain] = useState(false);
  const [priceErrorExperience, setPriceErrorExperience] = useState('Thỉnh thoảng');
  const [quantitySpecError, setQuantitySpecError] = useState('Thỉnh thoảng');
  const [commercialImpact, setCommercialImpact] = useState('Mất khách sỉ / báo chậm');
  const [offerTested, setOfferTested] = useState<'NONE' | 'A1' | 'B' | 'C'>('A1');
  const [wtpCategory, setWtpCategory] = useState<'W0' | 'W1' | 'W2' | 'W3'>('W0');
  const [objectionCategory, setObjectionCategory] = useState('NONE');
  const [stepNotes, setStepNotes] = useState({ b2: '', b3: '', b5: '', b6: '' });
  const [generalNotes, setGeneralNotes] = useState('');

  const composedNotes = [
    stepNotes.b2.trim() ? `[B2-Vai trò]: ${stepNotes.b2.trim()}` : '',
    stepNotes.b3.trim() ? `[B3-Kênh/Quy trình]: ${stepNotes.b3.trim()}` : '',
    stepNotes.b5.trim() ? `[B5-Nỗi đau]: ${stepNotes.b5.trim()}` : '',
    stepNotes.b6.trim() ? `[B6-Phản hồi giá]: ${stepNotes.b6.trim()}` : '',
    generalNotes.trim() ? `[Ghi chú chung]: ${generalNotes.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);

  const clientPiiError = detectClientPii(composedNotes);

  const submitInterview = async (): Promise<{ ok: boolean; message?: string; error?: string }> => {
    if (clientPiiError) {
      return {
        ok: false,
        error: `Phát hiện ${clientPiiError} trong ghi chú. Vui lòng xóa thông tin định danh trước khi nộp.`,
      };
    }
    const idempotencyKey = `int_${userId}_${leadId}_${Date.now()}`;
    const payload = {
      leadId,
      ...(assignmentId ? { assignmentId } : {}),
      interviewDate: new Date().toISOString().slice(0, 10),
      method,
      durationMinutes: Number(durationMinutes),
      completed: true,
      isFollowUp: false,
      respondentRoleCategory,
      quotesLast7d,
      typicalSkusPerQuote,
      currentQuoteChannel,
      currentSoftwareCategory,
      reportedQuoteDurationMin,
      observedQuoteDurationMin,
      priceErrorExperience,
      quantitySpecError,
      commercialImpact,
      topThreePain,
      wtpCategory,
      offerTested,
      objectionCategory,
      nonIdentifyingNotes: composedNotes,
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
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Phương thức phỏng vấn (chạm nhanh)</span>
              <QuickChoiceChips
                value={method}
                onChange={(v) => setMethod(v as typeof method)}
                options={[
                  { value: 'IN_PERSON', label: 'Trực tiếp tại vườn' },
                  { value: 'PHONE', label: 'Điện thoại' },
                  { value: 'ZALO_TEXT', label: 'Zalo (chữ)' },
                  { value: 'VIDEO', label: 'Video (không ghi)' },
                ]}
              />
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 2: Vai trò người trả lời (không ghi tên cá nhân)</strong>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Nhóm vai trò (trắc nghiệm)</span>
              <QuickChoiceChips
                value={respondentRoleCategory}
                onChange={setRespondentRoleCategory}
                options={[
                  { value: 'Chủ vựa / Chủ cơ sở', label: 'Chủ vựa' },
                  { value: 'Quản lý sỉ', label: 'Quản lý sỉ' },
                  { value: 'Nhân viên báo giá', label: 'NV báo giá' },
                  { value: 'Kế toán / Thủ kho', label: 'Kế toán' },
                  { value: 'Khác', label: 'Khác' },
                ]}
              />
            </div>
            <StepFreeTextBox
              label="Ghi chú vai trò"
              placeholder="Ví dụ: Con chủ vựa phụ trách chốt đơn Zalo..."
              value={stepNotes.b2}
              onChange={(v) => setStepNotes((prev) => ({ ...prev, b2: v }))}
              forceOpen={respondentRoleCategory === 'Khác'}
            />
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Thời lượng phỏng vấn (phút)</span>
              <QuickChoiceChips
                value={String(durationMinutes)}
                onChange={(v) => setDurationMinutes(Number(v))}
                options={[
                  { value: '5', label: '5 phút' },
                  { value: '10', label: '10 phút' },
                  { value: '15', label: '15 phút' },
                  { value: '25', label: '25+ phút' },
                ]}
              />
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 3: Kênh báo giá &amp; phần mềm hiện tại</strong>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Kênh báo giá chính (trắc nghiệm)</span>
              <QuickChoiceChips
                value={currentQuoteChannel}
                onChange={setCurrentQuoteChannel}
                options={[
                  { value: 'Zalo + Nhớ đầu', label: 'Zalo + Nhớ đầu' },
                  { value: 'Zalo + Sổ tay', label: 'Zalo + Sổ tay' },
                  { value: 'Zalo + Excel/Sheets', label: 'Zalo + Excel' },
                  { value: 'Gọi điện trực tiếp', label: 'Gọi điện' },
                  { value: 'Khác', label: 'Khác' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Phần mềm đang dùng</span>
              <QuickChoiceChips
                value={currentSoftwareCategory}
                onChange={setCurrentSoftwareCategory}
                options={[
                  { value: 'Chưa dùng phần mềm', label: 'Chưa dùng PM' },
                  { value: 'Excel / Google Sheets', label: 'Excel / Sheets' },
                  { value: 'Sổ Bán Hàng / KiotViet / Sapo', label: 'Sổ Bán Hàng / POS' },
                  { value: 'Khác', label: 'Khác' },
                ]}
              />
            </div>
            <StepFreeTextBox
              label="Ghi chú quy trình gửi báo giá"
              placeholder="Ví dụ: Chụp từng lô cây gửi nhóm Zalo nhà thầu..."
              value={stepNotes.b3}
              onChange={(v) => setStepNotes((prev) => ({ ...prev, b3: v }))}
              forceOpen={currentQuoteChannel === 'Khác' || currentSoftwareCategory === 'Khác'}
            />
          </>
        )}
        {step === 4 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 4: Định lượng nhanh (1 chạm hoặc tự nhập)</strong>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Số lượt hỏi giá 7 ngày qua</span>
              <QuickChoiceChips
                value={quotesLast7d}
                onChange={setQuotesLast7d}
                options={[
                  { value: '1–5', label: '1–5 lượt' },
                  { value: '6–15', label: '6–15 lượt' },
                  { value: '16–30', label: '16–30 lượt' },
                  { value: '30+', label: '30+ lượt' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Số giống/SKU trung bình mỗi đơn</span>
              <QuickChoiceChips
                value={typicalSkusPerQuote}
                onChange={setTypicalSkusPerQuote}
                options={[
                  { value: '1–5', label: '1–5 SKU' },
                  { value: '6–15', label: '6–15 SKU' },
                  { value: '16–30', label: '16–30 SKU' },
                  { value: '30+', label: '30+ SKU' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Thời gian báo giá (khách ước tính)</span>
              <QuickChoiceChips
                value={reportedQuoteDurationMin}
                onChange={setReportedQuoteDurationMin}
                options={[
                  { value: '<5p', label: '< 5 phút' },
                  { value: '5–15p', label: '5–15 phút' },
                  { value: '15–30p', label: '15–30 phút' },
                  { value: '>30p', label: '> 30 phút' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Thời gian quan sát trực tiếp</span>
              <QuickChoiceChips
                value={observedQuoteDurationMin}
                onChange={setObservedQuoteDurationMin}
                options={[
                  { value: 'NOT_OBSERVED', label: 'Không quan sát' },
                  { value: '<5p', label: '< 5p' },
                  { value: '5–15p', label: '5–15p' },
                  { value: '>15p', label: '> 15p' },
                ]}
              />
            </div>
          </>
        )}
        {step === 5 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 5: Nỗi đau hàng đầu &amp; Sai sót thực tế</strong>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Báo giá chậm có thuộc Top-3 nỗi đau lớn nhất không?</span>
              <QuickChoiceChips
                value={topThreePain ? 'YES' : 'NO'}
                onChange={(v) => setTopThreePain(v === 'YES')}
                options={[
                  { value: 'YES', label: 'CÓ — Thuộc Top 3 nỗi đau' },
                  { value: 'NO', label: 'KHÔNG — Vấn đề nhỏ' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Tần suất nhầm giá / nhầm quy cách chậu-tán</span>
              <QuickChoiceChips
                value={priceErrorExperience}
                onChange={(v) => {
                  setPriceErrorExperience(v);
                  setQuantitySpecError(v);
                }}
                options={[
                  { value: 'Thường xuyên', label: 'Thường xuyên' },
                  { value: 'Thỉnh thoảng', label: 'Thỉnh thoảng (mùa cao điểm)' },
                  { value: 'Hiếm khi', label: 'Hiếm khi' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Tác động thương mại lớn nhất</span>
              <QuickChoiceChips
                value={commercialImpact}
                onChange={setCommercialImpact}
                options={[
                  { value: 'Mất khách sỉ / báo chậm', label: 'Mất khách do báo chậm' },
                  { value: 'Bù lỗ chênh giá / cước xe', label: 'Bù lỗ chênh giá/cước' },
                  { value: 'Tốn công đổi trả / chụp lại', label: 'Tốn công chụp lại' },
                  { value: 'Ít ảnh hưởng', label: 'Ít ảnh hưởng' },
                ]}
              />
            </div>
            <StepFreeTextBox
              label="Ghi chú câu chuyện đau nhất"
              placeholder="Ví dụ: Khách hỏi 15 loại cây công trình, báo trễ 2 tiếng bị chốt chỗ khác..."
              value={stepNotes.b5}
              onChange={(v) => setStepNotes((prev) => ({ ...prev, b5: v }))}
            />
          </>
        )}
        {step === 6 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 6: Offer (A1 / B / C), WTP &amp; Lý do từ chối</strong>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Giả thuyết Offer kiểm chứng</span>
              <QuickChoiceChips
                value={offerTested}
                onChange={(v) => setOfferTested(v as typeof offerTested)}
                options={[
                  { value: 'A1', label: 'A1 — 1,5tr Setup+1th' },
                  { value: 'B', label: 'B — 299k/tháng' },
                  { value: 'C', label: 'C — 499k/tháng (Nhà thầu)' },
                  { value: 'NONE', label: 'Chưa test' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Phân loại WTP (Chỉ W2/W3 được tính G1)</span>
              <QuickChoiceChips
                value={wtpCategory}
                onChange={(v) => setWtpCategory(v as typeof wtpCategory)}
                options={[
                  { value: 'W0', label: 'W0 — Không quan tâm' },
                  { value: 'W1', label: 'W1 — Khen xã giao / chưa chốt giá' },
                  { value: 'W2', label: 'W2 — Đồng ý giá cụ thể (người quyết)' },
                  { value: 'W3', label: 'W3 — Cam kết pilot bằng văn bản' },
                ]}
              />
            </div>
            <div style={LABEL_HIGH_CONTRAST}>
              <span>Lý do từ chối / rào cản chính</span>
              <QuickChoiceChips
                value={objectionCategory}
                onChange={setObjectionCategory}
                options={[
                  { value: 'NONE', label: 'Không rào cản' },
                  { value: 'Giá cao / ngại phí tháng', label: 'Ngại phí tháng' },
                  { value: 'Quen dùng Zalo miễn phí', label: 'Quen Zalo miễn phí' },
                  { value: 'Ngại nhập liệu SKU', label: 'Ngại nhập SKU' },
                  { value: 'Sợ lộ giá sỉ', label: 'Sợ lộ giá sỉ' },
                  { value: 'Khác', label: 'Khác' },
                ]}
              />
            </div>
            <StepFreeTextBox
              label="Ghi chú phản hồi giá / điều kiện chốt"
              placeholder="Ví dụ: Muốn dùng thử miễn phí 2 tuần rồi mới đóng 299k..."
              value={stepNotes.b6}
              onChange={(v) => setStepNotes((prev) => ({ ...prev, b6: v }))}
              forceOpen={objectionCategory === 'Khác'}
            />
          </>
        )}
        {step === 7 && (
          <>
            <strong style={{ fontSize: '1rem' }}>Bước 7: Ghi chú bổ sung &amp; Nộp bài</strong>
            <label style={LABEL_HIGH_CONTRAST}>
              Ghi chú bổ sung chung (tự luận — KHÔNG nhập SĐT, email, CCCD)
              <textarea
                className="md3-textarea"
                style={{ minHeight: '88px' }}
                placeholder="Ghi chú vận hành bổ sung (KHÔNG nhập số điện thoại, email, CCCD)"
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
              />
            </label>
            {composedNotes && (
              <div className="md3-card-tonal" style={{ fontSize: '0.84rem', whiteSpace: 'pre-wrap' }}>
                <strong>Tổng hợp tự luận sẽ lưu ({composedNotes.length}/2000 ký tự):</strong>
                <div style={{ marginTop: '4px' }}>{composedNotes}</div>
              </div>
            )}
            {clientPiiError && (
              <div role="alert" style={{ color: 'var(--md-sys-color-error)', fontSize: '0.86rem', fontWeight: 600 }}>
                Không thể nộp: phát hiện {clientPiiError}. Vui lòng sửa lại ghi chú.
              </div>
            )}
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
