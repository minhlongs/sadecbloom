import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { isPublicShowcaseOrigin } from './PublicLayout.js';
import '../../styles/stitch-seller.css';

const NAV_ITEMS = [
  { to: '/chu-vua', label: 'Chủ vựa' },
  { to: '/nha-thau', label: 'Nhà thầu' },
  { to: '/cach-hoat-dong', label: 'Cách hoạt động' },
  { to: '/bao-gia-mau', label: 'Báo giá mẫu' },
  { to: '/kien-thuc', label: 'Kiến thức' },
];

const HERO_BULLETS = [
  'Chuẩn hóa quy cách bầu, chậu, tán cây và chiều cao ngay trên phiếu báo giá.',
  'Gửi nhanh đường link hoặc bản in rõ ràng qua Zalo, giữ nguyên mức giá sỉ của vựa.',
  'Tách bạch giá tại vườn và vận chuyển dự kiến để hạn chế hiểu nhầm khi chốt đơn.',
];

const OLD_HABIT_ITEMS = [
  'Nhắn tin tay từng loại cây, giá sỉ và kích thước tán cây lặp đi lặp lại trên Zalo.',
  'Khách hỏi lại nhiều lần vì ảnh chụp rời rạc, thiếu quy cách chậu hoặc số lượng tối thiểu.',
  'Dễ nhầm lẫn giữa giá tại vườn và cước xe tải khi tính tổng đơn hàng lớn.',
  'Khó lưu lại lịch sử báo giá cũ để đối chiếu khi khách quay lại đặt đợt sau.',
];

const NEW_STANDARD_ITEMS = [
  'Một chạm gửi bảng giá, giảm nhắn tin lặp lại với bố cục phiếu báo giá rõ ràng.',
  'Hiển thị đầy đủ tên giống, quy cách bầu/tán, đơn giá sỉ và thành tiền thẳng hàng.',
  'Ghi rõ phần vận chuyển dự kiến tách riêng để chủ vựa và nhà thầu dễ thống nhất.',
  'Chủ vựa kiểm tra và xác nhận lại thông tin trước khi gửi cho từng khách hàng.',
];

const CORE_CAPABILITIES = [
  {
    kicker: '01 • QUẢN LÝ VỰA',
    icon: 'potted_plant',
    title: 'Danh mục giống cây chuẩn quy cách',
    description:
      'Sắp xếp các dòng hoa kiểng chủ lực của vựa kèm kích thước chậu, đường kính tán, chiều cao và khoảng giá sỉ tham khảo.',
  },
  {
    kicker: '02 • BÁO GIÁ ZALO',
    icon: 'description',
    title: 'Phiếu báo giá gọn gàng, dễ chốt đơn',
    description:
      'Xuất phiếu báo giá trình bày sạch sẽ, dễ đọc trên điện thoại để gửi trực tiếp qua Zalo cho nhà thầu cảnh quan và thương lái.',
  },
  {
    kicker: '03 • MỞ RỘNG BÁN SỈ',
    icon: 'storefront',
    title: 'Sẵn sàng tiếp nhận đơn sỉ theo mùa',
    description:
      'Chuẩn bị sẵn hồ sơ năng lực cung ứng của nhà vườn để làm việc chuyên nghiệp hơn với khách công trình và đối tác ngoại tỉnh.',
  },
];

