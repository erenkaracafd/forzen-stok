import { extractPdf } from './extractPdf.js';
import { GenericTableParser } from './genericTableParser.js';
import { GibEArsivParser } from './gibEArsivParser.js';
import type {
  ExtractedPdfDocument,
  InvoiceParserStrategy,
  ParsedInvoiceResult
} from './types.js';

export interface ParsePdfOptions {
  forcedParserType?: string | null | undefined;
}

export class InvoiceParserEngine {
  private strategies: InvoiceParserStrategy[] = [];

  constructor(customStrategies?: InvoiceParserStrategy[]) {
    if (customStrategies && customStrategies.length > 0) {
      this.strategies.push(...customStrategies);
    }
    // Default strategies: GİB E-Arşiv first, then generic fallback
    this.strategies.push(new GibEArsivParser());
    this.strategies.push(new GenericTableParser());
  }

  registerStrategy(strategy: InvoiceParserStrategy): void {
    // Prepend custom strategies so they get evaluated first
    this.strategies.unshift(strategy);
  }

  getAvailableParsers(): Array<{ id: string; name: string; version: string }> {
    return this.strategies.map((s) => ({ id: s.id, name: s.name, version: s.version }));
  }

  async parse(pdfBuffer: Uint8Array, options?: ParsePdfOptions): Promise<ParsedInvoiceResult> {
    const doc: ExtractedPdfDocument = await extractPdf(pdfBuffer);
    return this.parseDocument(doc, options);
  }

  async parseDocument(doc: ExtractedPdfDocument, options?: ParsePdfOptions): Promise<ParsedInvoiceResult> {
    if (options?.forcedParserType) {
      const forced = this.strategies.find((s) => s.id === options.forcedParserType);
      if (forced) {
        return forced.parse(doc);
      }
    }

    // Evaluate strategies in order
    for (const strategy of this.strategies) {
      if (strategy.canParse(doc)) {
        const result = await strategy.parse(doc);
        // If specialized strategy found items, return it
        if (result.items.length > 0 || strategy.id !== 'gib_earsv_v1') {
          return result;
        }
      }
    }

    // Fallback: use generic parser
    const fallback = this.strategies.find((s) => s.id === 'generic_table_v1') ?? this.strategies[0]!;
    return fallback.parse(doc);
  }
}

export const defaultInvoiceParserEngine = new InvoiceParserEngine();
