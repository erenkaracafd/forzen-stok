import type { Currency } from '@peder/contracts';
import {
  detectCurrency,
  normalizeTurkishText,
  parseTurkishDate,
  parseTurkishNumber
} from './normalizer.js';
import type {
  ExtractedPdfDocument,
  InvoiceParserStrategy,
  ParsedInvoiceLineItem,
  ParsedInvoiceMetadata,
  ParsedInvoiceResult
} from './types.js';

const KNOWN_UNITS = new Set([
  'adet', 'ad', 'kg', 'kilogram', 'gr', 'gram', 'lt', 'litre',
  'metre', 'mt', 'm', 'koli', 'paket', 'pkt', 'kutu', 'cift', 'çift',
  'takim', 'takım', 'ton', 'saat', 'ay', 'gun', 'gün', 'set'
]);

export class GibEArsivParser implements InvoiceParserStrategy {
  readonly id = 'gib_earsv_v1';
  readonly name = 'GİB E-Arşiv / E-Fatura Ayrıştırıcısı';
  readonly version = '1.0.0';

  canParse(doc: ExtractedPdfDocument): boolean {
    const text = doc.text.toUpperCase();
    const hasGibKeywords =
      text.includes('E-ARŞİV') ||
      text.includes('E-ARSIV') ||
      text.includes('E-FATURA') ||
      text.includes('GİB') ||
      text.includes('GIB') ||
      text.includes('ETTN') ||
      text.includes('ÖZELLEŞTİRME NO') ||
      text.includes('OZELLESTIRME NO');

    const hasStandardInvoiceNo = /\b([A-ZÇĞİÖŞÜ]{3}(?:20\d{2})\d{9})\b/i.test(doc.text);

    return hasGibKeywords || hasStandardInvoiceNo;
  }

  async parse(doc: ExtractedPdfDocument): Promise<ParsedInvoiceResult> {
    const text = doc.text;
    const warnings: string[] = [];

    // 1. Invoice Number (16-character official GIB format or explicit label)
    let invoiceNumber: string | null = null;
    const standardNoMatch = text.match(/\b([A-ZÇĞİÖŞÜ]{3}(?:20\d{2})\d{9})\b/i);
    if (standardNoMatch && standardNoMatch[1]) {
      invoiceNumber = standardNoMatch[1].toUpperCase();
    } else {
      const explicitNoMatch = text.match(/Fatura\s*No\s*[:.\s]\s*([A-Za-z0-9\-_/]+)/i);
      if (explicitNoMatch && explicitNoMatch[1]) {
        invoiceNumber = explicitNoMatch[1].trim().toUpperCase();
      }
    }

    // 2. Invoice Date
    let invoiceDate: string | null = null;
    const dateMatch = text.match(
      /(?:Fatura\s*Tarihi|Düzenlenme\s*Tarihi|Tarih)\s*[:.\s]*(\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})/i
    );
    if (dateMatch && dateMatch[1]) {
      invoiceDate = parseTurkishDate(dateMatch[1]);
    }
    if (!invoiceDate) {
      invoiceDate = parseTurkishDate(text);
    }

    // 3. ETTN
    let ettn: string | null = null;
    const ettnMatch = text.match(/ETTN\s*[:.\s]*([a-fA-F0-9-]{36})/i);
    if (ettnMatch && ettnMatch[1]) {
      ettn = ettnMatch[1].toLowerCase();
    }

    // 4. Supplier VKN/TCKN and Name
    let supplierTaxNumber: string | null = null;
    let supplierName: string | null = null;

    const vknMatches = [...text.matchAll(/(?:VKN|TCKN|Vergi\s*No|Vergi\s*Kimlik\s*No)\s*[:.\s]*(\d{10,11})\b/gi)];
    if (vknMatches.length > 0 && vknMatches[0]?.[1]) {
      // The first VKN in standard E-Arşiv header is the issuer/supplier
      supplierTaxNumber = vknMatches[0][1];
    } else {
      // Fallback: search for 10 or 11 digit standalone number in top third of text
      const topSlice = text.slice(0, Math.min(1000, text.length));
      const standaloneTax = topSlice.match(/\b(\d{10}|\d{11})\b/);
      if (standaloneTax && standaloneTax[1]) {
        supplierTaxNumber = standaloneTax[1];
      }
    }

    // Supplier Title search
    const titleMatch = text.match(
      /([A-ZÇĞİÖŞÜa-zçğıöşü0-9\s.,'-]+(?:SANAYİ|SANAYI|TİCARET|TICARET|LTD|A\.Ş\.|AŞ|ŞTİ|STI|OTOMOTİV|OTOMOTIV)[A-ZÇĞİÖŞÜa-zçğıöşü0-9\s.,'-]*)/i
    );
    if (titleMatch && titleMatch[1]) {
      supplierName = normalizeTurkishText(titleMatch[1]).slice(0, 150);
    }

    // 5. Currency
    const currency: Currency = detectCurrency(text);

    // 6. Financial Totals
    let totalAmount: string | null = null;
    let totalVat: string | null = null;
    let totalDiscount: string | null = null;

