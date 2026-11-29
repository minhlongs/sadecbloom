import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';

interface PublicQuotePayload {
  snapshot: {
    quoteCode: string;
    businessName: string;
    area: string;
    issuedAt: string;
    expiresAt: string;
    version: number;
    lines: Array<{
      productName: string;
      quantity: number;
      tradingUnit: string;
      unitPriceVnd: number;
      lineSubtotalVnd: number;
    }>;
    goodsSubtotalVnd: number;
    discountAmountVnd: number;
    shippingFeeVnd: number | null;
    grandTotalVnd: number;
    beneficiaryMode: string;
    beneficiaryLabel: string;
  };
  snapshotSha256: string;
  vietQrMode: string;
  notice: string;
  isSyntheticDemo?: boolean;
}

const DEMO_QUOTE_PAYLOAD: PublicQuotePayload = {
  snapshot: {
    quoteCode: 'SDB-DEMO-1089',
    businessName: 'Vựa Kiểng Mẫu - Sa Đéc (SYNTHETIC_NON_PAYABLE)',
    area: 'Tân Quy Đông, TP. Sa Đéc, Đồng Tháp',
    issuedAt: '2026-11-29T08:00:00+07:00',
    expiresAt: '2026-12-06T23:59:59+07:00',
    version: 1,
    lines: [
      {
        productName: 'Cúc Mâm Xôi Sa Đéc (Giỏ tre chuẩn, tán 60–70cm)',
        quantity: 100,
        tradingUnit: 'giỏ',
        unitPriceVnd: 95_000,
        lineSubtotalVnd: 9_500_000,
      },
      {
        productName: 'Hoa Giấy Ngũ Sắc ghép gốc cổ thụ (Chậu 50cm, cao 1,4m)',
        quantity: 10,
        tradingUnit: 'chậu',
        unitPriceVnd: 900_000,
        lineSubtotalVnd: 9_000_000,
      },
    ],
    goodsSubtotalVnd: 18_500_000,
    discountAmountVnd: 0,
    shippingFeeVnd: null,
    grandTotalVnd: 18_500_000,
    beneficiaryMode: 'SYNTHETIC_NON_PAYABLE',
    beneficiaryLabel: 'Mẫu minh họa không có giá trị thanh toán (SYNTHETIC_NON_PAYABLE)',
  },
  snapshotSha256: 'synthetic-demo-preview-only',
  vietQrMode: 'SYNTHETIC_NON_PAYABLE',
  notice: 'Đây là phiếu báo giá mẫu minh họa (SYNTHETIC_NON_PAYABLE). Không chuyển khoản theo mẫu này.',
  isSyntheticDemo: true,
};

function QuoteShell({
  token,
  loading,
  children,
}: {
  token: string | undefined;
  loading: boolean;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--md-sys-color-surface)',
        color: 'var(--md-sys-color-on-surface)',
      }}
    >
      <header
        style={{
          borderBottom: '1px solid var(--md-sys-color-outline-variant)',
          background: 'var(--md-sys-color-surface-container-lowest)',
          padding: '12px 16px',
        }}
      >
        <div
          style={{
            maxWidth: '680px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              textDecoration: 'none',
              color: 'var(--md-sys-color-primary)',
              fontWeight: 700,
              fontSize: '1rem',
            }}
          >
            <span>SaDecBloom</span>
            <span
              style={{
                fontSize: '0.7rem',
                padding: '2px 7px',
                borderRadius: '9999px',
                background: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
              }}
            >
              B2B
            </span>
          </Link>
          <span style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Phiếu báo giá công khai
          </span>
        </div>
      </header>

      <main
        id="main-content"
        data-ax-route={`/q/${token ?? ''}`}
        data-ax-portal="public"
        data-ax-ready={loading ? 'false' : 'true'}
        style={{ flex: 1, width: '100%', maxWidth: '680px', margin: '24px auto', padding: '0 16px' }}
      >
        {children}
      </main>

      <footer
        style={{
          borderTop: '1px solid var(--md-sys-color-outline-variant)',
          padding: '16px',
          textAlign: 'center',
          fontSize: '0.78rem',
          color: 'var(--md-sys-color-on-surface-variant)',
        }}
      >
        SaDecBloom B2B · PROTOTYPE / SYNTHETIC_ONLY — Không trung gian thanh toán
      </footer>
    </div>
  );
}

