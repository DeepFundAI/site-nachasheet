// NACHASheet Local v1.0.0 main workbench bootstrap.
// 100% browser-local RAM execution; all UI actions wrapped in try/catch for 0 uncaught pageerror.

import { $, triggerDownload } from './dom-utils.mjs';
import { parseNachaFile } from './nacha-parser.mjs';
import { validateNachaParsed } from './nacha-validator.mjs';
import { exportParsedToSafeCsv } from './csv-codec.mjs';
import { buildNachaSummaryPdf } from './pdf-summary.mjs';
import { buildValidSampleAch, buildBrokenSampleAch, SAMPLE_TEMPLATE_CSV } from './samples.mjs';
import { renderAuditTab, invalidateAuditState, renderAuditDirtyState } from './ui-audit.mjs';
import { renderPreviewTab } from './ui-preview.mjs';
import { initPricingModal } from './ui-pricing.mjs';
import {
  populateDefaultGenForm,
  clearGenFormAll,
  setGenOutputButtons,
  bindGeneratorEvents
} from './ui-generate.mjs';

const state = {
  activeTab: 'audit',
  auditText: '',
  parsed: null,
  validation: null,
  generated: null,
  maskAccounts: true
};

function switchTab(tabName) {
  const valid = ['audit', 'generate', 'preview'].includes(tabName) ? tabName : 'audit';
  state.activeTab = valid;
  for (const name of ['audit', 'generate', 'preview']) {
    const btn = $(`tabBtn-${name}`);
    const panel = $(`tabPanel-${name}`);
    if (btn) {
      btn.classList.toggle('active', name === valid);
      btn.setAttribute('aria-selected', name === valid ? 'true' : 'false');
    }
    if (panel) panel.hidden = name !== valid;
  }
  if (valid === 'preview') {
    renderPreviewTab(state.parsed, { maskAccounts: state.maskAccounts });
  }
}

function runAuditOnText(rawText) {
  try {
    state.auditText = String(rawText ?? '');
    const parsed = parseNachaFile(state.auditText);
    const validation = validateNachaParsed(parsed);
    state.parsed = parsed;
    state.validation = validation;
    renderAuditTab(parsed, validation);
    renderPreviewTab(parsed, { maskAccounts: state.maskAccounts });
  } catch (err) {
    state.parsed = null;
    state.validation = null;
    const banner = $('auditStatusBanner');
    banner.className = 'notice notice-err';
    banner.textContent = `Audit error: ${err?.message || String(err)}`;
  }
}

function clearAllRam() {
  try {
    state.auditText = '';
    state.parsed = null;
    state.validation = null;
    state.generated = null;
    state.maskAccounts = true;

    const auditArea = $('auditRawInput');
    if (auditArea) auditArea.value = '';
    const auditFile = $('auditFileInput');
    if (auditFile) auditFile.value = '';

    clearGenFormAll();
    setGenOutputButtons(false);
    const genPrev = $('genOutputPreview');
    if (genPrev) genPrev.value = '';
    const genBanner = $('genStatusBanner');
    if (genBanner) {
      genBanner.className = 'notice';
      genBanner.textContent = 'RAM cleared. All sensitive bank routing, account numbers, and generated files have been wiped from memory and inputs.';
    }

    renderAuditTab(null, null);
    renderPreviewTab(null, { maskAccounts: true });
  } catch (err) {
    const banner = $('previewStatusBanner');
    if (banner) {
      banner.className = 'notice notice-err';
      banner.textContent = `Clear RAM failed: ${err?.message || String(err)}`;
    }
  }
}

