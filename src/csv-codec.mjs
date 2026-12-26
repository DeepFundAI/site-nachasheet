// Bidirectional CSV codec for NACHA ACH entries.
// Reverse export includes UTF-8 BOM (\uFEFF) and Excel formula-injection neutralization.

import { formatCentsPlain } from './cents.mjs';

const HEADER_ALIASES = {
  txCode: ['tx_code', 'transaction_code', 'tran_code', 'code'],
  routingNumber: ['routing_number', 'aba_routing', 'routing', 'aba', 'receiving_dfi'],
  accountNumber: ['account_number', 'account', 'dfi_account', 'acct'],
  amount: ['amount', 'amount_usd', 'dollars', 'payment_amount'],
  individualId: ['individual_id', 'employee_id', 'vendor_id', 'id', 'id_number'],
  individualName: ['individual_name', 'receiver_name', 'payee_name', 'name', 'recipient'],
  addendaInfo: ['addenda_info', 'addenda', 'payment_info', 'memo', 'remittance']
};

export function sanitizeCsvCell(val) {
  const s = String(val ?? '');
  if (!s) return '';
  const ch = s[0];
  if (ch === '=' || ch === '+' || ch === '@' || ch === '\t' || ch === '\r') {
    return `'${s}`;
  }
  if (ch === '-' && !/^-\d+(?:\.\d+)?$/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function escapeCsvCell(val) {
  const safe = sanitizeCsvCell(val);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function parseCsvRows(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function normalizeHeader(h) {
  return String(h ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function parseNachaCsv(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one payment entry row.');
  }
  const headers = rows[0].map(normalizeHeader);
  const colIndex = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = headers.findIndex((h) => aliases.includes(h));
    if (idx !== -1) colIndex[key] = idx;
  }
  const required = ['txCode', 'routingNumber', 'accountNumber', 'amount', 'individualName'];
  const missing = required.filter((k) => colIndex[k] === undefined);
  if (missing.length > 0) {
    throw new Error(`Missing required CSV columns: ${missing.join(', ')}`);
  }

  const items = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const get = (k) => (colIndex[k] !== undefined ? String(r[colIndex[k]] ?? '').trim() : '');
    items.push({
      rowNum: i + 1,
      txCode: get('txCode'),
      routingNumber: get('routingNumber'),
      accountNumber: get('accountNumber'),
      amount: get('amount'),
      individualId: get('individualId'),
      individualName: get('individualName'),
      addendaInfo: get('addendaInfo')
    });
  }
  return items;
}

export function exportParsedToSafeCsv(parsed) {
  const header = [
    'line_num', 'batch_number', 'sec_code', 'service_class', 'effective_date',
    'tx_code', 'routing_number', 'account_number', 'amount',
    'individual_id', 'individual_name', 'addenda_indicator', 'trace_number', 'addenda_info'
  ];
  const lines = [header.join(',')];
  const batchByIdx = new Map(parsed.batches.map((b) => [b.index, b.header]));
  for (const e of parsed.entries) {
    const bh = batchByIdx.get(e.batchIndex);
    const amt = e.amountCents !== null ? formatCentsPlain(e.amountCents) : '';
    const addendaText = e.addendaRecords.map((a) => a.paymentInfo).filter(Boolean).join(' | ');
    const row = [
      e.lineNum,
      bh ? bh.batchNumber : '',
      bh ? bh.secCode : '',
      bh ? bh.serviceClassCode : '',
      bh ? (bh.effectiveEntryDateIso || bh.effectiveEntryDate) : '',
      e.txCode,
      e.routingNumber,
      e.dfiAccountNumber,
      amt,
      e.individualId,
      e.individualName,
      e.addendaIndicator,
      e.traceNumber,
      addendaText
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
