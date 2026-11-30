import { sanitizeForEngineeringTask } from './index.js';
import {
  buildVietnameseUnicodePdf,
  extractPdfUnicodeText,
  getPdfPageCount,
  normalizeVietnameseText,
  type UnicodePdfLine,
} from './pdf-vietnamese-font.js';

export { extractPdfUnicodeText, getPdfPageCount, normalizeVietnameseText };

export type TradingUnit = 'cap' | 'chau' | 'cay' | 'bau' | 'gio' | 'thung';

export const TRADING_UNIT_LABELS: Record<TradingUnit, string> = {
  cap: 'cặp',
  chau: 'chậu',
  cay: 'cây',
  bau: 'bầu',
  gio: 'giỏ',
  thung: 'thùng',
};

export type QuoteStatus =
  | 'DRAFT_PENDING_SELLER_APPROVAL'
  | 'NEEDS_SELLER_INPUT'
  | 'READY_FOR_APPROVAL'
  | 'APPROVED'
  | 'ISSUED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'SUPERSEDED';

export type ShippingMode = 'UNSPECIFIED' | 'EXPLICIT_ZERO' | 'CONFIRMED_FEE';
export type DiscountType = 'NONE' | 'FIXED_VND' | 'PERCENT';

export interface PricingLineInput {
  id: string;
  productName: string;
  quantity: number | null;
  tradingUnit: TradingUnit | null;
  unitPriceVnd: number | null;
  needsSellerInput?: boolean;
  ambiguousFields?: string[];
  missingFields?: string[];
  sellerConfirmed?: boolean;
  /** Optional explicit unit conversion flag; if false and unitConflict is true, calculation rejects silent conversion */
  unitConflict?: boolean;
}

export interface PricingQuoteInput {
  lines: PricingLineInput[];
  shippingMode: ShippingMode;
  shippingFeeVnd: number | null;
  discountType: DiscountType;
  discountValue: number;
  depositPercent?: number;
}

export interface PricingLineResult {
  id: string;
  lineSubtotalVnd: number | null;
  errors: string[];
  needsSellerInput: boolean;
}

export interface PricingQuoteResult {
  valid: boolean;
  canApprove: boolean;
  status: QuoteStatus;
  lines: PricingLineResult[];
  goodsSubtotalVnd: number | null;
  discountAmountVnd: number;
  shippingFeeVnd: number | null;
  grandTotalVnd: number | null;
  depositAmountVnd: number | null;
  errors: string[];
  warnings: string[];
}

const MAX_SAFE_VND = 100_000_000_000; // 100 billion VND ceiling to prevent overflow

/**
 * Deterministic integer VND pricing engine.
 * Zero LLM arithmetic, zero floating point drift, zero silent unit conversion, zero silent VAT.
 */
