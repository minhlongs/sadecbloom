import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import '../../styles/stitch-seller.css';

const NAV_ITEMS = [
  { to: '/chu-vua', label: 'Chủ vựa' },
  { to: '/nha-thau', label: 'Nhà thầu' },
  { to: '/cach-hoat-dong', label: 'Cách hoạt động' },
  { to: '/bao-gia-mau', label: 'Báo giá mẫu' },
  { to: '/kien-thuc', label: 'Kiến thức' },
] as const;

export function isPublicShowcaseOrigin(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.includes('sadecbloom-public');
}

export function trackPublicEvent(eventName: string, routePath: string): void {
  if (isPublicShowcaseOrigin()) return;
  const params = new URLSearchParams(window.location.search);
  void fetch('/api/public/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      eventName,
      routePath,
      utmSource: params.get('utm_source') ?? '',
      utmMedium: params.get('utm_medium') ?? '',
      utmCampaign: params.get('utm_campaign') ?? '',
      utmContent: params.get('utm_content') ?? '',
      utmTerm: params.get('utm_term') ?? '',
      referrerType: params.get('utm_source') ? 'CAMPAIGN' : 'DIRECT_UNKNOWN',
    }),
  }).catch(() => undefined);
}

function StitchBrandLogo() {
  return (
    <svg
      className="st-brand-logo"
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#E9F0E8" />
      <path
        d="M16 7C12.5 10.5 11 14 11 17.5C11 20.5 13.2 23 16 23C18.8 23 21 20.5 21 17.5C21 14 19.5 10.5 16 7Z"
        fill="#1B4D32"
      />
      <path d="M16 11V24" stroke="#F9F8F4" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export interface PublicLayoutProps {
  children: ReactNode;
  stripLeft?: string;
  stripRight?: string;
}

export function PublicLayout({
  children,
  stripLeft = 'NỀN TẢNG BÁO GIÁ SỈ HOA KIỂNG SA ĐÉC',
  stripRight = 'Khu vực: Tân Quy Đông • Tân Khánh Đông • An Hòa',
}: PublicLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const isShowcase = isPublicShowcaseOrigin();

  return (
    <div className="st-page">
      {/* 1. Fixed Stitch Header (64px) */}
      <header className="st-header">
        <div className="st-container st-header-inner">
          <Link to="/" className="st-brand" aria-label="SaDecBloom Trang chủ">
            <StitchBrandLogo />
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
            <Link
              to="/dang-ky-thu-nghiem"
              className="st-btn-header"
              onClick={() => trackPublicEvent('cta_clicked', '/dang-ky-thu-nghiem')}
            >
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
              aria-controls="mobile-nav-drawer"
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
        id="mobile-nav-drawer"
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
          to="/dang-ky-thu-nghiem"
          className="st-btn-primary"
          style={{ width: '100%', marginTop: '8px' }}
          onClick={() => {
            trackPublicEvent('cta_clicked', '/dang-ky-thu-nghiem');
            setMenuOpen(false);
          }}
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
            <span>{stripLeft}</span>
          </div>
          <div className="st-strip-right">
            <span>{stripRight}</span>
            <span className="st-strip-verified">
              <span className="material-symbols-outlined st-icon-filled" aria-hidden="true">
                verified
              </span>
              <span>PROTOTYPE / SYNTHETIC_ONLY — Chưa phát hành công khai</span>
            </span>
          </div>
        </div>
      </div>

      {/* 3. Main Content */}
      <main
        id="main-content"
        data-ax-route={location.pathname}
        data-ax-portal="public"
        data-ax-ready="true"
      >
        {children}
      </main>

      {/* 4. 3-Column Stitch Footer */}
      <footer className="st-footer">
        <div className="st-container">
          <div className="st-footer-grid">
            <div>
              <Link to="/" className="st-brand" aria-label="SaDecBloom">
                <StitchBrandLogo />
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
