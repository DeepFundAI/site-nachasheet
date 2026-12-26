// Tab 2 (CSV -> 94-char .ach Generator) controller with strict stale-output lock (#1107 P0-2).

import { $ } from './dom-utils.mjs';
import { parseNachaCsv } from './csv-codec.mjs';
import { buildNachaFile } from './nacha-builder.mjs';
import { parseNachaFile } from './nacha-parser.mjs';
import { validateNachaParsed } from './nacha-validator.mjs';
import { formatCents } from './cents.mjs';
import { DEFAULT_GEN_CONFIG, SAMPLE_TEMPLATE_CSV } from './samples.mjs';

export const GEN_INPUT_IDS = [
  'genDestRouting', 'genOriginId', 'genDestName', 'genOriginName',
  'genCompanyName', 'genCompanyId', 'genOdfiId', 'genSecCode',
  'genWebPaymentType', 'genServiceClass', 'genEntryDesc',
  'genEffectiveDate', 'genFileIdMod', 'genLineEnding', 'genCsvText'
];

export function syncWebPaymentTypeVisibility() {
  const isWeb = $('genSecCode')?.value === 'WEB';
  const field = $('genWebPaymentTypeField');
  const select = $('genWebPaymentType');
  if (field) field.hidden = !isWeb;
  if (select) select.disabled = !isWeb;
}

export function populateDefaultGenForm() {
  $('genDestRouting').value = DEFAULT_GEN_CONFIG.immediateDestination;
  $('genOriginId').value = DEFAULT_GEN_CONFIG.immediateOrigin;
  $('genDestName').value = DEFAULT_GEN_CONFIG.immediateDestName;
  $('genOriginName').value = DEFAULT_GEN_CONFIG.immediateOriginName;
  $('genCompanyName').value = DEFAULT_GEN_CONFIG.companyName;
  $('genCompanyId').value = DEFAULT_GEN_CONFIG.companyId;
  $('genOdfiId').value = DEFAULT_GEN_CONFIG.originatingDfiId;
  $('genSecCode').value = DEFAULT_GEN_CONFIG.secCode;
  if ($('genWebPaymentType')) $('genWebPaymentType').value = 'S';
  $('genServiceClass').value = DEFAULT_GEN_CONFIG.serviceClassCode;
  $('genEntryDesc').value = DEFAULT_GEN_CONFIG.companyEntryDesc;
  $('genEffectiveDate').value = DEFAULT_GEN_CONFIG.effectiveEntryDate;
  $('genFileIdMod').value = DEFAULT_GEN_CONFIG.fileIdModifier;
  $('genLineEnding').value = 'CRLF';
  syncWebPaymentTypeVisibility();
}

export function clearGenFormAll() {
  for (const id of GEN_INPUT_IDS) {
    const node = $(id);
    if (!node) continue;
    if (node.tagName === 'SELECT') node.selectedIndex = 0;
    else node.value = '';
  }
  const fInput = $('genCsvFile');
  if (fInput) fInput.value = '';
  syncWebPaymentTypeVisibility();
}

export function readGenFormConfig() {
  const secCode = $('genSecCode').value;
  return {
    immediateDestination: $('genDestRouting').value,
    immediateOrigin: $('genOriginId').value,
    immediateDestName: $('genDestName').value,
    immediateOriginName: $('genOriginName').value,
    companyName: $('genCompanyName').value,
    companyId: $('genCompanyId').value,
    originatingDfiId: $('genOdfiId').value,
    secCode,
    webPaymentTypeCode: secCode === 'WEB' ? ($('genWebPaymentType')?.value || 'S') : undefined,
    serviceClassCode: $('genServiceClass').value,
    companyEntryDesc: $('genEntryDesc').value,
    effectiveEntryDate: $('genEffectiveDate').value,
    fileIdModifier: $('genFileIdMod').value,
    lineEnding: $('genLineEnding').value || 'CRLF'
  };
}

