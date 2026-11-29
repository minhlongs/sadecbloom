import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { calculateSyntheticQuote, DEFAULT_SYNTHETIC_QUOTE_LINES } from '@sadecbloom/shared';
import { formatVnd } from '../../design-system/primitives.js';
import { PublicLayout, trackPublicEvent } from './PublicLayout.js';

const COMPACT_DEMO_LINES = [
  {
    plantName: 'Cúc mâm xôi vàng',
    spec: 'Tán 60cm · Chậu C11 · Nụ đều',
    quantity: 100,
    unit: 'cặp',
    unitPriceVnd: 110_000,
  },
  {
    plantName: 'Hoa giấy Mỹ ghép ngũ sắc',
    spec: 'Hoành 18cm · Cao 1,2m · Bầu C12',
    quantity: 25,
    unit: 'chậu',
    unitPriceVnd: 300_000,
  },
] as const;

export function SyntheticQuotePreviewCard({
  overlapped = false,
  compact = false,
}: {
  overlapped?: boolean;
  compact?: boolean;
}) {
  const [qty, setQty] = useState<number>(600);
  const [unitPrice, setUnitPrice] = useState<number>(170_000);

  const baseLine = DEFAULT_SYNTHETIC_QUOTE_LINES[0] ?? {
    plantName: 'Cúc mâm xôi vàng',
    spec: 'Tán 60cm, nụ đều (ví dụ giả lập)',
    quantity: 600,
    unit: 'cặp',
    unitPriceVnd: 170_000,
  };

  const calc = compact
    ? calculateSyntheticQuote(COMPACT_DEMO_LINES.map((line) => ({ ...line })))
    : calculateSyntheticQuote([
        {
          ...baseLine,
          quantity: qty,
          unitPriceVnd: unitPrice,
        },
      ]);

  if (compact) {
    return (
      <article
        className="st-quote-card st-quote-card-compact"
        data-testid="synthetic-quote-preview"
        aria-label="Phiếu báo giá sỉ mẫu minh họa"
      >
        <div className="st-quote-header st-quote-header-compact">
          <div>
            <div className="st-quote-meta-row">
              <span className="st-quote-chip">Mẫu minh họa • SYNTHETIC_ONLY</span>
              <span className="st-quote-code">SB-DEMO-001</span>
            </div>
            <h2 className="st-quote-title">Phiếu Báo Giá Sỉ • SaDecBloom</h2>
          </div>
          <div className="st-quote-issuer">
            <span>Vựa phát hành:</span>
            <strong>Vựa Mẫu Tân Quy Đông</strong>
          </div>
        </div>

        <div className="st-quote-table-wrap">
          <table className="st-quote-table st-quote-table-compact" aria-label="Bảng báo giá mẫu giả lập">
            <thead>
              <tr>
                <th scope="col">Chủng loại &amp; quy cách</th>
                <th scope="col" className="st-num">
                  SL
                </th>
                <th scope="col" className="st-num">
                  Thành tiền
                </th>
              </tr>
            </thead>
            <tbody>
              {calc.lines.map((line) => (
                <tr key={line.plantName}>
                  <td>
                    <div className="st-quote-item-name">{line.plantName}</div>
                    <div className="st-quote-item-spec">{line.spec}</div>
                  </td>
                  <td className="st-num">
                    {line.quantity.toLocaleString('vi-VN')} {line.unit}
                  </td>
                  <td className="st-num">
                    <strong>{formatVnd(line.lineTotalVnd)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="st-quote-footer st-quote-footer-compact">
          <span className="st-quote-verified-chip">
            <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
              check_circle
            </span>
            <span>Tách riêng cước chành xe</span>
          </span>
          <div className="st-quote-totals">
            <p className="st-quote-shipping">Tổng tiền hàng tại vựa</p>
            <p className="st-quote-grand" data-testid="quote-subtotal">
              {formatVnd(calc.subtotalVnd)}
            </p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`st-quote-card${overlapped ? '' : ' st-quote-card-flush'}`}
      data-testid="synthetic-quote-preview"
      aria-label="Phiếu báo giá sỉ mẫu minh họa"
    >
      <div className="st-quote-header">
        <div>
          <div className="st-quote-meta-row">
            <span className="st-quote-chip">Mẫu minh họa</span>
            <span className="st-quote-code">Mã mẫu: SB-DEMO-001</span>
          </div>
          <h2 className="st-quote-title">Phiếu Báo Giá Sỉ • SaDecBloom</h2>
          <p className="st-quote-sub">Không gắn mã QR ngân hàng • Dữ liệu giả lập</p>
        </div>
        <div className="st-quote-issuer">
          <span>Vựa phát hành:</span>
          <strong>Vựa Hoa Kiểng Mẫu Sa Đéc</strong>
        </div>
      </div>

      <div className="st-quote-inputs">
        <label className="st-field">
          <span className="st-label">Số lượng ({baseLine.unit})</span>
          <input
            className="st-input st-tabular"
            type="number"
            min={1}
            max={100000}
            value={qty}
            onChange={(e) => setQty(Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label className="st-field">
          <span className="st-label">Đơn giá giả lập (VNĐ/{baseLine.unit})</span>
          <input
            className="st-input st-tabular"
            type="number"
            min={1000}
            step={5000}
            value={unitPrice}
            onChange={(e) => setUnitPrice(Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
      </div>

      <div className="st-quote-table-wrap">
        <table className="st-quote-table" aria-label="Bảng báo giá mẫu giả lập">
          <thead>
            <tr>
              <th scope="col">Chủng loại &amp; quy cách</th>
              <th scope="col" className="st-num">
                SL
              </th>
              <th scope="col" className="st-num">
                Đơn giá
              </th>
              <th scope="col" className="st-num">
                Thành tiền
              </th>
            </tr>
          </thead>
          <tbody>
            {calc.lines.map((line) => (
              <tr key={line.plantName}>
                <td>
                  <div className="st-quote-item-name">{line.plantName}</div>
                  <div className="st-spec-chips" aria-label="Quy cách cây mẫu">
                    <span className="st-spec-chip">Chậu: C11</span>
                    <span className="st-spec-chip">Tán: 60cm</span>
                    <span className="st-spec-chip">Nụ: Đều (mẫu)</span>
                  </div>
                </td>
                <td className="st-num">
                  {line.quantity.toLocaleString('vi-VN')} {line.unit}
                </td>
                <td className="st-num">
                  {formatVnd(line.unitPriceVnd)}/{line.unit}
                </td>
                <td className="st-num">
                  <strong data-testid="quote-subtotal">{formatVnd(line.lineTotalVnd)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="st-quote-footer">
        <span className="st-quote-verified-chip">
          <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
            check_circle
          </span>
          <span>Chủ vựa xác nhận trước khi gửi qua Zalo</span>
        </span>

        <div className="st-quote-totals">
          <p className="st-quote-shipping">{calc.shippingNote}</p>
          <p className="st-quote-grand">Tổng tại vựa: {formatVnd(calc.subtotalVnd)}</p>
        </div>
      </div>
    </article>
  );
}

interface HomeWorkflowStep {
  step: string;
  icon: string;
  title: string;
  desc: string;
  caption: string;
}

const WORKFLOW_STEPS: readonly [
  HomeWorkflowStep,
  HomeWorkflowStep,
  HomeWorkflowStep,
  HomeWorkflowStep,
] = [
  {
    step: '01',
    icon: 'photo_camera',
    title: 'Chụp lô cây & ghi chú tại giàn',
    desc: 'Ghi nhận nhanh tên giống, ảnh thực tế lô cây tại vườn và số lượng có sẵn ngay trên điện thoại.',
    caption: 'Đầu vào thực địa tại vườn',
  },
  {
    step: '02',
    icon: 'straighten',
    title: 'Chuẩn hóa quy cách bầu & tán',
    desc: 'Điền rõ cỡ chậu/sọt, đường kính tán, chiều cao và độ đồng đều nụ theo chuẩn nghề vườn Sa Đéc.',
    caption: 'Khóa thông số chống lệch đơn',
  },
  {
    step: '03',
    icon: 'receipt_long',
    title: 'Dựng phiếu báo giá & duyệt tay',
    desc: 'Hệ thống cộng thành tiền xác định và tách riêng cước chành xe; chủ vựa kiểm duyệt 100% trước khi xuất.',
    caption: 'Không tự ý chốt giá bán',
  },
  {
    step: '04',
    icon: 'send',
    title: 'Gửi thẳng cho khách qua Zalo',
    desc: 'Chia sẻ bản báo giá rõ ràng, dễ đọc trên điện thoại ngay trong khung chat Zalo quen thuộc.',
    caption: 'Giữ nguyên thói quen Zalo',
  },
];

export function HomePage() {
  useEffect(() => {
    document.title =
      'SaDecBloom — Báo giá hoa kiểng chuyên nghiệp. Đúng quy cách. Gửi khách qua Zalo.';
    trackPublicEvent('landing_view', '/');
  }, []);

  return (
    <PublicLayout>
      {/* 1. 12-Col Botanical Technology Expressive Split Hero (Direction B+) */}
      <section className="st-hero" aria-labelledby="hero-heading">
        <div className="st-container st-hero-grid">
          <div className="st-hero-left">
            <span
              className="st-eyebrow"
              style={{
                borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
                background: 'var(--md-sys-color-primary-container, #d5f0dc)',
                color: 'var(--md-sys-color-on-primary-container, #0b2e1a)',
              }}
            >
              PROTOTYPE • KHẢO SÁT THỰC ĐỊA SA ĐÉC
            </span>

            <h1
              id="hero-heading"
              className="st-hero-title st-hero-title-home"
              style={{
                fontFamily: 'var(--sb-font-sans, inherit)',
                letterSpacing: '-0.025em',
              }}
            >
              Báo giá hoa kiểng chuyên nghiệp.
              <br />
              Đúng quy cách.
              <br />
              <span
                className="st-italic-home"
                style={{
                  fontStyle: 'normal',
                  color: 'var(--md-sys-color-primary, #1b4d32)',
                }}
              >
                Gửi khách qua Zalo.
              </span>
            </h1>

            <p className="st-hero-subtitle">
              Công cụ giúp chủ vựa Sa Đéc lập bảng báo giá sỉ rõ ràng theo từng giống, quy cách
              chậu/tán/nụ và đơn vị tính — tách bạch tiền hàng tại vựa với cước chành xe trước khi
              gửi khách qua Zalo.
            </p>

            <div className="st-hero-ctas">
              <Link
                to="/dang-ky-thu-nghiem?source=hero"
                className="st-btn-primary"
                style={{
                  borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
                  minHeight: '48px',
                }}
                onClick={() => trackPublicEvent('cta_clicked', '/dang-ky-thu-nghiem')}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  post_add
                </span>
                <span>Đăng ký thử nghiệm</span>
              </Link>
              <Link
                to="/bao-gia-mau"
                className="st-btn-outline"
                style={{
                  borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
                  minHeight: '48px',
                }}
                onClick={() => trackPublicEvent('sample_quote_viewed', '/bao-gia-mau')}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  picture_as_pdf
                </span>
                <span>Xem báo giá mẫu (PDF)</span>
              </Link>
            </div>

            <div className="st-hero-trust-line">
              <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                verified
              </span>
              <span>
                Không phải sàn giao dịch • Không thu hộ thanh toán • Chủ vựa duyệt 100% trước khi
                gửi.
              </span>
            </div>
          </div>

          <div className="st-hero-right">
            <div
              className="st-photo-frame"
              style={{ borderRadius: 'var(--md-sys-shape-corner-extra-large, 28px)' }}
            >
              <img
                src="/images/stitch/sadec-nursery-landscape.jpg"
                alt="Không gian giàn hoa kiểng Tân Quy Đông, Sa Đéc"
                className="st-photo-img st-photo-img-home"
                fetchPriority="high"
                decoding="async"
              />
              <div className="st-photo-overlay" aria-hidden="true" />
              <span
                className="st-photo-tag-light-left"
                style={{ borderRadius: 'var(--md-sys-shape-corner-full, 9999px)' }}
              >
                Trực quan tại giàn Tân Quy Đông
              </span>
            </div>

            <SyntheticQuotePreviewCard overlapped compact />
          </div>
        </div>
      </section>

      {/* 2. Two-Column Pathway Cards: Chủ vựa vs Nhà thầu */}
      <section className="st-band-compare" aria-labelledby="pathways-heading">
        <div className="st-container">
          <div className="st-section-head st-section-head-center">
            <p className="st-section-kicker">HAI HƯỚNG TIẾP CẬN</p>
            <h2 id="pathways-heading" className="st-section-title">
              Thiết kế riêng cho từng mắt xích trong chuỗi hoa kiểng Sa Đéc
            </h2>
            <p className="st-section-desc">
              Mỗi vai trò có nhịp làm việc khác nhau nhưng cùng cần một chuẩn thông số rõ ràng từ
              gốc để giảm sai sót khi chốt đơn.
            </p>
          </div>

          <div className="st-compare-grid">
            <article className="st-pathway-card">
              <div className="st-pathway-head">
                <span className="st-compare-badge st-compare-badge-new" style={{ marginBottom: 0 }}>
                  Dành cho Chủ vựa hoa kiểng
                </span>
                <span className="st-feature-icon" aria-hidden="true">
                  <span className="material-symbols-outlined">agriculture</span>
                </span>
              </div>
              <h3 className="st-compare-title">
                Lập báo giá sỉ nhiều giống trong một bảng rõ ràng
              </h3>
              <ul className="st-compare-list">
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Gom tên giống, cỡ chậu, đường kính tán và đơn vị tính vào cùng một mẫu thống
                    nhất.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Tách bạch tiền hàng tại vựa với ghi chú cước chành xe, bốc xếp và thời hạn giá.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>Chủ vựa giữ toàn quyền duyệt giá và gửi trực tiếp cho khách qua Zalo.</span>
                </li>
              </ul>
              <div className="st-pathway-footer">
                <Link to="/chu-vua" className="st-link-secondary">
                  <span>Xem giải pháp cho Chủ vựa</span>
                  <span className="material-symbols-outlined" aria-hidden="true">
                    arrow_forward
                  </span>
                </Link>
              </div>
            </article>

            <article className="st-pathway-card">
              <div className="st-pathway-head">
                <span className="st-compare-badge st-compare-badge-new" style={{ marginBottom: 0 }}>
                  Dành cho Nhà thầu cảnh quan
                </span>
                <span className="st-feature-icon" aria-hidden="true">
                  <span className="material-symbols-outlined">apartment</span>
                </span>
              </div>
              <h3 className="st-compare-title">Đối chiếu quy cách cây công trình dễ hơn</h3>
              <ul className="st-compare-list">
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Chuẩn hóa quy cách tán, chiều cao, cỡ bầu từ các báo giá nhà thầu tự thu thập.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Giảm sai lệch khi đối chiếu đơn giá và trình duyệt dự toán nội bộ cho công
                    trình.
                  </span>
                </li>
                <li className="st-compare-item st-compare-item-new">
                  <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                    check_circle
                  </span>
                  <span>
                    Không phải sàn giao dịch, không kết nối nhà cung cấp tự động ngoài danh sách của
                    nhà thầu.
                  </span>
                </li>
              </ul>
              <div className="st-pathway-footer">
                <Link to="/nha-thau" className="st-link-secondary">
                  <span>Xem khảo sát cho Nhà thầu</span>
                  <span className="material-symbols-outlined" aria-hidden="true">
                    arrow_forward
                  </span>
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 3. 4-Step Zalo Workflow Strip */}
      <section className="st-band-features" aria-labelledby="workflow-heading">
        <div className="st-container">
          <div className="st-section-head-split">
            <div>
              <p className="st-section-kicker">QUY TRÌNH 4 BƯỚC</p>
              <h2 id="workflow-heading" className="st-section-title" style={{ marginBottom: 0 }}>
                Từ sổ tay tại vựa đến bảng báo giá gửi Zalo
              </h2>
            </div>
            <p className="st-section-desc">
              Giảm nhầm lẫn giữa cặp/chậu/bầu, cỡ tán và cước chành xe mà không làm thay đổi cách
              chủ vựa giao dịch hằng ngày.
            </p>
          </div>

          <div className="st-steps-4">
            {WORKFLOW_STEPS.map((item) => (
              <article key={item.step} className="st-step-card st-step-card-editorial">
                <div className="st-step-card-top">
                  <span className="st-step-num-plain">{item.step}</span>
                  <span className="st-step-icon-muted" aria-hidden="true">
                    <span className="material-symbols-outlined">{item.icon}</span>
                  </span>
                </div>
                <h3 className="st-feature-title">{item.title}</h3>
                <p className="st-feature-desc" style={{ flex: 1 }}>
                  {item.desc}
                </p>
                <div className="st-step-footer">{item.caption}</div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Final Conversion Banner (Stacked Vertical Editorial Layout) */}
      <section className="st-band-cta" aria-labelledby="pilot-cta-heading">
        <div className="st-container">
          <div className="st-cta-card st-cta-card-vertical">
            <span className="st-cta-eyebrow">
              Chương trình khảo sát &amp; thử nghiệm (Không thu phí • SYNTHETIC_ONLY)
            </span>
            <h2 id="pilot-cta-heading" className="st-cta-title">
              Quan tâm đến chương trình thử nghiệm tại Sa Đéc?
            </h2>
            <p className="st-cta-desc">
              Để lại thông tin quan tâm (chế độ giả lập cục bộ) để đội ngũ SaDecBloom ghi nhận nhu
              cầu thực tế. Không cam kết ngày phát hành thương mại và không tạo khan hiếm giả.
            </p>
            <div className="st-cta-actions">
              <Link
                to="/dang-ky-thu-nghiem"
                className="st-btn-cta-light"
                onClick={() => trackPublicEvent('cta_clicked', '/dang-ky-thu-nghiem')}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  post_add
                </span>
                <span>Đăng ký thử nghiệm</span>
              </Link>
              <Link to="/bao-gia-mau" className="st-btn-cta-ghost">
                <span>Xem báo giá mẫu</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
