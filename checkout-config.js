// NACHASheet Local v1.0.0 Free Preview configuration.
// Strictly locked to "free_preview" with checkoutEnabled: false and zero external network calls.
window.NACHA_CHECKOUT_CONFIG = Object.freeze({
  version: '1.0.0',
  launchPhase: 'free_preview',
  productName: 'NACHASheet Local',
  tagline: '100% Browser-Local 94-Character NACHA ACH File Validator, CSV-to-ACH Generator & Reconciliation PDF Workbench',
  domain: 'https://nacha.deepfundai.com',
  supportEmail: 'support@deepfundai.com',
  checkoutEnabled: false,
  freeTier: {
    name: 'Free Preview Access',
    priceUsd: 0,
    plannedFreeLimitEntries: 10,
    description: 'Full local NACHA 94-char validation, CSV-to-.ach generation, reverse Excel CSV export & US Letter summary PDF unlocked while checkout is paused.',
    allowAudit: true,
    allowGenerate: true,
    allowReverseCsv: true,
    allowSummaryPdf: true
  },
  plannedPricing: {
    soloLifetime: {
      name: 'Solo Business Lifetime License',
      priceUsd: 29,
      billing: 'one_time_lifetime',
      checkoutUrl: '',
      includes: [
        'Unlimited PPD payroll, CCD/CTX vendor & WEB/TEL entries per 94-character NACHA ACH file',
        'Strict ABA Mod-10 routing checksum, BigInt last-10 Entry Hash & 10-line blocking factor verification',
        'CSV-to-.ach generation with zero silent truncation and instant audit round-trip',
        'Formula-safe reverse Excel CSV (UTF-8 BOM) & masked US Letter reconciliation summary PDF',
        'One-time purchase - no monthly ACH conversion middleware subscription'
      ]
    },
    firmLifetime: {
      name: 'Accounting & Payroll Firm License',
      priceUsd: 59,
      billing: 'one_time_lifetime',
      checkoutUrl: '',
      includes: [
        'Everything in Solo Business Lifetime License',
        'Unlimited client Company IDs, Originating DFI IDs & multi-batch reconciliation runs',
        'Offline desktop browser workflow built for US payroll teams, bookkeepers & treasury ops'
      ]
    },
    competitorAnchorNote:
      'Planned one-time $29 Solo ($59 Firm) lifetime license vs. $240-$960/year recurring ACH file conversion software.'
  },
  legalDisclaimer:
    '100% browser-local processing enforced via CSP connect-src none. Bank routing numbers, account numbers, and payroll batches stay in browser RAM only and never leave your device. NACHASheet Local is an independent pre-flight formatting and validation utility - NOT a bank, NOT an ODFI/RDFI transmitter, not affiliated with Nacha or the Federal Reserve, and not financial or legal advice. Always verify with your bank sandbox or prenote before releasing live ACH funds.'
});