export function setGenOutputButtons(enabled) {
  $('downloadAchBtn').disabled = !enabled;
  $('downloadGenPdfBtn').disabled = !enabled;
  $('verifyInAuditBtn').disabled = !enabled;
}

export function invalidateGeneratedOutputs(state, reason = 'Inputs changed since last generation. Click "Generate 94-Char .ach" to rebuild.') {
  if (!state.generated) return;
  state.generated = null;
  setGenOutputButtons(false);
  const status = $('genStatusBanner');
  status.className = 'notice notice-warn';
  status.textContent = reason;
  const preview = $('genOutputPreview');
  if (preview) preview.value = '';
}

export function runGenerator(state) {
  const status = $('genStatusBanner');
  const preview = $('genOutputPreview');
  state.generated = null;
  setGenOutputButtons(false);
  preview.value = '';

  try {
    const cfg = readGenFormConfig();
    const csvText = $('genCsvText').value;
    const items = parseNachaCsv(csvText);
    const built = buildNachaFile(cfg, items, { lineEnding: cfg.lineEnding });
    const parsed = parseNachaFile(built.content);
    const validation = validateNachaParsed(parsed);
    if (!validation.ok) {
      throw new Error(`Self-validation failed: ${validation.issues[0]?.message || 'Unknown error'}`);
    }
    state.generated = { built, parsed, validation };
    setGenOutputButtons(true);
    preview.value = built.content;
    const s = built.summary;
    status.className = 'notice notice-ok';
    status.textContent = `READY: Generated ${s.totalLines} lines (${s.entryCount} entries, ${s.entryAddendaCount} rec 6+7, ${s.paddingLines} pad lines, Entry Hash ${s.entryHash}, CR ${formatCents(s.totalCreditCents)} / DR ${formatCents(s.totalDebitCents)}). 0 audit errors.`;
    return state.generated;
  } catch (err) {
    state.generated = null;
    setGenOutputButtons(false);
    preview.value = '';
    status.className = 'notice notice-err';
    status.textContent = `BLOCKED: ${err?.message || String(err)}`;
    return null;
  }
}

export function bindGeneratorEvents(state, { onVerifyInAudit, onDownloadAch, onDownloadPdf }) {
  const onDirty = () => invalidateGeneratedOutputs(state);
  for (const id of GEN_INPUT_IDS) {
    const node = $(id);
    if (!node) continue;
    node.addEventListener('input', onDirty);
    node.addEventListener('change', onDirty);
  }
  $('genSecCode').addEventListener('change', syncWebPaymentTypeVisibility);
  $('genSecCode').addEventListener('input', syncWebPaymentTypeVisibility);
  syncWebPaymentTypeVisibility();

  $('genCsvFile').addEventListener('change', async (ev) => {
    invalidateGeneratedOutputs(state, 'New CSV file selected. Click "Generate 94-Char .ach" to rebuild.');
    try {
      const file = ev.target.files?.[0];
      if (!file) return;
      $('genCsvText').value = await file.text();
    } catch (err) {
      $('genStatusBanner').className = 'notice notice-err';
      $('genStatusBanner').textContent = `Failed to read CSV file: ${err?.message || String(err)}`;
    }
  });

  $('loadSampleCsvBtn').addEventListener('click', () => {
    invalidateGeneratedOutputs(state, 'Sample CSV loaded. Click "Generate 94-Char .ach" to build.');
    populateDefaultGenForm();
    $('genCsvText').value = SAMPLE_TEMPLATE_CSV;
    $('genStatusBanner').className = 'notice';
    $('genStatusBanner').textContent = 'Loaded synthetic US payroll/vendor CSV sample. Click "Generate 94-Char .ach" to build and validate.';
  });

  $('generateAchBtn').addEventListener('click', () => runGenerator(state));
  $('downloadAchBtn').addEventListener('click', () => onDownloadAch());
  $('downloadGenPdfBtn').addEventListener('click', () => onDownloadPdf());
  $('verifyInAuditBtn').addEventListener('click', () => onVerifyInAudit());
}