    const totalMatch = text.match(
      /(?:Ödenecek\s*Tutar|Genel\s*Toplam|Vergiler\s*Dahil\s*Toplam|Toplam\s*Tutar)\s*[:.\s]*([0-9.,]+)/i
    );
    if (totalMatch && totalMatch[1]) {
      totalAmount = parseTurkishNumber(totalMatch[1]);
    }

    const vatMatch = text.match(
      /(?:Hesaplanan\s*KDV|Toplam\s*KDV|KDV\s*Tutarı)\s*[:.\s]*([0-9.,]+)/i
    );
    if (vatMatch && vatMatch[1]) {
      totalVat = parseTurkishNumber(vatMatch[1]);
    }

    const discountMatch = text.match(
      /(?:Toplam\s*İskonto|Toplam\s*Iskonto|İskonto\s*Tutarı)\s*[:.\s]*([0-9.,]+)/i
    );
    if (discountMatch && discountMatch[1]) {
      totalDiscount = parseTurkishNumber(discountMatch[1]);
    }

    // 7. Parse Line Items
    const items = this.parseLineItems(doc, currency);

    if (items.length === 0) {
      warnings.push('Faturada satır kalemi tespit edilemedi.');
    }

    // Overall confidence calculation
    let confidence = 0.5;
    if (invoiceNumber) confidence += 0.15;
    if (invoiceDate) confidence += 0.1;
    if (supplierTaxNumber) confidence += 0.1;
    if (totalAmount) confidence += 0.1;
    if (items.length > 0) {
      const avgItemConf = items.reduce((acc, it) => acc + it.confidence, 0) / items.length;
      confidence = Math.min(1.0, (confidence + avgItemConf) / 2 + 0.1);
    }
    confidence = Math.round(confidence * 100) / 100;

    const metadata: ParsedInvoiceMetadata = {
      invoiceNumber,
      invoiceDate,
      supplierTaxNumber,
      supplierName,
      currency,
      totalAmount,
      totalVat,
      totalDiscount,
      ettn,
      parserType: this.id,
      parserVersion: this.version,
      confidence,
      warnings
    };

