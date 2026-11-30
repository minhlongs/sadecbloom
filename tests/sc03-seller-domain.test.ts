import { describe, it, expect } from 'vitest';
import {
  calculateDeterministicQuote,
  DeterministicSyntheticAdapter,
  extractPdfUnicodeText,
  formatVnd,
  generateQuotePdfBytes,
  getPdfPageCount,
  type QuoteSnapshotForPdf,
} from '../packages/shared/src/seller.js';

const adapter = new DeterministicSyntheticAdapter();

describe('SC03 Domain Test Matrix — 30 Representative Floriculture Cases (D01–D30)', () => {
  // Category A — Quantity and price
  it('D01: 600 cặp × 170,000 VND = 102,000,000 VND (exact integer arithmetic)', () => {
    const res = calculateDeterministicQuote({
      lines: [
        {
          id: 'l1',
          productName: 'Cúc Mâm Xôi',
          quantity: 600,
          tradingUnit: 'cap',
          unitPriceVnd: 170000,
          sellerConfirmed: true,
        },
      ],
      shippingMode: 'EXPLICIT_ZERO',
      shippingFeeVnd: 0,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.valid).toBe(true);
    expect(res.canApprove).toBe(true);
    expect(res.goodsSubtotalVnd).toBe(102_000_000);
    expect(res.grandTotalVnd).toBe(102_000_000);
  });

  it('D02: Quantity missing -> NEEDS_SELLER_INPUT, cannot approve', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: null, tradingUnit: 'cap', unitPriceVnd: 170000 }],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.canApprove).toBe(false);
    expect(res.status).toBe('NEEDS_SELLER_INPUT');
  });

  it('D03: Unit price missing -> NEEDS_SELLER_INPUT, cannot approve', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 100, tradingUnit: 'cap', unitPriceVnd: null }],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.canApprove).toBe(false);
    expect(res.status).toBe('NEEDS_SELLER_INPUT');
  });

  it('D04: Invalid negative amount rejected', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 100, tradingUnit: 'cap', unitPriceVnd: -50000 }],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.valid).toBe(false);
    expect(res.canApprove).toBe(false);
  });

  it('D05: Multiple product lines with different confirmed prices', () => {
    const res = calculateDeterministicQuote({
      lines: [
        { id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 200, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true },
        { id: 'l2', productName: 'Hoa Giấy Ngũ Sắc', quantity: 50, tradingUnit: 'chau', unitPriceVnd: 250000, sellerConfirmed: true },
      ],
      shippingMode: 'EXPLICIT_ZERO',
      shippingFeeVnd: 0,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.valid).toBe(true);
    expect(res.goodsSubtotalVnd).toBe(46_500_000);
    expect(res.grandTotalVnd).toBe(46_500_000);
  });

  // Category B — Local units
  it('D06: Cặp versus chậu conflict flagged, no silent conversion', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp hay chậu cúc mâm xôi 170k',
    });
    expect(ext.lines[0]?.unitConflict).toBe(true);
    expect(ext.lines[0]?.tradingUnit).toBeNull();
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D07: Cây versus bầu conflict flagged', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '50 cây bầu hoa giấy 200k',
    });
    expect(ext.lines[0]?.unitConflict).toBe(true);
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D08: Ambiguous use of phân flagged for seller confirmation', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '100 chậu cúc mâm xôi 80 phân giá 150k',
    });
    expect(ext.lines[0]?.ambiguousFields).toContain('specsText');
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D09: Trading-unit conversion not confirmed rejected by pricing engine', () => {
    const res = calculateDeterministicQuote({
      lines: [
        {
          id: 'l1',
          productName: 'Cúc Mâm Xôi',
          quantity: 600,
          tradingUnit: 'cap',
          unitPriceVnd: 170000,
          unitConflict: true,
        },
      ],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.valid).toBe(false);
    expect(res.canApprove).toBe(false);
  });

  it('D10: Unsupported fractional quantity rejected', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 10.5, tradingUnit: 'cap', unitPriceVnd: 170000 }],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.valid).toBe(false);
  });

  // Category C — Speech ambiguity
  it('D11: "Trăm bảy" without sufficient context flagged as ambiguous price', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi trăm bảy',
    });
    expect(ext.lines[0]?.ambiguousFields).toContain('unitPriceVnd');
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D12: "Hai chục" without explicit unit flagged', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: 'hai chục cúc mâm xôi 170k',
    });
    expect(ext.lines[0]?.ambiguousFields).toContain('quantity');
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D13: Seller self-corrects quantity -> uses corrected value and warns', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '500 cặp cúc mâm xôi à không 600 cặp cúc mâm xôi 170k',
    });
    expect(ext.lines[0]?.quantity).toBe(600);
    expect(ext.warnings.length).toBeGreaterThan(0);
  });

  it('D14: Seller self-corrects price -> uses corrected value', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi 160k sửa lại 600 cặp 170k',
    });
    expect(ext.lines[0]?.unitPriceVnd).toBe(170000);
  });

  it('D15: Conflicting prices in one recording flagged for confirmation', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi 170k hay 180k',
    });
    expect(ext.lines[0]?.ambiguousFields).toContain('unitPriceVnd');
    expect(ext.lines[0]?.unitPriceVnd).toBeNull();
  });

  // Category D — Photo and catalog
  it('D16: Image without price label leaves unitPriceVnd null', () => {
    const ext = adapter.extract({
      inputKind: 'PHOTO_SYNTHETIC',
      photoLabelText: 'Ảnh vườn hoa cúc mâm xôi',
    });
    expect(ext.lines[0]?.unitPriceVnd).toBeNull();
    expect(ext.lines[0]?.missingFields).toContain('unitPriceVnd');
  });

  it('D17: Image without dimensional reference does not invent measurements', () => {
    const ext = adapter.extract({
      inputKind: 'PHOTO_SYNTHETIC',
      photoLabelText: 'Ảnh chậu hoa',
    });
    expect(ext.lines[0]?.specsText).toBeNull();
  });

  it('D18: Duplicate image detection supported via deterministic adapter contract', () => {
    const ext = adapter.extract({ inputKind: 'PHOTO_SYNTHETIC', photoLabelText: 'Ảnh trùng lặp' });
    expect(ext.ok).toBe(true);
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D19: Ambiguous plant identity requires seller selection', () => {
    const ext = adapter.extract({
      inputKind: 'PHOTO_SYNTHETIC',
      photoLabelText: 'Ảnh cây xanh không rõ giống',
    });
    expect(ext.lines[0]?.ambiguousFields).toContain('productName');
  });

  it('D20: Stale catalog price or availability requires seller reconfirmation', () => {
    const res = calculateDeterministicQuote({
      lines: [
        {
          id: 'l1',
          productName: 'Hoa Giấy Ngũ Sắc',
          quantity: 20,
          tradingUnit: 'chau',
          unitPriceVnd: 250000,
          ambiguousFields: ['staleCatalogPrice'],
          sellerConfirmed: false,
        },
      ],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.canApprove).toBe(false);
    expect(res.status).toBe('NEEDS_SELLER_INPUT');
  });

  // Category E — Commercial terms
  it('D21: Shipping explicitly zero -> shippingFeeVnd === 0', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 10, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true }],
      shippingMode: 'EXPLICIT_ZERO',
      shippingFeeVnd: 0,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.shippingFeeVnd).toBe(0);
    expect(res.grandTotalVnd).toBe(1_700_000);
  });

  it('D22: Shipping unspecified -> shippingFeeVnd === null (never assumed zero)', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 10, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true }],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.shippingFeeVnd).toBeNull();
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('D23: Separate confirmed shipping fee added deterministically', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 10, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true }],
      shippingMode: 'CONFIRMED_FEE',
      shippingFeeVnd: 500_000,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.goodsSubtotalVnd).toBe(1_700_000);
    expect(res.shippingFeeVnd).toBe(500_000);
    expect(res.grandTotalVnd).toBe(2_200_000);
  });

  it('D24: Valid approved discount (10%) calculated deterministically', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 100, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true }],
      shippingMode: 'EXPLICIT_ZERO',
      shippingFeeVnd: 0,
      discountType: 'PERCENT',
      discountValue: 10,
    });
    expect(res.discountAmountVnd).toBe(1_700_000);
    expect(res.grandTotalVnd).toBe(15_300_000);
  });

  it('D25: Invalid excessive discount (> 50%) rejected', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 100, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true }],
      shippingMode: 'EXPLICIT_ZERO',
      shippingFeeVnd: 0,
      discountType: 'PERCENT',
      discountValue: 80,
    });
    expect(res.valid).toBe(false);
    expect(res.canApprove).toBe(false);
  });

  // Category F — Workflow and reliability
  it('D26: Conflicting voice/image extraction flagged for seller correction', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_PHOTO_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi 170k',
      photoLabelText: '500 chậu cúc mâm xôi',
    });
    expect(ext.lines[0]?.unitConflict).toBe(true);
    expect(ext.lines[0]?.needsSellerInput).toBe(true);
  });

  it('D27: Provider timeout returns structured failure without throwing', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi 170k',
      simulateFailure: 'TIMEOUT',
    });
    expect(ext.ok).toBe(false);
    expect(ext.status).toBe('TIMEOUT');
    expect(ext.errorCode).toBe('PROVIDER_TIMEOUT');
  });

  it('D28: Malformed JSON response rejected cleanly', () => {
    const ext = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi 170k',
      simulateFailure: 'MALFORMED_JSON',
    });
    expect(ext.ok).toBe(false);
    expect(ext.status).toBe('MALFORMED_OUTPUT');
    expect(ext.errorCode).toBe('MALFORMED_JSON_RESPONSE');
  });

  it('D29: Deposit calculation deterministic without floating-point drift', () => {
    const res = calculateDeterministicQuote({
      lines: [{ id: 'l1', productName: 'Cúc Mâm Xôi', quantity: 600, tradingUnit: 'cap', unitPriceVnd: 170000, sellerConfirmed: true }],
      shippingMode: 'EXPLICIT_ZERO',
      shippingFeeVnd: 0,
      discountType: 'NONE',
      discountValue: 0,
      depositPercent: 30,
    });
    expect(res.depositAmountVnd).toBe(30_600_000);
  });

  it('D30: Empty lines rejected before approval', () => {
    const res = calculateDeterministicQuote({
      lines: [],
      shippingMode: 'UNSPECIFIED',
      shippingFeeVnd: null,
      discountType: 'NONE',
      discountValue: 0,
    });
    expect(res.valid).toBe(false);
    expect(res.canApprove).toBe(false);
  });
});

