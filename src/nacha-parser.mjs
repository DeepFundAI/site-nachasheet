// NACHA ACH 94-character fixed-width parser (Record Types 1, 5, 6, 7, 8, 9 & blocking 9-padding).
// Preserves exact physical line numbers and raw text for validator diagnostics and slice highlighting.

import { PADDING_LINE, parseYYMMDD } from './nacha-spec.mjs';
import { parseCentsFixed } from './cents.mjs';

function splitRawLines(text) {
  const raw = String(text ?? '');
  if (!raw) return [];
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (normalized === '\n') return [];
  const stripped = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return stripped.split('\n');
}

function parseFileHeader(line, lineNum) {
  return {
    type: '1',
    lineNum,
    raw: line,
    priorityCode: line.slice(1, 3),
    immediateDestinationRaw: line.slice(3, 13),
    immediateDestination: line.slice(4, 13),
    immediateOriginRaw: line.slice(13, 23),
    immediateOrigin: line.slice(13, 23).trim(),
    fileCreationDate: line.slice(23, 29),
    fileCreationDateIso: parseYYMMDD(line.slice(23, 29)),
    fileCreationTime: line.slice(29, 33),
    fileIdModifier: line.slice(33, 34),
    recordSize: line.slice(34, 37),
    blockingFactor: line.slice(37, 39),
    formatCode: line.slice(39, 40),
    immediateDestName: line.slice(40, 63).trim(),
    immediateOriginName: line.slice(63, 86).trim(),
    referenceCode: line.slice(86, 94).trim()
  };
}

function parseBatchHeader(line, lineNum) {
  return {
    type: '5',
    lineNum,
    raw: line,
    serviceClassCode: line.slice(1, 4),
    companyName: line.slice(4, 20).trim(),
    companyDiscretionaryData: line.slice(20, 40).trim(),
    companyId: line.slice(40, 50).trim(),
    secCode: line.slice(50, 53),
    companyEntryDesc: line.slice(53, 63).trim(),
    companyDescDate: line.slice(63, 69).trim(),
    effectiveEntryDate: line.slice(69, 75),
    effectiveEntryDateIso: parseYYMMDD(line.slice(69, 75)),
    settlementDate: line.slice(75, 78).trim(),
    originatorStatusCode: line.slice(78, 79),
    originatingDfiId: line.slice(79, 87),
    batchNumber: line.slice(87, 94)
  };
}

function parseEntryDetail(line, lineNum, batchIndex, batchSecCode = '') {
  const receivingDfi8 = line.slice(3, 11);
  const checkDigit = line.slice(11, 12);
  const amountRaw = line.slice(29, 39);
  const isCtx = batchSecCode === 'CTX';
  const discretionaryDataRaw = line.slice(76, 78);
  return {
    type: '6',
    lineNum,
    batchIndex,
    raw: line,
    txCode: line.slice(1, 3),
    receivingDfi8,
    checkDigit,
    routingNumber: receivingDfi8 + checkDigit,
    dfiAccountNumber: line.slice(12, 29).trim(),
    amountRaw,
    amountCents: parseCentsFixed(amountRaw),
    individualId: line.slice(39, 54).trim(),
    ctxAddendaCountRaw: isCtx ? line.slice(54, 58) : null,
    ctxReservedRaw: isCtx ? line.slice(74, 76) : null,
    individualName: isCtx ? line.slice(58, 74).trim() : line.slice(54, 76).trim(),
    discretionaryDataRaw,
    discretionaryData: discretionaryDataRaw.trim(),
    addendaIndicator: line.slice(78, 79),
    traceNumber: line.slice(79, 94),
    addendaRecords: []
  };
}

function parseAddenda(line, lineNum, batchIndex) {
  return {
    type: '7',
    lineNum,
    batchIndex,
    raw: line,
    addendaTypeCode: line.slice(1, 3),
    paymentInfo: line.slice(3, 83).trim(),
    addendaSeqNum: line.slice(83, 87),
    entryDetailSeqNum: line.slice(87, 94)
  };
}

