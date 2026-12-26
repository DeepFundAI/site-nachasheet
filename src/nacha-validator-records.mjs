// Record-level validators for NACHA ACH Record Types 1, 5, 6, 7.

import {
  SERVICE_CLASSES,
  SEC_CODES,
  TX_CODES,
  validateAbaMod10,
  computeAbaCheckDigit,
  parseYYMMDD,
  isValidHHMM
} from './nacha-spec.mjs';
import { formatCents } from './cents.mjs';

export function validateFileHeaderRecord(rec, addIssue) {
  const ln = rec.lineNum;
  if (rec.priorityCode !== '01') {
    addIssue('ERROR', 'NACHA_PRIORITY_CODE', ln, 2, 3, 'Priority Code', `Expected "01", found "${rec.priorityCode}".`);
  }
  if (rec.immediateDestinationRaw[0] !== ' ') {
    addIssue('ERROR', 'NACHA_DEST_LEADING_SPACE', ln, 4, 4, 'Immediate Destination', 'Position 4 must be a leading space before the 9-digit ABA routing number.');
  }
  if (!validateAbaMod10(rec.immediateDestination)) {
    const exp = computeAbaCheckDigit(rec.immediateDestination.slice(0, 8));
    const hint = exp !== null ? ` (expected check digit ${exp})` : '';
    addIssue('ERROR', 'NACHA_DEST_BAD_ABA', ln, 5, 13, 'Immediate Destination', `Invalid 9-digit ABA Mod-10 routing number "${rec.immediateDestination}"${hint}.`);
  }
  if (!rec.immediateOrigin) {
    addIssue('ERROR', 'NACHA_ORIGIN_EMPTY', ln, 14, 23, 'Immediate Origin', 'Immediate Origin cannot be blank.');
  }
  if (!parseYYMMDD(rec.fileCreationDate)) {
    addIssue('ERROR', 'NACHA_CREATION_DATE', ln, 24, 29, 'File Creation Date', `Invalid Gregorian YYMMDD date "${rec.fileCreationDate}".`);
  }
  if (rec.fileCreationTime.trim() !== '' && !isValidHHMM(rec.fileCreationTime)) {
    addIssue('ERROR', 'NACHA_CREATION_TIME', ln, 30, 33, 'File Creation Time', `Invalid HHMM time "${rec.fileCreationTime}" (expected 0000-2359 or blank).`);
  }
  if (!/^[A-Z0-9]$/.test(rec.fileIdModifier)) {
    addIssue('ERROR', 'NACHA_FILE_ID_MOD', ln, 34, 34, 'File ID Modifier', `Must be A-Z or 0-9, found "${rec.fileIdModifier}".`);
  }
  if (rec.recordSize !== '094') {
    addIssue('ERROR', 'NACHA_RECORD_SIZE', ln, 35, 37, 'Record Size', `Must be "094", found "${rec.recordSize}".`);
  }
  if (rec.blockingFactor !== '10') {
    addIssue('ERROR', 'NACHA_BLOCKING_FACTOR_HDR', ln, 38, 39, 'Blocking Factor', `Must be "10", found "${rec.blockingFactor}".`);
  }
  if (rec.formatCode !== '1') {
    addIssue('ERROR', 'NACHA_FORMAT_CODE', ln, 40, 40, 'Format Code', `Must be "1", found "${rec.formatCode}".`);
  }
}

