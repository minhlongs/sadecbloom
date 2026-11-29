import { useEffect, useState, useCallback } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { MdButtonGroup, MdDialog, MdLinearProgress } from '../design-system/primitives.js';

interface SellerUser {
  id: string;
  tenantId: string;
  displayName: string;
  role: 'SELLER_OWNER' | 'SELLER_OPERATOR' | 'SELLER_VIEWER';
}

interface SellerTenant {
  id: string;
  business_name: string;
  area: string;
  plan_tier: string;
  monthly_ai_quota: number;
}

interface CatalogProduct {
  id: string;
  sku: string;
  local_name: string;
  trade_name?: string | null;
  trading_unit: string;
  confirmed_unit_price_vnd: number | null;
  availability_status: string;
  availability_updated_at: string;
  isStalePrice?: boolean;
  isStaleAvailability?: boolean;
}

interface QuoteSummary {
  id: string;
  quote_code: string;
  buyer_label: string | null;
  status: string;
  grand_total_vnd: number | null;
  updated_at: string;
  issued_versions: number;
}

interface DraftLine {
  productName: string;
  quantity: string;
  tradingUnit: 'cap' | 'chau' | 'cay' | 'bau' | 'gio' | 'thung';
  unitPriceVnd: string;
  needsSellerInput?: boolean;
}

let sellerCsrfToken = '';

async function sellerApi<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(sellerCsrfToken ? { 'x-csrf-token': sellerCsrfToken } : {}),
        ...(init?.headers ?? {}),
      },
      ...init,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (typeof json.csrfToken === 'string') {
      sellerCsrfToken = json.csrfToken;
    } else if (json.user && typeof (json.user as Record<string, unknown>).csrfToken === 'string') {
      sellerCsrfToken = String((json.user as Record<string, unknown>).csrfToken);
    }
    if (!res.ok) {
      return { ok: false, status: res.status, error: String(json.error ?? `Lỗi HTTP ${res.status}`) };
    }
    return { ok: true, status: res.status, data: json as T };
  } catch {
    return { ok: false, status: 0, error: 'Mất kết nối mạng cục bộ. Vui lòng thử lại.' };
  }
}

const cardStyle: React.CSSProperties = {
  background: 'var(--md-sys-color-surface-container-lowest, #ffffff)',
  border: '1px solid var(--md-sys-color-outline-variant, #cfd8cc)',
  borderRadius: 'var(--md-sys-shape-corner-large, 16px)',
  padding: '16px',
  marginBottom: '16px',
};

const focusedCardStyle: React.CSSProperties = {
  ...cardStyle,
  border: '2px solid var(--md-sys-color-primary, #1b4d32)',
  boxShadow: '0 0 0 3px color-mix(in oklab, var(--md-sys-color-primary, #1b4d32) 14%, transparent)',
};

const headingStyle: React.CSSProperties = {
  fontFamily: 'var(--sb-font-editorial)',
  color: 'var(--md-sys-color-on-surface, #1a1c19)',
  letterSpacing: '-0.01em',
};

const btnPrimaryStyle: React.CSSProperties = {
  minHeight: '44px',
  padding: '0 20px',
  borderRadius: '9999px',
  border: 'none',
  background: 'var(--md-sys-color-primary, #1b4d32)',
  color: 'var(--md-sys-color-on-primary, #ffffff)',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

const btnOutlinedStyle: React.CSSProperties = {
  minHeight: '44px',
  padding: '0 16px',
  borderRadius: '9999px',
  border: '1px solid var(--md-sys-color-outline, #6f7c6f)',
  background: 'transparent',
  color: 'var(--md-sys-color-on-surface, #191d19)',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
};

const inputStyle: React.CSSProperties = {
  minHeight: '44px',
  width: '100%',
  padding: '8px 12px',
  borderRadius: 'var(--md-sys-shape-corner-small, 8px)',
  border: '1px solid var(--md-sys-color-outline, #6f7c6f)',
  background: 'var(--md-sys-color-surface, #ffffff)',
  color: 'var(--md-sys-color-on-surface, #191d19)',
  fontSize: '16px',
};

function formatVndUi(n: number | null | undefined): string {
  if (n === null || n === undefined) return 'Chưa xác định';
  return `${n.toLocaleString('vi-VN')} đ`;
}

// ============================================================================
// Seller Login Screen (Synthetic Phone OTP Dev Fixture)
// ============================================================================
function SellerLogin({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [phone, setPhone] = useState('+84909000101');
  const [otp, setOtp] = useState('123456');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleRequestOtp = async () => {
    setBusy(true);
    setError(null);
    const res = await sellerApi<{ message: string; devHint: string }>('/api/seller/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Không thể gửi mã OTP.');
      return;
    }
    setInfo(`${res.data?.message} (${res.data?.devHint})`);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await sellerApi('/api/seller/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Xác thực OTP thất bại.');
      return;
    }
    onLoggedIn();
  };

  const location = useLocation();

  return (
    <main
      data-ax-route={location.pathname}
      data-ax-portal="seller"
      data-ax-ready="true"
      style={{
        minHeight: '100vh',
        background: 'var(--md-sys-color-surface, #f9f8f4)',
        padding: '32px 16px',
      }}
    >
      <div style={{ ...cardStyle, maxWidth: '460px', margin: '0 auto' }}>
        <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary, #1b4d32)', marginBottom: '6px' }}>
          SADECBLOOM SELLER OS — CHẾ ĐỘ MÔ PHỎNG CỤC BỘ (LANE 1)
        </p>
        <h1 style={{ ...headingStyle, fontSize: '24px', marginBottom: '8px' }}>Đăng nhập Nhà vườn</h1>
        <p style={{ fontSize: '14px', opacity: 0.85, marginBottom: '16px' }}>
          Dùng tài khoản mô phỏng cục bộ (0 SMS thật, 0 dữ liệu khách hàng thật).
        </p>

        <form onSubmit={handleVerify} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <label>
            <span style={{ display: 'block', marginBottom: '4px', fontWeight: 600 }}>Số điện thoại (Fixture)</span>
            <input
              aria-label="Số điện thoại nhà vườn"
              style={inputStyle}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <button
            type="button"
            data-testid="seller-request-otp-btn"
            style={btnOutlinedStyle}
            disabled={busy}
            onClick={handleRequestOtp}
          >
            {busy ? 'Đang xử lý…' : 'Lấy mã OTP mô phỏng'}
          </button>
          {info && <div role="status" style={{ fontSize: '13px', color: 'var(--md-sys-color-primary, #1b4d32)' }}>{info}</div>}

          <label>
            <span style={{ display: 'block', marginBottom: '4px', fontWeight: 600 }}>Mã OTP (Mặc định: 123456)</span>
            <input
              aria-label="Mã OTP"
              style={inputStyle}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
            />
          </label>

          <button type="submit" data-testid="seller-login-btn" style={btnPrimaryStyle} disabled={busy}>
            {busy ? 'Đang xác thực…' : 'Đăng nhập Seller OS'}
          </button>

          {error && (
            <div role="alert" style={{ color: 'var(--md-sys-color-error)', fontSize: '14px', fontWeight: 600 }}>
              {error}
            </div>
          )}
        </form>
      </div>
    </main>
  );
}

