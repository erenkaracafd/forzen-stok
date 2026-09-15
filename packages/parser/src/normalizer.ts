import type { Currency } from '@peder/contracts';

const TURKISH_MONTHS: Record<string, string> = {
  ocak: '01',
  subat: '02',
  şubat: '02',
  mart: '03',
  nisan: '04',
  mayis: '05',
  mayıs: '05',
  haziran: '06',
  temmuz: '07',
  agustos: '08',
  ağustos: '08',
  eylul: '09',
  eylül: '09',
  ekim: '10',
  kasim: '11',
  kasım: '11',
  aralik: '12',
  aralık: '12'
};

/**
 * Normalizes Turkish text, collapsing multi-spaces and trimming.
 */
export function normalizeTurkishText(text: string): string {
  if (!text) return '';
  return text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Parses Turkish/European formatted numbers into standard decimal strings.
 * Examples:
 *   "1.250,50 TL" -> "1250.50"
 *   "450,00" -> "450.00"
 *   "1,250.50" -> "1250.50"
 *   "12,5" -> "12.5"
 *   "100" -> "100"
 */
export function parseTurkishNumber(input: string | null | undefined): string | null {
  if (!input) return null;
  let clean = input.trim();

  // Strip currency symbols, percentages, and enclosing brackets
  clean = clean.replace(/^[₺€$*%\s()]+|[₺€$*%\s()]+$/g, '').trim();
  clean = clean.replace(/\b(TL|TRY|EUR|USD|tl|try|eur|usd)\b/g, '').trim();

  // If there are still letters, hyphens, or invalid characters, this is not a numeric token (e.g. 5W-30, 24V)
  if (/[a-zA-ZçğıöşüÇĞİÖŞÜ_-]/.test(clean)) {
    return null;
  }

  // Must strictly match optional sign followed by digits and separators
  if (!/^-?[\d.,]+$/.test(clean)) {
    return null;
  }

  if (clean === '-' || clean === '.' || clean === ',') return null;

  const hasComma = clean.includes(',');
  const hasDot = clean.includes('.');

  let normalized = clean;

  if (hasComma && hasDot) {
    const lastComma = clean.lastIndexOf(',');
    const lastDot = clean.lastIndexOf('.');
    if (lastComma > lastDot) {
      // European/Turkish style: 1.250,50
      normalized = clean.replace(/\./g, '').replace(',', '.');
    } else {
      // US style: 1,250.50
      normalized = clean.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Only comma: 1250,50 or 450,00 or 12,5
    normalized = clean.replace(',', '.');
  } else if (hasDot) {
    // Only dot: check if it's a thousands separator like 1.000 or decimal like 12.50
    const parts = clean.split('.');
    if (parts.length === 2 && parts[1]?.length === 3 && Number(parts[0]) > 0 && !clean.startsWith('0.')) {
      // Ambiguous between 1.000 (thousand) and 1.500 (unit price 1.5).
      // If preceding digits > 999 or has multiple dots, definitely thousands.
      // If it's a single dot with 3 digits, we leave as decimal if < 10, otherwise standardise.
      normalized = clean;
    } else if (parts.length > 2) {
      // Multiple dots: 1.000.000
      normalized = clean.replace(/\./g, '');
    } else {
      normalized = clean;
    }
  }

  const num = Number(normalized);
  if (isNaN(num)) return null;

  return normalized;
}

/**
 * Parses date strings into standard ISO YYYY-MM-DD.
 * Examples:
 *   "14/09/2024" -> "2024-09-14"
 *   "14.09.2024" -> "2024-09-14"
 *   "2024-09-14" -> "2024-09-14"
 *   "14 Eylül 2024" -> "2024-09-14"
 */
export function parseTurkishDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const clean = input.trim();

  // Pattern: YYYY-MM-DD
  const isoMatch = clean.match(/\b(20\d{2})[-/.](0[1-9]|1[0-2])[-/.](0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch && isoMatch[1] && isoMatch[2] && isoMatch[3]) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // Pattern: DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const trMatch = clean.match(/\b(0[1-9]|[12]\d|3[01])[-/.](0[1-9]|1[0-2])[-/.](20\d{2})\b/);
  if (trMatch && trMatch[1] && trMatch[2] && trMatch[3]) {
    return `${trMatch[3]}-${trMatch[2]}-${trMatch[1]}`;
  }

  // Pattern with Turkish month names: 14 Eylül 2024
  const namedMatch = clean.match(/\b(0?[1-9]|[12]\d|3[01])\s+([a-zA-ZçğıöşüÇĞİÖŞÜ]+)\s+(20\d{2})\b/);
  if (namedMatch && namedMatch[1] && namedMatch[2] && namedMatch[3]) {
    const day = namedMatch[1].padStart(2, '0');
    const monthKey = namedMatch[2].toLowerCase();
    const month = TURKISH_MONTHS[monthKey];
    const year = namedMatch[3];
    if (month) {
      return `${year}-${month}-${day}`;
    }
  }

  return null;
}

/**
 * Detects currency from text context. Defaults to TRY.
 */
export function detectCurrency(text: string): Currency {
  if (!text) return 'TRY';
  const upper = text.toUpperCase();
  if (upper.includes('EUR') || text.includes('€')) return 'EUR';
  if (upper.includes('USD') || text.includes('$')) return 'USD';
  return 'TRY';
}