export function StitchSellerPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const isShowcase = isPublicShowcaseOrigin();

  useEffect(() => {
    document.title = 'Giải pháp cho Chủ vựa hoa kiểng Sa Đéc | SaDecBloom';
  }, []);

  return (
    <div className="st-page">
      {/* 1. Fixed Header */}
      <header className="st-header">
        <div className="st-container st-header-inner">
          <Link to="/" className="st-brand" aria-label="SaDecBloom Trang chủ">
            <svg
              className="st-brand-logo"
              width="32"
              height="32"
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
            >
              <rect width="32" height="32" rx="8" fill="#E9F0E8" />
              <path d="M16 7C12.5 10.5 11 14 11 17.5C11 20.5 13.2 23 16 23C18.8 23 21 20.5 21 17.5C21 14 19.5 10.5 16 7Z" fill="#1B4D32" />
              <path d="M16 11V24" stroke="#F9F8F4" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span className="st-brand-name">SaDecBloom</span>
            <span className="st-brand-badge">B2B</span>
          </Link>

          <nav className="st-nav" aria-label="Điều hướng chính">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `st-nav-link${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="st-header-actions">
            <Link to="/dang-ky-thu-nghiem?type=SELLER_PILOT" className="st-btn-header">
              Đăng ký thử nghiệm
            </Link>
            {!isShowcase && (
              <Link to="/login" className="st-btn-user" aria-label="Đăng nhập nội bộ">
                <span className="material-symbols-outlined" aria-hidden="true">
                  person
                </span>
              </Link>
            )}
            <button
              type="button"
              className="st-mobile-menu-btn"
              aria-expanded={menuOpen}
              aria-controls="seller-mobile-drawer"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {menuOpen ? 'close' : 'menu'}
              </span>
              <span>{menuOpen ? 'Đóng' : 'Menu'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <nav
        id="seller-mobile-drawer"
        className={`st-mobile-drawer${menuOpen ? ' open' : ''}`}
        aria-label="Điều hướng di động"
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => `st-mobile-link${isActive ? ' active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            {item.label}
          </NavLink>
        ))}
        <Link
          to="/dang-ky-thu-nghiem?type=SELLER_PILOT"
          className="st-btn-primary"
          style={{ width: '100%', marginTop: '8px' }}
          onClick={() => setMenuOpen(false)}
        >
          Đăng ký thử nghiệm
        </Link>
        {!isShowcase && (
          <Link to="/login" className="st-mobile-link" onClick={() => setMenuOpen(false)}>
            Đăng nhập nội bộ
          </Link>
        )}
      </nav>

      <div className="st-header-spacer" aria-hidden="true" />

      {/* 2. Top Subtle Announcement Strip */}
      <div className="st-strip" role="region" aria-label="Thông tin giai đoạn thử nghiệm">
        <div className="st-container st-strip-inner">
          <div className="st-strip-left">
            <span className="st-strip-dot" aria-hidden="true" />
            <span>DÀNH CHO CHỦ VỰA &amp; NHÀ VƯỜN SA ĐÉC</span>
          </div>
          <div className="st-strip-right">
            <span>Khu vực: Tân Quy Đông • Tân Khánh Đông • An Hòa</span>
            <span className="st-strip-verified">
              <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                verified
              </span>
              <span>PROTOTYPE / SYNTHETIC_ONLY — Chưa phát hành công khai</span>
            </span>
          </div>
        </div>
      </div>

      <main
        id="main-content"
        data-ax-route="/chu-vua"
        data-ax-portal="public"
        data-ax-ready="true"
      >
        {/* 3. Hero Section (12-Column Botanical Editorial Split) */}
        <section className="st-hero">
          <div className="st-container st-hero-grid">
            {/* Left Column */}
            <div className="st-hero-left">
              <span className="st-eyebrow">BÁO GIÁ ĐIỆN TỬ CHO NHÀ VƯỜN</span>

              <h1 className="st-hero-title">
                Báo giá đẹp.
                <br />
                <span className="st-italic">Bán sỉ chuyên nghiệp.</span>
              </h1>

              <p className="st-hero-subtitle">
                Chuẩn hóa thông tin hoa kiểng và báo giá gửi khách qua Zalo rõ ràng, đúng quy cách.
                Minh bạch quy cách sọt, tán cây và giá sỉ tận vườn.
              </p>

              <ul className="st-hero-bullets">
                {HERO_BULLETS.map((bullet) => (
                  <li key={bullet} className="st-hero-bullet">
                    <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                      check_circle
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>

              <div className="st-hero-ctas">
                <Link to="/dang-ky-thu-nghiem?type=SELLER_PILOT" className="st-btn-primary">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    post_add
                  </span>
                  <span>Tạo báo giá đầu tiên</span>
                </Link>
                <Link to="/bao-gia-mau" className="st-link-secondary">
                  <span>Xem báo giá mẫu (PDF)</span>
                  <span className="material-symbols-outlined" aria-hidden="true">
                    arrow_forward
                  </span>
                </Link>
              </div>

              <div className="st-hero-proof">
                <div className="st-avatars" aria-hidden="true">
                  <span className="st-avatar">V1</span>
                  <span className="st-avatar st-avatar-alt">V2</span>
                  <span className="st-avatar">V3</span>
                </div>
                <p className="st-hero-proof-text">
                  Chương trình khảo sát &amp; thử nghiệm tại Tân Quy Đông, Sa Đéc (Dữ liệu mẫu minh
                  họa).
                </p>
              </div>
            </div>

            {/* Right Column: Nursery Photo + Overlapping Quotation Document Card */}
            <div className="st-hero-right">
              <div className="st-photo-frame">
                <img
                  src="/images/stitch/sadec-nursery-landscape.jpg"
                  alt="Không gian làng hoa kiểng Sa Đéc, Đồng Tháp"
                  className="st-photo-img"
                  fetchPriority="high"
                  decoding="async"
                />
                <div className="st-photo-overlay" aria-hidden="true" />
                <span className="st-photo-tag">Ảnh minh họa: Làng hoa Sa Đéc, Đồng Tháp</span>
              </div>

              <article
                className="st-quote-card"
                data-testid="seller-hero-quote-card"
                aria-label="Phiếu báo giá sỉ mẫu minh họa"
              >
                <div className="st-quote-header">
                  <div>
                    <div className="st-quote-meta-row">
                      <span className="st-quote-chip">Mẫu minh họa</span>
                      <span className="st-quote-code">Số: SDB-DEMO-1089</span>
                    </div>
                    <h2 className="st-quote-title">Phiếu Báo Giá Sỉ • SaDecBloom</h2>
                    <p className="st-quote-sub">
                      Kính gửi: Nhà thầu Cảnh quan (Mẫu minh họa)
                    </p>
                  </div>
                  <div className="st-quote-issuer">
                    <span>Vựa phát hành:</span>
                    <strong>Vựa Kiểng Mẫu - Sa Đéc</strong>
                  </div>
                </div>

                <div className="st-quote-table-wrap">
                  <table className="st-quote-table">
                    <thead>
                      <tr>
                        <th scope="col">Chủng loại &amp; quy cách</th>
                        <th scope="col" className="st-num">
                          SL
                        </th>
                        <th scope="col" className="st-num">
                          Đơn giá (đ)
                        </th>
                        <th scope="col" className="st-num">
                          Thành tiền (đ)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <div className="st-quote-item-name">Cúc Mâm Xôi Sa Đéc</div>
                          <div className="st-quote-item-spec">
                            Giỏ tre chuẩn, tán đều 60–70cm, nụ đồng loạt
                          </div>
                        </td>
                        <td className="st-num">100</td>
                        <td className="st-num">95.000</td>
                        <td className="st-num" data-value-vnd="9500000">9.500.000</td>
                      </tr>
                      <tr>
                        <td>
                          <div className="st-quote-item-name">
                            Hoa Giấy Ngũ Sắc ghép gốc cổ thụ
                          </div>
                          <div className="st-quote-item-spec">
                            Chậu 50cm, cao 1,4m, gốc già thuần bầu
                          </div>
                        </td>
                        <td className="st-num">10</td>
                        <td className="st-num">900.000</td>
                        <td className="st-num" data-value-vnd="9000000">9.000.000</td>
                      </tr>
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
                    <p className="st-quote-shipping">
                      Vận chuyển dự kiến: Xe tải Sa Đéc → TP.HCM (tách riêng)
                    </p>
                    <p className="st-quote-grand" data-value-vnd="18500000">Tổng cộng: 18.500.000 đ</p>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 4. Section 2 — Pain Point & Transformation */}
        <section className="st-band-compare">
          <div className="st-container">
            <div className="st-section-head">
              <p className="st-section-kicker">CHUYỂN ĐỔI QUY TRÌNH BÁO GIÁ</p>
              <h2 className="st-section-title">
                Từ tin nhắn rời rạc sang phiếu báo giá sỉ chuẩn mực
              </h2>
              <p className="st-section-desc">
                Giữ nguyên cách giao dịch quen thuộc qua Zalo, nhưng nâng chuẩn thông tin gửi đi để
                nhà thầu dễ duyệt đơn hơn.
              </p>
            </div>

            <div className="st-compare-grid">
              <article className="st-compare-card">
                <span className="st-compare-badge st-compare-badge-old">
                  Thói quen cũ • Thủ công
                </span>
                <h3 className="st-compare-title">Gõ tay từng dòng, dễ sót quy cách</h3>
                <ul className="st-compare-list">
                  {OLD_HABIT_ITEMS.map((item) => (
                    <li key={item} className="st-compare-item st-compare-item-old">
                      <span className="material-symbols-outlined" aria-hidden="true">
                        cancel
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>

              <article className="st-compare-card st-compare-card-new">
                <span className="st-compare-badge st-compare-badge-new">
                  Chuẩn hóa • Với SaDecBloom
                </span>
                <h3 className="st-compare-title">Rõ ràng ngay từ lần gửi đầu tiên</h3>
                <ul className="st-compare-list">
                  {NEW_STANDARD_ITEMS.map((item) => (
                    <li key={item} className="st-compare-item st-compare-item-new">
                      <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                        check_circle
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* 5. Section 3 — Core Capabilities */}
        <section className="st-band-features">
          <div className="st-container">
            <div className="st-section-head">
              <p className="st-section-kicker">NĂNG LỰC CỐT LÕI</p>
              <h2 className="st-section-title">Thiết kế gọn nhẹ cho nhịp làm việc tại vườn</h2>
              <p className="st-section-desc">
                Tập trung vào ba thao tác quan trọng nhất khi chủ vựa chuẩn bị bảng giá sỉ cho khách
                hàng công trình.
              </p>
            </div>

            <div className="st-features-grid">
              {CORE_CAPABILITIES.map((cap) => (
                <article key={cap.kicker} className="st-feature-card">
                  <div className="st-feature-icon-row">
                    <span className="st-feature-kicker">{cap.kicker}</span>
                    <span className="st-feature-icon" aria-hidden="true">
                      <span className="material-symbols-outlined">{cap.icon}</span>
                    </span>
                  </div>
                  <h3 className="st-feature-title">{cap.title}</h3>
                  <p className="st-feature-desc">{cap.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Section 4 — Provenance Vignette */}
        <section className="st-band-provenance">
          <div className="st-container st-provenance-grid">
            <article className="st-provenance-main">
              <p className="st-provenance-label">
                Bài toán thực tế tại làng hoa Sa Đéc (Nội dung minh họa)
              </p>
              <blockquote className="st-provenance-quote">
                “Mỗi mùa cao điểm, nhà vườn vừa chăm cây vừa trả lời hàng chục tin nhắn hỏi giá. Khi
                bảng giá ghi sẵn kích thước bầu, tán cây và tách riêng cước vận chuyển, khách công
                trình xem một lần là nắm rõ để chốt số lượng.”
              </blockquote>
              <p className="st-provenance-note">
                Ghi chú: Đây là kịch bản minh họa tổng hợp từ nhu cầu báo giá sỉ tại làng hoa, không
                phải phát biểu của một cá nhân cụ thể.
              </p>
            </article>

            <aside className="st-provenance-stat" aria-label="Di sản làng hoa Sa Đéc">
              <span className="st-provenance-number">100+</span>
              <h3 className="st-provenance-stat-title">Năm Di Sản Làng Hoa</h3>
              <p className="st-provenance-stat-desc">
                Từ Tân Quy Đông đến các tuyến vựa kiểng Sa Đéc, SaDecBloom hướng tới việc số hóa
                bước báo giá sỉ mà vẫn giữ trọn sự tin cậy của nhà vườn địa phương.
              </p>
            </aside>
          </div>
        </section>

        {/* 7. Section 5 — Conversion Banner */}
        <section className="st-band-cta">
          <div className="st-container">
            <div className="st-cta-card">
              <div className="st-cta-copy">
                <span className="st-cta-eyebrow">
                  Giai đoạn thử nghiệm có kiểm soát (chưa thu phí)
                </span>
                <h2 className="st-cta-title">
                  Đăng ký trải nghiệm mẫu báo giá sỉ cùng đội ngũ SaDecBloom
                </h2>
                <p className="st-cta-desc">
                  Để lại thông tin nhà vườn để tham gia đợt khảo sát và thử nghiệm công cụ tạo phiếu
                  báo giá chuẩn quy cách tại Sa Đéc.
                </p>
              </div>
              <div className="st-cta-actions">
                <Link to="/dang-ky-thu-nghiem?type=SELLER_PILOT" className="st-btn-cta-light">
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
      </main>

      {/* 8. Footer (3-Column) */}
      <footer className="st-footer">
        <div className="st-container">
          <div className="st-footer-grid">
            <div>
              <Link to="/" className="st-brand" aria-label="SaDecBloom">
                <svg
                  className="st-brand-logo"
                  width="32"
                  height="32"
                  viewBox="0 0 32 32"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect width="32" height="32" rx="8" fill="#E9F0E8" />
                  <path d="M16 7C12.5 10.5 11 14 11 17.5C11 20.5 13.2 23 16 23C18.8 23 21 20.5 21 17.5C21 14 19.5 10.5 16 7Z" fill="#1B4D32" />
                  <path d="M16 11V24" stroke="#F9F8F4" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                <span className="st-brand-name">SaDecBloom</span>
                <span className="st-brand-badge">B2B</span>
              </Link>
              <p className="st-footer-desc">
                Nền tảng chuẩn hóa thông tin hoa kiểng và phiếu báo giá sỉ cho chủ vựa Sa Đéc và nhà
                thầu cảnh quan.
              </p>
            </div>

            <div>
              <h3 className="st-footer-heading">Điều hướng</h3>
              <ul className="st-footer-links">
                <li>
                  <Link to="/chu-vua">Dành cho Chủ vựa</Link>
                </li>
                <li>
                  <Link to="/nha-thau">Dành cho Nhà thầu</Link>
                </li>
                <li>
                  <Link to="/cach-hoat-dong">Cách hoạt động</Link>
                </li>
                <li>
                  <Link to="/bao-gia-mau">Báo giá mẫu</Link>
                </li>
                <li>
                  <Link to="/kien-thuc">Kiến thức ngành</Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="st-footer-heading">Thông tin &amp; Pháp lý</h3>
              <ul className="st-footer-links">
                <li>
                  <Link to="/ve-chung-toi">Về SaDecBloom</Link>
                </li>
                <li>
                  <Link to="/lien-he">Liên hệ</Link>
                </li>
                <li>
                  <Link to="/bao-mat">Chính sách bảo mật</Link>
                </li>
                <li>
                  <Link to="/dieu-khoan">Điều khoản thử nghiệm</Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="st-footer-bottom">
            <span>© 2026 SaDecBloom • Làng hoa Sa Đéc, Đồng Tháp</span>
            <span>PROTOTYPE / SYNTHETIC_ONLY — Dữ liệu hiển thị là mẫu minh họa</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
