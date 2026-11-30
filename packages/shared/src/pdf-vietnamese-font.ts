/**
 * Pure runtime-compatible Vietnamese Unicode PDF 1.4 builder.
 * Works identically in Node 22 and Cloudflare workerd (pure Uint8Array, zero node:fs, zero native canvas).
 *
 * Uses a Type0 composite font (/Encoding /Identity-H) with a CIDFontType2 descendant
 * and an Adobe-Identity-UCS /ToUnicode CMap so every Vietnamese diacritic (NFC-normalized)
 * is preserved verbatim as UTF-16BE hex strings and remains extractable.
 */

export interface UnicodePdfLine {
  text: string;
  fontSize?: number;
}

export interface UnicodePdfDocumentInput {
  title: string;
  author: string;
  subject: string;
  continuationHeader: string;
  footerPrefix: string;
  lines: UnicodePdfLine[];
}

const A4_WIDTH = 595;
const A4_HEIGHT = 842;
const MARGIN_LEFT = 48;
const TOP_Y = 792;
const BOTTOM_Y = 68;
const DEFAULT_FONT_SIZE = 11;
const LINE_HEIGHT = 16;
const MAX_CHARS_PER_LINE = 78;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('latin1');

/**
 * Normalize text to Unicode NFC so NFC and NFD Vietnamese inputs produce identical PDF output.
 */
export function normalizeVietnameseText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '  ');
}

/**
 * Wrap a single NFC-normalized Vietnamese line to fit A4 width without splitting words unnecessarily.
 */
export function wrapUnicodeLine(input: string, maxChars: number = MAX_CHARS_PER_LINE): string[] {
  const normalized = normalizeVietnameseText(input);
  const paragraphs = normalized.split('\n');
  const wrapped: string[] = [];

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      wrapped.push(para);
      continue;
    }

    const words = para.split(' ');
    let current = '';

    for (const word of words) {
      if (word.length > maxChars) {
        if (current.length > 0) {
          wrapped.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += maxChars) {
          wrapped.push(word.slice(i, i + maxChars));
        }
        continue;
      }

      const candidate = current.length === 0 ? word : `${current} ${word}`;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        if (current.length > 0) {
          wrapped.push(current);
        }
        current = word;
      }
    }

    if (current.length > 0) {
      wrapped.push(current);
    }
  }

  return wrapped;
}

/**
 * Encode an NFC-normalized string as uppercase UTF-16BE hex (no BOM) for PDF Identity-H text operators.
 */
export function encodePdfUtf16BeHex(input: string): string {
  const normalized = normalizeVietnameseText(input);
  let hex = '';
  for (let i = 0; i < normalized.length; i += 1) {
    hex += normalized.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  }
  return hex;
}

/**
 * Encode an NFC-normalized string as a PDF UTF-16BE hex string with BOM (<FEFF...>) for /Info metadata.
 */
export function encodePdfInfoString(input: string): string {
  return `<FEFF${encodePdfUtf16BeHex(input)}>`;
}

function buildToUnicodeCMap(): string {
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    '1 beginbfrange',
    '<0000> <FFFF> <0000>',
    'endbfrange',
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
}

function paginateLines(
  lines: UnicodePdfLine[],
  continuationHeader: string,
): UnicodePdfLine[][] {
  const expanded: UnicodePdfLine[] = [];
  for (const entry of lines) {
    const fontSize = entry.fontSize ?? DEFAULT_FONT_SIZE;
    const maxChars = fontSize > DEFAULT_FONT_SIZE ? 62 : MAX_CHARS_PER_LINE;
    const wrapped = wrapUnicodeLine(entry.text, maxChars);
    for (const part of wrapped) {
      expanded.push({ text: part, fontSize });
    }
  }

  const pages: UnicodePdfLine[][] = [];
  let currentPage: UnicodePdfLine[] = [];
  let y = TOP_Y;

  for (const item of expanded) {
    const step = item.fontSize && item.fontSize > DEFAULT_FONT_SIZE ? LINE_HEIGHT + 4 : LINE_HEIGHT;
    if (y - step < BOTTOM_Y && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [
        { text: continuationHeader, fontSize: 10 },
        { text: '------------------------------------------------------------', fontSize: 10 },
      ];
      y = TOP_Y - LINE_HEIGHT * 2;
    }
    currentPage.push(item);
    y -= step;
  }

  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  return pages;
}

