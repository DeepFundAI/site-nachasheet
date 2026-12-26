// Safe DOM helpers & file download helper (zero innerHTML with untrusted data).

export function $(id) {
  return document.getElementById(id);
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null) continue;
    if (k === 'className') node.className = v;
    else if (k === 'textContent') node.textContent = String(v);
    else if (k === 'hidden') node.hidden = Boolean(v);
    else if (k.startsWith('data-')) node.setAttribute(k, String(v));
    else node.setAttribute(k, String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const ch of list) {
    if (ch === undefined || ch === null) continue;
    node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
  }
  return node;
}

export function clearNode(node) {
  if (node) node.replaceChildren();
}

export function triggerDownload(data, filename, mimeType) {
  const blob = data instanceof Uint8Array
    ? new Blob([data], { type: mimeType })
    : new Blob([String(data ?? '')], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
