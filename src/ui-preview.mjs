// Tab 3 (Masked Preview & Clear RAM) renderer.

import { $, el, clearNode } from './dom-utils.mjs';
import { maskAccountNumber, TX_CODES } from './nacha-spec.mjs';
import { formatCents } from './cents.mjs';

export function renderPreviewTab(parsed, { maskAccounts = true } = {}) {
  const tbody = $('previewEntriesBody');
  const status = $('previewStatusBanner');
  const toggleBtn = $('toggleMaskBtn');

  clearNode(tbody);
  toggleBtn.textContent = maskAccounts ? 'Show Unmasked Account Numbers' : 'Mask Account Numbers (******Last4)';

  if (!parsed || parsed.entries.length === 0) {
    status.className = 'notice';
    status.textContent = 'No Entry Detail records loaded in browser RAM. Load or audit a NACHA file in Tab 1 or generate one in Tab 2.';
    tbody.appendChild(el('tr', {}, [
      el('td', { colSpan: '7', 'data-label': 'Preview', textContent: 'RAM is empty (0 entries).' })
    ]));
    return;
  }

  status.className = 'notice notice-ok';
  status.textContent = `Showing ${parsed.entries.length} Entry Detail row(s) in RAM. Account numbers are currently ${maskAccounts ? 'MASKED (••••••Last4)' : 'UNMASKED (Full Plaintext)'}.`;

  for (const e of parsed.entries) {
    const meta = TX_CODES[e.txCode];
    const dirClass = meta?.dir === 'debit' ? 'tag-dr' : 'tag-cr';
    const acctDisplay = maskAccountNumber(e.dfiAccountNumber, maskAccounts, false);
    const amt = e.amountCents !== null ? formatCents(e.amountCents) : e.amountRaw;
    const addendaStr = e.addendaRecords.length > 0
      ? e.addendaRecords.map((a) => a.paymentInfo).filter(Boolean).join(' | ')
      : '-';

    tbody.appendChild(el('tr', {}, [
      el('td', { 'data-label': 'Line / Trace', className: 'mono', textContent: `L${e.lineNum} / ${e.traceNumber}` }),
      el('td', { 'data-label': 'Tx Code', className: dirClass, textContent: meta ? `${e.txCode} (${meta.dir.toUpperCase()})` : e.txCode }),
      el('td', { 'data-label': 'ABA Routing', className: 'mono', textContent: e.routingNumber }),
      el('td', { 'data-label': 'Account #', className: 'mono', textContent: acctDisplay }),
      el('td', { 'data-label': 'Receiver', textContent: e.individualName }),
      el('td', { 'data-label': 'Amount', className: 'num', textContent: amt }),
      el('td', { 'data-label': 'Addenda (Type 7)', textContent: addendaStr })
    ]));
  }
}
