import { Component, lazy, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink, Link, useLocation } from 'react-router-dom';
import { apiFetch, setCsrfToken } from './lib/api.js';
import { clearUserOfflineData } from './lib/offline-queue.js';
import { MdThemeToggle } from './design-system/primitives.js';
import { AdaptiveProvider } from './design-system/adaptive.js';
import { type SessionUser } from './pages/LoginPage.js';
import { HomePage } from './pages/public/HomePage.js';
import { isPublicShowcaseOrigin } from './pages/public/PublicLayout.js';

const LoginPage = lazy(() =>
  import('./pages/LoginPage.js').then((m) => ({ default: m.LoginPage }))
);
const StitchSellerPage = lazy(() =>
  import('./pages/public/StitchSellerPage.js').then((m) => ({ default: m.StitchSellerPage }))
);
const BuyerLandingPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.BuyerLandingPage }))
);
const HowItWorksPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.HowItWorksPage }))
);
const SampleQuotePage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.SampleQuotePage }))
);
const PilotRegistrationPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.PilotRegistrationPage }))
);
const KnowledgeHubPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.KnowledgeHubPage }))
);
const KnowledgeDetailPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.KnowledgeDetailPage }))
);
const AboutPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.AboutPage }))
);
const ContactPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.ContactPage }))
);
const PrivacyNoticePage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.PrivacyNoticePage }))
);
const TermsPage = lazy(() =>
  import('./pages/public/PublicSubPages.js').then((m) => ({ default: m.TermsPage }))
);
const AdminOverviewPage = lazy(() =>
  import('./pages/AdminPages.js').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminStaffPage = lazy(() =>
  import('./pages/AdminPages.js').then((m) => ({ default: m.AdminStaffPage }))
);
const AdminGenericTablePage = lazy(() =>
  import('./pages/AdminPages.js').then((m) => ({ default: m.AdminGenericTablePage }))
);
const AdminEvidencePage = lazy(() =>
  import('./pages/AdminPages.js').then((m) => ({ default: m.AdminEvidencePage }))
);
const AdminExpensesPage = lazy(() =>
  import('./pages/AdminPages.js').then((m) => ({ default: m.AdminExpensesPage }))
);
const AdminEngineeringPage = lazy(() =>
  import('./pages/AdminPages.js').then((m) => ({ default: m.AdminEngineeringPage }))
);
const FieldTodayPage = lazy(() =>
  import('./pages/FieldPages.js').then((m) => ({ default: m.FieldTodayPage }))
);
const FieldInterviewFormPage = lazy(() =>
  import('./pages/FieldPages.js').then((m) => ({ default: m.FieldInterviewFormPage }))
);
const FieldExpensesPage = lazy(() =>
  import('./pages/FieldPages.js').then((m) => ({ default: m.FieldExpensesPage }))
);
const FieldFeedbackPage = lazy(() =>
  import('./pages/FieldPages.js').then((m) => ({ default: m.FieldFeedbackPage }))
);
const FieldSyncPage = lazy(() =>
  import('./pages/FieldPages.js').then((m) => ({ default: m.FieldSyncPage }))
);
const MarketingOverviewPage = lazy(() =>
  import('./pages/marketing/MarketingAdminPages.js').then((m) => ({ default: m.MarketingOverviewPage }))
);
const MarketingLeadsPage = lazy(() =>
  import('./pages/marketing/MarketingAdminPages.js').then((m) => ({ default: m.MarketingLeadsPage }))
);
const MarketingCampaignsPage = lazy(() =>
  import('./pages/marketing/MarketingAdminPages.js').then((m) => ({ default: m.MarketingCampaignsPage }))
);
const MarketingGenericListPage = lazy(() =>
  import('./pages/marketing/MarketingAdminPages.js').then((m) => ({ default: m.MarketingGenericListPage }))
);
const MarketingApprovalsAndOrcaPage = lazy(() =>
  import('./pages/marketing/MarketingAdminPages.js').then((m) => ({ default: m.MarketingApprovalsAndOrcaPage }))
);
const SalesPipelinePage = lazy(() =>
  import('./pages/RevOpsPages.js').then((m) => ({ default: m.SalesPipelinePage }))
);
const CustomersListPage = lazy(() =>
  import('./pages/RevOpsPages.js').then((m) => ({ default: m.CustomersListPage }))
);
const Customer360DetailPage = lazy(() =>
  import('./pages/RevOpsPages.js').then((m) => ({ default: m.Customer360DetailPage }))
);
const RevenueOverviewPage = lazy(() =>
  import('./pages/RevOpsPages.js').then((m) => ({ default: m.RevenueOverviewPage }))
);
const SellerApp = lazy(() =>
  import('./pages/SellerApp.js').then((m) => ({ default: m.SellerApp }))
);
const PublicQuotePage = lazy(() =>
  import('./pages/PublicQuotePage.js').then((m) => ({ default: m.PublicQuotePage }))
);
const BuyerComparePage = lazy(() =>
  import('./pages/BuyerComparePage.js').then((m) => ({ default: m.BuyerComparePage }))
);

interface NavItem {
  to: string;
  label: string;
  shortLabel?: string;
  icon?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const ADMIN_NAV_GROUPS: NavGroup[] = [
  {
    title: '1. TỔNG QUAN & QUYẾT ĐỊNH',
    items: [
      { to: '/admin/overview', label: 'Tổng quan', shortLabel: 'Tổng quan', icon: 'dashboard' },
      { to: '/admin/gates', label: 'Cổng G0–G9', icon: 'gate' },
      { to: '/admin/approvals', label: 'Phê duyệt FD', icon: 'fact_check' },
      { to: '/admin/revenue/overview', label: 'Revenue OS', shortLabel: 'Doanh thu', icon: 'payments' },
      { to: '/admin/revenue/cohorts', label: 'Retention Cohorts', icon: 'group_work' },
      { to: '/admin/budgets', label: 'Ngân sách', icon: 'account_balance_wallet' },
      { to: '/admin/expenses', label: 'Chi phí', icon: 'receipt_long' },
    ],
  },
  {
    title: '2. KINH DOANH & CRM',
    items: [
      { to: '/admin/leads', label: 'Lead CRM', shortLabel: 'Leads', icon: 'contacts' },
      { to: '/admin/sales/pipeline', label: 'Sales Pipeline', shortLabel: 'Sales', icon: 'view_kanban' },
      { to: '/admin/sales/follow-ups', label: 'Follow-up Inbox', icon: 'mark_email_unread' },
      { to: '/admin/sales/offers', label: 'Offer Versions', icon: 'request_quote' },
      { to: '/admin/offers', label: 'Offer & WTP', icon: 'sell' },
      { to: '/admin/customers', label: 'Customer 360', shortLabel: 'Khách', icon: 'storefront' },
      { to: '/admin/customer-success/onboarding', label: 'CS Onboarding', icon: 'rocket_launch' },
      { to: '/admin/customer-success/support', label: 'Support Desk', icon: 'support_agent' },
      { to: '/admin/customer-success/health', label: 'Customer Health', icon: 'monitor_heart' },
      { to: '/admin/customer-success/renewals', label: 'Renewals', icon: 'autorenew' },
    ],
  },
  {
    title: '3. MARKETING OS',
    items: [
      { to: '/admin/marketing/overview', label: 'Marketing Overview', shortLabel: 'MKT', icon: 'campaign' },
      { to: '/admin/marketing/leads', label: 'MKT Leads & Dedup', icon: 'filter_alt' },
      { to: '/admin/marketing/campaigns', label: 'MKT Chiến dịch', icon: 'ads_click' },
      { to: '/admin/marketing/content', label: 'MKT Content Studio', icon: 'edit_note' },
      { to: '/admin/marketing/seo', label: 'MKT SEO', icon: 'travel_explore' },
      { to: '/admin/marketing/experiments', label: 'MKT Experiments', icon: 'science' },
      { to: '/admin/marketing/referrals', label: 'MKT Referrals', icon: 'handshake' },
      { to: '/admin/marketing/analytics', label: 'MKT Analytics', icon: 'monitoring' },
      { to: '/admin/marketing/budget', label: 'MKT Economics', icon: 'savings' },
      { to: '/admin/marketing/approvals', label: 'MKT Approvals & Orca', icon: 'verified' },
    ],
  },
  {
    title: '4. VẬN HÀNH & FIELD',
    items: [
      { to: '/admin/assignments', label: 'Phân công', icon: 'assignment_ind' },
      { to: '/admin/interviews', label: 'Phỏng vấn', icon: 'record_voice_over' },
      { to: '/admin/evidence', label: 'Bằng chứng', icon: 'inventory_2' },
      { to: '/admin/activity', label: 'Hoạt động', icon: 'timeline' },
      { to: '/admin/feedback', label: 'Phản hồi SP', icon: 'forum' },
    ],
  },
  {
    title: '5. HỆ THỐNG & KIỂM TOÁN',
    items: [
      { to: '/admin/staff', label: 'Nhân sự & RBAC', icon: 'badge' },
      { to: '/admin/engineering', label: 'Orca Bridge', icon: 'hub' },
      { to: '/admin/audit', label: 'Nhật ký Audit', icon: 'policy' },
      { to: '/admin/settings', label: 'Cài đặt', icon: 'settings' },
    ],
  },
];

const ADMIN_PRIMARY_DESTINATIONS: NavItem[] = [
  { to: '/admin/overview', label: 'Tổng quan', shortLabel: 'Tổng quan', icon: 'dashboard' },
  { to: '/admin/leads', label: 'Lead CRM', shortLabel: 'Leads', icon: 'contacts' },
  { to: '/admin/sales/pipeline', label: 'Sales Pipeline', shortLabel: 'Sales', icon: 'view_kanban' },
  { to: '/admin/marketing/overview', label: 'Marketing Overview', shortLabel: 'MKT', icon: 'campaign' },
  { to: '/admin/customers', label: 'Customer 360', shortLabel: 'Khách', icon: 'storefront' },
];

const FIELD_BOTTOM_TABS: NavItem[] = [
  { to: '/field/today', label: 'Hôm nay', shortLabel: 'Hôm nay', icon: 'today' },
  { to: '/field/assignments', label: 'Phỏng vấn', shortLabel: 'Phỏng vấn', icon: 'record_voice_over' },
  { to: '/field/expenses', label: 'Chi phí', shortLabel: 'Chi phí', icon: 'receipt_long' },
  { to: '/field/sync', label: 'Đồng bộ', shortLabel: 'Đồng bộ', icon: 'cloud_sync' },
];

export function App() {
  const isPublicShowcase = isPublicShowcaseOrigin();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(!isPublicShowcase);

  useEffect(() => {
    if (isPublicShowcase) return;
    void (async () => {
      const res = await apiFetch<{ user: SessionUser; csrfToken: string }>('/api/auth/me');
      if (res.ok && res.data) {
        setCsrfToken(res.data.csrfToken);
        setUser(res.data.user);
      }
      setLoading(false);
    })();
  }, [isPublicShowcase]);

  const handleLogout = async (): Promise<void> => {
    if (user) {
      await clearUserOfflineData(user.id).catch(() => undefined);
    }
    const isFieldPilotOrigin =
      typeof window !== 'undefined' && window.location.hostname.includes('sadecbloom-field-pilot');
    if (isFieldPilotOrigin) {
      setCsrfToken('');
      setUser(null);
      window.location.assign('/cdn-cgi/access/logout');
      return;
    }
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setCsrfToken('');
    setUser(null);
  };

  const [windowClass, setWindowClass] = useState<'compact' | 'medium' | 'expanded'>(() => {
    if (typeof window === 'undefined') return 'expanded';
    if (window.innerWidth < 600) return 'compact';
    if (window.innerWidth < 840) return 'medium';
    return 'expanded';
  });

  useEffect(() => {
    const update = () => {
      if (window.innerWidth < 600) setWindowClass('compact');
      else if (window.innerWidth < 840) setWindowClass('medium');
      else setWindowClass('expanded');
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  if (loading) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Đang khởi động SaDecBloom…</div>;
  }

interface ProtectedShellProps {
  user: SessionUser | null;
  onLogin: (u: SessionUser) => void;
  onLogout: () => Promise<void>;
  windowClass: 'compact' | 'medium' | 'expanded';
  children: React.ReactNode;
}

interface BreadcrumbMeta {
  group: string;
  label: string;
}

function resolveAdminBreadcrumb(pathname: string): BreadcrumbMeta {
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname === item.to) {
        return {
          group: group.title.replace(/^\d+\.\s*/, ''),
          label: item.label,
        };
      }
    }
  }
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      if (pathname.startsWith(`${item.to}/`)) {
        return {
          group: group.title.replace(/^\d+\.\s*/, ''),
          label: item.label,
        };
      }
    }
  }
  return { group: 'Điều hành cấp cao', label: 'Tổng quan' };
}