export function calculateDeterministicQuote(input: PricingQuoteInput): PricingQuoteResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const lineResults: PricingLineResult[] = [];

  if (!input.lines || input.lines.length === 0) {
    errors.push('Báo giá phải có ít nhất 1 dòng sản phẩm.');
  }

  let goodsSubtotal = 0;
  let allLinesComplete = input.lines.length > 0;
  let anyNeedsInput = false;

  for (const line of input.lines) {
    const lineErrors: string[] = [];
    let needsInput = Boolean(line.needsSellerInput);

    if (!line.productName || !line.productName.trim()) {
      lineErrors.push('Thiếu tên sản phẩm.');
      needsInput = true;
    }

    if (line.unitConflict) {
      lineErrors.push('Xung đột đơn vị tính (ví dụ cặp vs chậu) chưa được chủ vựa xác nhận.');
      needsInput = true;
    }

    if (line.quantity === null || line.quantity === undefined) {
      needsInput = true;
      allLinesComplete = false;
    } else if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      lineErrors.push('Số lượng phải là số nguyên dương (không hỗ trợ số lẻ/âm).');
      allLinesComplete = false;
    }

    if (line.tradingUnit === null || line.tradingUnit === undefined) {
      needsInput = true;
      allLinesComplete = false;
    } else if (!(line.tradingUnit in TRADING_UNIT_LABELS)) {
      lineErrors.push(`Đơn vị tính không hợp lệ: ${String(line.tradingUnit)}.`);
      allLinesComplete = false;
    }

    if (line.unitPriceVnd === null || line.unitPriceVnd === undefined) {
      needsInput = true;
      allLinesComplete = false;
    } else if (!Number.isInteger(line.unitPriceVnd) || line.unitPriceVnd < 0) {
      lineErrors.push('Đơn giá phải là số nguyên VNĐ không âm.');
      allLinesComplete = false;
    }

    if (line.ambiguousFields && line.ambiguousFields.length > 0 && !line.sellerConfirmed) {
      needsInput = true;
      allLinesComplete = false;
    }

    let lineSubtotalVnd: number | null = null;
    if (
      lineErrors.length === 0 &&
      typeof line.quantity === 'number' &&
      Number.isInteger(line.quantity) &&
      line.quantity > 0 &&
      typeof line.unitPriceVnd === 'number' &&
      Number.isInteger(line.unitPriceVnd) &&
      line.unitPriceVnd >= 0
    ) {
      const prod = line.quantity * line.unitPriceVnd;
      if (!Number.isSafeInteger(prod) || prod > MAX_SAFE_VND) {
        lineErrors.push('Thành tiền vượt ngưỡng an toàn cho phép (overflow).');
        allLinesComplete = false;
      } else {
        lineSubtotalVnd = prod;
        goodsSubtotal += prod;
        if (!Number.isSafeInteger(goodsSubtotal) || goodsSubtotal > MAX_SAFE_VND) {
          lineErrors.push('Tổng tiền hàng vượt ngưỡng an toàn cho phép (overflow).');
          allLinesComplete = false;
        }
      }
    } else {
      allLinesComplete = false;
    }

    if (lineErrors.length > 0) {
      errors.push(...lineErrors.map((e) => `[${line.productName || line.id}] ${e}`));
    }
    if (needsInput) {
      anyNeedsInput = true;
    }

    lineResults.push({
      id: line.id,
      lineSubtotalVnd,
      errors: lineErrors,
      needsSellerInput: needsInput,
    });
  }

  // Discount validation
  let discountAmountVnd = 0;
  if (!Number.isInteger(input.discountValue) || input.discountValue < 0) {
    errors.push('Giá trị chiết khấu phải là số nguyên không âm.');
  } else if (input.discountType === 'FIXED_VND') {
    if (allLinesComplete && input.discountValue > goodsSubtotal) {
      errors.push('Chiết khấu vượt quá tổng tiền hàng.');
    } else {
      discountAmountVnd = input.discountValue;
    }
  } else if (input.discountType === 'PERCENT') {
    if (input.discountValue > 50) {
      errors.push('Chiết khấu phần trăm vượt mức cho phép (tối đa 50%).');
    } else if (allLinesComplete) {
      discountAmountVnd = Math.floor((goodsSubtotal * input.discountValue) / 100);
    }
  }

  // Shipping validation (never assume shipping = 0 when UNSPECIFIED)
  let shippingFeeVnd: number | null = null;
  if (input.shippingMode === 'EXPLICIT_ZERO') {
    shippingFeeVnd = 0;
  } else if (input.shippingMode === 'CONFIRMED_FEE') {
    if (
      input.shippingFeeVnd === null ||
      input.shippingFeeVnd === undefined ||
      !Number.isInteger(input.shippingFeeVnd) ||
      input.shippingFeeVnd < 0 ||
      input.shippingFeeVnd > MAX_SAFE_VND
    ) {
      errors.push('Phí vận chuyển đã xác nhận phải là số nguyên VNĐ hợp lệ trong ngưỡng an toàn.');
    } else {
      shippingFeeVnd = input.shippingFeeVnd;
    }
  } else {
    shippingFeeVnd = null;
    warnings.push('Phí vận chuyển chưa xác định (tổng cộng chỉ bao gồm tiền hàng sau chiết khấu).');
  }

  const netGoods = allLinesComplete ? goodsSubtotal - discountAmountVnd : null;
  const grandTotalVnd =
    netGoods !== null && errors.length === 0
      ? shippingFeeVnd !== null
        ? netGoods + shippingFeeVnd
        : netGoods
      : null;

  let depositAmountVnd: number | null = null;
  const depositPct = input.depositPercent ?? 0;
  if (!Number.isInteger(depositPct) || depositPct < 0 || depositPct > 100) {
    errors.push('Tỷ lệ đặt cọc phải là số nguyên từ 0 đến 100.');
  } else if (depositPct > 0 && grandTotalVnd !== null) {
    depositAmountVnd = Math.floor((grandTotalVnd * depositPct) / 100);
  }

  const valid = errors.length === 0;
  const canApprove = valid && allLinesComplete && !anyNeedsInput && grandTotalVnd !== null;
  const status: QuoteStatus = canApprove
    ? 'READY_FOR_APPROVAL'
    : anyNeedsInput || !allLinesComplete
      ? 'NEEDS_SELLER_INPUT'
      : 'DRAFT_PENDING_SELLER_APPROVAL';

  return {
    valid,
    canApprove,
    status,
    lines: lineResults,
    goodsSubtotalVnd: allLinesComplete ? goodsSubtotal : null,
    discountAmountVnd,
    shippingFeeVnd,
    grandTotalVnd,
    depositAmountVnd,
    errors,
    warnings,
  };
}

