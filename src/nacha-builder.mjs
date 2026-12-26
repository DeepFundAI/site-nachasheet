// Strict 94-character NACHA ACH file builder.
// Zero silent truncation, zero hardcoded fake fallbacks, strict ABA Mod-10 & BigInt Entry Hash.

import {
  RECORD_LEN,
  BLOCK_FACTOR,
  HASH_MOD,
  PADDING_LINE,
  SERVICE_CLASSES,
  SEC_CODES,
  TX_CODES,
  isPrintableAscii,
  validateAbaMod10,
  parseIsoDateToYYMMDD,
  isValidHHMM,
  formatEntryHash
} from './nacha-spec.mjs';
import { parseDollarsToCents, formatCentsFixed, MAX_TOTAL_CENTS } from './cents.mjs';

function assertAsciiField(val, maxLen, label, { required = false, upper = false } = {}) {
  const raw = String(val ?? '').trim();
  if (required && !raw) throw new Error(`${label} is required.`);
  if (!isPrintableAscii(raw)) {
    throw new Error(`${label} contains non-ASCII or control characters (NACHA requires 7-bit printable ASCII only).`);
  }
  if (raw.length > maxLen) {
    throw new Error(`${label} length ${raw.length} exceeds NACHA max of ${maxLen} characters (refusing silent truncation).`);
  }
  const out = upper ? raw.toUpperCase() : raw;
  return out.padEnd(maxLen, ' ');
}

function formatOrigin10(val) {
  const raw = String(val ?? '').trim();
  if (!raw) throw new Error('Immediate Origin is required (10-digit Tax ID / EIN or 9-digit ABA routing).');
  if (!isPrintableAscii(raw)) throw new Error('Immediate Origin must contain printable ASCII only.');
  if (/^\d{9}$/.test(raw)) return ` ${raw}`;
  if (raw.length > 10) throw new Error(`Immediate Origin length ${raw.length} exceeds 10 characters.`);
  return raw.padStart(10, ' ');
}

