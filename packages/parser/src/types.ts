import type { Currency } from '@peder/contracts';

export interface ExtractedPdfItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
}

export interface ExtractedPdfDocument {
  totalPages: number;
  text: string;
  pages: string[];
  items: ExtractedPdfItem[];
}

export interface ParsedInvoiceLineItem {
  rawProductName: string;
  rawProductCode?: string | null;
  quantity: string;
  unit?: string | null;
  unitPrice: string;
  grossUnitPrice?: string | null;
  discount?: string | null;
  vat?: string | null;
  total?: string | null;
  confidence: number;
  warnings: string[];
  canonicalProductId?: string | null;
  supplierProductId?: string | null;
}

export interface ParsedInvoiceMetadata {
  invoiceNumber: string | null;
  invoiceDate: string | null;
  supplierTaxNumber: string | null;
  supplierName: string | null;
  currency: Currency | null;
  totalAmount: string | null;
  totalVat: string | null;
  totalDiscount: string | null;
  ettn: string | null;
  parserType: string;
  parserVersion: string;
  confidence: number;
  warnings: string[];
}

export interface ParsedInvoiceResult {
  metadata: ParsedInvoiceMetadata;
  items: ParsedInvoiceLineItem[];
  matchedSupplierId?: string | null;
}

export interface InvoiceParserStrategy {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  canParse(doc: ExtractedPdfDocument): boolean;
  parse(doc: ExtractedPdfDocument): Promise<ParsedInvoiceResult>;
}

