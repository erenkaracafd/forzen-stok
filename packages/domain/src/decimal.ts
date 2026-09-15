import type { Currency, PriceComparison } from '@peder/contracts';

/**
 * Parses a decimal string into sign, integer string, and fractional string.
 */
function parseDecimalComponents(val: string): { isNegative: boolean; integerPart: string; fractionPart: string } {
  const trimmed = val.trim();
  if (!trimmed) {
    throw new Error('Cannot parse empty decimal string.');
  }

  let isNegative = false;
  let rest = trimmed;
  if (rest.startsWith('-')) {
    isNegative = true;
    rest = rest.slice(1);
  } else if (rest.startsWith('+')) {
    rest = rest.slice(1);
  }

  const dotIndex = rest.indexOf('.');
  let integerPart: string;
  let fractionPart: string;

  if (dotIndex === -1) {
    integerPart = rest || '0';
    fractionPart = '';
  } else {
    integerPart = rest.slice(0, dotIndex) || '0';
    fractionPart = rest.slice(dotIndex + 1);
  }

  integerPart = integerPart.replace(/^0+(?=\d)/, '') || '0';
  return { isNegative, integerPart, fractionPart };
}

/**
 * Converts a decimal string to a BigInt scaled to the given number of decimal places.
 * Extra decimal places beyond `scale` are handled using half-up rounding.
 */
export function toScaledBigInt(val: string, scale: number): bigint {
  const { isNegative, integerPart, fractionPart } = parseDecimalComponents(val);
  const paddedFraction = fractionPart.padEnd(scale + 1, '0');
  const mainFraction = paddedFraction.slice(0, scale);
  const extraDigit = Number(paddedFraction[scale] ?? '0');

  let value = BigInt(integerPart + mainFraction);
  if (extraDigit >= 5) {
    value += 1n;
  }

  return isNegative ? -value : value;
}

/**
 * Converts a scaled BigInt back to a fixed-point decimal string.
 */
export function fromScaledBigInt(scaled: bigint, scale: number): string {
  const isNegative = scaled < 0n;
  const abs = isNegative ? -scaled : scaled;
  const factor = 10n ** BigInt(scale);

  const integerPart = (abs / factor).toString();
  if (scale === 0) {
    return (isNegative && integerPart !== '0' ? '-' : '') + integerPart;
  }

  const remainder = (abs % factor).toString().padStart(scale, '0');
  const formatted = `${integerPart}.${remainder}`;
  return isNegative && formatted !== '0.00' && !formatted.startsWith('-') ? `-${formatted}` : formatted;
}

/**
 * Normalizes and rounds a decimal string to the target scale.
 */
export function roundDecimal(val: string, scale: number): string {
  const scaled = toScaledBigInt(val, scale);
  return fromScaledBigInt(scaled, scale);
}

/**
 * Adds two decimal strings with exact precision and rounds to scale.
 */
export function addDecimals(a: string, b: string, scale = 4): string {
  const calcScale = Math.max(scale, 6);
  const aScaled = toScaledBigInt(a, calcScale);
  const bScaled = toScaledBigInt(b, calcScale);
  return roundDecimal(fromScaledBigInt(aScaled + bScaled, calcScale), scale);
}

/**
 * Subtracts b from a with exact precision and rounds to scale.
 */
export function subtractDecimals(a: string, b: string, scale = 4): string {
  const calcScale = Math.max(scale, 6);
  const aScaled = toScaledBigInt(a, calcScale);
  const bScaled = toScaledBigInt(b, calcScale);
  return roundDecimal(fromScaledBigInt(aScaled - bScaled, calcScale), scale);
}

/**
 * Multiplies two decimal strings with exact precision and rounds to scale.
 */
export function multiplyDecimals(a: string, b: string, scale = 4): string {
  const precision = 6;
  const aScaled = toScaledBigInt(a, precision);
  const bScaled = toScaledBigInt(b, precision);
  const product = aScaled * bScaled;
  const totalScale = precision * 2;
  return roundDecimal(fromScaledBigInt(product, totalScale), scale);
}

/**
 * Divides a by b with exact precision and rounds to scale.
 */
