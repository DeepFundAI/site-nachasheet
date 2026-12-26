// 100% synthetic zero-PII NACHA ACH samples (valid payroll/vendor + broken red-team file + CSV template).

import { buildNachaFile } from './nacha-builder.mjs';

export const DEFAULT_GEN_CONFIG = Object.freeze({
  immediateDestination: '021000021',
  immediateOrigin: '1234567890',
  immediateDestName: 'FIRST FEDERAL ODFI',
  immediateOriginName: 'NORTHSTAR PAYROLL LLC',
  companyName: 'NORTHSTAR LABS',
  companyId: '1987654321',
  serviceClassCode: '200',
  secCode: 'PPD',
  companyEntryDesc: 'PAYROLL',
  effectiveEntryDate: '2026-12-30',
  originatingDfiId: '02100002',
  fileIdModifier: 'A',
  fileCreationDate: '2026-12-26',
  fileCreationTime: '0930'
});

export const SAMPLE_TEMPLATE_CSV = [
  'tx_code,routing_number,account_number,amount,individual_id,individual_name,addenda_info',
  '22,021000021,440019283746,2850.40,EMP-1001,JORDAN RIVERA,BIWEEKLY PAYROLL 12-30',
  '22,011000015,880034912004,3420.00,EMP-1002,ELENA KOWALSKI,BIWEEKLY PAYROLL 12-30',
  '32,121000358,550091827364,1290.75,EMP-1003,MARCUS CHEN,',
  '23,071000013,770045619283,0.00,EMP-1004,PRIYA NAIR,PRENOTE ACCOUNT CHECK',
  '27,026009593,660012349876,415.25,BEN-204,COBRA HEALTH DEDUCT,DEC BENEFIT REIMBURSE'
].join('\r\n') + '\r\n';

export const SAMPLE_VALID_ITEMS = [
  { rowNum: 2, txCode: '22', routingNumber: '021000021', accountNumber: '440019283746', amount: '2850.40', individualId: 'EMP-1001', individualName: 'JORDAN RIVERA', addendaInfo: 'BIWEEKLY PAYROLL 12-30' },
  { rowNum: 3, txCode: '22', routingNumber: '011000015', accountNumber: '880034912004', amount: '3420.00', individualId: 'EMP-1002', individualName: 'ELENA KOWALSKI', addendaInfo: 'BIWEEKLY PAYROLL 12-30' },
  { rowNum: 4, txCode: '32', routingNumber: '121000358', accountNumber: '550091827364', amount: '1290.75', individualId: 'EMP-1003', individualName: 'MARCUS CHEN', addendaInfo: '' },
  { rowNum: 5, txCode: '23', routingNumber: '071000013', accountNumber: '770045619283', amount: '0.00', individualId: 'EMP-1004', individualName: 'PRIYA NAIR', addendaInfo: 'PRENOTE ACCOUNT CHECK' },
  { rowNum: 6, txCode: '27', routingNumber: '026009593', accountNumber: '660012349876', amount: '415.25', individualId: 'BEN-204', individualName: 'COBRA HEALTH DEDUCT', addendaInfo: 'DEC BENEFIT REIMBURSE' }
];

export function buildValidSampleAch() {
  return buildNachaFile(DEFAULT_GEN_CONFIG, SAMPLE_VALID_ITEMS, { lineEnding: 'CRLF' }).content;
}

// Intentionally flawed 94-char sample triggering 6 classic bank ODFI rejections:
// 1) Invalid ABA Mod-10 check digit (021000029 instead of 021000021)
// 2) Service Class 220 (Credits Only) mixed with Debit tx code 27
// 3) Prenote tx code 23 with non-zero amount ($15.00)
// 4) Orphan Addenda Type 7 (parent Entry Detail has Indicator = 0)
// 5) Wrong Batch & File Entry Hash
// 6) Missing 94-"9" blocking-factor padding lines (totalLines = 8, not multiple of 10)
export function buildBrokenSampleAch() {
  const rec1 =
    '101 02100002112345678902612260930A094101' +
    'FIRST FEDERAL ODFI'.padEnd(23, ' ') +
    'NORTHSTAR PAYROLL LLC'.padEnd(23, ' ') +
    ''.padEnd(8, ' ');
  const rec5 =
    '5220' + 'NORTHSTAR LABS'.padEnd(16, ' ') + ''.padEnd(20, ' ') +
    '1987654321' + 'PPD' + 'PAYROLL'.padEnd(10, ' ') + ''.padEnd(6, ' ') +
    '261230' + '   ' + '1' + '02100002' + '0000001';
  const rec6BadAba =
    '622' + '02100002' + '9' + '440019283746'.padEnd(17, ' ') + '0000285040' +
    'EMP-1001'.padEnd(15, ' ') + 'JORDAN RIVERA'.padEnd(22, ' ') + '  ' + '0' + '021000020000001';
  const rec7Orphan =
    '705' + 'ORPHAN ADDENDA WITH PARENT INDICATOR ZERO'.padEnd(80, ' ') + '0001' + '0000001';
  const rec6BadPrenote =
    '623' + '01100001' + '5' + '880034912004'.padEnd(17, ' ') + '0000001500' +
    'EMP-1002'.padEnd(15, ' ') + 'ELENA KOWALSKI'.padEnd(22, ' ') + '  ' + '0' + '021000020000002';
  const rec6BadSvc =
    '627' + '12100035' + '8' + '550091827364'.padEnd(17, ' ') + '0000041525' +
    'BEN-204'.padEnd(15, ' ') + 'MARCUS CHEN'.padEnd(22, ' ') + '  ' + '0' + '021000020000003';
  const rec8BadHash =
    '8220' + '000004' + '0099999999' + '000000041525' + '000000286540' +
    '1987654321' + ''.padEnd(19, ' ') + ''.padEnd(6, ' ') + '02100002' + '0000001';
  const rec9BadBlock =
    '9' + '000001' + '000001' + '00000004' + '0099999999' + '000000041525' + '000000286540' + ''.padEnd(39, ' ');
  return [rec1, rec5, rec6BadAba, rec7Orphan, rec6BadPrenote, rec6BadSvc, rec8BadHash, rec9BadBlock].join('\r\n') + '\r\n';
}
