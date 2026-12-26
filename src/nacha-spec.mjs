// NACHA ACH 94-character specification constants, ABA Mod-10 checksum & calendar validators.

export const RECORD_LEN = 94;
export const BLOCK_FACTOR = 10;
export const HASH_MOD = 10000000000n; // 10^10 (last 10 digits)
export const PADDING_LINE = '9'.repeat(RECORD_LEN);

export const SERVICE_CLASSES = Object.freeze({
  '200': { code: '200', label: 'Mixed Debits & Credits', allowCredit: true, allowDebit: true },
  '220': { code: '220', label: 'Credits Only', allowCredit: true, allowDebit: false },
  '225': { code: '225', label: 'Debits Only', allowCredit: false, allowDebit: true }
});

export const SEC_CODES = Object.freeze({
  PPD: 'Prearranged Payment and Deposit (Payroll / Consumer)',
  CCD: 'Corporate Credit or Debit (B2B Vendor)',
  WEB: 'Internet-Initiated / Mobile Entry',
  CTX: 'Corporate Trade Exchange (Multi-Addenda)',
  TEL: 'Telephone-Initiated Entry'
});

export const TX_CODES = Object.freeze({
  '22': { code: '22', account: 'Checking', dir: 'credit', prenote: false, label: 'Checking Credit (Live)' },
  '23': { code: '23', account: 'Checking', dir: 'credit', prenote: true, label: 'Checking Credit (Prenote $0)' },
  '27': { code: '27', account: 'Checking', dir: 'debit', prenote: false, label: 'Checking Debit (Live)' },
  '28': { code: '28', account: 'Checking', dir: 'debit', prenote: true, label: 'Checking Debit (Prenote $0)' },
  '32': { code: '32', account: 'Savings', dir: 'credit', prenote: false, label: 'Savings Credit (Live)' },
  '33': { code: '33', account: 'Savings', dir: 'credit', prenote: true, label: 'Savings Credit (Prenote $0)' },
  '37': { code: '37', account: 'Savings', dir: 'debit', prenote: false, label: 'Savings Debit (Live)' },
  '38': { code: '38', account: 'Savings', dir: 'debit', prenote: true, label: 'Savings Debit (Prenote $0)' }
});

export function isPrintableAscii(str) {
  return /^[\x20-\x7E]*$/.test(String(str ?? ''));
}

export function findFirstNonAsciiIndex(str) {
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 0x20 || code > 0x7E) return i;
  }
  return -1;
}

export function computeAbaCheckDigit(first8) {
  const s = String(first8 ?? '');
  if (!/^\d{8}$/.test(s)) return null;
  const d = Array.from(s, (ch) => ch.charCodeAt(0) - 48);
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5]);
  return String((10 - (sum % 10)) % 10);
}

export function validateAbaMod10(routing9) {
  const s = String(routing9 ?? '');
  if (!/^\d{9}$/.test(s) || s === '000000000') return false;
  const d = Array.from(s, (ch) => ch.charCodeAt(0) - 48);
  const sum = 3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8]);
  return sum % 10 === 0;
}

export function isValidGregorianDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function parseYYMMDD(yymmdd) {
  const s = String(yymmdd ?? '');
  if (!/^\d{6}$/.test(s)) return null;
  const yy = Number(s.slice(0, 2));
  const mm = Number(s.slice(2, 4));
  const dd = Number(s.slice(4, 6));
  const year = 2000 + yy;
  if (!isValidGregorianDate(year, mm, dd)) return null;
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

export function parseIsoDateToYYMMDD(isoDate, label = 'Date') {
  const s = String(isoDate ?? '').trim();
  if (!s) throw new Error(`${label} is required (YYYY-MM-DD).`);
  if (/^\d{6}$/.test(s)) {
    if (!parseYYMMDD(s)) throw new Error(`${label} "${s}" is not a valid calendar date (YYMMDD).`);
    return s;
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`${label} "${s}" must use YYYY-MM-DD format.`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2099) throw new Error(`${label} year ${year} out of NACHA 2000-2099 range.`);
  if (!isValidGregorianDate(year, month, day)) {
    throw new Error(`${label} "${s}" is not a valid calendar date.`);
  }
  return `${String(year % 100).padStart(2, '0')}${m[2]}${m[3]}`;
}

export function isValidHHMM(hhmm) {
  const s = String(hhmm ?? '');
  if (!/^\d{4}$/.test(s)) return false;
  const hh = Number(s.slice(0, 2));
  const mm = Number(s.slice(2, 4));
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export function maskAccountNumber(acct, masked = true, asciiOnly = false) {
  const s = String(acct ?? '').trim();
  if (!s) return '';
  if (!masked) return s;
  const bullet = asciiOnly ? '*' : '\u2022';
  if (s.length <= 4) return bullet.repeat(s.length);
  const keep = s.slice(-4);
  const maskLen = Math.max(4, Math.min(8, s.length - 4));
  return `${bullet.repeat(maskLen)}${keep}`;
}

export function formatEntryHash(bigVal) {
  const mod = ((bigVal % HASH_MOD) + HASH_MOD) % HASH_MOD;
  return mod.toString().padStart(10, '0');
}
