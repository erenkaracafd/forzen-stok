import { describe, expect, it } from 'vitest';
import {
  detectCurrency,
  normalizeTurkishText,
  parseTurkishDate,
  parseTurkishNumber
} from '../src/normalizer.js';

describe('Turkish Normalizer', () => {
  describe('parseTurkishNumber', () => {
    it('parses European / Turkish style with comma decimal and dot thousands', () => {
      expect(parseTurkishNumber('1.250,50')).toBe('1250.50');
      expect(parseTurkishNumber('1.250,50 TL')).toBe('1250.50');
      expect(parseTurkishNumber('450,00')).toBe('450.00');
      expect(parseTurkishNumber('12,50')).toBe('12.50');
      expect(parseTurkishNumber('0,75')).toBe('0.75');
    });

    it('parses standard dot decimal numbers', () => {
      expect(parseTurkishNumber('1250.50')).toBe('1250.50');
      expect(parseTurkishNumber('450.00')).toBe('450.00');
      expect(parseTurkishNumber('12.5')).toBe('12.5');
    });

    it('parses US style with comma thousands and dot decimal', () => {
      expect(parseTurkishNumber('1,250.50')).toBe('1250.50');
    });

    it('handles currency signs and spaces', () => {
      expect(parseTurkishNumber('₺ 3.600,00')).toBe('3600.00');
      expect(parseTurkishNumber('€ 45,90')).toBe('45.90');
      expect(parseTurkishNumber('$ 120.00')).toBe('120.00');
    });

    it('returns null for invalid inputs', () => {
      expect(parseTurkishNumber(null)).toBeNull();
      expect(parseTurkishNumber('')).toBeNull();
      expect(parseTurkishNumber('abc')).toBeNull();
    });
  });

  describe('parseTurkishDate', () => {
    it('parses DD/MM/YYYY and DD.MM.YYYY', () => {
      expect(parseTurkishDate('14/09/2024')).toBe('2024-09-14');
      expect(parseTurkishDate('14.09.2024')).toBe('2024-09-14');
      expect(parseTurkishDate('01-05-2023')).toBe('2023-05-01');
    });

    it('parses ISO YYYY-MM-DD', () => {
      expect(parseTurkishDate('2024-09-14')).toBe('2024-09-14');
    });

    it('parses Turkish month names', () => {
      expect(parseTurkishDate('14 Eylül 2024')).toBe('2024-09-14');
      expect(parseTurkishDate('1 Ocak 2025')).toBe('2025-01-01');
    });

    it('returns null for unparseable dates', () => {
      expect(parseTurkishDate(null)).toBeNull();
      expect(parseTurkishDate('invalid date string')).toBeNull();
    });
  });

  describe('detectCurrency', () => {
    it('detects EUR and USD', () => {
      expect(detectCurrency('Toplam: 100 EUR')).toBe('EUR');
      expect(detectCurrency('Birim Fiyat: 50 €')).toBe('EUR');
      expect(detectCurrency('Total: $ 250')).toBe('USD');
      expect(detectCurrency('100 USD')).toBe('USD');
    });

    it('defaults to TRY', () => {
      expect(detectCurrency('Toplam: 1500 TL')).toBe('TRY');
      expect(detectCurrency('Toplam: 1500 ₺')).toBe('TRY');
      expect(detectCurrency('Toplam: 1500')).toBe('TRY');
    });
  });

  describe('normalizeTurkishText', () => {
    it('collapses whitespaces and trims', () => {
      expect(normalizeTurkishText('  Örnek   Firma \n\t Ltd.   Şti. ')).toBe('Örnek Firma Ltd. Şti.');
    });
  });
});