function init() {
  initPricingModal();

  // Tab buttons
  for (const name of ['audit', 'generate', 'preview']) {
    const btn = $(`tabBtn-${name}`);
    if (btn) btn.addEventListener('click', () => switchTab(name));
  }

  // Tab 1 Audit events
  $('runAuditBtn').addEventListener('click', () => runAuditOnText($('auditRawInput').value));
  $('auditRawInput').addEventListener('input', () => {
    try {
      const cur = $('auditRawInput').value;
      if (invalidateAuditState(state, cur)) {
        renderAuditDirtyState();
        renderPreviewTab(null, { maskAccounts: state.maskAccounts });
      }
    } catch (err) {
      $('auditStatusBanner').className = 'notice notice-err';
      $('auditStatusBanner').textContent = `Audit input error: ${err?.message || String(err)}`;
    }
  });
  $('auditFileInput').addEventListener('change', async (ev) => {
    try {
      const file = ev.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      $('auditRawInput').value = text;
      runAuditOnText(text);
    } catch (err) {
      $('auditStatusBanner').className = 'notice notice-err';
      $('auditStatusBanner').textContent = `File read error: ${err?.message || String(err)}`;
    }
  });
  $('loadValidSampleBtn').addEventListener('click', () => {
    const sample = buildValidSampleAch();
    $('auditRawInput').value = sample;
    runAuditOnText(sample);
  });
  $('loadBrokenSampleBtn').addEventListener('click', () => {
    const sample = buildBrokenSampleAch();
    $('auditRawInput').value = sample;
    runAuditOnText(sample);
  });
  $('exportReverseCsvBtn').addEventListener('click', () => {
    try {
      if (!state.parsed || state.parsed.entries.length === 0) return;
      const csv = exportParsedToSafeCsv(state.parsed);
      triggerDownload(csv, 'nachasheet-reverse-export.csv', 'text/csv;charset=utf-8');
    } catch (err) {
      $('auditStatusBanner').className = 'notice notice-err';
      $('auditStatusBanner').textContent = `CSV export error: ${err?.message || String(err)}`;
    }
  });
  $('exportAuditPdfBtn').addEventListener('click', () => {
    try {
      if (!state.parsed || !state.validation) return;
      const bytes = buildNachaSummaryPdf(state.parsed, state.validation, { maskAccounts: state.maskAccounts });
      triggerDownload(bytes, 'nachasheet-reconciliation-summary.pdf', 'application/pdf');
    } catch (err) {
      $('auditStatusBanner').className = 'notice notice-err';
      $('auditStatusBanner').textContent = `PDF export error: ${err?.message || String(err)}`;
    }
  });

  // Tab 2 Generator events
  populateDefaultGenForm();
  $('genCsvText').value = SAMPLE_TEMPLATE_CSV;
  setGenOutputButtons(false);
  bindGeneratorEvents(state, {
    onDownloadAch: () => {
      try {
        if (!state.generated) return;
        triggerDownload(state.generated.built.content, 'nachasheet-batch.ach', 'text/plain;charset=ascii');
      } catch (err) {
        $('genStatusBanner').className = 'notice notice-err';
        $('genStatusBanner').textContent = `Download .ach error: ${err?.message || String(err)}`;
      }
    },
    onDownloadPdf: () => {
      try {
        if (!state.generated) return;
        const bytes = buildNachaSummaryPdf(state.generated.parsed, state.generated.validation, { maskAccounts: state.maskAccounts });
        triggerDownload(bytes, 'nachasheet-generated-summary.pdf', 'application/pdf');
      } catch (err) {
        $('genStatusBanner').className = 'notice notice-err';
        $('genStatusBanner').textContent = `Download PDF error: ${err?.message || String(err)}`;
      }
    },
    onVerifyInAudit: () => {
      if (!state.generated) return;
      const text = state.generated.built.content;
      $('auditRawInput').value = text;
      runAuditOnText(text);
      switchTab('audit');
    }
  });

  // Tab 3 Preview & Clear RAM events
  $('toggleMaskBtn').addEventListener('click', () => {
    state.maskAccounts = !state.maskAccounts;
    renderPreviewTab(state.parsed, { maskAccounts: state.maskAccounts });
  });
  $('clearRamBtn').addEventListener('click', clearAllRam);
  $('topClearRamBtn').addEventListener('click', clearAllRam);

  // Initial load with valid sample + URL tab support
  const validSample = buildValidSampleAch();
  $('auditRawInput').value = validSample;
  runAuditOnText(validSample);

  const params = new URLSearchParams(window.location.search);
  const reqTab = params.get('tab');
  if (reqTab) switchTab(reqTab);
}

init();