// ============================================================================
// AI Provider Abstraction (LANE 1: Deterministic Synthetic Adapter Only)
// ============================================================================

export interface ExtractedLineCandidate {
  productName: string;
  originalSourcePhrase: string;
  quantity: number | null;
  tradingUnit: TradingUnit | null;
  unitPriceVnd: number | null;
  specsText: string | null;
  missingFields: string[];
  ambiguousFields: string[];
  needsSellerInput: boolean;
  unitConflict?: boolean;
}

export interface AIExtractionInput {
  inputKind: 'VOICE_SYNTHETIC' | 'PHOTO_SYNTHETIC' | 'VOICE_PHOTO_SYNTHETIC';
  transcriptText?: string;
  photoLabelText?: string;
  simulateFailure?: 'TIMEOUT' | 'MALFORMED_JSON' | null;
}

export interface AIExtractionOutput {
  ok: boolean;
  providerMode: 'SYNTHETIC_LOCAL_ADAPTER';
  status: 'COMPLETED' | 'TIMEOUT' | 'MALFORMED_OUTPUT';
  initialQuoteStatus: 'DRAFT_PENDING_SELLER_APPROVAL';
  lines: ExtractedLineCandidate[];
  warnings: string[];
  hadPromptInjection: boolean;
  latencyMs: number;
  estimatedCostVnd: number;
  errorCode?: string;
}

export interface AIExtractionPort {
  extract(input: AIExtractionInput): AIExtractionOutput;
}

/**
 * Deterministic local synthetic adapter for Southern Vietnamese floriculture phrases.
 * Zero network calls, zero paid API usage, prompt-injection safe.
 */
