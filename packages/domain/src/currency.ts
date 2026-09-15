import type { Currency, CurrencyRateRecord, CurrencyRateSource } from '@peder/contracts';

export interface CurrencyRateProvider {
  getRate(accountId: string, params: {
    from: Currency;
    to: Currency;
    date: string;
    manualRate?: string;
  }): Promise<CurrencyRateRecord>;

  setManualRate(accountId: string, params: {
    from: Currency;
    to: Currency;
    date: string;
    rate: string;
  }): Promise<CurrencyRateRecord>;
}

/**
 * Standard fallback exchange rates for offline use and testing.
 * Base quotes against TRY.
 */
export const FALLBACK_EXCHANGE_RATES: Record<string, string> = {
  'USD_TRY': '38.5000',
  'EUR_TRY': '42.0000',
  'EUR_USD': '1.0900',
  'USD_EUR': '0.9174',
  'TRY_USD': '0.0260',
  'TRY_EUR': '0.0238'
};

export function getFallbackRate(from: Currency, to: Currency): { rate: string; source: CurrencyRateSource } {
  if (from === to) {
    return { rate: '1.0000', source: 'fixed' };
  }
  const key = `${from}_${to}`;
  const rate = FALLBACK_EXCHANGE_RATES[key] ?? '1.0000';
  return { rate, source: 'fallback' };
}