// ============================================================================
// Seller Home
// ============================================================================
function SellerHome({ tenant }: { tenant: SellerTenant | null }) {
  const navigate = useNavigate();
  return (
    <section>
      <div style={cardStyle}>
        <p style={{ fontSize: '12px', fontWeight: 700, opacity: 0.75 }}>NHÀ VƯỜN ĐANG HOẠT ĐỘNG (SYNTHETIC)</p>
        <h1 style={{ ...headingStyle, fontSize: '24px', margin: '4px 0 8px' }}>{tenant?.business_name ?? 'Vựa Hoa Sa Đéc'}</h1>
        <p style={{ fontSize: '14px', marginBottom: '16px' }}>{tenant?.area ?? 'Sa Đéc, Đồng Tháp'}</p>
        <button
          type="button"
          data-testid="seller-create-quote-btn"
          style={{ ...btnPrimaryStyle, width: '100%', fontSize: '17px', minHeight: '52px' }}
          onClick={() => navigate('/seller/quotes/new')}
        >
          Tạo báo giá
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        <button type="button" style={btnOutlinedStyle} onClick={() => navigate('/seller/catalog')}>
          Danh mục hoa
        </button>
        <button type="button" style={btnOutlinedStyle} onClick={() => navigate('/seller/quotes')}>
          Lịch sử báo giá
        </button>
        <button type="button" style={btnOutlinedStyle} onClick={() => navigate('/seller/settings/payment')}>
          VietQR (Mô phỏng)
        </button>
        <button type="button" style={btnOutlinedStyle} onClick={() => navigate('/seller/usage')}>
          Hạn mức AI
        </button>
      </div>
    </section>
  );
}