export function validateBatchHeaderRecord(rec, addIssue) {
  const ln = rec.lineNum;
  if (!SERVICE_CLASSES[rec.serviceClassCode]) {
    addIssue('ERROR', 'NACHA_SERVICE_CLASS', ln, 2, 4, 'Service Class Code', `Must be 200, 220, or 225, found "${rec.serviceClassCode}".`);
  }
  if (!rec.companyName) {
    addIssue('ERROR', 'NACHA_COMPANY_NAME_EMPTY', ln, 5, 20, 'Company Name', 'Company Name cannot be blank.');
  }
  if (!rec.companyId) {
    addIssue('ERROR', 'NACHA_COMPANY_ID_EMPTY', ln, 41, 50, 'Company ID', 'Company Identification cannot be blank.');
  }
  if (!SEC_CODES[rec.secCode]) {
    addIssue('ERROR', 'NACHA_SEC_CODE', ln, 51, 53, 'SEC Code', `Unsupported SEC code "${rec.secCode}" (expected PPD, CCD, WEB, CTX, or TEL).`);
  }
  if (!rec.companyEntryDesc) {
    addIssue('ERROR', 'NACHA_ENTRY_DESC_EMPTY', ln, 54, 63, 'Entry Description', 'Company Entry Description cannot be blank.');
  }
  if (!parseYYMMDD(rec.effectiveEntryDate)) {
    addIssue('ERROR', 'NACHA_EFFECTIVE_DATE', ln, 70, 75, 'Effective Entry Date', `Invalid Gregorian YYMMDD date "${rec.effectiveEntryDate}".`);
  }
  if (rec.originatorStatusCode !== '1') {
    addIssue('ERROR', 'NACHA_ORIG_STATUS', ln, 79, 79, 'Originator Status', `Must be "1", found "${rec.originatorStatusCode}".`);
  }
  if (!/^\d{8}$/.test(rec.originatingDfiId)) {
    addIssue('ERROR', 'NACHA_ODFI_ID', ln, 80, 87, 'Originating DFI', `Must be 8 numeric digits, found "${rec.originatingDfiId}".`);
  }
  if (!/^\d{7}$/.test(rec.batchNumber)) {
    addIssue('ERROR', 'NACHA_BATCH_NUMBER', ln, 88, 94, 'Batch Number', `Must be 7 numeric digits, found "${rec.batchNumber}".`);
  }
}

export function validateEntryDetailRecord(entry, batchHeader, addIssue) {
  const ln = entry.lineNum;
  const txMeta = TX_CODES[entry.txCode];
  if (!txMeta) {
    addIssue('ERROR', 'NACHA_TX_CODE', ln, 2, 3, 'Transaction Code', `Invalid transaction code "${entry.txCode}" (allowed: 22, 23, 27, 28, 32, 33, 37, 38).`);
  } else if (batchHeader && SERVICE_CLASSES[batchHeader.serviceClassCode]) {
    const sc = SERVICE_CLASSES[batchHeader.serviceClassCode];
    if (txMeta.dir === 'credit' && !sc.allowCredit) {
      addIssue('ERROR', 'NACHA_SVC_CLASS_MISMATCH', ln, 2, 3, 'Transaction Code', `Credit transaction code ${entry.txCode} is not allowed in Service Class ${sc.code} (${sc.label}).`);
    }
    if (txMeta.dir === 'debit' && !sc.allowDebit) {
      addIssue('ERROR', 'NACHA_SVC_CLASS_MISMATCH', ln, 2, 3, 'Transaction Code', `Debit transaction code ${entry.txCode} is not allowed in Service Class ${sc.code} (${sc.label}).`);
    }
  }

  if (!validateAbaMod10(entry.routingNumber)) {
    const exp = computeAbaCheckDigit(entry.receivingDfi8);
    const hint = exp !== null ? ` (expected check digit ${exp})` : '';
    addIssue('ERROR', 'NACHA_BAD_ABA_CHECKSUM', ln, 4, 12, 'Receiving DFI ABA', `Invalid 9-digit ABA Mod-10 routing number "${entry.routingNumber}"${hint}.`);
  }
  if (!entry.dfiAccountNumber) {
    addIssue('ERROR', 'NACHA_ACCOUNT_EMPTY', ln, 13, 29, 'DFI Account Number', 'DFI Account Number cannot be blank.');
  }
  if (entry.amountCents === null) {
    addIssue('ERROR', 'NACHA_AMOUNT_FORMAT', ln, 30, 39, 'Amount', `Amount field "${entry.amountRaw}" must be 10 numeric digits in cents.`);
  } else if (txMeta) {
    if (txMeta.prenote && entry.amountCents !== 0n) {
      addIssue('ERROR', 'NACHA_PRENOTE_NONZERO', ln, 30, 39, 'Amount', `Prenote transaction code ${entry.txCode} must have $0.00 amount, found ${formatCents(entry.amountCents)}.`);
    }
    if (!txMeta.prenote && entry.amountCents === 0n) {
      addIssue('ERROR', 'NACHA_LIVE_ZERO_AMOUNT', ln, 30, 39, 'Amount', `Live transaction code ${entry.txCode} must have amount > $0.00 (use prenote code for $0.00).`);
    }
  }
  const secCode = batchHeader?.secCode || '';
  if (secCode === 'CTX') {
    const cntRaw = entry.ctxAddendaCountRaw ?? entry.raw.slice(54, 58);
    const actualAddenda = entry.addendaRecords.length;
    if (!/^\d{4}$/.test(cntRaw) || Number(cntRaw) !== actualAddenda) {
      addIssue(
        'ERROR',
        'NACHA_CTX_ADDENDA_COUNT',
        ln,
        55,
        58,
        'CTX Addenda Count',
        `CTX Record 6 pos 55-58 must be a 4-digit count matching actual Type 7 Addenda (${String(actualAddenda).padStart(4, '0')}), found "${cntRaw}".`
      );
    }
    if (!entry.individualName) {
      addIssue('ERROR', 'NACHA_INDIVIDUAL_NAME_EMPTY', ln, 59, 74, 'Receiving Company Name', 'CTX Receiving Company Name (pos 59-74) cannot be blank.');
    }
    const ctxReserved = entry.ctxReservedRaw ?? entry.raw.slice(74, 76);
    if (ctxReserved !== '  ') {
      addIssue('ERROR', 'NACHA_CTX_RESERVED', ln, 75, 76, 'CTX Reserved', `CTX Record 6 pos 75-76 must be 2 spaces, found "${ctxReserved}".`);
    }
  } else if (!entry.individualName) {
    addIssue('ERROR', 'NACHA_INDIVIDUAL_NAME_EMPTY', ln, 55, 76, 'Individual Name', 'Individual / Receiver Name cannot be blank.');
  }
  if (secCode === 'WEB') {
    const discRaw = entry.discretionaryDataRaw ?? entry.raw.slice(76, 78);
    if ((discRaw[0] !== 'S' && discRaw[0] !== 'R') || discRaw[1] !== ' ') {
      addIssue(
        'ERROR',
        'NACHA_WEB_PAYMENT_TYPE',
        ln,
        77,
        78,
        'WEB Payment Type',
        `WEB Record 6 pos 77 must be "S" (Single-Entry) or "R" (Recurring) and pos 78 must be a space, found "${discRaw}".`
      );
    }
  }
  if (entry.addendaIndicator !== '0' && entry.addendaIndicator !== '1') {
    addIssue('ERROR', 'NACHA_ADDENDA_IND', ln, 79, 79, 'Addenda Indicator', `Must be "0" or "1", found "${entry.addendaIndicator}".`);
  }
  if (!/^\d{15}$/.test(entry.traceNumber)) {
    addIssue('ERROR', 'NACHA_TRACE_FORMAT', ln, 80, 94, 'Trace Number', `Must be 15 numeric digits, found "${entry.traceNumber}".`);
  } else if (batchHeader && /^\d{8}$/.test(batchHeader.originatingDfiId) && entry.traceNumber.slice(0, 8) !== batchHeader.originatingDfiId) {
    addIssue('WARN', 'NACHA_TRACE_ODFI_DIFF', ln, 80, 87, 'Trace Number', `Trace ODFI prefix "${entry.traceNumber.slice(0, 8)}" differs from Batch ODFI "${batchHeader.originatingDfiId}".`);
  }
}