export function divideDecimals(a: string, b: string, scale = 4): string {
  const precision = 6;
  const bScaled = toScaledBigInt(b, precision);
  if (bScaled === 0n) {
    throw new Error('Division by zero in decimal calculation.');
  }

  // Multiply dividend by 10^(precision + scale + 1) to inspect extra rounding digit
  const aScaled = toScaledBigInt(a, precision);
  const factor = 10n ** BigInt(scale + 1);
  const quotient = (aScaled * factor) / bScaled;

  const lastDigit = Number(quotient < 0n ? (-quotient % 10n) : (quotient % 10n));
  let rounded = quotient / 10n;
  if (lastDigit >= 5) {
    rounded = rounded >= 0n ? rounded + 1n : rounded - 1n;
  }

  return fromScaledBigInt(rounded, scale);
}

/**
 * Compares two decimal strings: returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareDecimals(a: string, b: string): number {
  const diff = toScaledBigInt(a, 6) - toScaledBigInt(b, 6);
  if (diff > 0n) return 1;
  if (diff < 0n) return -1;
  return 0;
}

export interface PriceComparisonInput {
  previousUnitPrice: string;
  currentUnitPrice: string;
  currency: Currency;
  previousExchangeRate?: string;
  currentExchangeRate?: string;
  thresholdPercent?: number; // default 10%
}

/**
 * Compares current purchase price to previous purchase price (both in same currency and TRY).
 */
export function comparePrices(input: PriceComparisonInput): PriceComparison {
  const threshold = input.thresholdPercent ?? 10;
  const prevPrice = roundDecimal(input.previousUnitPrice, 4);
  const currPrice = roundDecimal(input.currentUnitPrice, 4);

  // Same currency comparison
  const priceChange = subtractDecimals(currPrice, prevPrice, 4);
  const comp = compareDecimals(currPrice, prevPrice);
  const direction = comp > 0 ? 'up' : comp < 0 ? 'down' : 'same';

  let percentageChange = '0.00';
  if (compareDecimals(prevPrice, '0') > 0) {
    const rawRatio = divideDecimals(priceChange, prevPrice, 4);
    percentageChange = multiplyDecimals(rawRatio, '100', 2);
  }

  // TRY equivalent comparison
  const prevRate = input.previousExchangeRate ?? (input.currency === 'TRY' ? '1.0000' : '1.0000');
  const currRate = input.currentExchangeRate ?? (input.currency === 'TRY' ? '1.0000' : '1.0000');
  const prevTry = multiplyDecimals(prevPrice, prevRate, 4);
  const currTry = multiplyDecimals(currPrice, currRate, 4);
  const tryPriceChange = subtractDecimals(currTry, prevTry, 4);
  const tryComp = compareDecimals(currTry, prevTry);
  const tryDirection = tryComp > 0 ? 'up' : tryComp < 0 ? 'down' : 'same';

  let tryPercentageChange = '0.00';
  if (compareDecimals(prevTry, '0') > 0) {
    const rawTryRatio = divideDecimals(tryPriceChange, prevTry, 4);
    tryPercentageChange = multiplyDecimals(rawTryRatio, '100', 2);
  }

  // Warning check: if price increased more than threshold%
  const pctNumber = Number(percentageChange);
  const tryPctNumber = Number(tryPercentageChange);
  const warning = pctNumber >= threshold || tryPctNumber >= threshold;

  let warningMessage: string | null = null;
  if (warning) {
    const primaryPct = pctNumber >= threshold ? pctNumber : tryPctNumber;
    warningMessage = `Fiyat uyarısı: Son alıma göre %${primaryPct.toFixed(1)} artış tespit edildi.`;
  }

  return {
    previousUnitPrice: prevPrice,
    currentUnitPrice: currPrice,
    currency: input.currency,
    priceChange,
    percentageChange,
    direction,
    previousUnitPriceTry: roundDecimal(prevTry, 2),
    currentUnitPriceTry: roundDecimal(currTry, 2),
    tryPriceChange: roundDecimal(tryPriceChange, 2),
    tryPercentageChange,
    tryDirection,
    warning,
    warningMessage
  };
}

