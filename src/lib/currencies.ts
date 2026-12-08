export interface Currency {
  code: string;
  symbol: string;
  flag: string;
  name: string;
}

// Fuente de verdad única para todas las monedas soportadas: en todo el CRM solo USD y BOB.
export const CURRENCIES: Currency[] = [
  { code: "USD", symbol: "$",  flag: "🇺🇸", name: "Dólar (USD)" },
  { code: "BOB", symbol: "Bs", flag: "🇧🇴", name: "Boliviano (BOB)" },
];

export const CURRENCY_MAP: Record<string, Currency> = Object.fromEntries(
  CURRENCIES.map(c => [c.code, c]),
);

export function getCurrencySymbol(code: string): string {
  return CURRENCY_MAP[code?.toUpperCase()]?.symbol ?? code ?? "$";
}

export function getCurrencyFlag(code: string): string {
  return CURRENCY_MAP[code?.toUpperCase()]?.flag ?? "";
}

export function getCurrencyName(code: string): string {
  return CURRENCY_MAP[code?.toUpperCase()]?.name ?? code;
}

export function formatAmount(amount: number, currency?: string | null, decimals = 2): string {
  const sym = getCurrencySymbol((currency ?? "USD").toUpperCase());
  return `${sym}${Number(amount).toFixed(decimals)}`;
}

/** Devuelve "🇧🇴 Bs 250.00" */
export function formatAmountWithFlag(amount: number, currency?: string | null, decimals = 2): string {
  const code = (currency ?? "USD").toUpperCase();
  const flag = getCurrencyFlag(code);
  const sym  = getCurrencySymbol(code);
  return `${flag} ${sym}${Number(amount).toFixed(decimals)}`;
}
