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

export class GenericTableParser implements InvoiceParserStrategy {
  readonly id = 'generic_table_v1';
  readonly name = 'Genel Tablo Ayrıştırıcısı (Heuristic Fallback)';
  readonly version = '1.0.0';

  canParse(_doc: ExtractedPdfDocument): boolean {
    return true; // Always available as fallback
  }

  async parse(doc: ExtractedPdfDocument): Promise<ParsedInvoiceResult> {
    const text = doc.text;
    const warnings: string[] = [];

    // 1. Invoice Number heuristic
    let invoiceNumber: string | null = null;
    const noMatch = text.match(/(?:Fatura\s*No|Invoice\s*No|Doc\s*No|Belge\s*No|No)\s*[:.\s#]*([A-Za-z0-9\-_/]+)/i);
    if (noMatch && noMatch[1]) {
      invoiceNumber = noMatch[1].trim().toUpperCase();
    }

    // 2. Invoice Date heuristic
    const invoiceDate = parseTurkishDate(text);

    // 3. Currency
    const currency: Currency = detectCurrency(text);

    // 4. Total Amount heuristic
    let totalAmount: string | null = null;
    const totalMatch = text.match(/(?:Toplam|Total|Grand\s*Total|Tutar|Ödenecek)\s*[:.\s]*([0-9.,]+)/i);
    if (totalMatch && totalMatch[1]) {
      totalAmount = parseTurkishNumber(totalMatch[1]);
    }

    // 5. Line items extraction
    const items: ParsedInvoiceLineItem[] = [];
    const lines = text.split(/[\r\n]+/);

    for (const rawLine of lines) {
      const line = normalizeTurkishText(rawLine);
      if (!line || line.length < 6) continue;

      // Skip obvious non-item lines
      const upper = line.toUpperCase();
      if (
        upper.includes('TOPLAM') ||
        upper.includes('TOTAL') ||
        upper.includes('VERGİ') ||
        upper.includes('TAX') ||
        upper.includes('TARİH') ||
        upper.includes('DATE') ||
        upper.includes('SAYFA') ||
        upper.includes('PAGE')
      ) {
        continue;
      }

      // Look for lines ending with numbers: [Text Description] [Qty] [Price]
      const tokens = line.split(' ');
      if (tokens.length < 3) continue;

      const lastToken = tokens[tokens.length - 1];
      const secondLastToken = tokens[tokens.length - 2];

      const price = lastToken ? parseTurkishNumber(lastToken) : null;
      const qty = secondLastToken ? parseTurkishNumber(secondLastToken) : null;

      if (price && Number(price) > 0) {
        const name = (qty && Number(qty) > 0 && tokens.length >= 3)
          ? tokens.slice(0, tokens.length - 2).join(' ').trim()
          : tokens.slice(0, tokens.length - 1).join(' ').trim();
        const quantity = (qty && Number(qty) > 0 && tokens.length >= 3) ? qty : '1';

        if (name.length >= 2 && !/^\d+$/.test(name)) {
          items.push({
            rawProductName: name,
            quantity,
            unit: 'adet',
            unitPrice: price,
            confidence: 0.7,
            warnings: ['Genel tablo ayrıştırıcısı ile çıkarıldı; alanları doğrulayın.']
          });
        }
      }
    }

    if (items.length === 0) {
      warnings.push('Genel tablo ayrıştırıcısı satır kalemi tespit edemedi.');
    }

    const metadata: ParsedInvoiceMetadata = {
      invoiceNumber,
      invoiceDate,
      supplierTaxNumber: null,
      supplierName: null,
      currency,
      totalAmount,
      totalVat: null,
      totalDiscount: null,
      ettn: null,
      parserType: this.id,
      parserVersion: this.version,
      confidence: items.length > 0 ? 0.7 : 0.4,
      warnings
    };

    return {
      metadata,
      items
    };
  }
}