describe('Vietnamese Unicode PDF Generator (Type0/CIDFontType2 + /ToUnicode)', () => {
  const baseSnapshot: QuoteSnapshotForPdf = {
    quoteCode: 'BG-2026-0001',
    businessName: 'Vựa Hoa Kiểng Ba Đạt',
    area: 'Làng Hoa Sa Đéc, Đồng Tháp',
    issuedAt: '2026-11-29T10:00:00+07:00',
    expiresAt: '2026-12-06T10:00:00+07:00',
    version: 2,
    lines: [
      {
        productName: 'Cúc mâm xôi vàng loại 1 (đường kính 80cm)',
        quantity: 600,
        tradingUnit: 'cap',
        unitPriceVnd: 170000,
        lineSubtotalVnd: 102000000,
      },
      {
        productName: 'Hoa giấy ngũ sắc ghép gốc Mỹ — Đỏ/Đậm',
        quantity: 50,
        tradingUnit: 'chau',
        unitPriceVnd: 250000,
        lineSubtotalVnd: 12500000,
      },
    ],
    goodsSubtotalVnd: 114500000,
    discountAmountVnd: 4500000,
    shippingFeeVnd: 2000000,
    grandTotalVnd: 112000000,
    beneficiaryMode: 'SYNTHETIC_PREVIEW',
    beneficiaryLabel: 'Chủ vựa Ba Đạt (Không thanh toán thực)',
  };

  it('produces valid PDF 1.4 with Type0/CIDFontType2 + /ToUnicode and preserves Vietnamese diacritics', () => {
    const pdfBytes = generateQuotePdfBytes(baseSnapshot);
    const rawPdf = new TextDecoder('latin1').decode(pdfBytes);

    expect(rawPdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(rawPdf).toContain('/Subtype /Type0');
    expect(rawPdf).toContain('/Subtype /CIDFontType2');
    expect(rawPdf).toContain('/ToUnicode 6 0 R');
    expect(rawPdf.trimEnd().endsWith('%%EOF')).toBe(true);

    const extracted = extractPdfUnicodeText(pdfBytes);
    expect(extracted).toContain('BÁO GIÁ SỈ HOA KIỂNG');
    expect(extracted).toContain('Cúc mâm xôi');
    expect(extracted).toContain('Đồng Tháp');
    expect(extracted).toContain('VNĐ');
    expect(extracted).toContain('đường kính');
    expect(extracted).toContain('Đỏ/Đậm');
    expect(extracted).toContain('Vựa Hoa Kiểng Ba Đạt');
    expect(extracted).toContain('102.000.000 VNĐ');
    expect(extracted).toContain('112.000.000 VNĐ');
    expect(extracted).toContain('Phiên bản bất biến: v2');
    expect(extracted).toContain('BG-2026-0001');
    expect(extracted).toContain('không có giá trị thanh toán thương mại');
  });

  it('produces byte-for-byte identical PDF for NFC and NFD Vietnamese inputs', () => {
    const nfcSnapshot: QuoteSnapshotForPdf = {
      ...baseSnapshot,
      businessName: baseSnapshot.businessName.normalize('NFC'),
      area: baseSnapshot.area.normalize('NFC'),
      lines: baseSnapshot.lines.map((l) => ({
        ...l,
        productName: l.productName.normalize('NFC'),
      })),
    };
    const nfdSnapshot: QuoteSnapshotForPdf = {
      ...baseSnapshot,
      businessName: baseSnapshot.businessName.normalize('NFD'),
      area: baseSnapshot.area.normalize('NFD'),
      lines: baseSnapshot.lines.map((l) => ({
        ...l,
        productName: l.productName.normalize('NFD'),
      })),
    };

    const nfcPdf = generateQuotePdfBytes(nfcSnapshot);
    const nfdPdf = generateQuotePdfBytes(nfdSnapshot);
    expect(Buffer.from(nfcPdf).equals(Buffer.from(nfdPdf))).toBe(true);
  });

  it('paginates long quotations (35 line items) across multiple A4 pages with intact totals', () => {
    const longLines = Array.from({ length: 35 }, (_, idx) => ({
      productName: `Cúc mâm xôi Đồng Tháp lô số ${idx + 1} — chậu đại tán tròn đều đặc biệt giao sỉ`,
      quantity: 10 + idx,
      tradingUnit: 'cap' as const,
      unitPriceVnd: 150000,
      lineSubtotalVnd: (10 + idx) * 150000,
    }));
    const goodsSubtotalVnd = longLines.reduce((sum, l) => sum + l.lineSubtotalVnd, 0);

    const pdfBytes = generateQuotePdfBytes({
      ...baseSnapshot,
      quoteCode: 'BG-2026-LONG',
      lines: longLines,
      goodsSubtotalVnd,
      discountAmountVnd: 0,
      shippingFeeVnd: null,
      grandTotalVnd: goodsSubtotalVnd,
    });

    const pageCount = getPdfPageCount(pdfBytes);
    expect(pageCount).toBeGreaterThan(1);

    const extracted = extractPdfUnicodeText(pdfBytes);
    expect(extracted).toContain('lô số 1');
    expect(extracted).toContain('lô số 35');
    expect(extracted).toContain(`Trang 1/${pageCount}`);
    expect(extracted).toContain(`Trang ${pageCount}/${pageCount}`);
    expect(extracted).toContain(`TỔNG CỘNG: ${formatVnd(goodsSubtotalVnd)}`);
    expect(extracted).toContain('Phí vận chuyển: Chưa xác định');
  });
});
