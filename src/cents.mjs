// Strict BigInt integer-cent money arithmetic for NACHA ACH 94-character files.
// Zero floating-point drift; never silently coerces blank or malformed amounts to zero.

export const MAX_ENTRY_CENTS = 9999999999n; // 10 digits: $99,999,999.99
export const MAX_TOTAL_CENTS = 999999999999n; // 12 digits: $9,999,999,999.99

export function parseDollarsToCents(raw, label = 'Amount') {
  if (typeof raw === 'bigint') {
    if (raw < 0n) throw new Error(`${label} cannot be negative.`);
    if (raw > MAX_ENTRY_CENTS) throw new Error(`${label} exceeds 10-digit NACHA entry maximum ($99,999,999.99).`);
    return raw;
  }
  const s = String(raw ?? '').trim();
  if (!s) {
    throw new Error(`${label} is required (enter e.g. 0.00 for prenote or 1250.50 for live entry).`);
  }
  if (/[\$,]/.test(s)) {
    throw new Error(`${label} "${s}" must be a plain decimal number without "$" or commas.`);
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) {
    throw new Error(`${label} "${s}" is invalid (expected non-negative decimal with at most 2 decimals).`);
  }
  const [whole, frac = ''] = s.split('.');
  const cents = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (cents > MAX_ENTRY_CENTS) {
    throw new Error(`${label} "${s}" exceeds 10-digit NACHA entry maximum ($99,999,999.99).`);
  }
  return cents;
}

export function parseCentsFixed(slice) {
  const s = String(slice ?? '');
  if (!/^\d+$/.test(s)) return null;
  return BigInt(s);
}

export function formatCentsFixed(cents, width, label = 'Amount') {
  const val = typeof cents === 'bigint' ? cents : BigInt(cents);
  if (val < 0n) throw new Error(`${label} cannot be negative in NACHA fixed field.`);
  const str = val.toString();
  if (str.length > width) {
    throw new Error(`${label} (${formatCents(val)}) overflows ${width}-digit NACHA field.`);
  }
  return str.padStart(width, '0');
}

export function formatCents(cents) {
  const val = typeof cents === 'bigint' ? cents : BigInt(cents || 0);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const dollars = abs / 100n;
  const rem = (abs % 100n).toString().padStart(2, '0');
  const withCommas = dollars.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-$' : '$'}${withCommas}.${rem}`;
}

export function formatCentsPlain(cents) {
  const val = typeof cents === 'bigint' ? cents : BigInt(cents || 0);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const dollars = abs / 100n;
  const rem = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${dollars.toString()}.${rem}`;
}
