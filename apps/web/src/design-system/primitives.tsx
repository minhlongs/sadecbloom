import { useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { useTheme } from './theme.js';

export type MdButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text';

export interface MdButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: MdButtonVariant;
  children: ReactNode;
}

export function MdButton({
  variant = 'filled',
  className = '',
  type = 'button',
  children,
  ...rest
}: MdButtonProps) {
  const variantClass =
    variant === 'filled'
      ? 'md3-btn-filled'
      : variant === 'tonal'
        ? 'md3-btn-tonal'
        : variant === 'outlined'
          ? 'md3-btn-outlined'
          : 'md3-btn-text';

  return (
    <button
      type={type}
      className={`md3-btn md3-btn-touch ${variantClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export type MdCardVariant = 'filled' | 'outlined' | 'elevated';

export interface MdCardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: MdCardVariant;
  children: ReactNode;
}

export function MdCard({ variant = 'outlined', className = '', children, ...rest }: MdCardProps) {
  const variantClass =
    variant === 'filled'
      ? 'md3-card-tonal'
      : variant === 'elevated'
        ? 'md3-card md3-card-elevated'
        : 'md3-card';

  return (
    <div className={`${variantClass} ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

export type MdBadgeTone =
  | 'neutral'
  | 'primary'
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'pending'
  | 'stale'
  | 'synthetic'
  | 'actual';

const BADGE_SYMBOLS: Record<MdBadgeTone, string> = {
  neutral: '•',
  primary: '◆',
  success: '✓',
  warning: '▲',
  error: '✕',
  info: 'ℹ',
  pending: '◷',
  stale: '↻',
  synthetic: '◇',
  actual: '●',
};

export interface MdBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: MdBadgeTone;
  children: ReactNode;
}

export function MdBadge({ tone = 'neutral', className = '', children, ...rest }: MdBadgeProps) {
  return (
    <span className={`md3-badge md3-badge-${tone} ${className}`.trim()} {...rest}>
      <span aria-hidden="true" className="md3-badge-symbol">
        {BADGE_SYMBOLS[tone]}
      </span>
      <span>{children}</span>
    </span>
  );
}

export function MdThemeToggle() {
  const { mode, resolved, cycleMode } = useTheme();
  const label =
    mode === 'light'
      ? 'Giao diện Sáng'
      : mode === 'dark'
        ? 'Giao diện Tối'
        : `Theo hệ thống (${resolved === 'dark' ? 'Tối' : 'Sáng'})`;
  const icon = mode === 'light' ? '☀' : mode === 'dark' ? '☾' : '◐';

  return (
    <button
      type="button"
      className="md3-btn md3-btn-outlined md3-btn-touch md3-theme-toggle"
      onClick={cycleMode}
      aria-label={`Chuyển chế độ màu. Hiện tại: ${label}`}
      title={label}
    >
      <span aria-hidden="true">{icon}</span>
      <span className="md3-theme-toggle-text">
        {mode === 'light' ? 'Sáng' : mode === 'dark' ? 'Tối' : 'Hệ thống'}
      </span>
    </button>
  );
}

export interface MdEmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function MdEmptyState({ title, description, action }: MdEmptyStateProps) {
  return (
    <div className="md3-state-box" role="status">
      <div className="md3-state-title">{title}</div>
      <p className="md3-state-desc">{description}</p>
      {action ? <div className="md3-state-action">{action}</div> : null}
    </div>
  );
}

export interface MdErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export function MdErrorState({ message, onRetry }: MdErrorStateProps) {
  return (
    <div className="md3-alert md3-error-state" role="alert">
      <div className="md3-state-title">Đã xảy ra lỗi</div>
      <p className="md3-state-desc">{message}</p>
      {onRetry ? (
        <div className="md3-state-action">
          <MdButton variant="outlined" onClick={onRetry}>
            Thử lại
          </MdButton>
        </div>
      ) : null}
    </div>
  );
}

export interface MdListDetailProps {
  list: ReactNode;
  detail: ReactNode;
  hasSelection: boolean;
  onBack: () => void;
}

export function MdListDetail({ list, detail, hasSelection, onBack }: MdListDetailProps) {
  return (
    <div className={`md3-list-detail ${hasSelection ? 'has-selection' : ''}`}>
      <section className="md3-list-pane" aria-label="Danh sách">
        {list}
      </section>
      <section className="md3-detail-pane" aria-label="Chi tiết">
        {hasSelection ? (
          <div className="md3-detail-back-bar">
            <MdButton variant="text" onClick={onBack}>
              ← Quay lại danh sách
            </MdButton>
          </div>
        ) : null}
        {detail}
      </section>
    </div>
  );
}

export interface MdSupportingPaneProps {
  main: ReactNode;
  supporting: ReactNode;
}

export function MdSupportingPane({ main, supporting }: MdSupportingPaneProps) {
  return (
    <div className="md3-supporting-pane">
      <div className="md3-supporting-main">{main}</div>
      <aside className="md3-supporting-side" aria-label="Thông tin hỗ trợ">
        {supporting}
      </aside>
    </div>
  );
}

export const CUSTOMER_STATUS_LABELS: Record<string, string> = {
  DRAFT_PENDING_SELLER_APPROVAL: 'Chờ chủ vựa xác nhận',
  NEEDS_SELLER_INPUT: 'Cần bổ sung thông tin',
  STALE: 'Cần xác nhận lại dữ liệu',
  HOLD: 'Đang tạm giữ (Chờ Founder duyệt)',
  SYNTHETIC_ONLY: 'Dữ liệu mẫu minh họa',
};

export function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '0 ₫';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} ₫`;
}

/* ==========================================================================
   M3 Expressive Components (Direction B+ Botanical Technology Expressive)
   ========================================================================== */

export interface MdButtonGroupItem {
  id: string;
  label: string;
}

export interface MdButtonGroupProps {
  items: MdButtonGroupItem[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel: string;
  className?: string;
}

export function MdButtonGroup({
  items,
  value,
  onChange,
  ariaLabel,
  className = '',
}: MdButtonGroupProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`md3-btn-group ${className}`.trim()}
    >
      {items.map((item) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={isActive}
            className={`md3-btn-group-item ${isActive ? 'is-active' : ''}`.trim()}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export interface MdSplitButtonMenuItem {
  label: string;
  onClick: () => void;
}

export interface MdSplitButtonProps {
  primaryLabel: string;
  onPrimaryClick: () => void;
  menuItems: MdSplitButtonMenuItem[];
  disabled?: boolean;
  className?: string;
}

export function MdSplitButton({
  primaryLabel,
  onPrimaryClick,
  menuItems,
  disabled = false,
  className = '',
}: MdSplitButtonProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`md3-split-btn ${className}`.trim()}>
      <button
        type="button"
        disabled={disabled}
        className="md3-split-btn-primary"
        onClick={onPrimaryClick}
      >
        {primaryLabel}
      </button>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        className="md3-split-btn-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="Mở thêm tùy chọn"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span aria-hidden="true" className="material-symbols-outlined md3-split-btn-chevron">
          expand_more
        </span>
      </button>
      {open ? (
        <div id={menuId} role="menu" className="md3-split-btn-menu">
          {menuItems.map((item, idx) => (
            <button
              key={`${item.label}-${idx}`}
              type="button"
              role="menuitem"
              className="md3-split-btn-menu-item"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface MdSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  testId?: string;
  className?: string;
  ariaLabel?: string;
}

export function MdSearchBar({
  value,
  onChange,
  placeholder,
  testId,
  className = '',
  ariaLabel,
}: MdSearchBarProps) {
  return (
    <div className={`md3-search-bar ${className}`.trim()}>
      <span aria-hidden="true" className="material-symbols-outlined md3-search-bar-icon">
        search
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        data-testid={testId}
        className="md3-search-bar-input"
      />
      {value.length > 0 ? (
        <button
          type="button"
          className="md3-search-bar-clear"
          aria-label="Xóa tìm kiếm"
          onClick={() => onChange('')}
        >
          <span aria-hidden="true" className="material-symbols-outlined">
            close
          </span>
        </button>
      ) : null}
    </div>
  );
}

export interface MdDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function MdDialog({
  open,
  title,
  onClose,
  children,
  actions,
  className = '',
}: MdDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`md3-dialog ${className}`.trim()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="md3-dialog-surface">
        <div className="md3-dialog-header">
          <h2 id={titleId} className="md3-dialog-title">
            {title}
          </h2>
          <button
            type="button"
            className="md3-dialog-close"
            aria-label="Đóng hộp thoại"
            onClick={onClose}
          >
            <span aria-hidden="true" className="material-symbols-outlined">
              close
            </span>
          </button>
        </div>
        <div className="md3-dialog-body">{children}</div>
        {actions ? <div className="md3-dialog-actions">{actions}</div> : null}
      </div>
    </dialog>
  );
}

export interface MdBottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}

export function MdBottomSheet({
  open,
  title,
  onClose,
  children,
  className = '',
}: MdBottomSheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="md3-bottom-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`md3-bottom-sheet ${className}`.trim()}
      >
        <div className="md3-bottom-sheet-handle-wrap" aria-hidden="true">
          <span className="md3-bottom-sheet-handle" />
        </div>
        <div className="md3-bottom-sheet-header">
          <h2 id={titleId} className="md3-bottom-sheet-title">
            {title}
          </h2>
          <button
            type="button"
            className="md3-dialog-close"
            aria-label="Đóng bảng"
            onClick={onClose}
          >
            <span aria-hidden="true" className="material-symbols-outlined">
              close
            </span>
          </button>
        </div>
        <div className="md3-bottom-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export interface MdLinearProgressProps {
  value: number;
  max: number;
  label?: string;
  className?: string;
}

export function MdLinearProgress({
  value,
  max,
  label,
  className = '',
}: MdLinearProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const clampedValue = Math.min(Math.max(value, 0), safeMax);
  const percent = (clampedValue / safeMax) * 100;

  return (
    <div className={`md3-linear-progress-wrap ${className}`.trim()}>
      {label ? <div className="md3-linear-progress-label">{label}</div> : null}
      <div
        role="progressbar"
        aria-valuenow={clampedValue}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-label={label ?? 'Tiến độ'}
        className="md3-linear-progress-track"
      >
        <div
          className="md3-linear-progress-bar"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