function parseBatchControl(line, lineNum) {
  return {
    type: '8',
    lineNum,
    raw: line,
    serviceClassCode: line.slice(1, 4),
    entryAddendaCountRaw: line.slice(4, 10),
    entryAddendaCount: /^\d{6}$/.test(line.slice(4, 10)) ? Number(line.slice(4, 10)) : null,
    entryHashRaw: line.slice(10, 20),
    totalDebitRaw: line.slice(20, 32),
    totalDebitCents: parseCentsFixed(line.slice(20, 32)),
    totalCreditRaw: line.slice(32, 44),
    totalCreditCents: parseCentsFixed(line.slice(32, 44)),
    companyId: line.slice(44, 54).trim(),
    messageAuthCode: line.slice(54, 73).trim(),
    reserved: line.slice(73, 79),
    originatingDfiId: line.slice(79, 87),
    batchNumber: line.slice(87, 94)
  };
}

function parseFileControl(line, lineNum) {
  return {
    type: '9',
    lineNum,
    raw: line,
    batchCountRaw: line.slice(1, 7),
    batchCount: /^\d{6}$/.test(line.slice(1, 7)) ? Number(line.slice(1, 7)) : null,
    blockCountRaw: line.slice(7, 13),
    blockCount: /^\d{6}$/.test(line.slice(7, 13)) ? Number(line.slice(7, 13)) : null,
    entryAddendaCountRaw: line.slice(13, 21),
    entryAddendaCount: /^\d{8}$/.test(line.slice(13, 21)) ? Number(line.slice(13, 21)) : null,
    entryHashRaw: line.slice(21, 31),
    totalDebitRaw: line.slice(31, 43),
    totalDebitCents: parseCentsFixed(line.slice(31, 43)),
    totalCreditRaw: line.slice(43, 55),
    totalCreditCents: parseCentsFixed(line.slice(43, 55)),
    reserved: line.slice(55, 94)
  };
}

export function parseNachaFile(text) {
  const lines = splitRawLines(text);
  const records = [];
  let fileHeader = null;
  let fileControl = null;
  const batches = [];
  const entries = [];
  const paddingLines = [];
  let currentBatch = null;
  let lastEntry = null;
  let seenFileControl = false;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const lineNum = i + 1;
    const isPad9 = raw === PADDING_LINE;
    const typeChar = raw.length > 0 ? raw[0] : '';

    if (seenFileControl && isPad9) {
      const rec = { type: '9_PAD', lineNum, raw };
      paddingLines.push(rec);
      records.push(rec);
      continue;
    }

    if (typeChar === '1') {
      const rec = parseFileHeader(raw, lineNum);
      if (!fileHeader) fileHeader = rec;
      records.push(rec);
      lastEntry = null;
    } else if (typeChar === '5') {
      const header = parseBatchHeader(raw, lineNum);
      const batch = { index: batches.length, header, control: null, entries: [], addenda: [], orphanAddenda: [] };
      batches.push(batch);
      currentBatch = batch;
      lastEntry = null;
      records.push(header);
    } else if (typeChar === '6') {
      const bIdx = currentBatch ? currentBatch.index : -1;
      const bSec = currentBatch ? currentBatch.header.secCode : '';
      const entry = parseEntryDetail(raw, lineNum, bIdx, bSec);
      entries.push(entry);
      if (currentBatch) currentBatch.entries.push(entry);
      lastEntry = entry;
      records.push(entry);
    } else if (typeChar === '7') {
      const bIdx = currentBatch ? currentBatch.index : -1;
      const add = parseAddenda(raw, lineNum, bIdx);
      if (currentBatch) currentBatch.addenda.push(add);
      if (lastEntry && lastEntry.batchIndex === bIdx) {
        lastEntry.addendaRecords.push(add);
      } else if (currentBatch) {
        currentBatch.orphanAddenda.push(add);
      }
      records.push(add);
    } else if (typeChar === '8') {
      const ctrl = parseBatchControl(raw, lineNum);
      if (currentBatch && !currentBatch.control) currentBatch.control = ctrl;
      currentBatch = null;
      lastEntry = null;
      records.push(ctrl);
    } else if (typeChar === '9') {
      if (isPad9 && !seenFileControl) {
        const rec = { type: '9_PAD_EARLY', lineNum, raw };
        records.push(rec);
      } else {
        const ctrl = parseFileControl(raw, lineNum);
        if (!fileControl) fileControl = ctrl;
        seenFileControl = true;
        currentBatch = null;
        lastEntry = null;
        records.push(ctrl);
      }
    } else {
      records.push({ type: 'UNKNOWN', lineNum, raw });
      lastEntry = null;
    }
  }

  return { lines, records, fileHeader, fileControl, batches, entries, paddingLines };
}
