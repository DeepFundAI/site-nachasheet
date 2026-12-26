// Zero-dependency pure-JS %PDF-1.4 vector generator for NACHA ACH Batch Summary (612x792pt US Letter).
// 3-column header with vertical rules, strict clipText() per cell, pure 7-bit ASCII (no em-dash).

import { maskAccountNumber } from './nacha-spec.mjs';
import { formatCents } from './cents.mjs';

export const PAGE_W = 612;
export const PAGE_H = 792;

function pdfEsc(str) {
  return String(str ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fmt(n) { return Number(n).toFixed(2); }
function yPdf(yTop) { return PAGE_H - yTop; }
function line(x1, y1, x2, y2) { return `${fmt(x1)} ${fmt(yPdf(y1))} m ${fmt(x2)} ${fmt(yPdf(y2))} l S`; }
function rect(x, yTop, w, h, fill = false) {
  return `${fmt(x)} ${fmt(yPdf(yTop + h))} ${fmt(w)} ${fmt(h)} re ${fill ? 'f' : 'S'}`;
}
function txt(font, size, x, yTop, str) {
  return `BT /${font} ${fmt(size)} Tf 1 0 0 1 ${fmt(x)} ${fmt(yPdf(yTop))} Tm (${pdfEsc(str)}) Tj ET`;
}
export function clipText(str, maxChars) {
  const s = String(str ?? '').replace(/[^\x20-\x7E]/g, ' ').trim();
  if (s.length <= maxChars) return s;
  return maxChars > 3 ? `${s.slice(0, maxChars - 3)}...` : s.slice(0, maxChars);
}

function assemblePdf(streams) {
  const objs = [];
  const add = (b) => { objs.push(b); return objs.length; };
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const f3 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const f4 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>');
  const fonts = `<< /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R >>`;

  const pagesNum = objs.length + 1;
  objs.push('');
  const pageIds = [];
  for (const s of streams) {
    const len = new TextEncoder().encode(s).length;
    const cid = add(`<< /Length ${len} >>\nstream\n${s}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font ${fonts} >> /Contents ${cid} 0 R >>`));
  }
  objs[pagesNum - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  const catId = add(`<< /Type /Catalog /Pages ${pagesNum} 0 R >>`);

  const enc = new TextEncoder();
  const chunks = [];
  let off = 0;
  const push = (s) => { const b = enc.encode(s); chunks.push(b); off += b.length; };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const xrefs = [0];
  for (let i = 0; i < objs.length; i += 1) {
    xrefs.push(off);
    push(`${i + 1} 0 obj\n${objs[i]}\nendobj\n`);
  }
  const xStart = off;
  push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i < xrefs.length; i += 1) push(`${String(xrefs[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${objs.length + 1} /Root ${catId} 0 R >>\nstartxref\n${xStart}\n%%EOF\n`);

  const out = new Uint8Array(off);
  let cur = 0;
  for (const ch of chunks) { out.set(ch, cur); cur += ch.length; }
  return out;
}

function drawHeaderAndFooter(c, validation, pageNum, totalPages, maskAccounts) {
  const L = 32;
  const R = 580;
  const W = R - L;
  const hdrTop = 26;
  const hdrH = 54;
  const hdrBot = hdrTop + hdrH;
  const col1 = 178;
  const col2 = 490;
  const statusLabel = validation.ok ? 'PASS' : `${validation.errorCount} ERR`;

  c.push('0.93 0.96 0.98 rg', rect(L, hdrTop, W, hdrH, true), '0 0 0 rg 0.9 w', rect(L, hdrTop, W, hdrH, false));
  c.push('0.6 w', line(col1, hdrTop, col1, hdrBot), line(col2, hdrTop, col2, hdrBot));
  c.push(txt('F2', 13, L + 8, 44, 'NACHASheet Local'));
  c.push(txt('F1', 7.2, L + 8, 57, 'nacha.deepfundai.com'));
  c.push(txt('F1', 7.2, L + 8, 69, '94-Char ACH Audit Copy'));

  c.push(txt('F2', 10.5, col1 + 8, 42, 'NACHA ACH Batch Reconciliation Summary'));
  c.push(txt('F1', 7.5, col1 + 8, 56, 'Pre-Flight Mathematical Check & Entry Ledger'));
  c.push(txt('F1', 7.5, col1 + 8, 68, 'Browser-Local RAM Only - Zero Server Upload'));

  c.push(txt('F2', 14, col2 + 16, 51, clipText(statusLabel, 8)));
  c.push(txt('F1', 7.5, col2 + 16, 67, 'US Letter'));

  // Compliance Footer
  c.push('0 0 0 RG 0 0 0 rg 0.6 w', line(L, 736, R, 736));
  c.push(txt('F2', 7.5, L, 749, 'NOT A BANK / ODFI TRANSMISSION RECEIPT - LOCAL PRE-FLIGHT VERIFICATION ONLY'));
  c.push(txt('F1', 7, L, 761, 'NACHASheet Local (nacha.deepfundai.com) - Generated 100% in browser RAM. Not affiliated with Nacha, FedACH, or any ODFI.'));
  const maskDesc = maskAccounts ? 'Masked (******Last4)' : 'Unmasked Full Account';
  c.push(txt('F1', 7, L, 772, `Account display: ${maskDesc} | Page ${pageNum} of ${totalPages}`));
}

function drawEntryTable(c, rows, startY, maskAccounts) {
  const L = 32;
  const R = 580;
  const W = R - L;
  const rowH = 18;
  const headH = 18;
  const totalH = headH + Math.max(1, rows.length) * rowH;
  const xCols = [L, L + 82, L + 106, L + 164, L + 250, L + 370, L + 452, R];

  c.push('0.94 0.96 0.98 rg', rect(L, startY, W, headH, true), '0 0 0 rg 0.6 w', rect(L, startY, W, totalH, false));
  c.push(line(L, startY + headH, R, startY + headH));
  for (let i = 1; i < xCols.length - 1; i += 1) {
    c.push(line(xCols[i], startY, xCols[i], startY + totalH));
  }
  const labels = ['Trace Number', 'Tx', 'ABA Routing', 'Account', 'Receiver Name', 'Amount (USD)', 'Addenda'];
  labels.forEach((lbl, i) => c.push(txt('F2', 7.2, xCols[i] + 4, startY + 12, lbl)));

  if (rows.length === 0) {
    c.push(txt('F1', 7.5, L + 6, startY + headH + 12, 'No Entry Detail (Record Type 6) rows parsed.'));
    return;
  }
  rows.forEach((e, idx) => {
    const ry = startY + headH + idx * rowH;
    if (idx > 0) c.push(line(L, ry, R, ry));
    const acct = maskAccountNumber(e.dfiAccountNumber, maskAccounts, true);
    const amt = e.amountCents !== null ? formatCents(e.amountCents) : e.amountRaw;
    const addTxt = e.addendaRecords.length > 0 ? e.addendaRecords[0].paymentInfo : '-';
    const vals = [
      clipText(e.traceNumber, 16),
      clipText(e.txCode, 3),
      clipText(e.routingNumber, 10),
      clipText(acct, 17),
      clipText(e.individualName, 24),
      clipText(amt, 15),
      clipText(addTxt, 18)
    ];
    vals.forEach((v, ci) => c.push(txt('F3', 7.2, xCols[ci] + 4, ry + 12, v)));
  });
}

export function buildNachaSummaryPdf(parsed, validation, { maskAccounts = true } = {}) {
  const entries = parsed?.entries || [];
  const firstPageCap = 24;
  const nextPageCap = 32;
  const chunks = [];
  if (entries.length <= firstPageCap) {
    chunks.push(entries);
  } else {
    chunks.push(entries.slice(0, firstPageCap));
    for (let i = firstPageCap; i < entries.length; i += nextPageCap) {
      chunks.push(entries.slice(i, i + nextPageCap));
    }
  }
  const totalPages = Math.max(1, chunks.length);
  const L = 32;
  const R = 580;
  const W = R - L;
  const fh = parsed?.fileHeader || {};
  const batchCount = parsed?.batches?.length || 0;
  const bh = parsed?.batches?.[0]?.header || {};
  const batchScopeTag = batchCount > 1 ? ` (Batch 1 of ${batchCount})` : '';
  const t = validation.totals;

  const streams = chunks.map((pageRows, pIdx) => {
    const c = ['0 0 0 RG 0 0 0 rg 0.65 w'];
    drawHeaderAndFooter(c, validation, pIdx + 1, totalPages, maskAccounts);

    if (pIdx === 0) {
      c.push('0.08 0.22 0.34 rg', rect(L, 88, W, 18, true), '1 1 1 rg');
      c.push(txt('F2', 9, L + 8, 100, 'Part I   File Header, Batch Controls & Mathematical Reconciliation'));
      c.push('0 0 0 rg 0.6 w', rect(L, 106, W, 96, false), line(306, 106, 306, 202));
      for (const y of [130, 154, 178]) c.push(line(L, y, R, y));

      const leftCells = [
        ['Immediate Destination', `${fh.immediateDestination || '-'} | ${fh.immediateDestName || '-'}`],
        ['Immediate Origin', `${fh.immediateOrigin || '-'} | ${fh.immediateOriginName || '-'}`],
        [`Company Name / ID${batchScopeTag}`, `${bh.companyName || '-'} | ID: ${bh.companyId || '-'}`],
        [`SEC / Class / Eff Date${batchScopeTag}`, `${bh.secCode || '-'} | Class ${bh.serviceClassCode || '-'} | Eff ${bh.effectiveEntryDateIso || bh.effectiveEntryDate || '-'}`]
      ];
      const rightCells = [
        ['Total Credits / Debits', `CR ${formatCents(t.creditCents)} | DR ${formatCents(t.debitCents)}`],
        ['Entry Hash (Last 10)', `${t.hash} | Entries+Addenda: ${t.entryAddendaCount}`],
        ['Batches / Blocks / Lines', `${t.batchCount} batch | ${t.blockCount} blk | ${t.totalLines} lines (${t.paddingLines} pad)`],
        ['Validation Result', `${validation.ok ? 'PASS (0 Errors)' : `FAIL (${validation.errorCount} Errors)`} | ${validation.warnCount} Warn`]
      ];
      leftCells.forEach(([k, v], i) => {
        const y = 106 + i * 24;
        c.push(txt('F1', 6.8, L + 5, y + 9, k), txt('F3', 7.5, L + 5, y + 20, clipText(v, 48)));
      });
      rightCells.forEach(([k, v], i) => {
        const y = 106 + i * 24;
        c.push(txt('F1', 6.8, 311, y + 9, k), txt('F3', 7.4, 311, y + 20, clipText(v, 52)));
      });

      c.push('0.08 0.22 0.34 rg', rect(L, 210, W, 18, true), '1 1 1 rg');
      c.push(txt('F2', 9, L + 8, 222, `Part II  Entry Detail Ledger (${entries.length} Entries)`));
      drawEntryTable(c, pageRows, 232, maskAccounts);
    } else {
      c.push('0.08 0.22 0.34 rg', rect(L, 88, W, 18, true), '1 1 1 rg');
      c.push(txt('F2', 9, L + 8, 100, `Part II  Entry Detail Ledger (Continued - Page ${pIdx + 1} of ${totalPages})`));
      drawEntryTable(c, pageRows, 110, maskAccounts);
    }
    return c.join('\n');
  });

  return assemblePdf(streams);
}
