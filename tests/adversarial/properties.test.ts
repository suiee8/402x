import { it, expect } from 'vitest';
import { getAddress } from 'viem';
import {
  address,
  ENDPOINT,
  positiveAmount,
  readHeader,
  nowSec,
} from '../../packages/shared/index.js';
import { destination, safeAddress } from '../../packages/network/index.js';
import { Ledger, allowedTransition, type State } from '../../packages/ledger/index.js';
import { config } from '../../packages/config/index.js';
import { demoTask, env, encode, offer, challenge, policy } from '../fixtures/data.js';
import { validateChallenge } from '../../apps/payment-service/src/challenge.js';
function generator(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed;
  };
}
it('seed 402 checks amount, address, challenge, endpoint and private IP properties', () => {
  const draw = generator(402);
  for (let i = 0; i < 256; i++) {
    const v = (BigInt(draw()) << 32n) + BigInt(draw());
    const value = String(v);
    expect(positiveAmount.parse(value)).toEqual(value);
    const invalid = [
      '0' + value,
      '+' + value,
      value + '.0',
      value + 'e0',
      value + '\n',
      value + ' ',
      String((1n << 256n) + v),
    ][draw() % 7];
    expect(positiveAmount.safeParse(invalid).success).toBe(false);
    const a = '0x' + v.toString(16).padStart(40, '0');
    expect(address(a)).toBe(getAddress(a));
    expect(() => address(a + '00')).toThrow();
    const data = { i, value, a };
    expect(readHeader(encode(data))).toEqual(data);
    expect(() => readHeader(encode(data) + '!')).toThrow();
    const hostile = offer();
    hostile.accepts = hostile.accepts.map((t) => ({ ...t, amount: '0' + value }));
    expect(() => validateChallenge(challenge(hostile), policy, nowSec())).toThrow();
    expect(() =>
      destination(ENDPOINT + ['#', '?', '/../', '%00', '@'][draw() % 5] + value, 'paid'),
    ).toThrow();
    const host = draw() % 255;
    for (const ip of [
      '10.' + host + '.0.1',
      '172.' + (16 + (draw() % 16)) + '.0.1',
      '192.168.' + host + '.1',
      '127.0.0.' + host,
      '::ffff:127.0.0.' + host,
      'fd00::' + host,
    ])
      expect(() => safeAddress(['8.8.8.8', ip])).toThrow();
  }
});
it('seed 84532 tests random interleavings against a reservation model and terminal states', () => {
  const draw = generator(84532);
  const policy = config({
    ...env,
    MAX_REQUEST_ATOMIC: '1000',
    MAX_DAILY_ATOMIC: '1000',
    APPROVAL_ABOVE_ATOMIC: '1000',
  });
  const terminal: State[] = ['COMPLETED', 'PAID_DELIVERY_FAILED', 'SETTLED'];
  for (let i = 0; i < 32; i++) {
    const db = new Ledger(':memory:', policy);
    let halted = false,
      reserved = false;
    try {
      for (let k = 0; k < 20; k++) {
        const before = db.state();
        const action = draw() % 6;
        if (action === 0) {
          db.stop();
          halted = true;
          reserved = false;
        } else if (action === 1 && halted) {
          db.resume();
          halted = false;
        } else if (action === 2 && reserved) {
          db.cancel();
          reserved = false;
        } else {
          const reserve = () => db.reserve(demoTask(), 'a'.repeat(64), 1000n, 1000n);
          if (reserved || halted) {
            expect(reserve).toThrow();
            expect(db.state()).toBe(before);
          } else {
            expect(reserve()).toBe(true);
            reserved = true;
          }
        }
        expect(db.status()).toMatchObject({
          halted,
          exposure: reserved ? '1000' : '0',
          remaining: reserved ? '0' : '1000',
        });
        for (const state of terminal) expect(allowedTransition(state, 'RESERVED')).toBe(false);
      }
      db.integrity();
    } finally {
      db.close();
    }
  }
});
