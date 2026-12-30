import { formatUnits } from 'viem';

export function testAmount(atomic: bigint) {
  return formatUnits(atomic, 6) + ' test USDC';
}

/** Read-only presentation. A missing balance must never be formatted as a zero. */
export function humanResult(record: unknown): string {
  if (!record || typeof record !== 'object') return JSON.stringify(record);
  const row = record as Record<string, unknown>;
  const status = row.status;
  const state = row.outcome ?? (typeof status === 'string' ? status : undefined);
  const detail = JSON.stringify(record, null, 2);
  if (state === 'REVIEW_REQUIRED') {
    const exposure =
      status && typeof status === 'object' && 'exposure' in status ? status.exposure : undefined;
    const amount =
      typeof exposure === 'string' &&
      /^(?:0|[1-9]\d{0,77})$/.test(exposure) &&
      BigInt(exposure) < 1n << 256n
        ? testAmount(BigInt(exposure))
        : 'Unavailable';
    return [
      'REVIEW_REQUIRED | Existing task',
      row.confirmed === true
        ? 'Settlement evidence confirmed. Review accounting.'
        : 'Settlement unconfirmed.',
      'Exposure  ' + amount,
      'Inspect the existing task read-only. Do not retry or create another task.',
      'This inspection did not change accounting.',
      detail,
    ].join('\n');
  }
  if (state === 'CONFIRMED')
    return 'CONFIRMED | Check the receipt and remaining balance.\n' + detail;
  if (state === 'CACHE_HIT') return 'CACHE_HIT | Existing receipt. No new transfer.\n' + detail;
  if (state === 'APPROVAL_REQUIRED')
    return 'APPROVAL_REQUIRED | Check the full recipient, amount and expiry.\n' + detail;
  if (state === 'DRY_RUN') return 'DRY_RUN | Simulation only. No new transfer.\n' + detail;
  return detail;
}
