import { useEffect, useState } from 'react';
import { PublicLayout } from './public/PublicLayout.js';

interface BuyerSheet {
  id: string;
  project_name: string;
  project_area: string;
  notes: string;
}

interface BuyerLine {
  id: string;
  source_label: string;
  plant_name: string;
  height_cm: number;
  canopy_cm: number;
  pot_spec: string;
  quantity: number;
  trading_unit: string;
  unit_price_vnd: number;
  shipping_fee_vnd: number;
  landed_total_vnd: number;
  landed_unit_vnd: number;
}

export function BuyerComparePage() {
  const [sheets, setSheets] = useState<BuyerSheet[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string>('');
  const [lines, setLines] = useState<BuyerLine[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [sourceLabel, setSourceLabel] = useState('Báo giá tự thu thập #4 (Giả lập)');
  const [plantName, setPlantName] = useState('Cúc mâm xôi vàng');
  const [heightCm, setHeightCm] = useState(50);
  const [canopyCm, setCanopyCm] = useState(60);
  const [potSpec, setPotSpec] = useState('Chậu C12');
  const [quantity, setQuantity] = useState(600);
  const [tradingUnit, setTradingUnit] = useState('cặp');
  const [unitPriceVnd, setUnitPriceVnd] = useState(168_000);
  const [shippingFeeVnd, setShippingFeeVnd] = useState(2_500_000);
  const [busy, setBusy] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadSheets = (): void => {
    setLoadError(null);
    void fetch('/api/public/buyer/sheets')
      .then((r) => r.json())
      .then((d: { sheets?: BuyerSheet[] }) => {
        const list = d.sheets ?? [];
        setSheets(list);
        if (list.length > 0 && !activeSheetId) {
          setActiveSheetId(list[0]!.id);
        }
      })
      .catch(() => setLoadError('Không thể tải danh sách bảng so sánh cục bộ.'));
  };

  const loadLines = (sheetId: string): void => {
    if (!sheetId) return;
    void fetch(`/api/public/buyer/sheets/${encodeURIComponent(sheetId)}/lines`)
      .then((r) => r.json())
      .then((d: { lines?: BuyerLine[] }) => setLines(d.lines ?? []))
      .catch(() => setLoadError('Không thể tải chi tiết dòng so sánh.'));
  };

  useEffect(() => {
    document.title = 'So sánh Báo giá Nội bộ Nhà thầu (Offer C Demo) | SaDecBloom';
    loadSheets();
  }, []);

  useEffect(() => {
    if (activeSheetId) loadLines(activeSheetId);
  }, [activeSheetId]);

  const handleAddLine = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!activeSheetId) return;
    setBusy(true);
    setFormMsg(null);
    try {
      const res = await fetch(`/api/public/buyer/sheets/${encodeURIComponent(activeSheetId)}/lines`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceLabel,
          sourceType: 'MANUAL_ENTRY',
          plantName,
          heightCm: Number(heightCm) || 0,
          canopyCm: Number(canopyCm) || 0,
          potSpec,
          quantity: Number(quantity) || 1,
          tradingUnit,
          unitPriceVnd: Number(unitPriceVnd) || 0,
          shippingFeeVnd: Number(shippingFeeVnd) || 0,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setFormMsg({ type: 'err', text: json.error ?? 'Không thể thêm dòng báo giá.' });
        return;
      }
      setFormMsg({ type: 'ok', text: 'Đã chuẩn hóa & thêm dòng báo giá vào bảng so sánh (SYNTHETIC_ONLY).' });
      loadLines(activeSheetId);
    } catch {
      setFormMsg({ type: 'err', text: 'Lỗi kết nối máy chủ cục bộ.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <span className="md3-chip md3-chip-warn">OFFER C PILOT / SYNTHETIC_ONLY — KHÔNG PHẢI SÀN GIAO DỊCH</span>
          <h1 style={{ margin: '10px 0 6px' }}>Công cụ So sánh Báo giá Nội bộ (Nhà thầu)</h1>
          <p style={{ marginTop: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>
            Chuẩn hóa và so sánh đơn giá gồm vận chuyển (landed cost) từ các báo giá nhà thầu tự thu thập.
          </p>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="md3-card" style={{ color: 'var(--md-sys-color-error)', marginBottom: '16px' }}>
          {loadError}
        </div>
      )}

      <div className="md3-card" style={{ marginBottom: '20px' }}>
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Bảng so sánh hiện tại</h2>
        <select
          className="md3-select"
          value={activeSheetId}
          onChange={(e) => setActiveSheetId(e.target.value)}
          style={{ minHeight: '44px', padding: '8px 12px', borderRadius: '10px', width: '100%', maxWidth: '560px' }}
          aria-label="Chọn dự án so sánh"
        >
          {sheets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.project_name} ({s.project_area})
            </option>
          ))}
        </select>

        <div style={{ overflowX: 'auto', marginTop: '16px' }}>
          <table className="md3-table">
            <thead>
              <tr>
                <th>Nguồn tự thu thập</th>
                <th>Tên cây</th>
                <th>Quy cách (Cao/Tán/Bầu)</th>
                <th>Số lượng</th>
                <th>Đơn giá tại vựa</th>
                <th>Phí vận chuyển</th>
                <th>Đơn giá về công trình</th>
                <th>Tổng cộng</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id} data-ax-entity="buyer_compare_line">
                  <td>{line.source_label}</td>
                  <td><strong>{line.plant_name}</strong></td>
                  <td>{line.height_cm}cm / {line.canopy_cm}cm / {line.pot_spec}</td>
                  <td className="tabular-nums">{line.quantity.toLocaleString('vi-VN')} {line.trading_unit}</td>
                  <td className="tabular-nums" data-value-vnd={line.unit_price_vnd}>{line.unit_price_vnd.toLocaleString('vi-VN')} VNĐ</td>
                  <td className="tabular-nums" data-value-vnd={line.shipping_fee_vnd}>{line.shipping_fee_vnd.toLocaleString('vi-VN')} VNĐ</td>
                  <td className="tabular-nums" data-value-vnd={line.landed_unit_vnd}><strong>{line.landed_unit_vnd.toLocaleString('vi-VN')} VNĐ/{line.trading_unit}</strong></td>
                  <td className="tabular-nums" data-value-vnd={line.landed_total_vnd}><strong>{line.landed_total_vnd.toLocaleString('vi-VN')} VNĐ</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form className="md3-card" onSubmit={(e) => void handleAddLine(e)} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Nhập thêm báo giá tự thu thập để so sánh</h2>
        <div className="sb-pub-grid-3">
          <label className="md3-field"><span>Nguồn báo giá *</span><input required value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} /></label>
          <label className="md3-field"><span>Tên cây *</span><input required value={plantName} onChange={(e) => setPlantName(e.target.value)} /></label>
          <label className="md3-field"><span>Quy cách bầu/chậu</span><input value={potSpec} onChange={(e) => setPotSpec(e.target.value)} /></label>
        </div>
        <div className="sb-pub-grid-4">
          <label className="md3-field"><span>Cao (cm)</span><input type="number" min={0} value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value))} /></label>
          <label className="md3-field"><span>Tán (cm)</span><input type="number" min={0} value={canopyCm} onChange={(e) => setCanopyCm(Number(e.target.value))} /></label>
          <label className="md3-field"><span>Số lượng *</span><input type="number" min={1} required value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} /></label>
          <label className="md3-field"><span>Đơn vị *</span><input required value={tradingUnit} onChange={(e) => setTradingUnit(e.target.value)} /></label>
        </div>
        <div className="sb-pub-grid-2">
          <label className="md3-field"><span>Đơn giá tại vựa (VNĐ) *</span><input type="number" min={0} step={1000} required value={unitPriceVnd} onChange={(e) => setUnitPriceVnd(Number(e.target.value))} /></label>
          <label className="md3-field"><span>Phí vận chuyển tách riêng (VNĐ)</span><input type="number" min={0} step={50000} value={shippingFeeVnd} onChange={(e) => setShippingFeeVnd(Number(e.target.value))} /></label>
        </div>
        <div>
          <button type="submit" className="md3-btn md3-btn-filled" disabled={busy}>
            {busy ? 'Đang tính toán…' : 'Thêm vào bảng so sánh'}
          </button>
        </div>
        {formMsg && (
          <div
            role={formMsg.type === 'err' ? 'alert' : 'status'}
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              background: formMsg.type === 'err' ? 'var(--md-sys-color-error-container)' : 'var(--md-sys-color-primary-container)',
              color: formMsg.type === 'err' ? 'var(--md-sys-color-on-error-container)' : 'var(--md-sys-color-on-primary-container)',
            }}
          >
            {formMsg.text}
          </div>
        )}
      </form>
    </PublicLayout>
  );
}
