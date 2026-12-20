import { it, expect } from 'vitest';
import { validateChallenge } from '../../apps/payment-service/src/challenge.js';
import { destination, safeAddress } from '../../packages/network/index.js';
import { ENDPOINT, nowSec } from '../../packages/shared/index.js';
import { offer, challenge, policy } from '../fixtures/data.js';
// Committed seed corpus. Exercise only pure local parsing, never connect or resolve.
const corpus = [
  '',
  ' ',
  '\n',
  '%00',
  '#',
  '?',
  '/',
  '@',
  '0',
  '01',
  '1e3',
  '-1',
  '{}',
  '[]',
  '\0',
  'é',
  '💠',
];
it('time-boxes seeded mutations of the exact challenge, URL and IP grammars', () => {
  let seed = 84532;
  const pick = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return corpus[seed % corpus.length] ?? '';
  };
  const end = performance.now() + Number(process.env.FUZZ_MS === '30000' ? 30000 : 250);
  let cases = 0;
  const valid = offer();
  do {
    const suffix = pick() + pick() + '!';
    const mutated = challenge({
      ...valid,
      accepts: [{ ...valid.accepts[0], amount: '1000' + suffix }],
    });
    expect(() => validateChallenge(mutated, policy, nowSec())).toThrow();
    const broken = challenge();
    broken.headers['payment-required'] += suffix;
    expect(() => validateChallenge(broken, policy, nowSec())).toThrow();
    expect(() => destination(ENDPOINT + suffix, 'paid')).toThrow();
    expect(() => safeAddress(['8.8.8.8', '10.0.0.' + (seed % 255)])).toThrow();
    expect(() => safeAddress(['8.8.8.8' + suffix])).toThrow();
    cases++;
  } while (performance.now() < end);
  expect(cases).toBeGreaterThan(0);
}, 60000);