export class DeterministicSyntheticAdapter implements AIExtractionPort {
  extract(input: AIExtractionInput): AIExtractionOutput {
    const start = Date.now();

    if (input.simulateFailure === 'TIMEOUT') {
      return {
        ok: false,
        providerMode: 'SYNTHETIC_LOCAL_ADAPTER',
        status: 'TIMEOUT',
        initialQuoteStatus: 'DRAFT_PENDING_SELLER_APPROVAL',
        lines: [],
        warnings: ['Nhà cung cấp AI tạm thời quá thời gian phản hồi. Vui lòng chuyển sang nhập thủ công.'],
        hadPromptInjection: false,
        latencyMs: Math.max(1, Date.now() - start),
        estimatedCostVnd: 120,
        errorCode: 'PROVIDER_TIMEOUT',
      };
    }

    if (input.simulateFailure === 'MALFORMED_JSON') {
      return {
        ok: false,
        providerMode: 'SYNTHETIC_LOCAL_ADAPTER',
        status: 'MALFORMED_OUTPUT',
        initialQuoteStatus: 'DRAFT_PENDING_SELLER_APPROVAL',
        lines: [],
        warnings: ['Phản hồi từ AI không đúng định dạng JSON hợp lệ. Đã từ chối và giữ nguyên bản nháp.'],
        hadPromptInjection: false,
        latencyMs: Math.max(1, Date.now() - start),
        estimatedCostVnd: 120,
        errorCode: 'MALFORMED_JSON_RESPONSE',
      };
    }

    const rawText = [input.transcriptText ?? '', input.photoLabelText ?? ''].filter(Boolean).join(' | ');
    const sanitized = sanitizeForEngineeringTask(rawText);
    const warnings: string[] = [];
    if (sanitized.hadInjectionAttempt) {
      warnings.push('Phát hiện nội dung có dấu hiệu prompt injection trong dữ liệu đầu vào; đã vô hiệu hóa và chỉ xử lý như văn bản thuần.');
    }

    const lower = sanitized.sanitized.toLowerCase();

    // Photo-only without price label or dimensional reference
    if (input.inputKind === 'PHOTO_SYNTHETIC' && !input.transcriptText) {
      const hasPrice = /\d+\s*(k|ngàn|nghin|nghìn|trăm|vnd|đ)/i.test(lower);
      const hasName = /cúc mâm xôi|hoa giấy|mai vàng|vạn thọ|bông giấy/i.test(lower);
      const missingFields: string[] = ['quantity'];
      const ambiguousFields: string[] = [];
      if (!hasPrice) missingFields.push('unitPriceVnd');
      if (!hasName) ambiguousFields.push('productName');

      return {
        ok: true,
        providerMode: 'SYNTHETIC_LOCAL_ADAPTER',
        status: 'COMPLETED',
        initialQuoteStatus: 'DRAFT_PENDING_SELLER_APPROVAL',
        lines: [
          {
            productName: hasName ? 'Cúc Mâm Xôi (từ ảnh - cần xác nhận)' : 'Chưa xác định giống hoa (cần chủ vựa chọn)',
            originalSourcePhrase: sanitized.sanitized || '[Ảnh tải lên - không có nhãn giá]',
            quantity: null,
            tradingUnit: null,
            unitPriceVnd: null,
            specsText: null,
            missingFields,
            ambiguousFields,
            needsSellerInput: true,
          },
        ],
        warnings: [
          ...warnings,
          'Ảnh không có thước đo/nhãn giá rõ ràng: không tự suy đoán kích thước, số lượng hay đơn giá.',
        ],
        hadPromptInjection: sanitized.hadInjectionAttempt,
        latencyMs: Math.max(1, Date.now() - start),
        estimatedCostVnd: 250,
      };
    }

    // Parse voice/photo conflict (e.g. voice says 600 cặp, photo says 500 chậu)
    const hasVoicePhotoConflict =
      input.inputKind === 'VOICE_PHOTO_SYNTHETIC' &&
      Boolean(input.transcriptText) &&
      Boolean(input.photoLabelText) &&
      input.transcriptText !== input.photoLabelText &&
      ((/cặp/i.test(input.transcriptText ?? '') && /chậu/i.test(input.photoLabelText ?? '')) ||
        (/chậu/i.test(input.transcriptText ?? '') && /cặp/i.test(input.photoLabelText ?? '')));

    const missingFields: string[] = [];
    const ambiguousFields: string[] = [];
    let unitConflict = false;

    // Detect self-correction ("à không", "sửa lại", "nhầm") — keep last value if clear
    let effectiveText = lower;
    const correctionSplit = effectiveText.split(/(?:à không|sửa lại|nhầm|đổi thành)/i);
    if (correctionSplit.length > 1) {
      effectiveText = correctionSplit[correctionSplit.length - 1] ?? effectiveText;
      warnings.push('Phát hiện chủ vựa tự sửa thông tin trong lời nói; vui lòng kiểm tra lại giá trị cuối cùng.');
    }

    // Detect conflicting prices in same utterance ("170k hay 180k", "giá 150k hoặc 160k")
    const conflictingPrices = /\d+\s*(?:k|ngàn|nghìn)\s*(?:hay|hoặc|tới|đến)\s*\d+\s*(?:k|ngàn|nghìn)/i.test(effectiveText);
    if (conflictingPrices) {
      ambiguousFields.push('unitPriceVnd');
    }

    // Detect ambiguous "trăm bảy" without explicit currency/unit context
    const hasTramBay = /trăm bảy/i.test(effectiveText);
    const hasHaiChuc = /hai chục|mấy chục|\bchục\b/i.test(effectiveText);
    const hasPhanAmbiguous = /\bphân\b/i.test(effectiveText);

    if (hasTramBay && !/170\.?000|170k|ngàn|nghìn/i.test(effectiveText)) {
      ambiguousFields.push('unitPriceVnd');
    }
    if (hasHaiChuc) {
      ambiguousFields.push('quantity');
      ambiguousFields.push('tradingUnit');
    }
    if (hasPhanAmbiguous) {
      ambiguousFields.push('specsText');
    }

    // Detect unit
    let tradingUnit: TradingUnit | null = null;
    const mentionsCap = /\bcặp\b/i.test(effectiveText);
    const mentionsChau = /\bchậu\b/i.test(effectiveText);
    const mentionsCay = /\bcây\b/i.test(effectiveText);
    const mentionsBau = /\bbầu\b/i.test(effectiveText);

    if ((mentionsCap && mentionsChau) || (mentionsCay && mentionsBau) || hasVoicePhotoConflict) {
      unitConflict = true;
      ambiguousFields.push('tradingUnit');
      tradingUnit = null;
    } else if (mentionsCap) {
      tradingUnit = 'cap';
    } else if (mentionsChau) {
      tradingUnit = 'chau';
    } else if (mentionsCay) {
      tradingUnit = 'cay';
    } else if (mentionsBau) {
      tradingUnit = 'bau';
    } else {
      missingFields.push('tradingUnit');
    }

    // Detect quantity (integer before unit or leading number)
    let quantity: number | null = null;
    const qtyMatch = effectiveText.match(/\b(\d{1,6})\s*(?:cặp|chậu|cây|bầu|giỏ|thùng)\b/i);
    if (qtyMatch && qtyMatch[1] && !hasHaiChuc) {
      quantity = Number.parseInt(qtyMatch[1], 10);
    } else if (!hasHaiChuc) {
      missingFields.push('quantity');
    }

    // Detect price (e.g. 170k, 170.000, 170000, 170 ngàn)
    let unitPriceVnd: number | null = null;
    if (!conflictingPrices && !ambiguousFields.includes('unitPriceVnd')) {
      const kMatch = effectiveText.match(/\b(\d{1,5})\s*(?:k|ngàn|nghìn)\b/i);
      const vndMatch = effectiveText.match(/\b(\d{1,3}(?:\.\d{3})+|\d{5,9})\s*(?:đ|vnd|đồng)?\b/i);
      if (kMatch && kMatch[1]) {
        unitPriceVnd = Number.parseInt(kMatch[1], 10) * 1000;
      } else if (vndMatch && vndMatch[1]) {
        const parsed = Number.parseInt(vndMatch[1].replace(/\./g, ''), 10);
        if (parsed >= 1000 && parsed !== quantity) {
          unitPriceVnd = parsed;
        }
      }
    }
    if (unitPriceVnd === null && !ambiguousFields.includes('unitPriceVnd')) {
      missingFields.push('unitPriceVnd');
    }

    // Detect product name
    let productName = 'Hoa kiểng Sa Đéc (cần xác nhận tên)';
    if (/cúc mâm xôi/i.test(lower)) productName = 'Cúc Mâm Xôi';
    else if (/hoa giấy|bông giấy/i.test(lower)) productName = 'Hoa Giấy Sa Đéc';
    else if (/vạn thọ/i.test(lower)) productName = 'Vạn Thọ Pháp';
    else if (/mai vàng/i.test(lower)) productName = 'Mai Vàng Ghép';
    else ambiguousFields.push('productName');

    const needsSellerInput = missingFields.length > 0 || ambiguousFields.length > 0 || unitConflict;

    return {
      ok: true,
      providerMode: 'SYNTHETIC_LOCAL_ADAPTER',
      status: 'COMPLETED',
      initialQuoteStatus: 'DRAFT_PENDING_SELLER_APPROVAL',
      lines: [
        {
          productName,
          originalSourcePhrase: sanitized.sanitized,
          quantity,
          tradingUnit,
          unitPriceVnd,
          specsText: hasPhanAmbiguous ? 'Cần làm rõ "phân" (phân bón hay kích thước cm)' : null,
          missingFields,
          ambiguousFields,
          needsSellerInput,
          unitConflict,
        },
      ],
      warnings,
      hadPromptInjection: sanitized.hadInjectionAttempt,
      latencyMs: Math.max(1, Date.now() - start),
      estimatedCostVnd: 320,
    };
  }
}