// ============================================================================
// Private Catalog Page
// ============================================================================
function SellerCatalogPage({ mode = 'list' }: { mode?: 'list' | 'new' | 'detail' }) {
  const { id } = useParams();
  const [items, setItems] = useState<CatalogProduct[]>([]);
  const [q, setQ] = useState('');
  const [localName, setLocalName] = useState('');
  const [tradingUnit, setTradingUnit] = useState<'cap' | 'chau' | 'cay' | 'bau'>('cap');
  const [price, setPrice] = useState('170000');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedItem = mode === 'detail' && id ? items.find((item) => item.id === id) ?? null : null;

  const load = useCallback(async () => {
    const res = await sellerApi<{ items: CatalogProduct[] }>(`/api/seller/catalog?q=${encodeURIComponent(q)}`);
    if (res.ok && res.data) {
      setItems(res.data.items);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được danh mục hoa.');
    }
  }, [q]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await sellerApi('/api/seller/catalog', {
      method: 'POST',
      body: JSON.stringify({
        localName,
        tradingUnit,
        confirmedUnitPriceVnd: price ? Number.parseInt(price, 10) : null,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Không thể thêm sản phẩm.');
      return;
    }
    setLocalName('');
    setSuccess('Đã lưu sản phẩm vào danh mục riêng.');
    void load();
  };

  const sectionHeading =
    mode === 'new'
      ? 'Thêm sản phẩm mới vào danh mục riêng'
      : mode === 'detail'
        ? selectedItem
          ? `Chi tiết sản phẩm: ${selectedItem.local_name}`
          : `Chi tiết sản phẩm danh mục (#${id ?? ''})`
        : 'Danh mục hoa riêng (Private Catalog)';

  return (
    <section>
      <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '12px' }}>{sectionHeading}</h1>

      {loadError && (
        <div role="alert" style={{ ...cardStyle, borderColor: 'var(--md-sys-color-error)', color: 'var(--md-sys-color-error)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" style={btnOutlinedStyle} onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}

      {mode === 'detail' && (
        <div style={focusedCardStyle} data-testid="seller-catalog-detail-focus">
          <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary, #1b4d32)', marginBottom: '6px' }}>
            ĐANG XEM CHI TIẾT SẢN PHẨM #{id}
          </p>
          {selectedItem ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{selectedItem.local_name}</strong>
                <span
                  className="tabular-nums"
                  data-value-vnd={selectedItem.confirmed_unit_price_vnd !== null ? String(selectedItem.confirmed_unit_price_vnd) : undefined}
                >
                  {formatVndUi(selectedItem.confirmed_unit_price_vnd)} / {selectedItem.trading_unit}
                </span>
              </div>
              <div style={{ fontSize: '13px', opacity: 0.85, marginTop: '6px' }}>
                SKU: {selectedItem.sku} · Trạng thái: {selectedItem.availability_status}
              </div>
            </>
          ) : (
            <p style={{ fontSize: '14px', opacity: 0.85 }}>
              Mã sản phẩm <strong>{id}</strong> — chọn hoặc cập nhật thông tin từ danh sách bên dưới.
            </p>
          )}
        </div>
      )}

      <div style={mode === 'new' ? focusedCardStyle : cardStyle} data-testid={mode === 'new' ? 'seller-catalog-new-focus' : undefined}>
        {mode === 'new' && (
          <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary, #1b4d32)', marginBottom: '10px' }}>
            TẠO MỚI GIỐNG HOA — NHẬP TÊN, ĐƠN VỊ TÍNH VÀ ĐƠN GIÁ SỈ
          </p>
        )}
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <input
            aria-label="Tên sản phẩm hoa kiểng"
            placeholder="Tên giống hoa (vd: Cúc Mâm Xôi Tán 100)"
            style={inputStyle}
            value={localName}
            onChange={(e) => setLocalName(e.target.value)}
            required
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <select
              aria-label="Đơn vị tính"
              style={inputStyle}
              value={tradingUnit}
              onChange={(e) => setTradingUnit(e.target.value as 'cap' | 'chau' | 'cay' | 'bau')}
            >
              <option value="cap">cặp</option>
              <option value="chau">chậu</option>
              <option value="cay">cây</option>
              <option value="bau">bầu</option>
            </select>
            <input
              aria-label="Đơn giá VNĐ"
              type="number"
              placeholder="Đơn giá (VNĐ)"
              style={inputStyle}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </div>
          <button type="submit" data-testid="seller-add-catalog-btn" style={btnPrimaryStyle} disabled={busy}>
            {busy ? 'Đang lưu…' : 'Thêm vào danh mục'}
          </button>
          {success && <div role="status" style={{ color: 'var(--md-sys-color-primary, #1b4d32)', fontSize: '14px' }}>{success}</div>}
          {error && <div role="alert" style={{ color: 'var(--md-sys-color-error)', fontSize: '14px' }}>{error}</div>}
        </form>
      </div>

      <input
        aria-label="Tìm kiếm danh mục"
        placeholder="Tìm theo tên hoặc SKU..."
        style={{ ...inputStyle, marginBottom: '12px' }}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {items.map((item) => (
        <div key={item.id} style={mode === 'detail' && item.id === id ? focusedCardStyle : cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>{item.local_name}</strong>
            <span
              className="tabular-nums"
              data-value-vnd={item.confirmed_unit_price_vnd !== null ? String(item.confirmed_unit_price_vnd) : undefined}
            >
              {formatVndUi(item.confirmed_unit_price_vnd)} / {item.trading_unit}
            </span>
          </div>
          <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '4px' }}>
            SKU: {item.sku} · Cập nhật lần cuối: {new Date(item.availability_updated_at).toLocaleDateString('vi-VN')}
          </div>
          {(item.isStalePrice || item.isStaleAvailability) && (
            <div role="status" style={{ marginTop: '6px', fontSize: '12px', color: 'var(--sb-biz-warning-on-container)', fontWeight: 600 }}>
              Cảnh báo giá/tồn kho cũ (&gt; 7 ngày) — cần chủ vựa xác nhận lại trước khi báo giá.
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

// ============================================================================
// New Quote Builder (Synthetic Voice/Photo + Manual Fallback + Server Pricing)
// ============================================================================
function SellerNewQuotePage() {
  const navigate = useNavigate();
  const [buyerLabel, setBuyerLabel] = useState('Vựa Cảnh Quan Q7 (Synthetic)');
  const [transcript, setTranscript] = useState('600 cặp cúc mâm xôi giá 170k');
  const [lines, setLines] = useState<DraftLine[]>([
    { productName: 'Cúc Mâm Xôi', quantity: '600', tradingUnit: 'cap', unitPriceVnd: '170000' },
  ]);
  const [shippingMode, setShippingMode] = useState<'UNSPECIFIED' | 'EXPLICIT_ZERO' | 'CONFIRMED_FEE'>('UNSPECIFIED');
  const [shippingFee, setShippingFee] = useState('0');
  const [busyExtract, setBusyExtract] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [extractNote, setExtractNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSyntheticExtract = async () => {
    setBusyExtract(true);
    setError(null);
    setExtractNote(null);
    const res = await sellerApi<{
      ok: boolean;
      lines: Array<{
        productName: string;
        quantity: number | null;
        tradingUnit: 'cap' | 'chau' | 'cay' | 'bau' | 'gio' | 'thung' | null;
        unitPriceVnd: number | null;
        needsSellerInput: boolean;
      }>;
      warnings: string[];
      note: string;
    }>('/api/seller/extract', {
      method: 'POST',
      body: JSON.stringify({
        inputKind: 'VOICE_SYNTHETIC',
        transcriptText: transcript,
      }),
    });
    setBusyExtract(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Trích xuất thất bại. Vui lòng nhập thủ công bên dưới.');
      return;
    }
    if (res.data.lines.length > 0) {
      setLines(
        res.data.lines.map((l) => ({
          productName: l.productName,
          quantity: l.quantity !== null ? String(l.quantity) : '',
          tradingUnit: l.tradingUnit ?? 'cap',
          unitPriceVnd: l.unitPriceVnd !== null ? String(l.unitPriceVnd) : '',
          needsSellerInput: l.needsSellerInput,
        }))
      );
    }
    setExtractNote(res.data.warnings.length > 0 ? res.data.warnings.join(' ') : res.data.note);
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusySave(true);
    setError(null);
    const res = await sellerApi<{ id: string }>('/api/seller/quotes', {
      method: 'POST',
      body: JSON.stringify({
        buyerLabel,
        sourceMode: 'SYNTHETIC_VOICE',
        shippingMode,
        shippingFeeVnd: shippingMode === 'CONFIRMED_FEE' ? Number.parseInt(shippingFee || '0', 10) : null,
        lines: lines.map((l) => ({
          productName: l.productName,
          quantity: l.quantity ? Number.parseInt(l.quantity, 10) : null,
          tradingUnit: l.tradingUnit,
          unitPriceVnd: l.unitPriceVnd ? Number.parseInt(l.unitPriceVnd, 10) : null,
          sellerConfirmed: true,
        })),
      }),
    });
    setBusySave(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Không thể tạo bản nháp báo giá.');
      return;
    }
    navigate(`/seller/quotes/${res.data.id}`);
  };

  return (
    <section>
      <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '12px' }}>Tạo báo giá mới</h1>

      <div style={cardStyle}>
        <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary, #1b4d32)' }}>
          TRÍCH XUẤT GIỌNG NÓI / ẢNH MÔ PHỎNG (SYNTHETIC_LOCAL_ADAPTER — 0 GỌI API TRẢ PHÍ)
        </p>
        <textarea
          aria-label="Lời thoại mô phỏng"
          rows={2}
          style={{ ...inputStyle, marginTop: '8px', marginBottom: '8px' }}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />
        <button
          type="button"
          data-testid="seller-extract-btn"
          style={btnOutlinedStyle}
          disabled={busyExtract}
          onClick={handleSyntheticExtract}
        >
          {busyExtract ? 'Đang trích xuất…' : 'Trích xuất nháp (Mô phỏng)'}
        </button>
        {extractNote && <div role="status" style={{ marginTop: '8px', fontSize: '13px' }}>{extractNote}</div>}
      </div>

      <form onSubmit={handleCreateDraft} style={cardStyle}>
        <label style={{ display: 'block', marginBottom: '12px' }}>
          <span style={{ display: 'block', fontWeight: 600, marginBottom: '4px' }}>Khách mua sỉ</span>
          <input
            aria-label="Tên khách mua sỉ"
            style={inputStyle}
            value={buyerLabel}
            onChange={(e) => setBuyerLabel(e.target.value)}
          />
        </label>

        {lines.map((line, idx) => (
          <div
            key={idx}
            style={{
              padding: '12px',
              borderRadius: '12px',
              marginBottom: '12px',
              background: line.needsSellerInput ? 'var(--sb-biz-warning-container)' : 'var(--md-sys-color-surface, #fff)',
              border: line.needsSellerInput ? '2px solid var(--sb-biz-warning-on-container)' : '1px solid var(--md-sys-color-outline-variant, #cfd8cc)',
            }}
          >
            {line.needsSellerInput && (
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--sb-biz-warning-on-container)', marginBottom: '6px' }}>
                NEEDS_SELLER_INPUT — Vui lòng xác nhận đầy đủ số lượng, đơn vị và đơn giá
              </div>
            )}
            <input
              aria-label={`Tên sản phẩm dòng ${idx + 1}`}
              style={{ ...inputStyle, marginBottom: '8px' }}
              value={line.productName}
              onChange={(e) => {
                const next = [...lines];
                next[idx] = { ...line, productName: e.target.value };
                setLines(next);
              }}
              required
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.3fr', gap: '8px' }}>
              <input
                aria-label={`Số lượng dòng ${idx + 1}`}
                type="number"
                placeholder="Số lượng"
                style={inputStyle}
                value={line.quantity}
                onChange={(e) => {
                  const next = [...lines];
                  next[idx] = { ...line, quantity: e.target.value, needsSellerInput: false };
                  setLines(next);
                }}
              />
              <select
                aria-label={`Đơn vị dòng ${idx + 1}`}
                style={inputStyle}
                value={line.tradingUnit}
                onChange={(e) => {
                  const next = [...lines];
                  next[idx] = { ...line, tradingUnit: e.target.value as DraftLine['tradingUnit'] };
                  setLines(next);
                }}
              >
                <option value="cap">cặp</option>
                <option value="chau">chậu</option>
                <option value="cay">cây</option>
                <option value="bau">bầu</option>
                <option value="gio">giỏ</option>
                <option value="thung">thùng</option>
              </select>
              <input
                aria-label={`Đơn giá VNĐ dòng ${idx + 1}`}
                type="number"
                placeholder="Đơn giá (VNĐ)"
                style={inputStyle}
                value={line.unitPriceVnd}
                onChange={(e) => {
                  const next = [...lines];
                  next[idx] = { ...line, unitPriceVnd: e.target.value, needsSellerInput: false };
                  setLines(next);
                }}
              />
            </div>
          </div>
        ))}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
          <select
            aria-label="Chế độ phí vận chuyển"
            style={inputStyle}
            value={shippingMode}
            onChange={(e) => setShippingMode(e.target.value as 'UNSPECIFIED' | 'EXPLICIT_ZERO' | 'CONFIRMED_FEE')}
          >
            <option value="UNSPECIFIED">Phí vận chuyển: Chưa xác định</option>
            <option value="EXPLICIT_ZERO">Miễn phí vận chuyển (0đ)</option>
            <option value="CONFIRMED_FEE">Phí vận chuyển xác nhận</option>
          </select>
          {shippingMode === 'CONFIRMED_FEE' && (
            <input
              aria-label="Số tiền vận chuyển VNĐ"
              type="number"
              style={inputStyle}
              value={shippingFee}
              onChange={(e) => setShippingFee(e.target.value)}
            />
          )}
        </div>

        <button type="submit" data-testid="seller-save-draft-btn" style={{ ...btnPrimaryStyle, width: '100%' }} disabled={busySave}>
          {busySave ? 'Đang tính toán trên máy chủ…' : 'Lưu bản nháp & Kiểm tra tổng tiền'}
        </button>

        {error && (
          <div role="alert" style={{ marginTop: '10px', color: 'var(--md-sys-color-error)', fontSize: '14px', fontWeight: 600 }}>
            {error}
          </div>
        )}
      </form>
    </section>
  );
}

// ============================================================================
// Quote Detail, Explicit Approval, Immutable Link, PDF & Manual Zalo Share
// ============================================================================
function SellerQuoteDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<{
    quote: Record<string, unknown>;
    lines: Array<Record<string, unknown>>;
    snapshots: Array<Record<string, unknown>>;
  } | null>(null);
  const [issuedInfo, setIssuedInfo] = useState<{ shareUrl: string; pdfUrl: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyFallbackUrl, setCopyFallbackUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);

  const load = useCallback(async () => {
    if (!id) {
      setLoadError('Thiếu mã báo giá. Vui lòng quay lại danh sách báo giá.');
      return;
    }
    setLoadError(null);
    const res = await sellerApi<{
      quote: Record<string, unknown>;
      lines: Array<Record<string, unknown>>;
      snapshots: Array<Record<string, unknown>>;
    }>(`/api/seller/quotes/${id}`);
    if (res.ok && res.data) {
      setData(res.data);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được chi tiết báo giá.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleApprove = async () => {
    if (!id || !data) return;
    setBusy(true);
    setError(null);
    const res = await sellerApi<{ shareUrl: string; pdfUrl: string }>(`/api/seller/quotes/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        expectedRevision: data.quote.revision,
        idempotencyKey: `approve_${id}_r${String(data.quote.revision)}`,
      }),
    });
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Không thể duyệt báo giá.');
      return;
    }
    setIssuedInfo(res.data);
    setStatusMsg('Đã duyệt & phát hành bản báo giá bất biến!');
    void load();
  };

  const handleCopyZalo = async () => {
    if (!id || !issuedInfo) return;
    setCopyBusy(true);
    setError(null);
    setCopyFallbackUrl(null);
    setStatusMsg(null);
    const fullUrl = `${window.location.origin}${issuedInfo.shareUrl}`;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(fullUrl);
      await sellerApi(`/api/seller/quotes/${id}/activity`, {
        method: 'POST',
        body: JSON.stringify({ eventType: 'LINK_COPIED' }),
      });
      setStatusMsg('Đã sao chép liên kết báo giá để dán thủ công vào Zalo.');
    } catch {
      setError('Không thể tự động sao chép vào bộ nhớ tạm. Vui lòng sao chép thủ công đường dẫn bên dưới.');
      setCopyFallbackUrl(fullUrl);
    } finally {
      setCopyBusy(false);
    }
  };

  if (loadError) {
    return (
      <section style={cardStyle}>
        <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '12px' }}>Chi tiết báo giá</h1>
        <div role="alert" style={{ color: 'var(--md-sys-color-error)', fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>
          {loadError}
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" style={btnPrimaryStyle} onClick={() => void load()}>
            Thử lại
          </button>
          <button type="button" style={btnOutlinedStyle} onClick={() => navigate('/seller/quotes')}>
            Quay lại lịch sử báo giá
          </button>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section style={cardStyle}>
        <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '8px' }}>Chi tiết báo giá</h1>
        <p>Đang tải báo giá…</p>
      </section>
    );
  }

  const grandTotalVnd = typeof data.quote.grand_total_vnd === 'number' ? data.quote.grand_total_vnd : null;

  return (
    <section>
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ ...headingStyle, fontSize: '22px' }}>{String(data.quote.quote_code)}</h1>
          <span style={{ fontSize: '12px', fontWeight: 700 }}>{String(data.quote.status)}</span>
        </div>
        <p style={{ fontSize: '14px', margin: '6px 0' }}>
          Khách hàng: {String(data.quote.buyer_label ?? 'Khách sỉ')}
        </p>

        {data.lines.map((l) => {
          const unitPriceVnd = typeof l.unit_price_vnd === 'number' ? l.unit_price_vnd : null;
          const lineSubtotalVnd = typeof l.line_subtotal_vnd === 'number' ? l.line_subtotal_vnd : null;
          return (
            <div key={String(l.id)} style={{ padding: '8px 0', borderBottom: '1px solid var(--md-sys-color-outline-variant)' }}>
              <strong>{String(l.product_name)}</strong>
              <div className="tabular-nums" style={{ fontSize: '14px' }}>
                {String(l.quantity ?? '?')} {String(l.trading_unit ?? '?')} ×{' '}
                <span data-value-vnd={unitPriceVnd !== null ? String(unitPriceVnd) : undefined}>
                  {formatVndUi(unitPriceVnd)}
                </span>{' '}
                ={' '}
                <strong data-value-vnd={lineSubtotalVnd !== null ? String(lineSubtotalVnd) : undefined}>
                  {formatVndUi(lineSubtotalVnd)}
                </strong>
              </div>
            </div>
          );
        })}

        <div
          className="tabular-nums"
          data-value-vnd={grandTotalVnd !== null ? String(grandTotalVnd) : undefined}
          style={{ marginTop: '12px', fontSize: '18px', fontWeight: 700 }}
        >
          Tổng cộng: {formatVndUi(grandTotalVnd)}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '16px' }}>
          {data.quote.status !== 'ISSUED' && data.quote.status !== 'REVOKED' && (
            <>
              <button
                type="button"
                data-testid="seller-approve-quote-btn"
                style={btnPrimaryStyle}
                disabled={busy}
                onClick={handleApprove}
              >
                {busy ? 'Đang phát hành…' : 'Chủ vựa Duyệt & Phát hành'}
              </button>
              <button
                type="button"
                data-testid="seller-review-approve-btn"
                style={btnOutlinedStyle}
                disabled={busy}
                onClick={() => setConfirmDialogOpen(true)}
              >
                Kiểm tra trước khi khóa
              </button>
            </>
          )}
          {issuedInfo && (
            <>
              <button
                type="button"
                data-testid="seller-copy-zalo-btn"
                style={btnPrimaryStyle}
                disabled={copyBusy}
                onClick={() => void handleCopyZalo()}
              >
                {copyBusy ? 'Đang sao chép…' : 'Sao chép link gửi Zalo'}
              </button>
              <a href={issuedInfo.shareUrl} style={btnOutlinedStyle}>
                Mở trang báo giá
              </a>
              <a href={issuedInfo.pdfUrl} target="_blank" rel="noreferrer" style={btnOutlinedStyle}>
                Tải PDF
              </a>
            </>
          )}
        </div>

        <MdDialog
          open={confirmDialogOpen}
          title="Xác nhận khóa & phát hành báo giá"
          onClose={() => setConfirmDialogOpen(false)}
          actions={
            <>
              <button
                type="button"
                style={btnOutlinedStyle}
                onClick={() => setConfirmDialogOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="seller-confirm-approve-dialog-btn"
                style={btnPrimaryStyle}
                disabled={busy}
                onClick={() => {
                  setConfirmDialogOpen(false);
                  void handleApprove();
                }}
              >
                {busy ? 'Đang phát hành…' : 'Xác nhận khóa & Phát hành'}
              </button>
            </>
          }
        >
          <p style={{ fontSize: '14px', lineHeight: 1.6, marginBottom: '12px' }}>
            Sau khi phát hành, bản báo giá <strong>{String(data.quote.quote_code)}</strong> sẽ được khóa thành bản chụp bất biến (không thể chỉnh sửa trực tiếp) để gửi cho khách hàng{' '}
            <strong>{String(data.quote.buyer_label ?? 'Khách sỉ')}</strong>.
          </p>
          <div
            className="tabular-nums"
            style={{
              padding: '12px',
              borderRadius: 'var(--md-sys-shape-corner-medium, 12px)',
              background: 'var(--md-sys-color-surface-container, #f3f5f0)',
              fontSize: '15px',
              fontWeight: 700,
            }}
          >
            Tổng cộng: {formatVndUi(grandTotalVnd)}
          </div>
        </MdDialog>

        {statusMsg && <div role="status" style={{ marginTop: '10px', color: 'var(--md-sys-color-primary, #1f5c3a)', fontWeight: 600 }}>{statusMsg}</div>}
        {error && (
          <div role="alert" style={{ marginTop: '10px', color: 'var(--md-sys-color-error)', fontSize: '14px', fontWeight: 600 }}>
            <div>{error}</div>
            {copyFallbackUrl && (
              <input
                aria-label="Đường dẫn báo giá sao chép thủ công"
                readOnly
                value={copyFallbackUrl}
                onFocus={(e) => e.currentTarget.select()}
                style={{ ...inputStyle, marginTop: '8px', fontWeight: 400 }}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ============================================================================
// Quote History, Payment Settings, Usage & Help
// ============================================================================
function SellerQuotesListPage() {
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    const res = await sellerApi<{ quotes: QuoteSummary[] }>('/api/seller/quotes');
    if (res.ok && res.data) {
      setQuotes(res.data.quotes);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được lịch sử báo giá.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h1 style={{ ...headingStyle, fontSize: '22px' }}>Lịch sử báo giá</h1>
        <button
          type="button"
          data-testid="seller-quotes-new-btn"
          style={btnPrimaryStyle}
          onClick={() => navigate('/seller/quotes/new')}
        >
          Tạo báo giá
        </button>
      </div>
      {loadError && (
        <div role="alert" style={{ ...cardStyle, borderColor: 'var(--md-sys-color-error)', color: 'var(--md-sys-color-error)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" style={btnOutlinedStyle} onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      {quotes.map((q) => (
        <div key={q.id} style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <strong>{q.quote_code}</strong>
            <span>{q.status}</span>
          </div>
          <div style={{ fontSize: '14px', margin: '4px 0' }}>
            {q.buyer_label ?? 'Khách sỉ'} —{' '}
            <strong
              className="tabular-nums"
              data-value-vnd={q.grand_total_vnd !== null ? String(q.grand_total_vnd) : undefined}
            >
              {formatVndUi(q.grand_total_vnd)}
            </strong>
          </div>
          <button type="button" style={btnOutlinedStyle} onClick={() => navigate(`/seller/quotes/${q.id}`)}>
            Xem chi tiết
          </button>
        </div>
      ))}
    </section>
  );
}

function SellerPaymentSettingsPage({
  section = 'overview',
  tenant = null,
}: {
  section?: 'overview' | 'business' | 'payment';
  tenant?: SellerTenant | null;
}) {
  const navigate = useNavigate();
  const [beneficiary, setBeneficiary] = useState<Record<string, unknown> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await sellerApi<{ beneficiary: Record<string, unknown> }>('/api/seller/settings/payment');
    if (res.ok && res.data) {
      setBeneficiary(res.data.beneficiary);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được cấu hình thanh toán VietQR.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const heading =
    section === 'business'
      ? 'Hồ sơ Vựa hoa & Thông tin kinh doanh'
      : section === 'payment'
        ? 'Cấu hình VietQR Trực tiếp'
        : 'Cài đặt Nhà vườn & Thanh toán';

  return (
    <section>
      <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '12px' }}>{heading}</h1>

      {loadError && (
        <div role="alert" style={{ ...cardStyle, borderColor: 'var(--md-sys-color-error)', color: 'var(--md-sys-color-error)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" style={btnOutlinedStyle} onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}

      <div style={{ marginBottom: '16px' }}>
        <MdButtonGroup
          ariaLabel="Chuyển mục cài đặt nhà vườn"
          value={section}
          onChange={(next) => {
            if (next === 'business') navigate('/seller/settings/business');
            else if (next === 'payment') navigate('/seller/settings/payment');
            else navigate('/seller/settings');
          }}
          items={[
            { id: 'overview', label: 'Tổng quan' },
            { id: 'business', label: 'Hồ sơ vựa' },
            { id: 'payment', label: 'Thanh toán VietQR' },
          ]}
        />
      </div>

      {(section === 'business' || section === 'overview') && (
        <div
          style={section === 'business' ? focusedCardStyle : cardStyle}
          data-testid="seller-settings-business-card"
        >
          <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary, #1b4d32)', marginBottom: '6px' }}>
            HỒ SƠ KINH DOANH NHÀ VƯỜN
          </p>
          <div style={{ fontSize: '14px', lineHeight: 1.7 }}>
            <div>Tên vựa hoa: <strong>{tenant?.business_name ?? 'Vựa Hoa Sa Đéc'}</strong></div>
            <div>Khu vực: <strong>{tenant?.area ?? 'Sa Đéc, Đồng Tháp'}</strong></div>
            <div>Gói sử dụng: <strong>{tenant?.plan_tier ?? 'PILOT'}</strong></div>
            <div>Hạn mức AI hàng tháng: <strong>{tenant?.monthly_ai_quota ?? 100} lượt</strong></div>
          </div>
        </div>
      )}

      {(section === 'payment' || section === 'overview') && (
        <div
          style={section === 'payment' ? focusedCardStyle : cardStyle}
          data-testid="seller-settings-payment-card"
        >
          <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary, #1b4d32)', marginBottom: '6px' }}>
            THANH TOÁN VIETQR TRỰC TIẾP
          </p>
          <p style={{ fontSize: '14px', marginBottom: '12px' }}>
            Chế độ hiện tại: <strong>{String(beneficiary?.mode ?? 'SYNTHETIC_NON_PAYABLE')}</strong>. SaDecBloom không bao giờ giữ tiền hộ.
          </p>
          <div style={{ fontSize: '14px', lineHeight: 1.7 }}>
            <div>Ngân hàng: {String(beneficiary?.bank_name ?? '—')}</div>
            <div>Số tài khoản: {String(beneficiary?.account_number_masked ?? '—')}</div>
            <div>Chủ tài khoản: {String(beneficiary?.account_holder ?? '—')}</div>
          </div>
        </div>
      )}
    </section>
  );
}

function SellerUsagePage() {
  const [usage, setUsage] = useState<Record<string, unknown> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await sellerApi<{ quota: Record<string, unknown> }>('/api/seller/usage');
    if (res.ok && res.data) {
      setUsage(res.data.quota);
      setLoadError(null);
    } else {
      setLoadError(res.error ?? 'Không tải được thông tin hạn mức AI.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const usedCount = Number(usage?.used_count ?? 0);
  const quotaLimit = Number(usage?.quota_limit ?? 100);

  return (
    <section style={cardStyle}>
      <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '8px' }}>Hạn mức AI hàng tháng</h1>
      {loadError && (
        <div role="alert" style={{ color: 'var(--md-sys-color-error)', fontSize: '14px', fontWeight: 600, marginBottom: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <span>{loadError}</span>
          <button type="button" style={btnOutlinedStyle} onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      <div style={{ margin: '12px 0' }}>
        <MdLinearProgress
          value={usedCount}
          max={quotaLimit}
          label={`Đã sử dụng ${usedCount} / ${quotaLimit} lượt trích xuất AI`}
        />
      </div>
      <p style={{ fontSize: '14px' }}>
        Đã sử dụng: <strong className="tabular-nums">{String(usedCount)} / {String(quotaLimit)}</strong> lượt trích xuất mô phỏng.
      </p>
      <p style={{ fontSize: '13px', opacity: 0.8, marginTop: '6px' }}>
        Khi hết hạn mức, bạn vẫn có thể tạo báo giá thủ công miễn phí không giới hạn.
      </p>
    </section>
  );
}

function SellerHelpPage() {
  return (
    <section style={cardStyle}>
      <h1 style={{ ...headingStyle, fontSize: '22px', marginBottom: '8px' }}>Hướng dẫn nhanh (Zen Floriculture)</h1>
      <ol style={{ paddingLeft: '20px', lineHeight: 1.7 }}>
        <li>Nhấn <strong>Tạo báo giá</strong> từ màn hình chính.</li>
        <li>Dùng trích xuất mô phỏng hoặc nhập trực tiếp số lượng, đơn vị (cặp/chậu/cây/bầu) và đơn giá.</li>
        <li>Kiểm tra các ô cảnh báo màu vàng (nếu có) rồi bấm <strong>Chủ vựa Duyệt &amp; Phát hành</strong>.</li>
        <li>Sao chép đường link hoặc tải PDF để gửi thủ công qua Zalo cho khách sỉ.</li>
      </ol>
    </section>
  );
}

// ============================================================================
// Main Seller PWA Shell
// ============================================================================
export function SellerApp() {
  const location = useLocation();
  const [user, setUser] = useState<SellerUser | null>(null);
  const [tenant, setTenant] = useState<SellerTenant | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    setLoading(true);
    const res = await sellerApi<{ user: SellerUser; tenant: SellerTenant }>('/api/seller/auth/me');
    if (res.ok && res.data) {
      setUser(res.data.user);
      setTenant(res.data.tenant);
    } else {
      setUser(null);
      setTenant(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  useEffect(() => {
    const path = location.pathname;
    let title = 'SaDecBloom Seller OS';
    if (path.startsWith('/seller/catalog/new')) title = 'Thêm sản phẩm — SaDecBloom Seller';
    else if (path.startsWith('/seller/catalog/')) title = 'Chi tiết sản phẩm — SaDecBloom Seller';
    else if (path.startsWith('/seller/catalog')) title = 'Danh mục hoa — SaDecBloom Seller';
    else if (path.startsWith('/seller/quotes/new') || path.startsWith('/seller/quote/new')) title = 'Tạo báo giá — SaDecBloom Seller';
    else if (path.startsWith('/seller/quotes/')) title = 'Chi tiết báo giá — SaDecBloom Seller';
    else if (path.startsWith('/seller/quotes')) title = 'Lịch sử báo giá — SaDecBloom Seller';
    else if (path.startsWith('/seller/settings/business')) title = 'Hồ sơ Vựa hoa — SaDecBloom Seller';
    else if (path.startsWith('/seller/settings/payment')) title = 'Cấu hình VietQR — SaDecBloom Seller';
    else if (path.startsWith('/seller/settings')) title = 'Cài đặt Nhà vườn — SaDecBloom Seller';
    else if (path.startsWith('/seller/usage')) title = 'Hạn mức AI — SaDecBloom Seller';
    else if (path.startsWith('/seller/help')) title = 'Hướng dẫn nhanh — SaDecBloom Seller';
    else if (path.startsWith('/seller/home')) title = 'Trang chủ Nhà vườn — SaDecBloom Seller';
    document.title = title;
  }, [location.pathname]);

  const handleLogout = async () => {
    await sellerApi('/api/seller/auth/logout', { method: 'POST' });
    setUser(null);
    setTenant(null);
  };

  if (loading) {
    return (
      <main
        data-ax-route={location.pathname}
        data-ax-portal="seller"
        data-ax-ready="false"
        style={{
          minHeight: '100vh',
          background: 'var(--md-sys-color-surface, #f9f8f4)',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        Đang tải Seller OS…
      </main>
    );
  }

  if (!user) {
    return <SellerLogin onLoggedIn={() => void loadMe()} />;
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--md-sys-color-surface, #f9f8f4)',
        color: 'var(--md-sys-color-on-surface, #1a1c19)',
        paddingBottom: '80px',
      }}
    >
      <header
        style={{
          padding: '12px 16px',
          background: 'var(--md-sys-color-surface-container-lowest, #ffffff)',
          borderBottom: '1px solid var(--md-sys-color-outline-variant, #cfd8cc)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <strong style={{ ...headingStyle, color: 'var(--md-sys-color-primary, #1b4d32)', fontSize: '18px' }}>
            SaDecBloom Seller
          </strong>
          <div style={{ fontSize: '12px', opacity: 0.75 }}>{user.displayName}</div>
        </div>
        <button type="button" data-testid="seller-logout-btn" style={btnOutlinedStyle} onClick={handleLogout}>
          Đăng xuất
        </button>
      </header>

      <main
        data-ax-route={location.pathname}
        data-ax-portal="seller"
        data-ax-ready="true"
        style={{ maxWidth: '720px', margin: '0 auto', padding: '16px' }}
      >
        <Routes>
          <Route path="home" element={<SellerHome tenant={tenant} />} />
          <Route path="dashboard" element={<Navigate to="/seller/home" replace />} />
          <Route path="catalog" element={<SellerCatalogPage mode="list" />} />
          <Route path="catalog/new" element={<SellerCatalogPage mode="new" />} />
          <Route path="catalog/:id" element={<SellerCatalogPage mode="detail" />} />
          <Route path="quotes" element={<SellerQuotesListPage />} />
          <Route path="quotes/new" element={<SellerNewQuotePage />} />
          <Route path="quote/new" element={<Navigate to="/seller/quotes/new" replace />} />
          <Route path="quotes/:id" element={<SellerQuoteDetailPage />} />
          <Route path="settings" element={<SellerPaymentSettingsPage section="overview" tenant={tenant} />} />
          <Route path="settings/business" element={<SellerPaymentSettingsPage section="business" tenant={tenant} />} />
          <Route path="settings/payment" element={<SellerPaymentSettingsPage section="payment" tenant={tenant} />} />
          <Route path="usage" element={<SellerUsagePage />} />
          <Route path="help" element={<SellerHelpPage />} />
          <Route path="*" element={<Navigate to="/seller/home" replace />} />
        </Routes>
      </main>

      <nav
        aria-label="Điều hướng Seller PWA"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          background: 'var(--md-sys-color-surface-container-lowest, #ffffff)',
          borderTop: '1px solid var(--md-sys-color-outline-variant, #cfd8cc)',
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '4px',
          padding: '6px 8px',
        }}
      >
        {[
          { to: '/seller/home', label: 'Trang chủ' },
          { to: '/seller/quotes/new', label: 'Tạo báo giá' },
          { to: '/seller/catalog', label: 'Danh mục' },
          { to: '/seller/quotes', label: 'Báo giá' },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/seller/quotes'}
            style={({ isActive }) => ({
              minHeight: '48px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: isActive ? 700 : 600,
              fontSize: '14px',
              borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
              background: isActive ? 'var(--md-sys-color-primary-container)' : 'transparent',
              color: isActive
                ? 'var(--md-sys-color-on-primary-container, var(--md-sys-color-primary))'
                : 'var(--md-sys-color-on-surface-variant, var(--md-sys-color-on-surface))',
              textDecoration: 'none',
              transition: 'background 200ms cubic-bezier(0.38, 1.21, 0.22, 1), color 200ms ease',
            })}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
