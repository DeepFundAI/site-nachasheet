// Tab 1 (Audit & Reverse CSV) renderer with clickable issue-to-line slice highlighting & dirty-input lock.

import { $, el, clearNode } from './dom-utils.mjs';
import { formatCents } from './cents.mjs';

export function invalidateAuditState(state, currentText) {
  if (!state) return false;
  if (String(currentText ?? '') === state.auditText && state.parsed !== null) {
    return false;
  }
  state.parsed = null;
  state.validation = null;
  return true;
}

export function renderAuditDirtyState() {
  const statusBanner = $('auditStatusBanner');
  const exportCsvBtn = $('exportReverseCsvBtn');
  const exportPdfBtn = $('exportAuditPdfBtn');
  const kpiWrap = $('auditKpiGrid');
  const issuesBody = $('auditIssuesBody');
  const batchBody = $('auditBatchesBody');
  const rawBox = $('auditRawStrip');
  if (kpiWrap) clearNode(kpiWrap);
  if (issuesBody) clearNode(issuesBody);
  if (batchBody) clearNode(batchBody);
  if (rawBox) rawBox.textContent = 'Input modified since last audit. Click "Run Audit" to inspect the current 94-character lines.';
  if (exportCsvBtn) exportCsvBtn.disabled = true;
  if (exportPdfBtn) exportPdfBtn.disabled = true;
  if (statusBanner) {
    statusBanner.className = 'notice notice-warn';
    statusBanner.textContent = 'Input modified since last audit. Exports are locked - click "Run Audit" to validate current text before exporting.';
  }
}

export function renderAuditTab(parsed, validation, highlightTarget = null) {
  const kpiWrap = $('auditKpiGrid');
  const statusBanner = $('auditStatusBanner');
  const issuesBody = $('auditIssuesBody');
  const batchBody = $('auditBatchesBody');
  const rawBox = $('auditRawStrip');
  const exportCsvBtn = $('exportReverseCsvBtn');
  const exportPdfBtn = $('exportAuditPdfBtn');

  clearNode(kpiWrap);
  clearNode(issuesBody);
  clearNode(batchBody);
  clearNode(rawBox);

  if (!parsed || !validation) {
    statusBanner.className = 'notice';
    statusBanner.textContent = 'Drop or paste a 94-character NACHA (.ach / .txt) file, or load a synthetic sample above.';
    rawBox.textContent = 'No NACHA file loaded yet.';
    exportCsvBtn.disabled = true;
    exportPdfBtn.disabled = true;
    return;
  }

  const t = validation.totals;
  const kpis = [
    ['Status', validation.ok ? 'PASS (0 ERR)' : `FAIL (${validation.errorCount} ERR)`],
    ['Total Credits', formatCents(t.creditCents)],
    ['Total Debits', formatCents(t.debitCents)],
    ['Entry Hash (Last 10)', t.hash],
    ['Lines / Blocks', `${t.totalLines} lines (${t.blockCount} blk / ${t.paddingLines} pad)`]
  ];
  for (const [label, val] of kpis) {
    kpiWrap.appendChild(el('div', { className: 'kpi' }, [
      el('div', { className: 'kpi-label', textContent: label }),
      el('div', { className: 'kpi-val', textContent: val })
    ]));
  }

  if (validation.ok) {
    statusBanner.className = 'notice notice-ok';
    statusBanner.textContent = `PASS: 0 errors, ${validation.warnCount} warning(s). ${t.entryCount} entries across ${t.batchCount} batch(es), 10-line blocking factor balanced.`;
  } else {
    statusBanner.className = 'notice notice-err';
    statusBanner.textContent = `BLOCKED: ${validation.errorCount} error(s), ${validation.warnCount} warning(s). Click any issue row below to inspect and highlight the exact 94-char slice.`;
  }

  exportCsvBtn.disabled = parsed.entries.length === 0;
  exportPdfBtn.disabled = parsed.lines.length === 0;

  if (validation.issues.length === 0) {
    issuesBody.appendChild(el('tr', {}, [
      el('td', { colSpan: '5', className: 'status-ok', 'data-label': 'Result', textContent: 'Zero NACHA structure, ABA Mod-10, Entry Hash, or Blocking Factor defects found.' })
    ]));
  } else {
    for (const iss of validation.issues) {
      const tr = el('tr', { className: 'issue-row', title: 'Click to highlight exact 94-char line & column' }, [
        el('td', { 'data-label': 'Severity', className: iss.severity === 'ERROR' ? 'sev-err' : 'sev-warn', textContent: iss.severity }),
        el('td', { 'data-label': 'Code', className: 'mono', textContent: iss.code }),
        el('td', { 'data-label': 'Line : Col', className: 'mono', textContent: `L${iss.lineNum} : ${iss.colStart}-${iss.colEnd}` }),
        el('td', { 'data-label': 'Field', textContent: iss.field }),
        el('td', { 'data-label': 'Diagnostic', textContent: iss.message })
      ]);
      tr.addEventListener('click', () => {
        renderRawSlice(rawBox, parsed, iss);
        rawBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      issuesBody.appendChild(tr);
    }
  }

  if (validation.batchSummaries.length === 0) {
    batchBody.appendChild(el('tr', {}, [
      el('td', { colSpan: '6', 'data-label': 'Batches', textContent: 'No Type 5 Batch Header records parsed.' })
    ]));
  } else {
    for (const b of validation.batchSummaries) {
      batchBody.appendChild(el('tr', {}, [
        el('td', { 'data-label': 'Batch #', className: 'mono', textContent: b.batchNumber }),
        el('td', { 'data-label': 'SEC / Class', className: 'mono', textContent: `${b.secCode} / ${b.serviceClassCode}` }),
        el('td', { 'data-label': 'Entries+Addenda', className: 'num', textContent: `${b.entryCount} + ${b.addendaCount}` }),
        el('td', { 'data-label': 'Computed Hash', className: 'mono', textContent: b.computedHash }),
        el('td', { 'data-label': 'Total Credits', className: 'num', textContent: formatCents(b.computedCreditCents) }),
        el('td', { 'data-label': 'Total Debits', className: 'num', textContent: formatCents(b.computedDebitCents) })
      ]));
    }
  }

  renderRawSlice(rawBox, parsed, highlightTarget || validation.issues[0] || null);
}

function renderRawSlice(container, parsed, target) {
  clearNode(container);
  if (!parsed || parsed.lines.length === 0) {
    container.textContent = 'No lines to inspect.';
    return;
  }
  const ln = target ? Math.max(1, Math.min(parsed.lines.length, target.lineNum)) : 1;
  const raw = parsed.lines[ln - 1] || '';
  const ruler = '1234567890'.repeat(10).slice(0, Math.max(94, raw.length));
  container.appendChild(document.createTextNode(`Col : ${ruler}\n`));
  const prefix = `L${String(ln).padStart(3, '0')}: `;
  container.appendChild(document.createTextNode(prefix));
  if (target && target.colStart >= 1) {
    const start = Math.max(0, target.colStart - 1);
    const end = Math.max(start + 1, Math.min(raw.length, target.colEnd));
    container.appendChild(document.createTextNode(raw.slice(0, start)));
    container.appendChild(el('span', { className: 'slice-highlight', textContent: raw.slice(start, end) || ' ' }));
    container.appendChild(document.createTextNode(raw.slice(end)));
  } else {
    container.appendChild(document.createTextNode(raw));
  }
  container.appendChild(document.createTextNode(`\nLen : ${raw.length} chars (NACHA fixed width = 94)`));
}