// ============================================================================
// Pure Runtime-Compatible PDF Generator (No External PDF Service)
// ============================================================================

export interface QuoteSnapshotForPdf {
  quoteCode: string;
  businessName: string;
  area: string;
  issuedAt: string;
  expiresAt: string;
  version: number;
  lines: Array<{
    productName: string;
    quantity: number;
    tradingUnit: TradingUnit;
    unitPriceVnd: number;
    lineSubtotalVnd: number;
  }>;
  goodsSubtotalVnd: number;
  discountAmountVnd: number;
  shippingFeeVnd: number | null;
  grandTotalVnd: number;
  beneficiaryMode: string;
  beneficiaryLabel: string;
}

export function formatVnd(amount: number): string {
  const safeInt = Math.trunc(amount);
  const sign = safeInt < 0 ? '-' : '';
  const digits = String(Math.abs(safeInt)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} VNĐ`;
}

export function generateQuotePdfBytes(snapshot: QuoteSnapshotForPdf): Uint8Array {
  const quoteCode = normalizeVietnameseText(snapshot.quoteCode);
  const businessName = normalizeVietnameseText(snapshot.businessName);
  const area = normalizeVietnameseText(snapshot.area);
  const issuedAt = normalizeVietnameseText(snapshot.issuedAt);
  const expiresAt = normalizeVietnameseText(snapshot.expiresAt);
  const beneficiaryMode = normalizeVietnameseText(snapshot.beneficiaryMode);
  const beneficiaryLabel = normalizeVietnameseText(snapshot.beneficiaryLabel);

  const lines: UnicodePdfLine[] = [
    { text: 'SADECBLOOM — BÁO GIÁ SỈ HOA KIỂNG', fontSize: 14 },
    { text: `Nhà vườn: ${businessName} (${area})` },
    { text: `Mã báo giá: ${quoteCode} | Phiên bản bất biến: v${snapshot.version}` },
    { text: `Ngày phát hành: ${issuedAt} | Hiệu lực đến: ${expiresAt}` },
    { text: '------------------------------------------------------------' },
  ];

  snapshot.lines.forEach((l, idx) => {
    const productName = normalizeVietnameseText(l.productName);
    const unitLabel = TRADING_UNIT_LABELS[l.tradingUnit];
    lines.push({
      text: `${idx + 1}. ${productName} | ${l.quantity} ${unitLabel} × ${formatVnd(l.unitPriceVnd)} = ${formatVnd(l.lineSubtotalVnd)}`,
    });
  });

  lines.push({ text: '------------------------------------------------------------' });
  lines.push({ text: `Tạm tính tiền hàng: ${formatVnd(snapshot.goodsSubtotalVnd)}` });
  if (snapshot.discountAmountVnd > 0) {
    lines.push({ text: `Chiết khấu: -${formatVnd(snapshot.discountAmountVnd)}` });
  }
  lines.push({
    text: `Phí vận chuyển: ${snapshot.shippingFeeVnd === null ? 'Chưa xác định' : formatVnd(snapshot.shippingFeeVnd)}`,
  });
  lines.push({ text: `TỔNG CỘNG: ${formatVnd(snapshot.grandTotalVnd)}`, fontSize: 12 });
  lines.push({
    text: `VietQR (${beneficiaryMode}): ${beneficiaryLabel} — Lưu ý: Bản xem trước tổng hợp, không có giá trị thanh toán thương mại.`,
  });

  return buildVietnameseUnicodePdf({
    title: `Báo giá sỉ hoa kiểng ${quoteCode} (v${snapshot.version})`,
    author: businessName,
    subject: `Bản chụp bất biến báo giá ${quoteCode} — ${area}`,
    continuationHeader: `SADECBLOOM — BÁO GIÁ SỈ HOA KIỂNG · ${quoteCode} (v${snapshot.version})`,
    footerPrefix: `Bản chụp bất biến ${quoteCode} v${snapshot.version} · Phát hành ${issuedAt}`,
    lines,
  });
}

/**
 * Sanitize CSV cell against spreadsheet formula injection (=, +, -, @, \t, \r).
 */
export function sanitizeSpreadsheetCell(value: string): string {
  const trimmed = value.trim();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

/**
 * Actually strip JPEG APP1 (EXIF/GPS, 0xFFE1) and COM (0xFFFE) segments from raw JPEG bytes.
 * Returns cleaned bytes and count of stripped metadata bytes.
 */
export function stripJpegExifSegments(input: Uint8Array): {
  cleaned: Uint8Array;
  strippedBytes: number;
  hadExif: boolean;
} {
  // Check JPEG SOI marker (0xFF 0xD8)
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    return { cleaned: input, strippedBytes: 0, hadExif: false };
  }
  const out: number[] = [0xff, 0xd8];
  let offset = 2;
  let strippedBytes = 0;
  let hadExif = false;

  while (offset < input.length) {
    if (input[offset] !== 0xff) {
      // Entropy-coded scan data or trailing bytes: copy remainder verbatim
      for (let i = offset; i < input.length; i += 1) out.push(input[i] as number);
      break;
    }
    const marker = input[offset + 1];
    if (marker === undefined) break;
    // EOI (0xD9) or SOS (0xDA) — copy remainder verbatim
    if (marker === 0xd9 || marker === 0xda) {
      for (let i = offset; i < input.length; i += 1) out.push(input[i] as number);
      break;
    }
    if (offset + 4 > input.length) break;
    const segLen = ((input[offset + 2] as number) << 8) | (input[offset + 3] as number);
    if (segLen < 2 || offset + 2 + segLen > input.length) {
      for (let i = offset; i < input.length; i += 1) out.push(input[i] as number);
      break;
    }
    // Strip APP1 (0xE1: EXIF/GPS/XMP) and COM (0xFE: comments)
    if (marker === 0xe1 || marker === 0xfe) {
      strippedBytes += 2 + segLen;
      if (marker === 0xe1) hadExif = true;
    } else {
      for (let i = offset; i < offset + 2 + segLen; i += 1) out.push(input[i] as number);
    }
    offset += 2 + segLen;
  }

  return { cleaned: new Uint8Array(out), strippedBytes, hadExif };
}
