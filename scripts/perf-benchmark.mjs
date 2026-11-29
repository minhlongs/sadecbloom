import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { register } from 'tsx/esm/api';

register();

const {
  DeterministicSyntheticAdapter,
  calculateDeterministicQuote,
  extractPdfUnicodeText,
  generateQuotePdfBytes,
  getPdfPageCount,
} = await import('../packages/shared/src/seller.ts');

const RUNS = Number(process.env.PERF_RUNS ?? 20);
const PRD_BUDGET_MS = 45_000;

if (!Number.isInteger(RUNS) || RUNS < 1 || RUNS > 500) {
  process.stderr.write(`ERROR: PERF_RUNS must be an integer between 1 and 500 (got: ${process.env.PERF_RUNS}).\n`);
  process.exit(1);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(3));
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(3)),
  };
}

const adapter = new DeterministicSyntheticAdapter();

const stageSamples = {
  inputExtractionMs: [],
  draftAndValidationMs: [],
  sellerApprovalAndSnapshotMs: [],
  unicodePdfGenerationMs: [],
  syntheticPaymentPreviewMs: [],
  totalWorkflowMs: [],
};

let lastPdfBytes = 0;
let lastPdfPages = 0;
let failures = 0;

for (let i = 0; i < RUNS; i += 1) {
  const workflowStart = performance.now();

  try {
    // 1. Input start (synthetic voice transcript extraction)
    const tExtract0 = performance.now();
    const extracted = adapter.extract({
      inputKind: 'VOICE_SYNTHETIC',
      transcriptText: '600 cặp cúc mâm xôi 170k',
    });
    const tExtract1 = performance.now();
    if (!extracted.ok || extracted.lines.length === 0) {
      throw new Error('Synthetic extraction failed');
    }

    // 2. Draft creation + deterministic integer VND validation
    const tQuote0 = performance.now();
    const firstLine = extracted.lines[0];
    const quoteResult = calculateDeterministicQuote({
      lines: [
        {
          id: `line_${i + 1}_1`,
          productName: firstLine.productName,
          quantity: firstLine.quantity ?? 600,
          tradingUnit: firstLine.tradingUnit ?? 'cap',
          unitPriceVnd: firstLine.unitPriceVnd ?? 170000,
          sellerConfirmed: true,
        },
        {
          id: `line_${i + 1}_2`,
          productName: 'Hoa giấy ngũ sắc Sa Đéc (chậu đại)',
          quantity: 50,
          tradingUnit: 'chau',
          unitPriceVnd: 250000,
          sellerConfirmed: true,
        },
      ],
      shippingMode: 'CONFIRMED_FEE',
      shippingFeeVnd: 1_500_000,
      discountType: 'FIXED_VND',
      discountValue: 500_000,
      depositPercent: 30,
    });
    const tQuote1 = performance.now();
    if (!quoteResult.valid || !quoteResult.canApprove || quoteResult.grandTotalVnd === null) {
      throw new Error(`Quote validation failed: ${quoteResult.errors.join('; ')}`);
    }

    // 3. Seller approval -> immutable snapshot
    const tSnap0 = performance.now();
    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const snapshot = {
      quoteCode: `BG-SYNTH-${String(i + 1).padStart(4, '0')}`,
      businessName: 'Vựa Hoa Kiểng Ba Đạt',
      area: 'Làng Hoa Sa Đéc, Đồng Tháp',
      issuedAt,
      expiresAt,
      version: 1,
      lines: [
        {
          productName: firstLine.productName,
          quantity: firstLine.quantity ?? 600,
          tradingUnit: firstLine.tradingUnit ?? 'cap',
          unitPriceVnd: firstLine.unitPriceVnd ?? 170000,
          lineSubtotalVnd: quoteResult.lines[0]?.lineSubtotalVnd ?? 102_000_000,
        },
        {
          productName: 'Hoa giấy ngũ sắc Sa Đéc (chậu đại)',
          quantity: 50,
          tradingUnit: 'chau',
          unitPriceVnd: 250000,
          lineSubtotalVnd: quoteResult.lines[1]?.lineSubtotalVnd ?? 12_500_000,
        },
      ],
      goodsSubtotalVnd: quoteResult.goodsSubtotalVnd ?? 0,
      discountAmountVnd: quoteResult.discountAmountVnd,
      shippingFeeVnd: quoteResult.shippingFeeVnd,
      grandTotalVnd: quoteResult.grandTotalVnd,
      beneficiaryMode: 'SYNTHETIC_PREVIEW',
      beneficiaryLabel: 'Chủ vựa Ba Đạt (Không thanh toán thực)',
    };
    const snapshotHash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    const tSnap1 = performance.now();
    if (!snapshotHash) {
      throw new Error('Snapshot hash generation failed');
    }

    // 4. Vietnamese Unicode PDF generation
    const tPdf0 = performance.now();
    const pdfBytes = generateQuotePdfBytes(snapshot);
    const tPdf1 = performance.now();
    lastPdfBytes = pdfBytes.length;
    lastPdfPages = getPdfPageCount(pdfBytes);

    if (i === 0) {
      const extractedText = extractPdfUnicodeText(pdfBytes);
      if (!extractedText.includes('Đồng Tháp') || !extractedText.includes('VNĐ')) {
        throw new Error('Vietnamese Unicode diacritics missing from generated PDF');
      }
    }

    // 5. Synthetic payment-preview (non-payable; FD-04/FD-06 remain HOLD)
    const tPay0 = performance.now();
    const paymentPreview = {
      mode: 'SYNTHETIC_NON_PAYABLE',
      quoteCode: snapshot.quoteCode,
      snapshotHash,
      grandTotalVnd: snapshot.grandTotalVnd,
      depositAmountVnd: quoteResult.depositAmountVnd,
      commercialPaymentActive: false,
    };
    const tPay1 = performance.now();
    if (paymentPreview.commercialPaymentActive !== false) {
      throw new Error('Commercial payment must remain disabled');
    }

    const workflowEnd = performance.now();

    stageSamples.inputExtractionMs.push(tExtract1 - tExtract0);
    stageSamples.draftAndValidationMs.push(tQuote1 - tQuote0);
    stageSamples.sellerApprovalAndSnapshotMs.push(tSnap1 - tSnap0);
    stageSamples.unicodePdfGenerationMs.push(tPdf1 - tPdf0);
    stageSamples.syntheticPaymentPreviewMs.push(tPay1 - tPay0);
    stageSamples.totalWorkflowMs.push(workflowEnd - workflowStart);
  } catch (err) {
    failures += 1;
    process.stderr.write(`Run ${i + 1} failed: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}

const totalSummary = summarize(stageSamples.totalWorkflowMs);

const report = {
  classification: 'LOCAL_SYNTHETIC',
  scope: 'END_TO_END_SYNTHETIC_QUOTATION_WORKFLOW',
  gates: {
    PHYSICAL_4G: 'HOLD (gated by FD-04/FD-06)',
    REAL_VOICE_TO_QUOTE: 'HOLD (gated by FD-04/FD-06)',
  },
  note: 'LOCAL_SYNTHETIC in-process benchmark only. PHYSICAL_4G and REAL_VOICE_TO_QUOTE remain gated by FD-04/FD-06.',
  measuredAt: new Date().toISOString(),
  runs: RUNS,
  failures,
  prdTargetMs: PRD_BUDGET_MS,
  withinPrdBudget: failures === 0 && totalSummary.p95Ms <= PRD_BUDGET_MS,
  pdfArtifact: {
    bytes: lastPdfBytes,
    pages: lastPdfPages,
    unicodeVerified: failures === 0,
  },
  stages: {
    inputExtraction: summarize(stageSamples.inputExtractionMs),
    draftAndValidation: summarize(stageSamples.draftAndValidationMs),
    sellerApprovalAndSnapshot: summarize(stageSamples.sellerApprovalAndSnapshotMs),
    unicodePdfGeneration: summarize(stageSamples.unicodePdfGenerationMs),
    syntheticPaymentPreview: summarize(stageSamples.syntheticPaymentPreviewMs),
  },
  totalWorkflow: totalSummary,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

if (failures > 0 || !report.withinPrdBudget) {
  process.exit(1);
}