export function buildNachaFile(config, items, { lineEnding = 'CRLF' } = {}) {
  const cfg = config || {};
  const destRouting = String(cfg.immediateDestination ?? '').trim();
  if (!validateAbaMod10(destRouting)) {
    throw new Error(`Immediate Destination "${destRouting}" must be a valid 9-digit ABA Mod-10 routing number.`);
  }
  const origin10 = formatOrigin10(cfg.immediateOrigin);
  const destName23 = assertAsciiField(cfg.immediateDestName, 23, 'Immediate Destination Name', { required: true, upper: true });
  const originName23 = assertAsciiField(cfg.immediateOriginName, 23, 'Immediate Origin Name', { required: true, upper: true });
  const companyName16 = assertAsciiField(cfg.companyName, 16, 'Company Name', { required: true, upper: true });
  const companyId10 = assertAsciiField(cfg.companyId, 10, 'Company ID', { required: true, upper: true });
  const entryDesc10 = assertAsciiField(cfg.companyEntryDesc, 10, 'Company Entry Description', { required: true, upper: true });
  const discData20 = assertAsciiField(cfg.companyDiscretionaryData || '', 20, 'Company Discretionary Data', { required: false, upper: true });
  const refCode8 = assertAsciiField(cfg.referenceCode || '', 8, 'Reference Code', { required: false, upper: true });

  const serviceClass = String(cfg.serviceClassCode ?? '').trim();
  if (!SERVICE_CLASSES[serviceClass]) {
    throw new Error(`Service Class Code "${serviceClass}" must be 200, 220, or 225.`);
  }
  const scMeta = SERVICE_CLASSES[serviceClass];
  const secCode = String(cfg.secCode ?? '').trim().toUpperCase();
  if (!SEC_CODES[secCode]) {
    throw new Error(`SEC Code "${secCode}" must be PPD, CCD, WEB, CTX, or TEL.`);
  }
  let webPayType = '';
  if (secCode === 'WEB') {
    webPayType = cfg.webPaymentTypeCode === undefined ? 'S' : String(cfg.webPaymentTypeCode).trim().toUpperCase();
    if (webPayType !== 'S' && webPayType !== 'R') {
      throw new Error(`WEB Payment Type Code "${webPayType}" must be "S" (Single-Entry) or "R" (Recurring).`);
    }
  }
  const odfi8 = String(cfg.originatingDfiId ?? '').trim();
  if (!/^\d{8}$/.test(odfi8)) {
    throw new Error(`Originating DFI ID "${odfi8}" must be exactly 8 numeric digits.`);
  }
  const effDateYYMMDD = parseIsoDateToYYMMDD(cfg.effectiveEntryDate, 'Effective Entry Date');
  const creationDateYYMMDD = cfg.fileCreationDate
    ? parseIsoDateToYYMMDD(cfg.fileCreationDate, 'File Creation Date')
    : effDateYYMMDD;
  const creationTime = String(cfg.fileCreationTime ?? '0900').trim();
  if (creationTime && !isValidHHMM(creationTime)) {
    throw new Error(`File Creation Time "${creationTime}" must be valid HHMM (0000-2359).`);
  }
  const fileIdMod = String(cfg.fileIdModifier ?? 'A').trim().toUpperCase();
  if (!/^[A-Z0-9]$/.test(fileIdMod)) {
    throw new Error(`File ID Modifier "${fileIdMod}" must be a single A-Z or 0-9 character.`);
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('At least one payment entry row is required to build a NACHA file.');
  }

  const lines = [];
  // Record 1 - File Header
  const rec1 =
    '1' + '01' + ` ${destRouting}` + origin10 + creationDateYYMMDD +
    (creationTime || '    ').padEnd(4, ' ') + fileIdMod + '094' + '10' + '1' +
    destName23 + originName23 + refCode8;
  lines.push(assertLen94(rec1, 'Record 1'));

  // Record 5 - Batch Header
  const batchNum7 = '0000001';
  const rec5 =
    '5' + serviceClass + companyName16 + discData20 + companyId10 + secCode +
    entryDesc10 + '      ' + effDateYYMMDD + '   ' + '1' + odfi8 + batchNum7;
  lines.push(assertLen94(rec5, 'Record 5'));

  let batchHash = 0n;
  let batchDebit = 0n;
  let batchCredit = 0n;
  let entryAddendaCount = 0;

  items.forEach((item, idx) => {
    const rowTag = `Row ${item.rowNum || idx + 2}`;
    const txCode = String(item.txCode ?? '').trim();
    const txMeta = TX_CODES[txCode];
    if (!txMeta) throw new Error(`${rowTag}: Invalid Transaction Code "${txCode}" (allowed: 22, 23, 27, 28, 32, 33, 37, 38).`);
    if (txMeta.dir === 'credit' && !scMeta.allowCredit) {
      throw new Error(`${rowTag}: Credit tx code ${txCode} conflicts with Service Class ${serviceClass} (${scMeta.label}).`);
    }
    if (txMeta.dir === 'debit' && !scMeta.allowDebit) {
      throw new Error(`${rowTag}: Debit tx code ${txCode} conflicts with Service Class ${serviceClass} (${scMeta.label}).`);
    }
    const routing = String(item.routingNumber ?? '').trim();
    if (!validateAbaMod10(routing)) {
      throw new Error(`${rowTag}: Routing number "${routing}" failed 9-digit ABA Mod-10 checksum.`);
    }
    const acct17 = assertAsciiField(item.accountNumber, 17, `${rowTag} Account Number`, { required: true });
    const amountCents = parseDollarsToCents(item.amount, `${rowTag} Amount`);
    if (txMeta.prenote && amountCents !== 0n) {
      throw new Error(`${rowTag}: Prenote tx code ${txCode} must have amount 0.00.`);
    }
    if (!txMeta.prenote && amountCents === 0n) {
      throw new Error(`${rowTag}: Live tx code ${txCode} must have amount > 0.00 (use prenote code 23/28/33/38 for $0.00).`);
    }
    const amount10 = formatCentsFixed(amountCents, 10, `${rowTag} Amount`);
    const indId15 = assertAsciiField(item.individualId || '', 15, `${rowTag} Individual ID`, { required: false, upper: true });
    const addendaText = String(item.addendaInfo ?? '').trim();
    const hasAddenda = addendaText.length > 0;
    const addendaCount = hasAddenda ? 1 : 0;
    let nameBlock22;
    if (secCode === 'CTX') {
      const recvName16 = assertAsciiField(item.individualName, 16, `${rowTag} Receiving Company Name (CTX max 16)`, { required: true, upper: true });
      nameBlock22 = String(addendaCount).padStart(4, '0') + recvName16 + '  ';
    } else {
      nameBlock22 = assertAsciiField(item.individualName, 22, `${rowTag} Individual Name`, { required: true, upper: true });
    }
    const disc2 = secCode === 'WEB' ? `${webPayType} ` : '  ';
    const seq7 = String(idx + 1).padStart(7, '0');
    const trace15 = `${odfi8}${seq7}`;

    const rec6 =
      '6' + txCode + routing.slice(0, 8) + routing.slice(8, 9) + acct17 +
      amount10 + indId15 + nameBlock22 + disc2 + (hasAddenda ? '1' : '0') + trace15;
    lines.push(assertLen94(rec6, `${rowTag} Record 6`));
    entryAddendaCount += 1;
    batchHash += BigInt(routing.slice(0, 8));
    if (txMeta.dir === 'debit') batchDebit += amountCents;
    else batchCredit += amountCents;

    if (hasAddenda) {
      const info80 = assertAsciiField(addendaText, 80, `${rowTag} Addenda Info`, { required: true, upper: true });
      const rec7 = '7' + '05' + info80 + '0001' + seq7;
      lines.push(assertLen94(rec7, `${rowTag} Record 7`));
      entryAddendaCount += 1;
    }
  });

  if (batchDebit > MAX_TOTAL_CENTS) throw new Error('Batch total debit exceeds 12-digit NACHA maximum.');
  if (batchCredit > MAX_TOTAL_CENTS) throw new Error('Batch total credit exceeds 12-digit NACHA maximum.');

  const batchHash10 = formatEntryHash(batchHash % HASH_MOD);
  const rec8 =
    '8' + serviceClass + String(entryAddendaCount).padStart(6, '0') + batchHash10 +
    formatCentsFixed(batchDebit, 12, 'Batch Debit') + formatCentsFixed(batchCredit, 12, 'Batch Credit') +
    companyId10 + ' '.repeat(19) + ' '.repeat(6) + odfi8 + batchNum7;
  lines.push(assertLen94(rec8, 'Record 8'));

  const dataLineCount = lines.length + 1; // including Record 9
  const padCount = (BLOCK_FACTOR - (dataLineCount % BLOCK_FACTOR)) % BLOCK_FACTOR;
  const blockCount = (dataLineCount + padCount) / BLOCK_FACTOR;
  const rec9 =
    '9' + '000001' + String(blockCount).padStart(6, '0') +
    String(entryAddendaCount).padStart(8, '0') + batchHash10 +
    formatCentsFixed(batchDebit, 12, 'File Debit') + formatCentsFixed(batchCredit, 12, 'File Credit') +
    ' '.repeat(39);
  lines.push(assertLen94(rec9, 'Record 9'));

  for (let p = 0; p < padCount; p += 1) lines.push(PADDING_LINE);

  const sep = lineEnding === 'LF' ? '\n' : '\r\n';
  return {
    content: lines.join(sep) + sep,
    lines,
    summary: {
      batchCount: 1,
      entryCount: items.length,
      entryAddendaCount,
      blockCount,
      paddingLines: padCount,
      totalLines: lines.length,
      entryHash: batchHash10,
      totalDebitCents: batchDebit,
      totalCreditCents: batchCredit
    }
  };
}

function assertLen94(line, label) {
  if (line.length !== RECORD_LEN) {
    throw new Error(`Internal builder error: ${label} length ${line.length} !== 94.`);
  }
  return line;
}
