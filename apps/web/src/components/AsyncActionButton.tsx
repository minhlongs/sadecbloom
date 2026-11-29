import { useState } from 'react';

interface AsyncActionButtonProps {
  label: string;
  loadingLabel?: string;
  variant?: 'filled' | 'tonal' | 'outlined' | 'danger';
  onAction: () => Promise<{ ok: boolean; message?: string; error?: string }>;
  disabled?: boolean;
  testId?: string;
}

export function AsyncActionButton({
  label,
  loadingLabel = 'Đang xử lý…',
  variant = 'filled',
  onAction,
  disabled = false,
  testId,
}: AsyncActionButtonProps) {
  const [busy, setBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClick = async (): Promise<void> => {
    setBusy(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await onAction();
      if (res.ok) {
        setSuccessMsg(res.message ?? 'Đã lưu thành công.');
      } else {
        setErrorMsg(res.error ?? 'Thao tác thất bại.');
      }
    } catch {
      setErrorMsg('Lỗi không xác định khi gọi máy chủ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', gap: '6px' }}>
      <button
        type="button"
        data-testid={testId}
        data-ax-state={busy ? 'busy' : errorMsg ? 'error' : successMsg ? 'success' : 'idle'}
        className={`md3-btn md3-btn-${variant} md3-btn-touch`}
        disabled={disabled || busy}
        onClick={() => void handleClick()}
      >
        {busy ? loadingLabel : label}
      </button>
      {successMsg && (
        <div className="md3-success" role="status" style={{ marginTop: 0 }}>
          {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="md3-alert" role="alert" style={{ marginTop: 0 }}>
          {errorMsg}
        </div>
      )}
    </div>
  );
}