export function PublicQuotePage() {
  const { token } = useParams();
  const [data, setData] = useState<PublicQuotePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    document.title = 'Phiếu báo giá sỉ hoa kiểng | SaDecBloom';
    if (!token) {
      setError('Thiếu mã liên kết báo giá.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);

    fetch(`/api/public/q/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (cancelled) return;
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          if (res.status === 404 && token === 'demo-token') {
            setData(DEMO_QUOTE_PAYLOAD);
            document.title = `Báo giá mẫu ${DEMO_QUOTE_PAYLOAD.snapshot.quoteCode} | SaDecBloom`;
            return;
          }
          setError(String(json.error ?? `Liên kết báo giá không khả dụng (HTTP ${res.status}).`));
          return;
        }
        const payload = json as unknown as PublicQuotePayload;
        setData(payload);
        if (payload.snapshot?.quoteCode) {
          document.title = `Báo giá ${payload.snapshot.quoteCode} | SaDecBloom`;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Không thể tải báo giá. Vui lòng kiểm tra kết nối.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <QuoteShell token={token} loading={true}>
        <p style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Đang tải báo giá…</p>
      </QuoteShell>
    );
  }

  if (error || !data) {
    return (
      <QuoteShell token={token} loading={false}>
        <div
          role="alert"
          style={{
            padding: '20px',
            borderRadius: '16px',
            background: 'var(--md-sys-color-error-container)',
            color: 'var(--md-sys-color-on-error-container)',
            border: '1px solid var(--md-sys-color-error)',
          }}
        >
          <h1 style={{ fontSize: '1.25rem', margin: '0 0 8px' }}>Liên kết báo giá không khả dụng</h1>
          <p style={{ margin: '0 0 16px' }}>{error ?? 'Không tìm thấy dữ liệu báo giá.'}</p>
          <Link
            to="/bao-gia-mau"
            style={{
              minHeight: '48px',
              padding: '0 20px',
              borderRadius: '9999px',
              background: 'var(--md-sys-color-primary)',
              color: 'var(--md-sys-color-on-primary)',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              textDecoration: 'none',
            }}
          >
            Xem báo giá mẫu minh họa
          </Link>
        </div>
      </QuoteShell>
    );
  }

  const s = data.snapshot;

  return (
    <QuoteShell token={token} loading={false}>
      <article
        style={{
          background: 'var(--md-sys-color-surface-container-low)',
          border: '1px solid var(--md-sys-color-outline-variant)',
          borderRadius: '16px',
          padding: '20px',
        }}
      >
        <p style={{ fontSize: '12px', fontWeight: 700, color: 'var(--md-sys-color-primary)', margin: 0 }}>
          {data.isSyntheticDemo
            ? `SYNTHETIC_NON_PAYABLE — BÁO GIÁ MẪU MINH HỌA (v${s.version})`
            : `BÁO GIÁ SỈ HOA KIỂNG — BẢN CHỤP BẤT BIẾN (v${s.version})`}
        </p>
        <h1 style={{ fontSize: '22px', margin: '6px 0' }}>{s.businessName}</h1>
        <p style={{ fontSize: '14px', color: 'var(--md-sys-color-on-surface-variant)', margin: 0 }}>{s.area}</p>
        <p style={{ fontSize: '13px', marginTop: '8px' }}>
          Mã báo giá: <strong>{s.quoteCode}</strong> · Hiệu lực đến:{' '}
          {new Date(s.expiresAt).toLocaleDateString('vi-VN')}
        </p>

        <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid var(--md-sys-color-outline-variant)' }} />

        {s.lines.map((l, idx) => (
          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '8px 0' }}>
            <div>
              <strong>{l.productName}</strong>
              <div style={{ fontSize: '13px', color: 'var(--md-sys-color-on-surface-variant)' }}>
                <span className="tabular-nums">{l.quantity.toLocaleString('vi-VN')}</span> {l.tradingUnit} ×{' '}
                <span className="tabular-nums" data-value-vnd={l.unitPriceVnd}>
                  {l.unitPriceVnd.toLocaleString('vi-VN')} đ
                </span>
              </div>
            </div>
            <strong className="tabular-nums" data-value-vnd={l.lineSubtotalVnd}>
              {l.lineSubtotalVnd.toLocaleString('vi-VN')} đ
            </strong>
          </div>
        ))}

        <hr style={{ margin: '16px 0', border: 0, borderTop: '1px solid var(--md-sys-color-outline-variant)' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '6px' }}>
          <span>Tạm tính tiền hàng</span>
          <span className="tabular-nums" data-value-vnd={s.goodsSubtotalVnd}>
            {s.goodsSubtotalVnd.toLocaleString('vi-VN')} đ
          </span>
        </div>
        {s.discountAmountVnd > 0 && (
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '6px' }}>
            <span>Chiết khấu</span>
            <span className="tabular-nums" data-value-vnd={s.discountAmountVnd}>
              -{s.discountAmountVnd.toLocaleString('vi-VN')} đ
            </span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '10px' }}>
          <span>Phí vận chuyển</span>
          <span className="tabular-nums" data-value-vnd={s.shippingFeeVnd ?? undefined}>
            {s.shippingFeeVnd === null ? 'Chưa xác định' : `${s.shippingFeeVnd.toLocaleString('vi-VN')} đ`}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '20px', fontWeight: 700 }}>
          <span>TỔNG CỘNG</span>
          <span className="tabular-nums" data-value-vnd={s.grandTotalVnd}>
            {s.grandTotalVnd.toLocaleString('vi-VN')} đ
          </span>
        </div>

        <div
          style={{
            marginTop: '16px',
            padding: '12px',
            borderRadius: '12px',
            background: 'var(--sb-biz-warning-container)',
            border: '1px solid var(--sb-biz-warning)',
            color: 'var(--md-sys-color-on-surface)',
            fontSize: '13px',
          }}
        >
          <strong>VietQR ({data.vietQrMode}):</strong> {s.beneficiaryLabel}
          <div style={{ marginTop: '4px' }}>{data.notice}</div>
        </div>

        <div style={{ marginTop: '16px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          {data.isSyntheticDemo ? (
            <Link
              to="/bao-gia-mau"
              style={{
                minHeight: '48px',
                padding: '0 20px',
                borderRadius: '9999px',
                background: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                textDecoration: 'none',
              }}
            >
              Xem trang báo giá mẫu tương tác
            </Link>
          ) : (
            <a
              href={`/api/public/q/${encodeURIComponent(token ?? '')}/pdf`}
              target="_blank"
              rel="noreferrer"
              style={{
                minHeight: '48px',
                padding: '0 20px',
                borderRadius: '9999px',
                background: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                textDecoration: 'none',
              }}
            >
              Tải bản PDF
            </a>
          )}
        </div>
      </article>
    </QuoteShell>
  );
}
