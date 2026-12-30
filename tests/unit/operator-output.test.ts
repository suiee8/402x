import { expect, it } from 'vitest';
import { humanResult, testAmount } from '../../scripts/operator-output.js';

it('keeps an unavailable exposure distinct from a verified zero', () => {
  const review = { outcome: 'REVIEW_REQUIRED', confirmed: false };
  expect(humanResult(review)).toContain('Exposure  Unavailable');
  expect(humanResult({ ...review, status: { exposure: '0' } })).toContain('Exposure  0 test USDC');
  expect(humanResult({ status: 'CACHE_HIT' })).toContain('No new transfer');
  expect(testAmount(1000n)).toBe('0.001 test USDC');
  expect(testAmount(1001n)).toBe('0.001001 test USDC');
});

it('does not format oversized or malformed exposure as a balance', () => {
  const review = { outcome: 'REVIEW_REQUIRED', confirmed: false };
  expect(humanResult({ ...review, status: { exposure: '9'.repeat(79) } })).toContain(
    'Exposure  Unavailable',
  );
  expect(humanResult({ ...review, status: { exposure: '001' } })).toContain(
    'Exposure  Unavailable',
  );
});