    return {
      metadata,
      items
    };
  }

  private parseLineItems(doc: ExtractedPdfDocument, currency: Currency): ParsedInvoiceLineItem[] {
    const results: ParsedInvoiceLineItem[] = [];

    // Attempt layout-based parsing using lines
    const lines = doc.text.split(/[\r\n]+/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]?.trim();
      if (!line) continue;

      // Check if line looks like a tabular row:
      // Pattern: starts with optional index [1-9][0-9]?, followed by description, numbers, unit, and prices
      // E.g.: "1 FB-900 Fren Balatası Takımı 4 Adet 450,00 1.800,00"
      // or: "Fren Balatası Takımı 4 adet 450.00"
      const parsedRow = this.parseTableRow(line, currency);
      if (parsedRow) {
        results.push(parsedRow);
      }
    }

    // If lines didn't yield items, try positional items if available
    if (results.length === 0 && doc.items.length > 0) {
      const reconstructedLines = this.groupItemsIntoLines(doc.items);
      for (const recLine of reconstructedLines) {
        const parsedRow = this.parseTableRow(recLine, currency);
        if (parsedRow) {
          results.push(parsedRow);
        }
      }
    }

    return results;
  }

  private parseTableRow(rawLine: string, _currency: Currency): ParsedInvoiceLineItem | null {
    const line = normalizeTurkishText(rawLine);
    if (!line || line.length < 5) return null;

    // Skip known header / footer rows
    const upper = line.toUpperCase();
    if (
      upper.includes('SIRA NO') ||
      upper.includes('MAL HİZMET') ||
      upper.includes('MAL HIZMET') ||
      upper.includes('GENEL TOPLAM') ||
      upper.includes('ÖDENECEK') ||
      upper.includes('ODENECEK') ||
      upper.includes('ARA TOPLAM') ||
      upper.includes('TOPLAM KDV') ||
      upper.includes('YAZI İLE') ||
      upper.includes('YAZI ILE') ||
      upper.includes('IBAN') ||
      upper.includes('BANKA')
    ) {
      return null;
    }

    // Tokenize
    const tokens = line.split(' ');
    if (tokens.length < 3) return null;

    // Find numeric tokens that could be quantity, price, or total
    const numericIndices: number[] = [];
    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx];
      if (tok && parseTurkishNumber(tok) !== null) {
        numericIndices.push(idx);
      }
    }

    // A valid invoice row typically has at least a quantity and a unit price or total
    if (numericIndices.length < 2) return null;

    // Find optional leading index (e.g. "1" or "01")
    let startIndex = 0;
    if (tokens[0] && /^\d{1,3}$/.test(tokens[0]) && numericIndices[0] === 0) {
      startIndex = 1;
      numericIndices.shift(); // Remove row index from price/qty candidates
    }

    if (numericIndices.length < 2) return null;

    // The last numeric tokens are typically:
    // [Quantity] [Unit?] [UnitPrice] [Discount?] [VAT?] [Total]
    const lastNumIdx = numericIndices[numericIndices.length - 1]!;
    const secondLastNumIdx = numericIndices[numericIndices.length - 2]!;

    // Find unit between numbers if present
    let unit: string | null = null;
    let unitTokenIdx = -1;

    for (let idx = startIndex; idx < tokens.length; idx++) {
      const t = tokens[idx]?.toLowerCase();
      if (t && KNOWN_UNITS.has(t)) {
        unit = t;
        unitTokenIdx = idx;
        break;
      }
    }

    let qtyTokenIdx = -1;
    let priceTokenIdx = -1;
    let totalTokenIdx = -1;

    if (unitTokenIdx !== -1 && unitTokenIdx > startIndex && unitTokenIdx < tokens.length - 1) {
      // Unit is found: quantity precedes unit, unit price follows unit
      if (numericIndices.includes(unitTokenIdx - 1)) {
        qtyTokenIdx = unitTokenIdx - 1;
      }
      if (numericIndices.includes(unitTokenIdx + 1)) {
        priceTokenIdx = unitTokenIdx + 1;
      }
      if (numericIndices.length > 0 && numericIndices[numericIndices.length - 1]! > unitTokenIdx) {
        totalTokenIdx = numericIndices[numericIndices.length - 1]!;
      }
    }

    // Fallback if unit anchoring did not resolve both qty and price
    if (qtyTokenIdx === -1 || priceTokenIdx === -1) {
      if (numericIndices.length >= 3) {
        qtyTokenIdx = numericIndices[0]!;
        priceTokenIdx = numericIndices[1]!;
        totalTokenIdx = lastNumIdx;
      } else {
        qtyTokenIdx = secondLastNumIdx;
        priceTokenIdx = lastNumIdx;
      }
    }

    const rawQty = tokens[qtyTokenIdx] ? parseTurkishNumber(tokens[qtyTokenIdx]) : '1';
    const rawPrice = tokens[priceTokenIdx] ? parseTurkishNumber(tokens[priceTokenIdx]) : null;
    const rawTotal = totalTokenIdx !== -1 && tokens[totalTokenIdx] ? parseTurkishNumber(tokens[totalTokenIdx]) : null;

    if (!rawPrice || Number(rawPrice) < 0) return null;

    // Description is all tokens between startIndex and qtyTokenIdx
    const descTokens = tokens.slice(startIndex, qtyTokenIdx);
    const description = descTokens.join(' ').trim();

    if (!description || description.length < 2) {
      // If description was empty, check if qty was somewhere else
      return null;
    }

    // Extract product code if description begins with a code-like pattern (e.g. "FB-900 Fren Balatası")
    let rawProductCode: string | null = null;
    let rawProductName = description;

    const codeMatch = description.match(/^([A-Za-z0-9\-_]{3,20})\s+(.+)$/);
    if (codeMatch && codeMatch[1] && codeMatch[2] && !/^(ve|ile|için|icin|veya)$/i.test(codeMatch[1])) {
      rawProductCode = codeMatch[1].toUpperCase();
      rawProductName = codeMatch[2].trim();
    }

    const warnings: string[] = [];
    let confidence = 0.85;

    if (rawProductCode) confidence += 0.05;
    if (unit) confidence += 0.05;

    // Verify mathematical consistency if total exists
    if (rawQty && rawPrice && rawTotal) {
      const expectedTotal = Number(rawQty) * Number(rawPrice);
      const actualTotal = Number(rawTotal);
      if (Math.abs(expectedTotal - actualTotal) > 0.05) {
        warnings.push(`Hesaplanan satır tutarı (${expectedTotal.toFixed(2)}) okunan toplamla (${actualTotal.toFixed(2)}) uyuşmuyor.`);
        confidence = Math.max(0.6, confidence - 0.15);
      } else {
        confidence = Math.min(1.0, confidence + 0.05);
      }
    }

    return {
      rawProductName,
      rawProductCode,
      quantity: rawQty ?? '1',
      unit: unit ?? 'adet',
      unitPrice: rawPrice,
      total: rawTotal,
      confidence: Math.round(confidence * 100) / 100,
      warnings
    };
  }

  private groupItemsIntoLines(items: ExtractedPdfDocument['items']): string[] {
    // Group by page and vertical Y coordinate within 4-point tolerance
    const linesMap = new Map<string, Array<{ x: number; str: string }>>();

    for (const it of items) {
      const lineKey = `${it.page}_${Math.round(it.y / 4) * 4}`;
      const existing = linesMap.get(lineKey) ?? [];
      existing.push({ x: it.x, str: it.str });
      linesMap.set(lineKey, existing);
    }

    const lines: string[] = [];
    for (const entry of linesMap.values()) {
      // Sort left to right
      entry.sort((a, b) => a.x - b.x);
      const lineText = entry.map((e) => e.str.trim()).filter(Boolean).join(' ');
      if (lineText) lines.push(lineText);
    }

    return lines;
  }
}