export function validateAddendaRecord(add, parentEntry, addIssue) {
  const ln = add.lineNum;
  if (!/^\d{2}$/.test(add.addendaTypeCode)) {
    addIssue('ERROR', 'NACHA_ADDENDA_TYPE', ln, 2, 3, 'Addenda Type Code', `Must be 2 numeric digits (typically 05), found "${add.addendaTypeCode}".`);
  } else if (add.addendaTypeCode !== '05') {
    addIssue('WARN', 'NACHA_ADDENDA_NON05', ln, 2, 3, 'Addenda Type Code', `Non-standard Addenda Type Code "${add.addendaTypeCode}" (standard PPD/CCD/WEB is "05").`);
  }
  if (!/^\d{4}$/.test(add.addendaSeqNum)) {
    addIssue('ERROR', 'NACHA_ADDENDA_SEQ_FMT', ln, 84, 87, 'Addenda Sequence', `Must be 4 numeric digits, found "${add.addendaSeqNum}".`);
  }
  if (parentEntry && /^\d{15}$/.test(parentEntry.traceNumber)) {
    const expectedSeq = parentEntry.traceNumber.slice(8, 15);
    if (add.entryDetailSeqNum !== expectedSeq) {
      addIssue('ERROR', 'NACHA_ADDENDA_SEQ_MISMATCH', ln, 88, 94, 'Entry Detail Seq', `Expected "${expectedSeq}" matching parent Trace Number, found "${add.entryDetailSeqNum}".`);
    }
  }
}
