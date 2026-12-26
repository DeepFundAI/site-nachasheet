// Full NACHA ACH mathematical, structural, Entry Hash (BigInt mod 10^10), and Blocking Factor validator.

import {
  RECORD_LEN,
  BLOCK_FACTOR,
  HASH_MOD,
  PADDING_LINE,
  TX_CODES,
  findFirstNonAsciiIndex,
  formatEntryHash
} from './nacha-spec.mjs';
import { formatCents } from './cents.mjs';
import {
  validateFileHeaderRecord,
  validateBatchHeaderRecord,
  validateEntryDetailRecord,
  validateAddendaRecord
} from './nacha-validator-records.mjs';

export function validateNachaParsed(parsed) {
  const issues = [];
  const addIssue = (severity, code, lineNum, colStart, colEnd, field, message) => {
    issues.push({ severity, code, lineNum, colStart, colEnd, field, message });
  };

  if (!parsed || parsed.lines.length === 0) {
    addIssue('ERROR', 'NACHA_EMPTY_FILE', 1, 1, 1, 'File', 'Input file is empty.');
    return buildResult(parsed, issues, [], { debitCents: 0n, creditCents: 0n, hash: '0000000000', entryAddendaCount: 0, blockCount: 0 });
  }

  let trailingBlankStart = parsed.lines.length;
  while (trailingBlankStart > 0 && parsed.lines[trailingBlankStart - 1] === '') {
    trailingBlankStart -= 1;
  }

  const encoder = new TextEncoder();
  parsed.lines.forEach((raw, idx) => {
    const ln = idx + 1;
    if (idx >= trailingBlankStart && raw === '') {
      addIssue('ERROR', 'NACHA_TRAILING_BLANK_LINE', ln, 1, 1, 'Trailing Blank Line', `Extra trailing blank line at line ${ln}; NACHA files allow at most a single final line terminator.`);
      return;
    }
    const byteLen = encoder.encode(raw).length;
    if (raw.length !== RECORD_LEN || byteLen !== RECORD_LEN) {
      addIssue('ERROR', 'NACHA_LINE_LENGTH', ln, 1, Math.max(1, raw.length), 'Record Length', `Line ${ln} is ${raw.length} chars (${byteLen} bytes); NACHA strictly requires exactly 94 ASCII bytes.`);
    }
    const badPos = findFirstNonAsciiIndex(raw);
    if (badPos !== -1) {
      addIssue('ERROR', 'NACHA_NON_ASCII', ln, badPos + 1, badPos + 1, 'ASCII Encoding', `Non-printable or non-7-bit ASCII character at column ${badPos + 1}.`);
    }
  });

  // Structural sequence & pairing validation
  let headerCount = 0;
  let controlCount = 0;
  let inBatch = false;
  let activeBatchHeader = null;
  let activeEntry = null;
  let postFileControl = false;
  let padCountAfter9 = 0;

  for (const rec of parsed.records) {
    const ln = rec.lineNum;
    if (ln - 1 >= trailingBlankStart && rec.raw === '') {
      continue;
    }
    if (postFileControl) {
      if (rec.type === '9_PAD') {
        padCountAfter9 += 1;
        if (padCountAfter9 > 9) {
          addIssue('ERROR', 'NACHA_INVALID_PADDING', ln, 1, 94, 'Blocking Padding', 'More than 9 blocking-factor padding lines follow Record 9.');
        }
      } else {
        addIssue('ERROR', 'NACHA_INVALID_PADDING', ln, 1, Math.max(1, rec.raw.length), 'Blocking Padding', `Only 94-"9" blocking-factor padding lines are allowed after Record 9 (found type "${rec.type}").`);
      }
      continue;
    }

    if (rec.type === '1') {
      headerCount += 1;
      if (ln !== 1) addIssue('ERROR', 'NACHA_HEADER_POSITION', ln, 1, 1, 'Record 1', 'File Header (Type 1) must appear on line 1.');
      if (headerCount > 1) addIssue('ERROR', 'NACHA_DUP_FILE_HEADER', ln, 1, 1, 'Record 1', 'Multiple File Header (Type 1) records found.');
      validateFileHeaderRecord(rec, addIssue);
      activeEntry = null;
    } else if (rec.type === '5') {
      if (headerCount === 0) addIssue('ERROR', 'NACHA_MISSING_FILE_HEADER', ln, 1, 1, 'Record 1', 'Batch Header (Type 5) appeared before File Header (Type 1).');
      if (inBatch) addIssue('ERROR', 'NACHA_NESTED_BATCH', ln, 1, 1, 'Record 5', 'Previous Batch (Type 5) was not closed with Batch Control (Type 8).');
      inBatch = true;
      activeBatchHeader = rec;
      activeEntry = null;
      validateBatchHeaderRecord(rec, addIssue);
    } else if (rec.type === '6') {
      if (!inBatch) addIssue('ERROR', 'NACHA_ENTRY_OUTSIDE_BATCH', ln, 1, 1, 'Record 6', 'Entry Detail (Type 6) found outside an open Batch (Type 5..8).');
      validateEntryDetailRecord(rec, activeBatchHeader, addIssue);
      activeEntry = rec;
    } else if (rec.type === '7') {
      const canFollow = inBatch && activeEntry && activeEntry.addendaIndicator === '1' &&
        (activeEntry.addendaRecords[0] === rec || activeBatchHeader?.secCode === 'CTX');
      if (!inBatch || !activeEntry || activeEntry.addendaIndicator !== '1' || !canFollow) {
        addIssue('ERROR', 'NACHA_ORPHAN_ADDENDA', ln, 1, 94, 'Record 7', 'Orphan or unauthorized Addenda (Type 7): preceding Entry Detail must have Addenda Indicator = "1".');
      } else {
        validateAddendaRecord(rec, activeEntry, addIssue);
      }
    } else if (rec.type === '8') {
      if (!inBatch) addIssue('ERROR', 'NACHA_ORPHAN_BATCH_CTRL', ln, 1, 1, 'Record 8', 'Batch Control (Type 8) found without a matching open Batch Header (Type 5).');
      inBatch = false;
      activeBatchHeader = null;
      activeEntry = null;
    } else if (rec.type === '9') {
      if (inBatch) addIssue('ERROR', 'NACHA_UNCLOSED_BATCH', ln, 1, 1, 'Record 8', 'File Control (Type 9) encountered while a Batch is still open.');
      controlCount += 1;
      postFileControl = true;
      inBatch = false;
      activeBatchHeader = null;
      activeEntry = null;
    } else if (rec.type === '9_PAD_EARLY') {
      addIssue('ERROR', 'NACHA_INVALID_PADDING', ln, 1, 94, 'Blocking Padding', '94-"9" padding line appeared before File Control (Type 9).');
    } else {
      addIssue('ERROR', 'NACHA_UNKNOWN_RECORD', ln, 1, Math.max(1, rec.raw.length), 'Record Type', `Unknown record type "${rec.raw[0] || ''}" on line ${ln}.`);
    }
  }

  if (headerCount === 0) addIssue('ERROR', 'NACHA_MISSING_FILE_HEADER', 1, 1, 1, 'Record 1', 'Missing File Header (Type 1) record.');
  if (inBatch) addIssue('ERROR', 'NACHA_UNCLOSED_BATCH', parsed.lines.length, 1, 1, 'Record 8', 'Batch Header (Type 5) is missing its closing Batch Control (Type 8).');
  if (controlCount === 0) addIssue('ERROR', 'NACHA_MISSING_FILE_CTRL', parsed.lines.length, 1, 1, 'Record 9', 'Missing File Control (Type 9) record.');
  if (parsed.batches.length === 0) {
    const refLine = parsed.fileHeader ? parsed.fileHeader.lineNum : 1;
    addIssue('ERROR', 'NACHA_NO_BATCHES', refLine, 1, 94, 'Batches', 'NACHA file contains 0 Batch Header (Type 5) records; at least one batch is required.');
  }

  // Per-entry addenda indicator pairing & batch mathematical control checks
  const batchSummaries = [];
  let fileHashSum = 0n;
  let fileDebitCents = 0n;
  let fileCreditCents = 0n;
  let fileEntryAddendaCount = 0;

  for (const b of parsed.batches) {
    if (b.entries.length === 0) {
      addIssue('ERROR', 'NACHA_EMPTY_BATCH', b.header.lineNum, 1, 94, 'Batch Entries', `Batch ${b.header.batchNumber} contains 0 Entry Detail (Type 6) records; empty batches are not permitted.`);
    }
    let bHash = 0n;
    let bDebit = 0n;
    let bCredit = 0n;
    for (const e of b.entries) {
      if (e.addendaIndicator === '1' && e.addendaRecords.length === 0) {
        addIssue('ERROR', 'NACHA_MISSING_ADDENDA', e.lineNum, 79, 79, 'Addenda Indicator', `Entry Detail on line ${e.lineNum} sets Addenda Indicator = "1" but has no Type 7 Addenda record.`);
      }
      if (/^\d{8}$/.test(e.receivingDfi8)) bHash += BigInt(e.receivingDfi8);
      const meta = TX_CODES[e.txCode];
      if (meta && e.amountCents !== null) {
        if (meta.dir === 'debit') bDebit += e.amountCents;
        else bCredit += e.amountCents;
      }
    }
    const bCount = b.entries.length + b.addenda.length;
    const bHashMod = bHash % HASH_MOD;
    const bHashStr = formatEntryHash(bHashMod);
    fileHashSum += bHashMod;
    fileDebitCents += bDebit;
    fileCreditCents += bCredit;
    fileEntryAddendaCount += bCount;

    batchSummaries.push({
      batchIndex: b.index,
      batchNumber: b.header.batchNumber,
      secCode: b.header.secCode,
      serviceClassCode: b.header.serviceClassCode,
      entryCount: b.entries.length,
      addendaCount: b.addenda.length,
      entryAddendaCount: bCount,
      computedHash: bHashStr,
      computedDebitCents: bDebit,
      computedCreditCents: bCredit,
      control: b.control
    });

    if (!b.control) {
      addIssue('ERROR', 'NACHA_MISSING_BATCH_CTRL', b.header.lineNum, 1, 94, 'Record 8', `Batch ${b.header.batchNumber} has no closing Type 8 Batch Control.`);
      continue;
    }
    const c = b.control;
    const ln = c.lineNum;
    if (c.serviceClassCode !== b.header.serviceClassCode) {
      addIssue('ERROR', 'NACHA_BATCH_SVC_MISMATCH', ln, 2, 4, 'Service Class', `Batch Control Service Class "${c.serviceClassCode}" != Batch Header "${b.header.serviceClassCode}".`);
    }
    if (c.entryAddendaCount !== bCount) {
      addIssue('ERROR', 'NACHA_BATCH_COUNT_MISMATCH', ln, 5, 10, 'Entry/Addenda Count', `Batch Control reports ${c.entryAddendaCountRaw}, expected ${String(bCount).padStart(6, '0')}.`);
    }
    if (c.entryHashRaw !== bHashStr) {
      addIssue('ERROR', 'NACHA_BATCH_HASH_MISMATCH', ln, 11, 20, 'Batch Entry Hash', `Batch Entry Hash is "${c.entryHashRaw}", computed last-10 digits "${bHashStr}".`);
    }
    if (c.totalDebitCents !== bDebit) {
      addIssue('ERROR', 'NACHA_BATCH_DEBIT_MISMATCH', ln, 21, 32, 'Batch Total Debit', `Batch Control Debit is ${c.totalDebitCents !== null ? formatCents(c.totalDebitCents) : c.totalDebitRaw}, expected ${formatCents(bDebit)}.`);
    }
    if (c.totalCreditCents !== bCredit) {
      addIssue('ERROR', 'NACHA_BATCH_CREDIT_MISMATCH', ln, 33, 44, 'Batch Total Credit', `Batch Control Credit is ${c.totalCreditCents !== null ? formatCents(c.totalCreditCents) : c.totalCreditRaw}, expected ${formatCents(bCredit)}.`);
    }
    if (c.companyId !== b.header.companyId) {
      addIssue('ERROR', 'NACHA_BATCH_COID_MISMATCH', ln, 45, 54, 'Company ID', `Batch Control Company ID "${c.companyId}" != Header "${b.header.companyId}".`);
    }
    if (c.originatingDfiId !== b.header.originatingDfiId) {
      addIssue('ERROR', 'NACHA_BATCH_ODFI_MISMATCH', ln, 80, 87, 'Originating DFI', `Batch Control ODFI "${c.originatingDfiId}" != Header "${b.header.originatingDfiId}".`);
    }
    if (c.batchNumber !== b.header.batchNumber) {
      addIssue('ERROR', 'NACHA_BATCH_NUM_MISMATCH', ln, 88, 94, 'Batch Number', `Batch Control Batch # "${c.batchNumber}" != Header "${b.header.batchNumber}".`);
    }
  }

  // File Control & 10-line Blocking Factor validation
  const totalLines = parsed.lines.length;
  const computedFileHash = formatEntryHash(fileHashSum);
  const expectedBlockCount = Math.ceil(totalLines / BLOCK_FACTOR);

  if (totalLines % BLOCK_FACTOR !== 0) {
    addIssue('ERROR', 'NACHA_BLOCKING_FACTOR_MOD10', totalLines, 1, Math.max(1, parsed.lines[totalLines - 1].length), 'Blocking Factor', `Total physical lines (${totalLines}) is not a multiple of 10; NACHA requires 94-"9" padding lines to reach a multiple of 10.`);
  }
  if (parsed.fileControl) {
    const fc = parsed.fileControl;
    const ln = fc.lineNum;
    const dataLinesUpTo9 = ln;
    const neededPads = (BLOCK_FACTOR - (dataLinesUpTo9 % BLOCK_FACTOR)) % BLOCK_FACTOR;
    const actualBlocks = (dataLinesUpTo9 + neededPads) / BLOCK_FACTOR;
    if (fc.batchCount !== parsed.batches.length) {
      addIssue('ERROR', 'NACHA_FILE_BATCH_COUNT', ln, 2, 7, 'File Batch Count', `File Control Batch Count is "${fc.batchCountRaw}", expected ${String(parsed.batches.length).padStart(6, '0')}.`);
    }
    if (fc.blockCount !== actualBlocks) {
      addIssue('ERROR', 'NACHA_FILE_BLOCK_COUNT', ln, 8, 13, 'File Block Count', `File Control Block Count is "${fc.blockCountRaw}", expected ${String(actualBlocks).padStart(6, '0')} (for ${dataLinesUpTo9} data lines + ${neededPads} padding lines).`);
    }
    if (fc.entryAddendaCount !== fileEntryAddendaCount) {
      addIssue('ERROR', 'NACHA_FILE_ENTRY_COUNT', ln, 14, 21, 'File Entry Count', `File Control Entry/Addenda Count is "${fc.entryAddendaCountRaw}", expected ${String(fileEntryAddendaCount).padStart(8, '0')}.`);
    }
    if (fc.entryHashRaw !== computedFileHash) {
      addIssue('ERROR', 'NACHA_FILE_HASH_MISMATCH', ln, 22, 31, 'File Entry Hash', `File Entry Hash is "${fc.entryHashRaw}", computed last-10 digits "${computedFileHash}".`);
    }
    if (fc.totalDebitCents !== fileDebitCents) {
      addIssue('ERROR', 'NACHA_FILE_DEBIT_MISMATCH', ln, 32, 43, 'File Total Debit', `File Control Debit is ${fc.totalDebitCents !== null ? formatCents(fc.totalDebitCents) : fc.totalDebitRaw}, expected ${formatCents(fileDebitCents)}.`);
    }
    if (fc.totalCreditCents !== fileCreditCents) {
      addIssue('ERROR', 'NACHA_FILE_CREDIT_MISMATCH', ln, 44, 55, 'File Total Credit', `File Control Credit is ${fc.totalCreditCents !== null ? formatCents(fc.totalCreditCents) : fc.totalCreditRaw}, expected ${formatCents(fileCreditCents)}.`);
    }
    const trailingLines = parsed.lines.slice(ln);
    if (trailingLines.length !== neededPads || trailingLines.some((l) => l !== PADDING_LINE)) {
      addIssue('ERROR', 'NACHA_INVALID_PADDING', Math.min(totalLines, ln + 1), 1, 94, 'Blocking Padding', `Expected exactly ${neededPads} trailing 94-"9" padding line(s) after Record 9, found ${trailingLines.length}.`);
    }
  }

  return buildResult(parsed, issues, batchSummaries, {
    debitCents: fileDebitCents,
    creditCents: fileCreditCents,
    hash: computedFileHash,
    entryAddendaCount: fileEntryAddendaCount,
    blockCount: expectedBlockCount
  });
}

function buildResult(parsed, issues, batchSummaries, totals) {
  const errorCount = issues.filter((i) => i.severity === 'ERROR').length;
  const warnCount = issues.filter((i) => i.severity === 'WARN').length;
  return {
    ok: errorCount === 0,
    errorCount,
    warnCount,
    issues,
    batchSummaries,
    totals: {
      ...totals,
      batchCount: parsed ? parsed.batches.length : 0,
      entryCount: parsed ? parsed.entries.length : 0,
      totalLines: parsed ? parsed.lines.length : 0,
      paddingLines: parsed ? parsed.paddingLines.length : 0
    }
  };
}
