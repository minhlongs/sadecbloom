import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, setCsrfToken } from '../lib/api.js';

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: 'FOUNDER' | 'FIELD_LEAD' | 'FIELD_AGENT' | 'AUDITOR' | 'ENGINEERING_AGENT';
}

export function LoginPage({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const [username, setUsername] = useState('founder');
  const [password, setPassword] = useState('Founder@2026!');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Đăng nhập nội bộ | SaDecBloom OS';
  }, []);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiFetch<{ user: SessionUser; csrfToken: string }>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setBusy(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? 'Đăng nhập thất bại.');
      return;
    }
    setCsrfToken(res.data.csrfToken);
    onLogin(res.data.user);
  };

  return (
    <main
      data-ax-route="/login"
      data-ax-portal="auth"
      data-ax-ready="true"
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px 16px',
        background: 'var(--md-sys-color-surface)',
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: '920px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          background: 'var(--md-sys-color-surface-container-lowest)',
          border: '1px solid var(--md-sys-color-outline-variant)',
          borderRadius: '16px',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            background: 'var(--md-sys-color-primary)',
            color: 'var(--md-sys-color-on-primary)',
            padding: '36px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '24px',
          }}
        >
          <header>
            <span
              style={{
                display: 'inline-block',
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                background: 'rgba(255,255,255,0.14)',
              }}
            >
              INTERNAL LOCAL OS · SYNTHETIC MODE
            </span>
            <h1
              style={{
                margin: '16px 0 8px',
                fontFamily: 'var(--sb-font-editorial)',
                fontSize: '2rem',
                lineHeight: 1.15,
                color: 'var(--md-sys-color-on-primary)',
              }}
            >
              SaDecBloom OS
            </h1>
            <p style={{ margin: 0, opacity: 0.9, fontSize: '0.95rem', lineHeight: 1.55 }}>
              Hệ điều hành Nội bộ &amp; Điều phối Thực địa Làng hoa Sa Đéc. Xác thực phiên bảo mật theo phân quyền RBAC.
            </p>
          </header>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.84rem' }}>
            <strong style={{ letterSpacing: '0.04em', textTransform: 'uppercase', fontSize: '0.72rem', opacity: 0.85 }}>
              Phân quyền vận hành (RBAC)
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ padding: '4px 10px', borderRadius: '6px', background: 'rgba(255,255,255,0.14)' }}>
                Founder &amp; Executive
              </span>
              <span style={{ padding: '4px 10px', borderRadius: '6px', background: 'rgba(255,255,255,0.14)' }}>
                Field Agent (Thực địa)
              </span>
              <span style={{ padding: '4px 10px', borderRadius: '6px', background: 'rgba(255,255,255,0.14)' }}>
                Auditor &amp; Ops
              </span>
            </div>
          </div>
        </div>

        <div style={{ padding: '36px 32px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ marginBottom: '20px' }}>
            <h2
              style={{
                margin: '0 0 6px',
                fontFamily: 'var(--sb-font-editorial)',
                fontSize: '1.45rem',
                color: 'var(--md-sys-color-on-surface)',
              }}
            >
              Đăng nhập cổng điều hành
            </h2>
            <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.88rem' }}>
              Không truy cập ẩn danh. Phiên làm việc gắn bảo vệ CSRF &amp; kiểm toán.
            </p>
          </div>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}
            data-ax-state={busy ? 'busy' : error ? 'error' : 'idle'}
          >
            <label>
              <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '6px' }}>
                Tên đăng nhập
              </span>
              <input
                className="md3-input"
                data-testid="login-username-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </label>

            <label>
              <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: '6px' }}>
                Mật khẩu
              </span>
              <input
                className="md3-input"
                data-testid="login-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>

            <button
              type="submit"
              className="md3-btn md3-btn-filled"
              data-testid="login-submit-btn"
              data-ax-action="auth_login"
              style={{ minHeight: '48px', width: '100%' }}
              disabled={busy}
            >
              {busy ? 'Đang xác thực…' : 'Đăng nhập nội bộ'}
            </button>

            {error && (
              <div className="md3-alert" role="alert">
                {error}
              </div>
            )}
          </form>

          <div
            style={{
              marginTop: '18px',
              padding: '12px 14px',
              borderRadius: '8px',
              background: 'var(--sb-biz-warning-container, #fbf7ee)',
              border: '1px solid var(--md-sys-color-outline-variant)',
              fontSize: '0.8rem',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            <strong>Tài khoản kiểm thử nội bộ (Local Synthetic):</strong>
            <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
              <li><code>founder</code> (FOUNDER) · <code>field.agent1</code> (FIELD_AGENT)</li>
              <li><code>field.lead</code> (FIELD_LEAD) · <code>auditor</code> (AUDITOR)</li>
            </ul>
          </div>

          <nav aria-label="Liên kết công khai" style={{ marginTop: '16px', fontSize: '0.85rem' }}>
            <Link to="/" style={{ color: 'var(--md-sys-color-primary)', textDecoration: 'none', fontWeight: 600 }}>
              ← Quay lại trang chủ công khai
            </Link>
          </nav>
        </div>
      </section>
    </main>
  );
}
