// Pricing modal renderer (reads window.NACHA_CHECKOUT_CONFIG, supports Escape key & backdrop close).

import { $, el, clearNode } from './dom-utils.mjs';

export function initPricingModal() {
  const openBtn = $('openPricingBtn');
  const modal = $('pricingModal');
  const closeBtn = $('closePricingBtn');
  const body = $('pricingModalBody');
  const cfg = window.NACHA_CHECKOUT_CONFIG;

  if (!openBtn || !modal || !closeBtn || !body || !cfg) return;

  function renderBody() {
    clearNode(body);
    const intro = el('div', {
      className: 'notice notice-ok',
      textContent: `${cfg.freeTier.name}: ${cfg.freeTier.description}`
    });
    const grid = el('div', { className: 'pricing-grid' });
    const tiers = [cfg.plannedPricing.soloLifetime, cfg.plannedPricing.firmLifetime];
    for (const t of tiers) {
      const card = el('div', { className: 'price-tier' }, [
        el('h4', { textContent: t.name }),
        el('div', { className: 'price-num', textContent: `$${t.priceUsd} one-time` }),
        el('ul', {}, t.includes.map((inc) => el('li', { textContent: inc })))
      ]);
      grid.appendChild(card);
    }
    const statusNote = el('p', {
      className: 'field-hint',
      textContent: cfg.checkoutEnabled
        ? `Live checkout enabled. Support: ${cfg.supportEmail}`
        : `Checkout is currently paused during Free Preview — all local features work in-browser at $0. Questions: ${cfg.supportEmail}`
    });
    const legal = el('div', { className: 'disclaimer-box', textContent: cfg.legalDisclaimer });
    body.append(intro, grid, statusNote, legal);
  }

  function openModal() {
    renderBody();
    modal.hidden = false;
    closeBtn.focus();
  }

  function closeModal() {
    modal.hidden = true;
  }

  openBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) closeModal();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !modal.hidden) closeModal();
  });
}