function ProtectedShell({ user, onLogin, onLogout, windowClass, children }: ProtectedShellProps) {
  const location = useLocation();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  const isFieldRoute = location.pathname.startsWith('/field');
  const breadcrumb = resolveAdminBreadcrumb(location.pathname);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    if (isFieldRoute) {
      const matchedTab = FIELD_BOTTOM_TABS.find(
        (tab) => location.pathname === tab.to || location.pathname.startsWith(`${tab.to}/`)
      );
      document.title = `${matchedTab?.label ?? 'Thực địa'} | SaDecBloom Field`;
      return;
    }
    document.title = `${breadcrumb.label} | SaDecBloom OS`;
  }, [user, isFieldRoute, location.pathname, breadcrumb.label]);

  if (!user) {
    return <LoginPage onLogin={onLogin} />;
  }

  const isFieldOnly = user.role === 'FIELD_AGENT';

  if (isFieldRoute) {
    return (
      <div className="st-field-shell">
        <header className="st-field-header">
          <div className="st-field-header-inner">
            <div className="st-field-brand-block">
              <div className="st-field-brand-row">
                <span className="st-field-brand-title">SaDecBloom Field</span>
                <span className="st-field-sync-pill" data-ax-state={isOnline ? 'online' : 'offline'}>
                  {isOnline ? '• ĐÃ ĐỒNG BỘ' : '• NGOẠI TUYẾN'}
                </span>
              </div>
              <div className="st-field-brand-sub">
                <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">location_on</span>
                <span>Tân Quy Đông, Sa Đéc</span>
              </div>
            </div>
            <div className="st-field-header-actions">
              {!isFieldOnly && (
                <Link to="/admin/overview" className="st-field-admin-link">
                  Admin
                </Link>
              )}
              <button
                type="button"
                className="st-field-logout-btn"
                onClick={() => void onLogout()}
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </header>

        <main
          className="st-field-main"
          data-ax-route={location.pathname}
          data-ax-portal="field"
          data-ax-ready="true"
        >
          {children}
        </main>

        <nav className="st-field-bottom-nav" aria-label="Điều hướng thực địa">
          <div className="st-field-bottom-nav-inner">
            {FIELD_BOTTOM_TABS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `st-field-tab ${isActive ? 'active' : ''}`}
              >
                <span className="material-symbols-outlined st-field-tab-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="st-field-tab-label">{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    );
  }

  const allAdminItems = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

  return (
    <div className="md3-shell st-admin-shell">
      {windowClass === 'expanded' && (
        <nav className="md3-sidebar st-admin-sidebar" aria-label="Điều hướng chính">
          <div className="st-admin-brand">
            <div className="st-admin-brand-top">
              <span className="st-admin-brand-name">SaDecBloom</span>
              <span className="st-admin-b2b-chip">B2B</span>
            </div>
            <div className="st-admin-brand-sub">FOUNDER TOWER OS</div>
          </div>

          <div className="st-admin-nav-scroll">
            {ADMIN_NAV_GROUPS.map((group) => (
              <div key={group.title} className="st-admin-nav-group">
                <div className="st-admin-nav-group-label">{group.title}</div>
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `st-admin-nav-link ${isActive ? 'active' : ''}`}
                  >
                    <span className="material-symbols-outlined st-admin-nav-icon" aria-hidden="true">
                      {item.icon ?? 'circle'}
                    </span>
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
            <div className="st-admin-nav-divider">
              <NavLink to="/field/today" className="st-admin-nav-link">
                <span className="material-symbols-outlined st-admin-nav-icon" aria-hidden="true">smartphone</span>
                <span>Mở Field PWA →</span>
              </NavLink>
              <NavLink to="/" className="st-admin-nav-link">
                <span className="material-symbols-outlined st-admin-nav-icon" aria-hidden="true">public</span>
                <span>← Trang chủ công khai</span>
              </NavLink>
            </div>
          </div>

          <div className="st-admin-hub-card">
            <div className="st-admin-hub-dot" aria-hidden="true" />
            <div>
              <div className="st-admin-hub-title">Tân Quy Đông Hub</div>
              <div className="st-admin-hub-sub">Sa Đéc · Đồng bộ ổn định</div>
            </div>
          </div>
        </nav>
      )}

      {windowClass === 'medium' && (
        <nav className="md3-nav-rail" aria-label="Điều hướng nhanh">
          {ADMIN_PRIMARY_DESTINATIONS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `md3-nav-rail-item ${isActive ? 'active' : ''}`}
            >
              <span aria-hidden="true" className="material-symbols-outlined md3-nav-rail-icon">
                {item.icon ?? 'circle'}
              </span>
              <span>{item.shortLabel ?? item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}

      <div className="md3-main">
        <header className="md3-topbar st-admin-topbar">
          <div className="st-admin-breadcrumb" aria-label="Đường dẫn hiện tại">
            <span>SaDecBloom OS</span>
            <span aria-hidden="true">›</span>
            <span>{breadcrumb.group}</span>
            <span aria-hidden="true">›</span>
            <strong>{breadcrumb.label}</strong>
          </div>

          <div className="st-admin-topbar-right">
            <span className="st-admin-status-pill st-admin-status-live">• Phiên bản v2.4 Live</span>
            <span className="st-admin-status-pill st-admin-status-safe">Trạng thái: An toàn</span>
            <Link to="/admin/activity" className="st-admin-topbar-btn st-admin-topbar-btn-ghost">
              <span className="material-symbols-outlined st-icon-sm" aria-hidden="true">sync</span>
              <span>Đồng bộ giàn</span>
            </Link>
            <Link to="/admin/approvals" className="st-admin-topbar-btn st-admin-topbar-btn-primary">
              + Lệnh xuất
            </Link>
            <MdThemeToggle />
            <div className="st-admin-user-pill">
              <strong>{user.displayName}</strong>
              <span className="md3-chip md3-chip-ok">{user.role}</span>
            </div>
            <button
              type="button"
              className="md3-btn md3-btn-outlined md3-btn-touch"
              onClick={() => void onLogout()}
            >
              Đăng xuất
            </button>
          </div>
        </header>

        {windowClass !== 'expanded' && (
          <nav className="md3-mobile-subnav" aria-label="Điều hướng phân hệ">
            {allAdminItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `md3-mobile-subnav-chip ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}

        <main
          className="md3-content st-admin-content"
          data-ax-route={location.pathname}
          data-ax-portal="admin"
          data-ax-ready="true"
        >
          {children}
        </main>
      </div>

      <nav className="md3-bottom-nav" aria-label="Điều hướng di động">
        {ADMIN_PRIMARY_DESTINATIONS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => `md3-bottom-nav-item ${isActive ? 'active' : ''}`}
          >
            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: '20px' }}>
              {item.icon ?? 'circle'}
            </span>
            <span>{item.shortLabel ?? item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

class RouteErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): { hasError: boolean; message: string } {
    return { hasError: true, message: error?.message || 'Lỗi tải giao diện.' };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    const msg = error?.message ?? '';
    const isChunkError =
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('ChunkLoadError');
    if (isChunkError && typeof window !== 'undefined') {
      const key = 'sadecbloom_chunk_reload_once';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        if (typeof caches !== 'undefined') {
          void caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).finally(() => {
            window.location.reload();
          });
          return;
        }
        window.location.reload();
      }
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="md3-content" role="alert" style={{ padding: '24px', maxWidth: '560px', margin: '48px auto' }}>
          <div className="md3-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h1 style={{ margin: 0, fontSize: '1.15rem' }}>Không tải được phân hệ này</h1>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              {this.state.message}
            </p>
            <div>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    sessionStorage.removeItem('sadecbloom_chunk_reload_once');
                    window.location.reload();
                  }
                }}
                style={{
                  minHeight: '44px',
                  padding: '0 20px',
                  borderRadius: 'var(--md-sys-shape-corner-full, 9999px)',
                  border: 'none',
                  background: 'var(--md-sys-color-primary)',
                  color: 'var(--md-sys-color-on-primary)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Tải lại trang
              </button>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) return;
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, [pathname, hash]);
  return null;
}

  const isFieldOnly = user?.role === 'FIELD_AGENT';

  return (
    <AdaptiveProvider>
      <BrowserRouter>
      <ScrollToTop />
      <RouteErrorBoundary>
      <Suspense fallback={<main className="md3-content" data-ax-ready="false" aria-busy="true">Đang tải phân hệ…</main>}>
      <Routes>
        {/* Public Marketing Full-Stack OS Routes (Unauthenticated) */}
        <Route path="/" element={<HomePage />} />
        <Route path="/chu-vua" element={<StitchSellerPage />} />
        <Route path="/nha-thau" element={<BuyerLandingPage />} />
        <Route path="/cach-hoat-dong" element={<HowItWorksPage />} />
        <Route path="/bao-gia-mau" element={<SampleQuotePage />} />
        <Route path="/dang-ky-thu-nghiem" element={<PilotRegistrationPage />} />
        <Route path="/kien-thuc" element={<KnowledgeHubPage />} />
        <Route path="/kien-thuc/:slug" element={<KnowledgeDetailPage />} />
        <Route path="/ve-chung-toi" element={<AboutPage />} />
        <Route path="/lien-he" element={<ContactPage />} />
        <Route path="/bao-mat" element={<PrivacyNoticePage />} />
        <Route path="/dieu-khoan" element={<TermsPage />} />
        <Route
          path="/login"
          element={
            isPublicShowcase ? (
              <Navigate to="/" replace />
            ) : user ? (
              <Navigate to={isFieldOnly ? '/field/today' : '/admin/overview'} replace />
            ) : (
              <LoginPage onLogin={setUser} />
            )
          }
        />

        {/* SC03 Seller Product OS (LANE 1: Local Synthetic MVP) */}
        <Route
          path="/seller/*"
          element={isPublicShowcase ? <Navigate to="/" replace /> : <SellerApp />}
        />
        <Route
          path="/q/:token"
          element={isPublicShowcase ? <Navigate to="/" replace /> : <PublicQuotePage />}
        />
        <Route
          path="/buyer/compare"
          element={isPublicShowcase ? <Navigate to="/" replace /> : <BuyerComparePage />}
        />

        {/* Protected Admin & Field Routes */}
        <Route
          path="/*"
          element={
            isPublicShowcase ? (
              <Navigate to="/" replace />
            ) : (
            <ProtectedShell
              user={user}
              onLogin={setUser}
              onLogout={handleLogout}
              windowClass={windowClass}
            >
              <Routes>
              <Route path="/admin/overview" element={<AdminOverviewPage />} />
              <Route path="/admin/marketing/overview" element={<MarketingOverviewPage />} />
              <Route path="/admin/marketing/leads" element={<MarketingLeadsPage />} />
              <Route path="/admin/marketing/campaigns" element={<MarketingCampaignsPage />} />
              <Route path="/admin/marketing/content" element={<MarketingGenericListPage title="Content Studio & Thư viện Nội dung" endpoint="/api/admin/marketing/content" columns={[{ key: 'content_type', label: 'Loại' }, { key: 'title', label: 'Tiêu đề' }, { key: 'audience', label: 'Đối tượng' }, { key: 'claim_verification_status', label: 'Nhãn' }, { key: 'approval_state', label: 'Duyệt' }, { key: 'publication_state', label: 'Xuất bản' }]} />} />
              <Route path="/admin/marketing/seo" element={<MarketingGenericListPage title="Technical SEO Engine" endpoint="/api/admin/marketing/seo" columns={[{ key: 'route_path', label: 'Route' }, { key: 'title', label: 'Title' }, { key: 'robots_policy', label: 'Robots' }, { key: 'schema_type', label: 'Schema' }]} />} />
              <Route path="/admin/marketing/experiments" element={<MarketingGenericListPage title="Experiment Lab (EXP-01..05)" endpoint="/api/admin/marketing/experiments" columns={[{ key: 'code', label: 'Mã' }, { key: 'icp', label: 'ICP' }, { key: 'hypothesis', label: 'Giả thuyết' }, { key: 'approval_state', label: 'Duyệt' }, { key: 'decision', label: 'Quyết định' }]} />} />
              <Route path="/admin/marketing/referrals" element={<MarketingGenericListPage title="Referral & Partnership Attribution" endpoint="/api/admin/marketing/referrals" columns={[{ key: 'code', label: 'Mã' }, { key: 'partner_label', label: 'Nguồn giới thiệu' }, { key: 'target_route', label: 'Trang đích' }, { key: 'commission_status', label: 'Hoa hồng' }, { key: 'attributed_leads', label: 'Lead ghi nhận' }]} />} />
              <Route path="/admin/marketing/analytics" element={<MarketingGenericListPage title="First-Party Synthetic Analytics" endpoint="/api/admin/marketing/analytics" columns={[{ key: 'event_name', label: 'Sự kiện' }, { key: 'category', label: 'Nhóm' }, { key: 'cnt', label: 'Số lần' }]} />} />
              <Route path="/admin/marketing/budget" element={<MarketingGenericListPage title="Marketing Economics (Budget: PENDING_FOUNDER_APPROVAL)" endpoint="/api/admin/marketing/approvals" columns={[{ key: 'flag_key', label: 'Cờ ngân sách / phân quyền' }, { key: 'status', label: 'Trạng thái' }, { key: 'scope_note', label: 'Ghi chú' }]} />} />
              <Route path="/admin/marketing/approvals" element={<MarketingApprovalsAndOrcaPage />} />
              <Route path="/admin/staff" element={<AdminStaffPage />} />
              <Route path="/admin/leads" element={<AdminGenericTablePage title="Lead CRM" endpoint="/api/leads" columns={[{ key: 'lead_code', label: 'Mã' }, { key: 'organization_name', label: 'Cơ sở' }, { key: 'business_side', label: 'Phía' }, { key: 'geographic_area', label: 'Khu vực' }, { key: 'icp_status', label: 'ICP' }, { key: 'data_classification', label: 'Phân loại' }]} />} />
              <Route path="/admin/assignments" element={<AdminGenericTablePage title="Phân công Thực địa" endpoint="/api/assignments" columns={[{ key: 'organization_name', label: 'Cơ sở' }, { key: 'staff_name', label: 'Nhân sự' }, { key: 'priority', label: 'Ưu tiên' }, { key: 'status', label: 'Trạng thái' }, { key: 'deadline', label: 'Hạn' }]} />} />
              <Route path="/admin/interviews" element={<AdminGenericTablePage title="Hồ sơ Phỏng vấn" endpoint="/api/interviews" columns={[{ key: 'organization_name', label: 'Cơ sở' }, { key: 'staff_name', label: 'Nhân sự' }, { key: 'interview_date', label: 'Ngày' }, { key: 'wtp_category', label: 'WTP' }, { key: 'review_status', label: 'Duyệt' }, { key: 'data_classification', label: 'Phân loại' }]} />} />
              <Route path="/admin/evidence" element={<AdminEvidencePage />} />
              <Route path="/admin/offers" element={<AdminGenericTablePage title="Offer A1/B/C & WTP" endpoint="/api/offers" columns={[{ key: 'code', label: 'Mã' }, { key: 'name', label: 'Giả thuyết Offer' }, { key: 'price_vnd', label: 'Giá (VNĐ)' }, { key: 'billing_cycle', label: 'Chu kỳ' }]} />} />
              <Route path="/admin/expenses" element={<AdminExpensesPage />} />
              <Route path="/admin/budgets" element={<AdminGenericTablePage title="Kiểm soát Ngân sách" endpoint="/api/budgets" columns={[{ key: 'tranche_code', label: 'Tranche' }, { key: 'name', label: 'Tên' }, { key: 'authorized_vnd', label: 'Hạn mức (VNĐ)' }, { key: 'status', label: 'Trạng thái' }, { key: 'scope_note', label: 'Ghi chú' }]} />} />
              <Route path="/admin/gates" element={<AdminGenericTablePage title="Cổng Quản trị G0–G9" endpoint="/api/gates" columns={[{ key: 'gate_code', label: 'Gate' }, { key: 'title', label: 'Tên cổng' }, { key: 'founder_decision', label: 'Quyết định' }, { key: 'remaining_blockers', label: 'Blocker hiện tại' }]} />} />
              <Route path="/admin/approvals" element={<AdminGenericTablePage title="Trung tâm Phê duyệt Founder (FD-01..06 & Admin)" endpoint="/api/approvals" columns={[{ key: 'decision_code', label: 'Mã QĐ' }, { key: 'title', label: 'Nội dung' }, { key: 'status', label: 'Trạng thái' }, { key: 'authorization_source', label: 'Nguồn' }]} />} />
              <Route path="/admin/activity" element={<AdminGenericTablePage title="Dòng Hoạt động Thời gian thực" endpoint="/api/events?afterSeq=0" columns={[{ key: 'seq', label: '#' }, { key: 'action', label: 'Hành động' }, { key: 'summary', label: 'Tóm tắt' }, { key: 'created_at', label: 'Thời gian' }]} />} />
              <Route path="/admin/feedback" element={<AdminGenericTablePage title="Hộp thư Phản hồi Sản phẩm" endpoint="/api/feedback" columns={[{ key: 'category', label: 'Nhóm' }, { key: 'severity', label: 'Mức độ' }, { key: 'observed_issue', label: 'Vấn đề quan sát' }, { key: 'review_status', label: 'Trạng thái' }]} />} />
              <Route path="/admin/engineering" element={<AdminEngineeringPage />} />
              <Route path="/admin/audit" element={<AdminGenericTablePage title="Nhật ký Kiểm toán (Audit Log)" endpoint="/api/audit" columns={[{ key: 'action', label: 'Hành động' }, { key: 'actor_role', label: 'Vai trò' }, { key: 'resource_type', label: 'Tài nguyên' }, { key: 'outcome', label: 'Kết quả' }, { key: 'created_at', label: 'Thời gian' }]} />} />
              <Route path="/admin/settings" element={<AdminGenericTablePage title="Cài đặt Hệ thống & Kill Switch" endpoint="/api/settings" columns={[{ key: 'key', label: 'Khóa' }, { key: 'value', label: 'Giá trị' }, { key: 'updated_at', label: 'Cập nhật' }]} />} />

              {/* SC02-C Sales & Customer Success OS Routes */}
              <Route path="/admin/sales/overview" element={<SalesPipelinePage />} />
              <Route path="/admin/sales/pipeline" element={<SalesPipelinePage />} />
              <Route path="/admin/sales/opportunities" element={<SalesPipelinePage />} />
              <Route path="/admin/sales/activities" element={<AdminGenericTablePage title="Lịch sử Hoạt động Bán hàng" endpoint="/api/revops/activities" columns={[{ key: 'activity_type', label: 'Loại' }, { key: 'summary', label: 'Tóm tắt' }, { key: 'status', label: 'Trạng thái' }, { key: 'due_at', label: 'Hạn' }]} />} />
              <Route path="/admin/sales/follow-ups" element={<AdminGenericTablePage title="Hộp thư Follow-up & Quá hạn" endpoint="/api/revops/follow-ups" columns={[{ key: 'organization_name', label: 'Cơ sở' }, { key: 'owner_name', label: 'Phụ trách' }, { key: 'summary', label: 'Hành động' }, { key: 'due_at', label: 'Hạn' }, { key: 'is_overdue', label: 'Quá hạn' }]} />} />
              <Route path="/admin/sales/offers" element={<AdminGenericTablePage title="Phiên bản Offer & Giả thuyết Giá" endpoint="/api/revops/offers" columns={[{ key: 'offer_code', label: 'Mã' }, { key: 'version_tag', label: 'Phiên bản' }, { key: 'offer_type', label: 'Loại' }, { key: 'one_time_vnd', label: 'Trọn gói (VNĐ)' }, { key: 'recurring_monthly_vnd', label: 'Định kỳ/tháng' }]} />} />
              <Route path="/admin/customers" element={<CustomersListPage />} />
              <Route path="/admin/customers/:id" element={<Customer360DetailPage />} />
              <Route path="/admin/customer-success/overview" element={<AdminGenericTablePage title="Customer Success — Onboarding" endpoint="/api/revops/onboarding" columns={[{ key: 'organization_name', label: 'Cơ sở' }, { key: 'status', label: 'Trạng thái' }, { key: 'completed_steps', label: 'Bước xong' }, { key: 'first_value_type', label: 'First Value' }]} />} />
              <Route path="/admin/customer-success/onboarding" element={<AdminGenericTablePage title="Customer Onboarding OS" endpoint="/api/revops/onboarding" columns={[{ key: 'organization_name', label: 'Cơ sở' }, { key: 'owner_name', label: 'Phụ trách' }, { key: 'status', label: 'Trạng thái' }, { key: 'completed_steps', label: 'Bước xong' }, { key: 'first_value_type', label: 'First Value' }]} />} />
              <Route path="/admin/customer-success/support" element={<AdminGenericTablePage title="Support Desk & Phân loại Lỗi" endpoint="/api/revops/support/tickets" columns={[{ key: 'ticket_code', label: 'Mã' }, { key: 'organization_name', label: 'Cơ sở' }, { key: 'priority', label: 'Mức độ' }, { key: 'category', label: 'Nhóm' }, { key: 'status', label: 'Trạng thái' }, { key: 'total_minutes', label: 'Phút hỗ trợ' }]} />} />
              <Route path="/admin/customer-success/health" element={<AdminGenericTablePage title="Customer Health Score" endpoint="/api/revops/health" columns={[{ key: 'lead_code', label: 'Mã' }, { key: 'organization_name', label: 'Cơ sở' }, { key: 'health_state', label: 'Sức khỏe' }, { key: 'score', label: 'Điểm' }]} />} />
              <Route path="/admin/customer-success/renewals" element={<AdminGenericTablePage title="Quản lý Gia hạn (Renewals)" endpoint="/api/revops/renewals" columns={[{ key: 'organization_name', label: 'Cơ sở' }, { key: 'renewal_due_date', label: 'Hạn gia hạn' }, { key: 'status', label: 'Trạng thái' }, { key: 'mrr_vnd', label: 'MRR (VNĐ)' }]} />} />
              <Route path="/admin/revenue/overview" element={<RevenueOverviewPage />} />
              <Route path="/admin/revenue/ledger" element={<RevenueOverviewPage />} />
              <Route path="/admin/revenue/subscriptions" element={<RevenueOverviewPage />} />
              <Route path="/admin/revenue/cohorts" element={<AdminGenericTablePage title="Retention & Cohort Intelligence" endpoint="/api/revops/revenue/cohorts" columns={[{ key: 'cohortMonth', label: 'Cohort' }, { key: 'cohortSize', label: 'Quy mô' }, { key: 'status', label: 'Trạng thái' }, { key: 'g6EligibleRetentionPct', label: 'G6 Retention %' }, { key: 'grrPct', label: 'GRR %' }, { key: 'nrrPct', label: 'NRR %' }]} />} />
              <Route path="/admin/revenue/forecast" element={<RevenueOverviewPage />} />

              <Route path="/field/today" element={<FieldTodayPage userId={user?.id ?? ''} />} />
              <Route path="/field/assignments" element={<FieldTodayPage userId={user?.id ?? ''} />} />
              <Route path="/field/interview/:id" element={<FieldInterviewFormPage userId={user?.id ?? ''} />} />
              <Route path="/field/expenses" element={<FieldExpensesPage />} />
              <Route path="/field/feedback" element={<FieldFeedbackPage />} />
              <Route path="/field/sync" element={<FieldSyncPage userId={user?.id ?? ''} />} />
              <Route path="*" element={<Navigate to={isFieldOnly ? '/field/today' : '/admin/overview'} replace />} />
              </Routes>
            </ProtectedShell>
            )
          }
        />
      </Routes>
      </Suspense>
      </RouteErrorBoundary>
      </BrowserRouter>
    </AdaptiveProvider>
  );
}