function buildPageContentStream(
  pageLines: UnicodePdfLine[],
  pageIndex: number,
  totalPages: number,
  footerPrefix: string,
): string {
  const ops: string[] = ['BT'];
  let y = TOP_Y;
  let activeFontSize = 0;

  for (const line of pageLines) {
    const fontSize = line.fontSize ?? DEFAULT_FONT_SIZE;
    const step = fontSize > DEFAULT_FONT_SIZE ? LINE_HEIGHT + 4 : LINE_HEIGHT;
    if (fontSize !== activeFontSize) {
      ops.push(`/F1 ${fontSize} Tf`);
      activeFontSize = fontSize;
    }
    ops.push(`1 0 0 1 ${MARGIN_LEFT} ${y} Tm`);
    ops.push(`<${encodePdfUtf16BeHex(line.text)}> Tj`);
    y -= step;
  }

  const footerText = `${normalizeVietnameseText(footerPrefix)} | Trang ${pageIndex + 1}/${totalPages}`;
  ops.push('/F1 9 Tf');
  ops.push(`1 0 0 1 ${MARGIN_LEFT} 36 Tm`);
  ops.push(`<${encodePdfUtf16BeHex(footerText)}> Tj`);
  ops.push('ET');

  return ops.join('\n');
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.length;
  }
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Build a multi-page A4 PDF 1.4 binary with Type0/CIDFontType2 + /ToUnicode CMap
 * preserving full Vietnamese Unicode text.
 */
export function buildVietnameseUnicodePdf(doc: UnicodePdfDocumentInput): Uint8Array {
  const pages = paginateLines(doc.lines, doc.continuationHeader);
  const totalPages = pages.length;

  // Fixed object numbers:
  // 1: Catalog
  // 2: Pages
  // 3: Type0 Font (/F1)
  // 4: CIDFontType2
  // 5: FontDescriptor
  // 6: ToUnicode CMap stream
  // 7: Info dictionary
  // 8..: Alternating Page object and Content stream object for each page
  const pageObjNums: number[] = [];
  const dynamicObjects: string[] = [];

  for (let i = 0; i < totalPages; i += 1) {
    const pageObjNum = 8 + i * 2;
    const contentObjNum = pageObjNum + 1;
    pageObjNums.push(pageObjNum);

    const stream = buildPageContentStream(
      pages[i] ?? [],
      i,
      totalPages,
      doc.footerPrefix,
    );
    const streamBytes = textEncoder.encode(stream).length;

    dynamicObjects.push(
      `${pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${A4_HEIGHT}] /Contents ${contentObjNum} 0 R /Resources << /Font << /F1 3 0 R >> >> >> endobj`,
    );
    dynamicObjects.push(
      `${contentObjNum} 0 obj << /Length ${streamBytes} >> stream\n${stream}\nendstream endobj`,
    );
  }

  const cmapStream = buildToUnicodeCMap();
  const cmapByteLength = textEncoder.encode(cmapStream).length;

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    `2 0 obj << /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >> endobj`,
    '3 0 obj << /Type /Font /Subtype /Type0 /BaseFont /SaDecBloomUnicode /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /CIDFontType2 /BaseFont /SaDecBloomUnicode /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW 600 >> endobj',
    '5 0 obj << /Type /FontDescriptor /FontName /SaDecBloomUnicode /Flags 32 /FontBBox [-100 -250 1100 950] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >> endobj',
    `6 0 obj << /Length ${cmapByteLength} >> stream\n${cmapStream}\nendstream endobj`,
    `7 0 obj << /Title ${encodePdfInfoString(doc.title)} /Author ${encodePdfInfoString(doc.author)} /Subject ${encodePdfInfoString(doc.subject)} /Creator ${encodePdfInfoString('SaDecBloom Seller OS')} /Producer (SaDecBloom Unicode PDF 1.4 Engine) >> endobj`,
    ...dynamicObjects,
  ];

  // Binary PDF 1.4 header (%PDF-1.4 followed by 4 high-bit bytes per PDF spec)
  const headerBytes = new Uint8Array([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
    0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // %\xE2\xE3\xCF\xD3\n
  ]);

  const chunks: Uint8Array[] = [headerBytes];
  let byteOffset = headerBytes.length;
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(byteOffset);
    const encoded = textEncoder.encode(`${obj}\n`);
    chunks.push(encoded);
    byteOffset += encoded.length;
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer << /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  chunks.push(textEncoder.encode(xref));
  return concatUint8Arrays(chunks);
}

/**
 * Decode UTF-16BE hex text operators (<XXXX...> Tj) from a PDF generated by buildVietnameseUnicodePdf.
 * Useful for deterministic verification of Vietnamese diacritics and numbers in tests.
 */
export function extractPdfUnicodeText(pdfBytes: Uint8Array): string {
  const raw = textDecoder.decode(pdfBytes);
  const lines: string[] = [];
  const regex = /<([0-9A-Fa-f]+)>\s*Tj/g;
  let match: RegExpExecArray | null = regex.exec(raw);

  while (match !== null) {
    const hex = match[1] ?? '';
    let decoded = '';
    for (let i = 0; i + 4 <= hex.length; i += 4) {
      const codeUnit = Number.parseInt(hex.slice(i, i + 4), 16);
      decoded += String.fromCharCode(codeUnit);
    }
    lines.push(decoded);
    match = regex.exec(raw);
  }

  return lines.join('\n');
}

/**
 * Read the declared /Pages /Count N value from a PDF binary.
 */
export function getPdfPageCount(pdfBytes: Uint8Array): number {
  const raw = textDecoder.decode(pdfBytes);
  const match = raw.match(/\/Type\s+\/Pages[\s\S]*?\/Count\s+(\d+)/);
  return match && match[1] ? Number.parseInt(match[1], 10) : 0;
}
