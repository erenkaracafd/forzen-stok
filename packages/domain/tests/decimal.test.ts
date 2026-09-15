import { describe, expect, it } from 'vitest';
import {
  addDecimals,
  compareDecimals,
  comparePrices,
  divideDecimals,
  multiplyDecimals,
  roundDecimal,
  subtractDecimals
} from '../src/decimal.js';

describe('decimal arithmetic and rounding policy', () => {
  it('adds decimal strings without floating point drift', () => {
    expect(addDecimals('0.1', '0.2', 2)).toBe('0.30');
    expect(addDecimals('12.3456', '87.6543', 4)).toBe('99.9999');
    expect(addDecimals('100.5', '0.5', 2)).toBe('101.00');
  });

  it('subtracts decimal strings with correct sign', () => {
    expect(subtractDecimals('10.00', '3.50', 2)).toBe('6.50');
    expect(subtractDecimals('3.50', '10.00', 2)).toBe('-6.50');
    expect(subtractDecimals('10.555', '10.555', 3)).toBe('0.000');
  });

  it('multiplies decimals with exact scaling and half-up rounding', () => {
    // 2.5 * 10 = 25.00
    expect(multiplyDecimals('2.5', '10', 2)).toBe('25.00');
    // 3.125 * 2 = 6.2500
    expect(multiplyDecimals('3.125', '2', 4)).toBe('6.2500');
    // 0.333333 * 3 = 0.999999 -> rounds to 1.00 at scale 2
    expect(multiplyDecimals('0.333333', '3', 2)).toBe('1.00');
  });

  it('divides decimals with exact half-up rounding', () => {
    // 10 / 3 = 3.3333
    expect(divideDecimals('10', '3', 4)).toBe('3.3333');
    // 1 / 2 = 0.50
    expect(divideDecimals('1', '2', 2)).toBe('0.50');
    // 7 / 2 = 3.50
    expect(divideDecimals('7', '2', 2)).toBe('3.50');
    // 1 / 8 = 0.125 -> 0.13 at scale 2 (half-up)
    expect(divideDecimals('1', '8', 2)).toBe('0.13');
  });

  it('throws on division by zero', () => {
    expect(() => divideDecimals('10', '0')).toThrow(/Division by zero/);
  });

  it('compares decimals accurately', () => {
    expect(compareDecimals('10.50', '10.500')).toBe(0);
    expect(compareDecimals('10.51', '10.50')).toBe(1);
    expect(compareDecimals('10.49', '10.50')).toBe(-1);
    expect(compareDecimals('-5.00', '-3.00')).toBe(-1);
  });

  it('rounds decimals half-up', () => {
    expect(roundDecimal('10.554', 2)).toBe('10.55');
    expect(roundDecimal('10.555', 2)).toBe('10.56');
    expect(roundDecimal('10.556', 2)).toBe('10.56');
  });
});

describe('price comparison and historical TRY analysis', () => {
  it('calculates same-currency price increase and triggers warning when above 10%', () => {
    const comparison = comparePrices({
      previousUnitPrice: '100.00',
      currentUnitPrice: '115.00',
      currency: 'TRY',
      previousExchangeRate: '1.0000',
      currentExchangeRate: '1.0000'
    });

    expect(comparison.direction).toBe('up');
    expect(comparison.priceChange).toBe('15.0000');
    expect(comparison.percentageChange).toBe('15.00');
    expect(comparison.warning).toBe(true);
    expect(comparison.warningMessage).toContain('%15.0 artış');
  });

  it('calculates price decrease without warning', () => {
    const comparison = comparePrices({
      previousUnitPrice: '100.00',
      currentUnitPrice: '90.00',
      currency: 'TRY'
    });

    expect(comparison.direction).toBe('down');
    expect(comparison.priceChange).toBe('-10.0000');
    expect(comparison.percentageChange).toBe('-10.00');
    expect(comparison.warning).toBe(false);
    expect(comparison.warningMessage).toBeNull();
  });

  it('does not trigger warning for price increases under 10%', () => {
    const comparison = comparePrices({
      previousUnitPrice: '100.00',
      currentUnitPrice: '105.00',
      currency: 'EUR'
    });

    expect(comparison.direction).toBe('up');
    expect(comparison.percentageChange).toBe('5.00');
    expect(comparison.warning).toBe(false);
  });

  it('performs cross-currency comparison converting to TRY at historical rates', () => {
    // Previous: 10 EUR @ 35.00 TRY = 350.00 TRY
    // Current:  10 EUR @ 42.00 TRY = 420.00 TRY
    // Same currency price is identical (10 EUR -> 10 EUR = 0% diff)
    // TRY equivalent increased from 350 to 420 = +20% diff
    const comparison = comparePrices({
      previousUnitPrice: '10.00',
      currentUnitPrice: '10.00',
      currency: 'EUR',
      previousExchangeRate: '35.0000',
      currentExchangeRate: '42.0000'
    });

    expect(comparison.direction).toBe('same');
    expect(comparison.percentageChange).toBe('0.00');
    expect(comparison.tryDirection).toBe('up');
    expect(comparison.tryPercentageChange).toBe('20.00');
    expect(comparison.warning).toBe(true);
    expect(comparison.warningMessage).toContain('%20.0 artış');
  });

  it('handles zero previous price gracefully without NaN or crash', () => {
    const comparison = comparePrices({
      previousUnitPrice: '0.00',
      currentUnitPrice: '50.00',
      currency: 'TRY'
    });

    expect(comparison.direction).toBe('up');
    expect(comparison.percentageChange).toBe('0.00');
    expect(comparison.warning).toBe(false);
  });
});

